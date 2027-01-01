import * as NodeAssert from "node:assert/strict";
import * as NodeCrypto from "node:crypto";
import worker from "./worker.mjs";
const { privateKey, publicKey } = NodeCrypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
const key = "b".repeat(64);
const env = {
  HOST_KEYS: JSON.stringify([key]),
  APNS_KEY_ID: "test",
  APNS_TEAM_ID: "team",
  APNS_PRIVATE_KEY: privateKey.export({ type: "pkcs8", format: "pem" }),
};
const input = {
  device: "c".repeat(160),
  environmentId: "environment",
  threadId: "thread:import:1234",
  expires: Math.floor(Date.now() / 1000) + 100,
  event: "d".repeat(64),
};
const post = async (data, credential = key) => {
  const body = JSON.stringify(data);
  return (
    await worker.fetch(
      new Request("https://test/v1/push", {
        method: "POST",
        headers: { "content-length": String(body.length), authorization: "Bearer " + credential },
        body,
      }),
      env,
    )
  ).status;
};
let calls = 0;
globalThis.fetch = async (url, { headers, body }) => {
  calls++;
  NodeAssert.equal(headers["apns-topic"], "com.rjschie.talos");
  NodeAssert.equal(url, "https://api.push.apple.com/3/device/" + input.device);
  const [header, payload, signature] = headers.authorization.slice(7).split(".");
  NodeAssert.ok(
    NodeCrypto.verify(
      "sha256",
      Buffer.from(header + "." + payload),
      { key: publicKey, dsaEncoding: "ieee-p1363" },
      Buffer.from(signature, "base64url"),
    ),
  );
  NodeAssert.equal(headers["apns-collapse-id"], input.event);
  NodeAssert.deepEqual(JSON.parse(body).body, {
    environmentId: "environment",
    threadId: "thread:import:1234",
  });
  return calls === 1 ? new Response() : Response.json({ reason: "Unregistered" }, { status: 410 });
};
NodeAssert.equal(await post(input, "wrong"), 401);
for (const invalid of [
  { expires: 1 },
  { text: "private" },
  { device: "../" },
  { device: "abc" },
  { threadId: "a/b" },
])
  NodeAssert.equal(await post({ ...input, ...invalid }), 400);
NodeAssert.equal(calls, 0);
NodeAssert.equal(await post(input), 204);
NodeAssert.equal(await post(input), 410);

import * as NodeSqlite from "node:sqlite";
import { PushInvites } from "./invites.mjs";
import site from "../site/worker.mjs";

