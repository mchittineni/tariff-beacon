import { setTimeout as delay } from "node:timers/promises";

export interface HttpOptions {
  /** Requests in progress at once. Keep this low to be considerate to the source. */
  readonly concurrency?: number;
  /** Shortest time between the start of two requests. */
  readonly intervalMs?: number;
  readonly timeoutMs?: number;
  /** Total tries for each request, including the first. */
  readonly attempts?: number;
  /** Time for all requests together, from the first one. After this, the rest fail at once. */
  readonly totalMs?: number;
  readonly userAgent?: string;
  readonly sleep?: (ms: number) => Promise<unknown>;
}

export type GetJson = (url: URL) => Promise<unknown>;

/** Tells suppliers who we are, so they can contact us before blocking us. */
const USER_AGENT = "TariffBeacon (+https://github.com/mchittineni/tariff-beacon)";

const FIRST_RETRY_MS = 1000;
/** If a source asks us to wait longer than this, give up until the next run. */
const MAX_WAIT_MS = 60_000;
/** After this many "too many requests" answers in a row, the source has blocked us. */
const MAX_BLOCKED = 10;
/** A full run takes about five minutes. The scheduled job allows 20 for all sources together. */
const TOTAL_MS = 12 * 60_000;

export class HttpError extends Error {
  override readonly name = "HttpError";
  readonly url: string;
  readonly status: number | null;

  constructor(url: URL, status: number | null, reason: string, cause?: unknown) {
    super(`${reason}: ${url.href}`, { cause });
    this.url = url.href;
    this.status = status;
  }
}

/** Runs at most `limit` tasks at once. The others wait their turn. */
function createLimiter(limit: number) {
  let free = limit;
  const waiting: (() => void)[] = [];
  return async function run<T>(task: () => Promise<T>): Promise<T> {
    if (free > 0) free--;
    else await new Promise<void>((resolve) => waiting.push(resolve));
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else free++;
    }
  };
}

function readRetryAfter(value: string | null): number {
  if (!value) return 0;
  const ms = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now();
  return Number.isNaN(ms) ? 0 : Math.max(0, ms);
}

/** Creates a JSON reader with a request limit, timeouts and retries for temporary failures. */
export function createGetJson(options: HttpOptions = {}): GetJson {
  const {
    concurrency = 2,
    intervalMs = 200,
    timeoutMs = 30_000,
    attempts = 5,
    totalMs = TOTAL_MS,
    userAgent = USER_AGENT,
    sleep = delay
  } = options;
  const limit = createLimiter(concurrency);
  let nextStart = 0;
  let endsAt: number | null = null;
  let blockedInARow = 0;

  /** Without this, retrying every request would take hours and hold up the other sources. */
  function checkCanContinue(url: URL): void {
    if (blockedInARow >= MAX_BLOCKED) {
      throw new HttpError(url, 429, "Not requested, because the source is blocking us");
    }
    endsAt ??= Date.now() + totalMs;
    if (Date.now() >= endsAt) {
      throw new HttpError(url, null, "Not requested, because the source took too long");
    }
  }

  /** Spaces out requests. A source that asks us to slow down delays new requests too. */
  async function waitForTurn(): Promise<void> {
    const now = Date.now();
    const start = Math.max(now, nextStart);
    nextStart = start + intervalMs;
    if (start > now) await sleep(start - now);
  }

  async function request(url: URL): Promise<unknown> {
    for (let attempt = 1; ; attempt++) {
      let error: HttpError;
      let retryAfter = 0;
      checkCanContinue(url);
      await waitForTurn();
      // Another request may have been blocked during the wait.
      checkCanContinue(url);
      try {
        const response = await fetch(url, {
          headers: { accept: "application/json", "user-agent": userAgent },
          signal: AbortSignal.timeout(timeoutMs)
        });
        blockedInARow = response.status === 429 ? blockedInARow + 1 : 0;
        if (response.ok) return await response.json();
        await response.body?.cancel();
        error = new HttpError(url, response.status, `HTTP ${response.status}`);
        if (response.status !== 429 && response.status < 500) throw error;
        retryAfter = readRetryAfter(response.headers.get("retry-after"));
      } catch (cause) {
        if (cause instanceof HttpError) throw cause;
        error = new HttpError(url, null, "Request failed", cause);
      }
      if (attempt >= attempts || retryAfter > MAX_WAIT_MS) throw error;
      // A block affects every request, so its waits grow with each blocked answer from any of them.
      const step = error.status === 429 ? Math.max(attempt, blockedInARow) : attempt;
      const backoff = Math.min(FIRST_RETRY_MS * 2 ** (step - 1) * (1 + Math.random()), MAX_WAIT_MS);
      const wait = Math.max(backoff, retryAfter);
      if (error.status === 429) nextStart = Math.max(nextStart, Date.now() + wait);
      else await sleep(wait);
    }
  }

  return (url) => limit(() => request(url));
}
