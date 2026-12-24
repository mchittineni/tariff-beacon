import { setTimeout as delay } from "node:timers/promises";

export interface HttpOptions {
  /** Requests in progress at once. Keep this low to be considerate to the source. */
  readonly concurrency?: number;
  readonly timeoutMs?: number;
  /** Total tries for each request, including the first. */
  readonly attempts?: number;
  readonly userAgent?: string;
  readonly sleep?: (ms: number) => Promise<unknown>;
}

export type GetJson = (url: URL) => Promise<unknown>;

const FIRST_RETRY_MS = 500;
/** If a source asks us to wait longer than this, give up until the next run. */
const MAX_WAIT_MS = 60_000;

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
    concurrency = 4,
    timeoutMs = 30_000,
    attempts = 4,
    userAgent = "energy-tariff-collector",
    sleep = delay
  } = options;
  const limit = createLimiter(concurrency);

  async function request(url: URL): Promise<unknown> {
    for (let attempt = 1; ; attempt++) {
      let error: HttpError;
      let retryAfter = 0;
      try {
        const response = await fetch(url, {
          headers: { accept: "application/json", "user-agent": userAgent },
          signal: AbortSignal.timeout(timeoutMs)
        });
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
      const backoff = FIRST_RETRY_MS * 2 ** (attempt - 1) * (1 + Math.random());
      await sleep(Math.max(backoff, retryAfter));
    }
  }

  return (url) => limit(() => request(url));
}
