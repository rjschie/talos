import type { ServerAuthInternalError } from "../auth/EnvironmentAuth.ts";
import * as Clock from "effect/Clock";
import * as HttpClient from "effect/http/HttpClient";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
// oxlint-disable-next-line effecttsgo/node-builtin-import -- derive secret names and collapse IDs synchronously
import * as NodeCrypto from "node:crypto";
import { AuthOrchestrationReadScope, type AuthClientSession } from "@t3tools/contracts/auth";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type { ServerSecretStore } from "../auth/ServerSecretStore.ts";

type Store = ServerSecretStore["Service"];
const hash = (value: string) => NodeCrypto.createHash("sha256").update(value).digest("hex");
const deviceKey = (session: string) => "talos-device-" + hash(session);
const read = (store: Store, name: string) =>
  store
    .get(name)
    .pipe(
      Effect.map(
        Option.match({ onNone: () => null, onSome: (bytes) => new TextDecoder().decode(bytes) }),
      ),
    );

export const registerDevice = Effect.fn("talos.registerDevice")(function* (
  store: Store,
  session: string,
  token: string | null,
) {
  const name = deviceKey(session);
  if (token === null) {
    yield* store.remove(name);
    return { enabled: false };
  }
  if (!(yield* read(store, "talos-push"))) return { enabled: false };
  if ((yield* read(store, name)) !== token) yield* store.set(name, new TextEncoder().encode(token));
  return { enabled: true };
});

export function makePush(store: Store) {
  const seen = new Map<string, number>();
  return Effect.fn("talos.send")(function* (input: {
    environmentId: string;
    threadId: string;
    phase: string;
    identity: string;
    timestamp: number;
    sessions: Effect.Effect<ReadonlyArray<AuthClientSession>, ServerAuthInternalError>;
  }) {
    const now = yield* Clock.currentTimeMillis;
    const expires = Math.floor(input.timestamp / 1000) + 300;
    if (!Number.isFinite(expires) || expires <= now / 1000 || input.timestamp > now + 30000) return;
    const config = yield* read(store, "talos-push");
    if (!config) return;
    const [url, key] = config.trim().split("\n");
    if (!url?.startsWith("https://") || !key || !/^[a-f0-9]{64}$/.test(key))
      return yield* Effect.logWarning("Invalid Talos push configuration");
    for (const [id, until] of seen) if (until <= now) seen.delete(id);
    const { environmentId, threadId, phase, identity } = input;
    const event = hash([environmentId, threadId, phase, identity].join("\0"));
    for (const session of yield* input.sessions) {
      if (!session.proofKeyThumbprint || !session.scopes.includes(AuthOrchestrationReadScope))
        continue;
      const name = deviceKey(session.sessionId);
      const device = yield* read(store, name);
      if (!device) continue;
      const id = hash(device + event);
      if (seen.has(id)) continue;
      seen.set(id, expires * 1000);
      const status = yield* HttpClientRequest.post(url).pipe(
        HttpClientRequest.setHeader("authorization", "Bearer " + key),
        HttpClientRequest.bodyJson({ device, environmentId, threadId, event, expires }),
        Effect.flatMap(HttpClient.execute),
        Effect.map((response) => response.status),
        Effect.timeout("6 seconds"),
        Effect.provide(FetchHttpClient.layer),
        Effect.provideService(FetchHttpClient.RequestInit, { redirect: "error" }),
        Effect.orElseSucceed(() => 0),
      );
      if (status === 410 && (yield* read(store, name)) === device) yield* store.remove(name);
      if (status !== 204) yield* Effect.logWarning("Talos push failed", { status });
    }
  });
}
