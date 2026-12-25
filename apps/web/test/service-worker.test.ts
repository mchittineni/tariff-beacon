import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { runInNewContext } from "node:vm";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { buildServiceWorker } from "../integrations/service-worker.js";

const BASE = "https://example.com/tariff-beacon/";
const template = new URL("../src/service-worker.js", import.meta.url);

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "site-"));
});
afterEach(async () => {
  vi.useRealTimers();
  await rm(folder, { recursive: true });
});

async function build(files: Record<string, string>): Promise<string> {
  for (const [path, content] of Object.entries(files)) {
    await mkdir(join(folder, path, ".."), { recursive: true });
    await writeFile(join(folder, path), content);
  }
  await buildServiceWorker(pathToFileURL(`${folder}/`), template);
  return readFile(join(folder, "sw.js"), "utf8");
}

const site = {
  "index.html": "home",
  "offline/index.html": "offline",
  "regions/london/index.html": "london",
  "_astro/a.css": "css",
  "_astro/font-latin-ext.woff2": "font",
  "icons/512.png": "icon"
};

type Stores = Map<string, Map<string, Response>>;
type Network = (url: string) => Promise<Response>;

/** Runs the built file with simple versions of the browser features that it uses. */
async function start(code: string, network: Network, stores: Stores = new Map()) {
  const toUrl = (item: { url: string } | URL | string) =>
    typeof item === "object" && "url" in item ? item.url : String(item);
  const fetch = (item: Request | string) => network(toUrl(item));
  const open = (name: string) => {
    const store = stores.get(name) ?? new Map<string, Response>();
    stores.set(name, store);
    return Promise.resolve({
      match: async (item: Request | URL | string, options?: { ignoreVary: boolean }) => {
        const saved = store.get(toUrl(item));
        // A browser compares request headers here. This stand-in treats them as always different.
        return saved?.headers.has("Vary") && !options?.ignoreVary ? undefined : saved?.clone();
      },
      put: async (item: string, response: Response) => void store.set(item, response),
      keys: async () => [...store.keys()].map((url) => ({ url })),
      addAll: async (items: Request[]) => {
        for (const item of items) store.set(item.url, await fetch(item));
      }
    });
  };
  // Looked up on each call, so that a test can control the time.
  const later: typeof setTimeout = ((...args: Parameters<typeof setTimeout>) =>
    setTimeout(...args)) as typeof setTimeout;
  const handlers: Record<string, (event: object) => void> = {};
  const self = {
    location: { href: `${BASE}sw.js` },
    addEventListener: (type: string, handler: (event: object) => void) =>
      (handlers[type] = handler),
    skipWaiting: () => {},
    clients: { claim: () => {} }
  };
  const caches = {
    open,
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name)
  };
  runInNewContext(code, { self, caches, fetch, URL, Request, Response, setTimeout: later });

  for (const type of ["install", "activate"]) {
    let work: unknown;
    handlers[type]?.({ waitUntil: (promise: unknown) => (work = promise) });
    await work;
  }
  /** Gives the text that the visitor sees, or null if the request is left to the browser. */
  const visit = async (url: string, mode = "navigate"): Promise<string | null> => {
    let response: Promise<Response> | undefined;
    handlers.fetch?.({
      request: { url: new URL(url, BASE).href, method: "GET", mode },
      respondWith: (promise: Promise<Response>) => (response = promise),
      waitUntil: () => {}
    });
    return response ? (await response).text() : null;
  };
  return { visit, stores };
}

const online: Network = async (url) =>
  new Response(`new ${url.replace(BASE, "")}`, { headers: { Vary: "Origin" } });
const offline: Network = () => Promise.reject(new TypeError("Failed to fetch"));

test("saves the home page, the offline page and shared files", async () => {
  expect(await build(site)).toContain('const SHELL = ["_astro/a.css","./","offline/"];');
});

test("has a new version only when a saved file changes", async () => {
  const first = await build(site);
  expect(await build({ "regions/london/index.html": "new price" })).toBe(first);
  expect(await build({ "_astro/a.css": "changed" })).not.toBe(first);
});

test("shows a new page when online and the saved one when offline", async () => {
  let network = online;
  const { visit } = await start(await build(site), (url) => network(url));
  expect(await visit("regions/london/")).toBe("new regions/london/");
  network = async () => new Response("newer");
  expect(await visit("regions/london/")).toBe("newer");
  network = offline;
  expect(await visit("regions/london/")).toBe("newer");
  expect(await visit("regions/london?from=home")).toBe("newer");
  expect(await visit("regions/yorkshire/")).toBe("new offline/");
});

test("shows the saved page if the network is too slow", async () => {
  let network = online;
  const { visit } = await start(await build(site), (url) => network(url));
  await visit("regions/london/");
  network = () => new Promise(() => {});
  vi.useFakeTimers();
  const page = visit("regions/london/");
  await vi.advanceTimersByTimeAsync(5000);
  expect(await page).toBe("new regions/london/");
});

test("uses the saved copy of a shared file", async () => {
  let network = online;
  const { visit } = await start(await build(site), (url) => network(url));
  network = offline;
  expect(await visit("_astro/a.css", "cors")).toBe("new _astro/a.css");
});

test("does not save an error page", async () => {
  let network: Network = online;
  const { visit } = await start(await build(site), (url) => network(url));
  await visit("regions/london/");
  network = async () => new Response("broken", { status: 503 });
  expect(await visit("regions/london/")).toBe("broken");
  network = offline;
  expect(await visit("regions/london/")).toBe("new regions/london/");
});

test("never handles the postcode lookup or other sites on the domain", async () => {
  const { visit } = await start(await build(site), online);
  expect(await visit("https://api.octopus.energy/v1/?postcode=SW1A1AA", "cors")).toBeNull();
  expect(await visit("https://example.com/other-site/")).toBeNull();
});

test("a new version keeps visited pages and removes only our own old files", async () => {
  const stores: Stores = new Map([["other-site-1", new Map()]]);
  const first = await start(await build(site), online, stores);
  await first.visit("regions/london/");
  let network: Network = async () => new Response("second version");
  const code = await build({ "_astro/a.css": "changed" });
  const second = await start(code, (url) => network(url), stores);
  expect(stores.size).toBe(2);
  expect(stores.has("other-site-1")).toBe(true);
  network = offline;
  expect(await second.visit("regions/london/")).toBe("second version");
});
