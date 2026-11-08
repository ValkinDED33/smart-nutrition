import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { runInNewContext } from "node:vm";

const serviceWorkerSource = () =>
  readFileSync(resolve(process.cwd(), "public/sw.js"), "utf8");

describe("service worker recovery contract", () => {
  it.each(["/progress?section=water", "https://external.example/collect", "javascript:alert(1)"])("opens a safe notification destination: %s", async (url) => {
    const handlers = new Map<string, (event: unknown) => void>();
    const openWindow = vi.fn();
    runInNewContext(serviceWorkerSource(), { URL, self: {
      location: { origin: "https://app.example.test" },
      addEventListener: (name: string, handler: (event: unknown) => void) => { handlers.set(name, handler); },
      clients: { matchAll: async () => [], openWindow },
    } });
    let work: Promise<unknown> = Promise.resolve();
    const close = vi.fn();
    const handler = handlers.get("notificationclick");
    if (!handler) throw new Error("Missing notification-click handler");
    handler({ notification: { close, data: { url } }, waitUntil: (pending: Promise<unknown>) => { work = pending; } });
    await work;
    expect(close).toHaveBeenCalledOnce();
    expect(openWindow).toHaveBeenCalledWith(url.startsWith("/") ? `https://app.example.test${url}` : "https://app.example.test/");
  });
  it("bypasses browser cache for navigations and hashed assets", () => {
    const source = serviceWorkerSource();

    expect(source).toContain('fetch(request, { cache: "reload" })');
    expect(source).toContain('fetch(request, { cache: "no-store" })');
  });

  it("does not force takeover during install before the app asks to update", () => {
    const source = serviceWorkerSource();
    const installBlock = source.slice(
      source.indexOf('self.addEventListener("install"'),
      source.indexOf('self.addEventListener("activate"')
    );

    expect(installBlock).not.toContain("skipWaiting()");
    expect(source).toContain('event.data?.type === "SKIP_WAITING"');
  });
});