const db = new NodeSqlite.DatabaseSync(":memory:");
const directory = new PushInvites(
  { storage: { sql: { exec: (statement, ...args) => db.prepare(statement).all(...args) } } },
  env,
);
env.INVITES = { getByName: () => directory };
env.LIMIT = { limit: async () => ({ success: true }) };
env.TALOS_PUSH_ADMIN = "1".repeat(64);
const owner = "2".repeat(64);
const code = "3".repeat(32);
const v2 = (op, data, credential = env.TALOS_PUSH_ADMIN) => {
  const body = JSON.stringify(data);
  return worker.fetch(
    new Request("https://test/v2/" + op, {
      method: "POST",
      headers: { authorization: "Bearer " + credential, "content-length": String(body.length) },
      body,
    }),
    env,
  );
};
const { id } = await (await v2("create", { code })).json();
NodeAssert.equal((await v2("list", {}, owner)).status, 403);
const sync = { device: input.device, machines: [input.environmentId, "second"] };
const redeem = (credential) => v2("sync", { ...sync, code }, credential);
NodeAssert.equal((await v2("sync", { ...sync, code, sandbox: true }, owner)).status, 403);
const { grants } = await (await redeem(owner)).json();
NodeAssert.deepEqual((await (await redeem(owner)).json()).grants, grants);
NodeAssert.equal((await redeem("4".repeat(64))).status, 403);
NodeAssert.equal((await v2("sync", sync, "4".repeat(64))).status, 403);
const { device: _device, ...alert } = input;
const send = (grant) => v2("push", alert, grant);
NodeAssert.equal((await send(grants.second)).status, 410);
NodeAssert.equal((await v2("push", input, grants.environment)).status, 400);
calls = 0;
NodeAssert.equal((await send(grants.environment)).status, 204);
NodeAssert.equal(calls, 1);
await v2("sync", { ...sync, machines: ["second"] }, owner);
NodeAssert.equal((await send(grants.environment)).status, 410);
const again = await (await v2("sync", sync, owner)).json();
NodeAssert.notEqual(again.grants.environment, grants.environment);
NodeAssert.equal(again.grants.second, grants.second);
db.exec("UPDATE hosts SET sends=10,minute=" + Math.floor(Date.now() / 60000));
NodeAssert.equal((await send(again.grants.environment)).status, 429);
NodeAssert.equal((await v2("revoke", { id })).status, 200);
NodeAssert.equal((await send(again.grants.environment)).status, 410);
NodeAssert.equal((await v2("sync", sync, owner)).status, 403);
NodeAssert.equal(calls, 1);
await v2("create", { code });
db.exec("UPDATE invites SET expires=0");
NodeAssert.equal((await redeem(owner)).status, 403);
const devCode = "e".repeat(32);
await v2("create", { code: devCode, sandbox: true });
NodeAssert.equal((await v2("sync", { ...sync, code: devCode }, owner)).status, 403);
const dev = await (await v2("sync", { ...sync, code: devCode, sandbox: true }, owner)).json();
NodeAssert.equal((await v2("sync", sync, owner)).status, 403);
NodeAssert.equal((await send(dev.grants.environment)).status, 503);
const devKey = NodeCrypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
env.APNS_SANDBOX_KEY_ID = "sandbox";
env.APNS_SANDBOX_PRIVATE_KEY = devKey.privateKey.export({ type: "pkcs8", format: "pem" });
globalThis.fetch = async (url, { headers }) => {
  const [header, payload, signature] = headers.authorization.slice(7).split(".");
  NodeAssert.equal(JSON.parse(Buffer.from(header, "base64url")).kid, "sandbox");
  NodeAssert.ok(
    NodeCrypto.verify(
      "sha256",
      Buffer.from(header + "." + payload),
      { key: devKey.publicKey, dsaEncoding: "ieee-p1363" },
      Buffer.from(signature, "base64url"),
    ),
  );
  NodeAssert.equal(url, "https://api.sandbox.push.apple.com/3/device/" + input.device);
  NodeAssert.equal(headers["apns-topic"], "com.rjschie.talos.dev");
  return new Response();
};
NodeAssert.equal((await send(dev.grants.environment)).status, 204);
const generic = { title: "Talos", body: "A thread has an update." };
let delivered;
globalThis.fetch = async (_, { body }) => {
  delivered = JSON.parse(body).aps.alert;
  return new Response();
};
const preview = { title: "Build report", phase: "completed" };
const sendPreview = () => v2("push", { ...alert, preview }, dev.grants.environment);
NodeAssert.equal((await sendPreview()).status, 204);
NodeAssert.deepEqual(delivered, generic);
await v2("sync", { ...sync, sandbox: true, showThreadTitles: true }, owner);
for (const [phase, body] of Object.entries({
  completed: "Task completed.",
  failed: "Task failed.",
  waiting_for_input: "Waiting for your input.",
  waiting_for_approval: "Approval required.",
})) {
  preview.phase = phase;
  NodeAssert.equal((await sendPreview()).status, 204);
  NodeAssert.deepEqual(delivered, { title: preview.title, body });
}
await v2("sync", { ...sync, sandbox: true, showThreadTitles: false }, owner);
NodeAssert.equal((await sendPreview()).status, 204);
NodeAssert.deepEqual(delivered, generic);
NodeAssert.equal(await post({ ...input, preview }), 204);
NodeAssert.deepEqual(delivered, { title: preview.title, body: "Approval required." });
NodeAssert.equal(await post(input), 204);
NodeAssert.deepEqual(delivered, generic);
NodeAssert.equal(await post({ ...input, preview: { ...preview, phase: "custom" } }), 400);
NodeAssert.equal(await post({ ...input, preview: { ...preview, title: "a".repeat(101) } }), 400);
globalThis.fetch = async () => Response.json({ reason: "InvalidProviderToken" }, { status: 403 });
const rejected = await send(dev.grants.environment);
NodeAssert.equal(rejected.status, 503);
NodeAssert.deepEqual(await rejected.json(), { reason: "InvalidProviderToken" });
db.close();
const page = site.fetch(new Request("https://talos-ai.app/invite/push/#" + code));
NodeAssert.equal(page.status, 200);
NodeAssert.ok(!(await page.text()).includes(code));
NodeAssert.equal(site.fetch(new Request("https://talos-ai.app/threads/x")).status, 404);
