import * as NodeAssert from "node:assert/strict";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

const hash = (data) => NodeCrypto.createHash("sha256").update(data).digest("base64url");
const formats = {
  png: ["89504e470d0a1a0a", "image/png"],
  jpg: ["ffd8ff", "image/jpeg"],
  hbc: ["c61fbc03c103191f", "application/javascript"],
};

export function pack(input, output, version) {
  NodeAssert.match(version, /^\d+\.\d+\.\d+$/);
  const { bundle, assets } = JSON.parse(NodeFS.readFileSync(NodePath.join(input, "metadata.json")))
    .fileMetadata.ios;
  NodeAssert.match(bundle, /^_expo\/static\/js\/ios\/[\w-]+-[a-f0-9]{32}\.hbc$/);
  NodeFS.mkdirSync(output);
  function asset(path, ext) {
    const bytes = NodeFS.readFileSync(NodePath.join(input, path));
    const [magic, contentType] = formats[ext];
    NodeAssert.ok(bytes.subarray(0, magic.length / 2).toString("hex") === magic);
    const digest = hash(bytes);
    // expo-asset looks up images by Metro's file hash in Updates.localAssets.
    const key = ext === "hbc" ? digest : NodePath.basename(path);
    const fileExtension = "." + ext;
    NodeFS.writeFileSync(NodePath.join(output, key + fileExtension), bytes);
    return { key, hash: digest, fileExtension, contentType };
  }
  const payload = {
    launchAsset: asset(bundle, "hbc"),
    assets: assets.map(({ path, ext }) => {
      NodeAssert.match(path, /^assets\/[a-f0-9]{32}$/);
      NodeAssert.ok(["png", "jpg"].includes(ext));
      return asset(path, ext);
    }),
    extra: {
      expoClient: {
        name: "Talos",
        slug: "talos",
        scheme: "talos",
        version,
        ios: { bundleIdentifier: "com.rjschie.talos" },
        extra: { appVariant: "production", iosPersonalTeamBuild: false },
      },
    },
  };
  // Hermes records Expo's random temporary path. Compare Metro's content-addressed
  // bundle name, but still sign the SHA-256 of the exact bytecode clients download.
  const digest = hash(JSON.stringify({ ...payload, launchAsset: bundle }));
  const json = JSON.stringify({ ...payload, metadata: { digest } });
  NodeFS.writeFileSync(NodePath.join(output, "payload.json"), json);
  return digest;
}

export function envelope(runtimeVersion, key, payload, tag) {
  NodeAssert.match(runtimeVersion, /^[a-f0-9]{40}$/);
  const createdAt = new Date().toISOString();
  let message;
  if (payload) {
    NodeAssert.match(tag, /^ios-[0-9]+-[0-9]+$/);
    for (const asset of [payload.launchAsset, ...payload.assets]) {
      asset.url =
        "https://github.com/rjschie/talos-ota/releases/download/" +
        tag +
        "/" +
        asset.key +
        asset.fileExtension;
    }
    message = {
      id: NodeCrypto.randomUUID(),
      createdAt,
      runtimeVersion,
      ...payload,
    };
  } else {
    message = { type: "rollBackToEmbedded", runtimeVersion, parameters: { commitTime: createdAt } };
  }
  const body = JSON.stringify(message);
  const signature = NodeCrypto.sign("sha256", Buffer.from(body), key);
  NodeAssert.ok(
    NodeCrypto.verify(
      "sha256",
      Buffer.from(body),
      NodeFS.readFileSync(new URL("./certificate.pem", import.meta.url)),
      signature,
    ),
  );
  return { body, signature: signature.toString("base64") };
}
