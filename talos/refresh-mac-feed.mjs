import * as NodeAssert from "node:assert/strict";
import * as NodeFS from "node:fs";
import * as NodeModule from "node:module";

// Stapling changes the signed DMG after electron-builder writes its update metadata.
// Use the same block map implementation and YAML codec as the pinned builder.
const desktop = NodeModule.createRequire(new URL("../apps/desktop/package.json", import.meta.url));
const builder = NodeModule.createRequire(desktop.resolve("electron-builder"));
const { buildBlockMap } = builder("app-builder-lib/out/targets/blockmap/blockmap");
const yaml = NodeModule.createRequire(builder.resolve("app-builder-lib"))("js-yaml");

const feedPath = "release/latest-mac.yml";
const feed = yaml.load(NodeFS.readFileSync(feedPath, "utf8"));
NodeAssert.equal(feed.version, process.env.VERSION);
const stem = `Talos-${feed.version}-arm64`;
NodeAssert.equal(feed.path, stem + ".zip");
const dmg = feed.files.find((file) => file.url === stem + ".dmg");
NodeAssert.ok(dmg, "Missing DMG in macOS update feed");
const file = "release/" + dmg.url;
Object.assign(dmg, await buildBlockMap(file, "gzip", file + ".blockmap"));
NodeFS.writeFileSync(feedPath, yaml.dump(feed, { lineWidth: -1 }));
