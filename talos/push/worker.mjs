export { PushInvites } from "./invites.mjs";
const encode = new TextEncoder();
const base64url = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
const json = (value) => base64url(encode.encode(JSON.stringify(value)));
const tokens = new Map();

async function providerToken(env, now, sandbox) {
  const keyId = sandbox ? env.APNS_SANDBOX_KEY_ID : env.APNS_KEY_ID;
  const privateKey = sandbox ? env.APNS_SANDBOX_PRIVATE_KEY : env.APNS_PRIVATE_KEY;
  if (!keyId || !privateKey) return null;
  const cached = tokens.get(sandbox);
  if (cached?.key === keyId && now >= cached.time && now - cached.time < 2700) return cached.token;
  const pem = privateKey.replace(/-----[^-]+-----|\s/g, "");
  const key = await crypto.subtle.importKey(
    "pkcs8",
    Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const input =
    json({ alg: "ES256", kid: keyId }) + "." + json({ iss: env.APNS_TEAM_ID, iat: now });
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    encode.encode(input),
  );
  const token = input + "." + base64url(signature);
  tokens.set(sandbox, { key: keyId, time: now, token });
  return token;
}

const reply = (status) => new Response(null, { status });
const id = /^[a-zA-Z0-9_:-]{1,128}$/;
const messages = new Map([
  ["waiting_for_approval", "Approval required."],
  ["waiting_for_input", "Waiting for your input."],
  ["completed", "Task completed."],
  ["failed", "Task failed."],
]);

function validPayload(input, size) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return false;
  const { preview } = input;
  if (preview === undefined) return Object.keys(input).length === size;
  return (
    Object.keys(input).length === size + 1 &&
    typeof preview?.title === "string" &&
    preview.title.trim() !== "" &&
    Array.from(preview.title).length <= 100 &&
    !/[\p{Cc}\u2028\u2029]/u.test(preview.title) &&
    messages.has(preview.phase) &&
    Object.keys(preview).length === 2
  );
}

const hex = /^[a-f0-9]{64}$/;

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    const legacy = path === "/v1/push";
    if (
      request.method !== "POST" ||
      (!legacy && !/^\/v2\/(create|list|revoke|sync|push)$/.test(path))
    )
      return reply(404);
    const auth = request.headers.get("authorization");
    if (
      legacy &&
      (!env.HOST_KEYS ||
        !JSON.parse(env.HOST_KEYS).some((k) => hex.test(k) && auth === "Bearer " + k))
    )
      return reply(401);
    const length = Number(request.headers.get("content-length"));
    if (!length || length > (path === "/v2/sync" ? 8192 : 1024)) return reply(413);
    if (!legacy) {
      if (!/^Bearer [a-f0-9]{64}$/.test(auth)) return reply(401);
      if (
        !(await env.LIMIT.limit({ key: request.headers.get("CF-Connecting-IP") || "unknown" }))
          .success
      )
        return reply(429);
      const directory = env.INVITES.getByName("friends");
      if (path !== "/v2/push") return directory.fetch(request);
      const input = await request
        .clone()
        .json()
        .catch(() => null);
      if (!validPayload(input, 4) || "device" in input) return reply(400);
      const result = await directory.fetch(request);
      if (!result.ok) return reply(result.status);
      const { device, sandbox, showTitles } = await result.json();
      if (!showTitles) delete input.preview;
      return deliver({ ...input, device }, env, sandbox);
    }
    return deliver(await request.json().catch(() => null), env);
  },
};

async function deliver(input, env, sandbox = false) {
  if (!validPayload(input, 5)) return reply(400);
  const { device, environmentId, threadId, event, expires } = input;
  const now = Math.floor(Date.now() / 1000);
  if (
    typeof device !== "string" ||
    !/^([a-f0-9]{2}){1,256}$/.test(device) ||
    typeof event !== "string" ||
    !hex.test(event) ||
    ![environmentId, threadId].every((x) => typeof x === "string" && id.test(x)) ||
    !Number.isSafeInteger(expires) ||
    expires <= now ||
    expires > now + 330
  )
    return reply(400);
  const alert = input.preview
    ? { title: input.preview.title, body: messages.get(input.preview.phase) }
    : { title: "Talos", body: "A thread has an update." };
  const jwt = await providerToken(env, now, sandbox).catch(() => null);
  if (!jwt)
    return sandbox ? Response.json({ reason: "SigningFailed" }, { status: 503 }) : reply(503);
  try {
    const origin = sandbox ? "https://api.sandbox.push.apple.com" : "https://api.push.apple.com";
    const response = await fetch(origin + "/3/device/" + device, {
      method: "POST",
      redirect: "manual",
      headers: {
        authorization: "bearer " + jwt,
        "apns-topic": sandbox ? "com.rjschie.talos.dev" : "com.rjschie.talos",
        "apns-push-type": "alert",
        "apns-priority": "10",
        "apns-expiration": String(expires),
        "apns-collapse-id": event,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        aps: { alert, sound: "default" },
        body: { environmentId, threadId },
      }),
    });
    if (response.status === 200) return reply(204);
    const reason = (await response.json().catch(() => null))?.reason;
    if (
      reason === "Unregistered" ||
      reason === "BadDeviceToken" ||
      reason === "DeviceTokenNotForTopic"
    )
      return reply(410);
    if (reason === "ExpiredProviderToken") tokens.delete(sandbox);
    const status = response.status === 403 ? 503 : 502;
    if (sandbox && typeof reason === "string" && /^[A-Za-z0-9]{1,64}$/.test(reason))
      return Response.json({ reason }, { status });
    return reply(status);
  } catch {
    return reply(500);
  }
}
