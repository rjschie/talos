import * as NodeAssert from "node:assert/strict";
import * as NodeCrypto from "node:crypto";
import { respond } from "./protocol.mjs";

const { privateKey, publicKey } = NodeCrypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const runtimeVersion = "a".repeat(40);
const id = NodeCrypto.randomUUID();
const request = (headers) =>
  new Request("https://example.org/ios", {
    headers: {
      "expo-platform": "ios",
      "expo-runtime-version": runtimeVersion,
      "expo-protocol-version": "1",
      ...headers,
    },
  });
function signed(message) {
  const body = JSON.stringify({ ...message, runtimeVersion });
  return {
    body,
    signature: NodeCrypto.sign("sha256", Buffer.from(body), privateKey).toString("base64"),
  };
}
const update = signed({ id });
const load = (value, headers) => respond(request(headers), publicKey, async () => value);
NodeAssert.equal((await load({ body: update.body })).status, 502);
NodeAssert.equal((await load({ ...update, body: update.body + " " })).status, 502);
NodeAssert.equal((await load(update, { "expo-platform": "android" })).status, 204);
NodeAssert.equal((await load(update, { "expo-runtime-version": "b".repeat(40) })).status, 204);
NodeAssert.equal((await load(update, { "expo-current-update-id": id })).status, 204);
const rollback = signed({ type: "rollBackToEmbedded", parameters: { commitTime: new Date() } });
for (const [part, value] of [
  ["manifest", update],
  ["directive", rollback],
]) {
  const response = await load(value);
  NodeAssert.equal(response.status, 200);
  const [header, data] = (await response.text()).split("\r\n\r\n");
  NodeAssert.ok(header.includes('name="' + part + '"'));
  NodeAssert.ok(header.includes('sig="' + value.signature + '"'));
  NodeAssert.equal(data.split("\r\n")[0], value.body);
}
