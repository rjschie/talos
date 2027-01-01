const assert = require("node:assert/strict");

module.exports = function macDevLauncher(source) {
  function edit(before, after) {
    assert.ok(source.includes(before), "Missing Electron launcher anchor: " + before);
    source = source.replace(before, () => after);
  }

  edit(
    "const APP_BUNDLE_ID = isDevelopment",
    'const APP_BUNDLE_ID = isDevelopment && NodeOS.platform() === "darwin" ? "com.rjschie.talos.dev" : isDevelopment',
  );
  edit(
    "function resolveMacCodeSignArguments(appBundlePath) {",
    String.raw`function macDevSigner() {
  if (!isDevelopment || hostPlatform !== "darwin") return "-";
  const result = NodeChildProcess.spawnSync("/usr/bin/security", ["find-identity", "-v", "-p", "codesigning"], { encoding: "utf8" });
  const identity = result.stdout?.match(/\b([A-F0-9]{40})\s+"Apple Development:/i)?.[1];
  if (!identity) console.warn("No Apple Development certificate found. Talos Dev will use ad hoc signing. macOS notifications may be unavailable.");
  return identity ?? "-";
}

const macSigner = macDevSigner();

function resolveMacCodeSignArguments(appBundlePath) {`,
  );
  edit('"--sign", "-",', '"--sign", macSigner,');
  edit(
    "    launcherVersion: LAUNCHER_VERSION,",
    "    launcherVersion: LAUNCHER_VERSION,\n    macSigner,",
  );

  // Notification Center identifies the running executable. A shell script as CFBundleExecutable
  // leaves the Electron process with a different signing identity.
  edit('isDevelopment ? developmentPaths.launcherExecutableName : "Electron",', '"Electron",');
  edit(
    "export function makeDevelopmentEnvironmentScript(environment) {",
    "function developmentEnvironment(environment) {",
  );
  edit(
    "  return [\n    ...envEntries.map(",
    `  return envEntries;
}

export function makeDevelopmentEnvironmentScript(environment) {
  return [
    ...developmentEnvironment(environment).map(`,
  );
  edit(
    "    makeDevelopmentEnvironmentScript(process.env),\n  );",
    `    makeDevelopmentEnvironmentScript(process.env),
  );
  NodeFS.writeFileSync(
    NodePath.join(desktopDir, ".electron-runtime", "dev-environment.json"),
    JSON.stringify(Object.fromEntries(developmentEnvironment(process.env))),
    { mode: 0o600 },
  );`,
  );
  edit(
    "    // Electron.app's executable name keeps default-app mode active without making app.isPackaged true.",
    `    // Finder and protocol launches start Electron directly, bypassing the dev runner.
    const appDir = NodePath.join(targetAppBundlePath, "Contents", "Resources", "app");
    NodeFS.mkdirSync(appDir);
    NodeFS.writeFileSync(NodePath.join(appDir, "package.json"), JSON.stringify({ name: "talos-dev", main: "index.cjs" }));
    NodeFS.writeFileSync(NodePath.join(appDir, "index.cjs"), [
      'const path = require("node:path");',
      'const runtime = path.resolve(__dirname, "../../../..");',
      'const env = require(path.join(runtime, "dev-environment.json"));',
      'for (const [key, value] of Object.entries(env)) if (!process.env[key]) process.env[key] = value;',
      'require(path.resolve(runtime, "../dist-electron/main.cjs"));',
    ].join("\\n"));`,
  );
  return source;
};
