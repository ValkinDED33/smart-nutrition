import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createStaticFileServer, staticFileRuntimeInternals } from "./staticFiles.mjs";

class MemoryResponse {
  statusCode = 200;
  headers = {};
  body = "";

  writeHead(statusCode, headers = {}) {
    this.statusCode = statusCode;
    this.headers = { ...this.headers, ...headers };
  }

  end(body = "") {
    this.body = String(body);
  }
}

const createRequest = (method = "GET") => ({ method });

describe("staticFiles runtime", () => {
  it("keeps hashed assets immutable but never stores app shell or service worker", () => {
    const root = path.join(tmpdir(), "smart-nutrition-static-test");

    expect(staticFileRuntimeInternals.getCacheControl(path.join(root, "assets", "app-123.js"))).toBe(
      "public, max-age=31536000, immutable"
    );
    expect(staticFileRuntimeInternals.getCacheControl(path.join(root, "index.html"))).toBe(
      "no-store, max-age=0"
    );
    expect(staticFileRuntimeInternals.getCacheControl(path.join(root, "sw.js"))).toBe(
      "no-store, max-age=0"
    );
    expect(staticFileRuntimeInternals.getCacheControl(path.join(root, "manifest.webmanifest"))).toBe(
      "no-cache"
    );
  });

  it("serves SPA fallback with no-store cache headers", async () => {
    const staticDir = await mkdtemp(path.join(tmpdir(), "smart-nutrition-static-"));

    try {
      await mkdir(path.join(staticDir, "assets"));
      await writeFile(path.join(staticDir, "index.html"), "<div>app</div>");
      await writeFile(path.join(staticDir, "assets", "app-123.js"), "console.log('app')");

      const staticServer = await createStaticFileServer({
        staticDir,
        serveStatic: true,
      });
      const response = new MemoryResponse();
      const served = await staticServer.tryServeStatic(
        createRequest(),
        response,
        "/profile"
      );

      expect(served).toBe(true);
      expect(response.statusCode).toBe(200);
      expect(response.headers["Cache-Control"]).toBe("no-store, max-age=0");
    } finally {
      await rm(staticDir, { force: true, recursive: true });
    }
  });
  it("serves the actual llms Markdown directly as text/plain for GET and HEAD", async () => {
    const staticDir = await mkdtemp(path.join(tmpdir(), "smart-nutrition-llms-"));
    const content = await readFile(new URL("../../public/llms.txt", import.meta.url), "utf8");
    try {
      await writeFile(path.join(staticDir, "index.html"), "<div>app</div>");
      await writeFile(path.join(staticDir, "llms.txt"), content);
      const server = await createStaticFileServer({ staticDir, serveStatic: true });
      for (const method of ["GET", "HEAD"]) {
        const response = new MemoryResponse();
        expect(await server.tryServeStatic(createRequest(method), response, "/llms.txt")).toBe(true);
        expect(response.statusCode).toBe(200);
        expect(response.headers["Content-Type"]).toBe("text/plain; charset=utf-8");
        expect(response.body).toBe(method === "GET" ? content : "");
      }
      expect(content).toMatch(/^# Smart Nutrition\s*$/m);
      const links = [...content.matchAll(/\[[^\]\r\n]+\]\((https:\/\/[^\s)]+)\)/g)].map((match) => new URL(match[1]));
      expect(links.length).toBeGreaterThanOrEqual(10);
      for (const link of links) {
        expect(link.origin).toBe("https://www.smart-nutrition.club");
        if (link.pathname.endsWith(".html")) {
          expect(await readFile(new URL(`../../public${link.pathname}`, import.meta.url), "utf8")).toContain("<!doctype html>");
        } else expect(["/", "/register", "/login"]).toContain(link.pathname);
      }
      expect(content).not.toMatch(/WebMCP|ai-catalog/);
    } finally { await rm(staticDir, { force: true, recursive: true }); }
  });
});
