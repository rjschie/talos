import * as NodeCrypto from "node:crypto";
import * as NodeBuffer from "node:buffer";

export async function respond(request, certificate, load) {
  const headers = {
    "expo-protocol-version": "1",
    "expo-sfv-version": "0",
    "cache-control": "no-store",
  };
  const empty = (status) => new Response(null, { status, headers });
  const get = (name) => request.headers.get("expo-" + name);
  if (new URL(request.url).pathname !== "/ios" || request.method !== "GET") return empty(404);
  if (get("protocol-version") !== "1") return empty(400);
  const runtime = get("runtime-version");
  if (get("platform") !== "ios" || !/^[a-f0-9]{40}$/.test(runtime)) return empty(204);
  const update = await load();
  if (!update) return empty(204);
  const { body, signature } = update;
  if (
    typeof body !== "string" ||
    !/^[A-Za-z0-9+/]{342}==$/.test(signature) ||
    !NodeCrypto.verify(
      "sha256",
      NodeBuffer.Buffer.from(body),
      certificate,
      NodeBuffer.Buffer.from(signature, "base64"),
    )
  )
    return empty(502);
  const message = JSON.parse(body);
  if (message.runtimeVersion !== runtime) return empty(204);
  const rollback = message.type === "rollBackToEmbedded";
  const current = get("current-update-id");
  if (current && current === (rollback ? get("embedded-update-id") : message.id)) return empty(204);

  const boundary = crypto.randomUUID();
  const part = rollback ? "directive" : "manifest";
  const data = [
    "--" + boundary,
    'Content-Disposition: form-data; name="' + part + '"',
    "Content-Type: application/json",
    'expo-signature: sig="' + signature + '", keyid="main", alg="rsa-v1_5-sha256"',
    "",
    body,
    "--" + boundary + "--",
    "",
  ].join("\r\n");
  return new Response(data, {
    headers: { ...headers, "content-type": "multipart/mixed; boundary=" + boundary },
  });
}
