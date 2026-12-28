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
