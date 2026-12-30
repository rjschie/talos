import * as NodeAssert from "node:assert/strict";
import worker from "./worker.mjs";

const get = (path, method = "GET") =>
  worker.fetch(new Request("https://app.talos-ai.app" + path, { method }));
const path = "/threads/env%2E1/mcp%3A1%2Fa%253Ab";
const page = get(path);
NodeAssert.equal(page.status, 200);
NodeAssert.equal(page.headers.get("Referrer-Policy"), "no-referrer");
NodeAssert.ok((await page.text()).includes('href="talos://threads/env%2E1/mcp%3A1%2Fa%253Ab"'));
NodeAssert.equal(get(path, "HEAD").body, null);
NodeAssert.equal(get(path, "POST").status, 405);
for (const bad of [
  "/pair/a/b",
  "/threads/env/",
  "/threads/a/b/c",
  path + "?prompt=x",
  "/threads/a/%ff",
  "/threads/a/%00",
  "/threads/a/b&x",
]) {
  NodeAssert.equal(get(bad).status, 404, bad);
}
