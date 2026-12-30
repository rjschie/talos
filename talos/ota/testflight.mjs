import * as NodeAssert from "node:assert/strict";
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";

const cloud = process.env.TALOS_ASC_KEY_PATH;
const { issuer, id } = cloud
  ? { issuer: process.env.APPLE_API_ISSUER, id: process.env.APPLE_API_KEY_ID }
  : JSON.parse(
      NodeFS.readFileSync(
        NodeOS.homedir() + "/Library/Application Support/TalosBuilder/signing.json",
      ),
    );
const key = cloud
  ? NodeFS.readFileSync(cloud)
  : Buffer.from(
      NodeChildProcess.execFileSync(
        "security",
        ["find-generic-password", "-s", "talos-notary", "-a", id, "-w"],
        {
          encoding: "utf8",
        },
      ),
      "base64",
    );
const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const header = encode({ alg: "ES256", kid: id, typ: "JWT" });
const claims = encode({
  iss: issuer,
  exp: Math.floor(Date.now() / 1000) + 600,
  aud: "appstoreconnect-v1",
});
const message = header + "." + claims;
const signature = NodeCrypto.sign("sha256", Buffer.from(message), {
  key,
  dsaEncoding: "ieee-p1363",
});
async function apple(path, data) {
  const response = await fetch("https://api.appstoreconnect.apple.com/v1/" + path, {
    headers: {
      Authorization: "Bearer " + message + "." + signature.toString("base64url"),
      "content-type": "application/json",
    },
    method: data ? "POST" : "GET",
    body: data ? JSON.stringify({ data }) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error("App Store Connect " + response.status + " on " + path);
  if (response.status !== 204) return (await response.json()).data;
}

const [mode, number, version] = process.argv.slice(2);
if (mode === "profiles") {
  const directory = NodeOS.homedir() + "/Library/Developer/Xcode/UserData/Provisioning Profiles";
  NodeFS.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const mapping = {};
  for (const bundle of [
    "com.rjschie.talos",
    "com.rjschie.talos.sharing",
    "com.rjschie.talos.widgets",
  ]) {
    const name = "Talos Cloud " + bundle;
    const profiles = await apple("profiles?filter[name]=" + encodeURIComponent(name));
    const match = profiles.find(
      ({ attributes: a }) =>
        a.name === name && a.profileType === "IOS_APP_STORE" && a.profileState === "ACTIVE",
    );
    NodeAssert.ok(match, "Missing active profile " + name);
    const { attributes } = await apple("profiles/" + match.id);
    NodeAssert.match(attributes.uuid, /^[0-9a-f-]{36}$/i);
    NodeFS.writeFileSync(
      directory + "/" + attributes.uuid + ".mobileprovision",
      Buffer.from(attributes.profileContent, "base64"),
      { mode: 0o600 },
    );
    mapping[bundle] = attributes.uuid;
  }
  console.log(JSON.stringify(mapping));
  process.exit(0);
}

const [app] = await apple("apps?filter[bundleId]=com.rjschie.talos");
const groups = await apple("betaGroups?filter[app]=" + app.id);
const group = groups.find(({ attributes: a }) => a.isInternalGroup && a.name === "Talos Internal");
NodeAssert.ok(group, "Missing Talos Internal group");
const builds = await apple("builds?filter[app]=" + app.id + "&sort=-uploadedDate&limit=200");
if (mode === "highest") {
  console.log(Math.max(0, ...builds.map((b) => Number(b.attributes.version))));
} else {
  NodeAssert.ok(mode === "check" || mode === "distribute");
  const build = builds.find((b) => b.attributes.version === number);
  if (!build) {
    console.log("missing");
  } else if (build.attributes.processingState === "PROCESSING") {
    console.log("processing");
  } else {
    NodeAssert.equal(build.attributes.processingState, "VALID");
    NodeAssert.equal(build.attributes.expired, false);
    const train = await apple("builds/" + build.id + "/preReleaseVersion");
    NodeAssert.equal(train.attributes.version, version);
    NodeAssert.equal(train.attributes.platform, "IOS");
    const members = await apple("betaGroups/" + group.id + "/builds?limit=200");
    if (!members.some((b) => b.id === build.id)) {
      if (mode === "distribute") {
        await apple("betaGroups/" + group.id + "/relationships/builds", [
          { type: "builds", id: build.id },
        ]);
      }
      console.log("unassigned");
    } else {
      const detail = await apple("builds/" + build.id + "/buildBetaDetail");
      console.log(detail.attributes.internalBuildState);
    }
  }
}
