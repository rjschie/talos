// Before the next large addition, split CLI installation, packaging and branding into separate modules.
const notifications = require("./notifications/overlay.cjs");
const links = require("./links/overlay.cjs");
const wrapped = require("./wrapped.cjs");
const privacy = require("./privacy.cjs");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const [upstreamTag] = fs.readFileSync(path.join(__dirname, "upstream"), "utf8").split(" ");
assert.match(upstreamTag, /^v\d+\.\d+\.\d+$/);
const devBuild = fs.existsSync(path.join(__dirname, "../.talos-dev"));
const upstreamLabel = "T3 Code " + upstreamTag;

const product = {
  name: "Talos",
  id: "com.rjschie.talos",
  command: "talos",
  home: ".talos",
  port: 4773,
  repository: "rjschie/talos",
};
const roots = [
  ".agents/skills/test-t3-mobile/scripts/pair-client.sh",
  "apps/desktop",
  "apps/web",
  "apps/mobile",
  "apps/mobile-nitro",
  "apps/server",
  "packages",
  "scripts",
  "assets",
  "oxlint-plugin-t3code",
];
const sources =
  /\.(?:[cm]?[jt]sx?|json|html|webmanifest|swift|kt|xml|plist|pbxproj|nsh|sh|ps1|entitlements|kts)$/;
function mobileSeed(theme) {
  const source =
    process.env.TALOS_SETTINGS_SOURCE ??
    path.join(
      process.env.TALOS_HOME ?? path.join(require("node:os").homedir(), ".talos"),
      "userdata",
    );
  return JSON.stringify({ ...theme, ...require("./preferences.cjs").mobileDevSettings(source) });
}

function mobileConfig(source, version) {
  return source
    .replace("  plugins: [", '  plugins: [\n    ["expo-dev-client", { toolsButton: false }],')
    .replace(
      /repoEnv.T3CODE_MOBILE_VERSION \?\? "[\d.]+"/,
      `repoEnv.T3CODE_MOBILE_VERSION ?? "${version}"`,
    )
    .replace(/    relyingParty: "clerk.t3.codes",\n/g, "")
    .replace(/(?:\/\/ Copied thread links.*\n)?const HOSTED_APP_HOST = "app.t3.codes";\n/, "")
    .replace(
      /  updates: \{\n[^]*?\n  \},/,
      `  updates: APP_VARIANT === "production" && repoEnv.TALOS_IOS_OTA === "1" ? {
    enabled: true,
    url: "https://talos-ota.rjschie.workers.dev/ios",
    codeSigningCertificate: "../../talos/ota/certificate.pem",
    codeSigningMetadata: { keyid: "main", alg: "rsa-v1_5-sha256" },
    checkAutomatically: "ON_LOAD",
    fallbackToCacheTimeout: 0,
  } : { enabled: false },`,
    )
    .replace(/    (?:associatedDomains|intentFilters): \[\n[^]*?\n    \],\n/g, "")
    .replace(
      /    (?:\/\/ Avoid Personal Team fallback:.*\n    )?appleTeamId: "ARK85ZXQ4Z",/,
      "    ...(repoEnv.TALOS_APPLE_TEAM_ID ? { appleTeamId: repoEnv.TALOS_APPLE_TEAM_ID } : {}),",
    )
    .replace(
      /      projectId: "d763fcb8-d37c-41ea-a773-b54a0ab4a454",\n|  owner: "pingdotgg",\n/g,
      "",
    )
    .replace(
      /"\.\/assets\/splash\/welcome-(light|dark)\.png"/g,
      '`./assets/splash/welcome${APP_VARIANT === "production" ? "" : "-" + APP_VARIANT}-$1.png`',
    )
    .replace('slug: "t3-code"', 'slug: "talos"')
    .replace(
      /  androidAdaptiveForeground,\n  androidAdaptiveBackgroundColor: "[^"]+",\n  androidAdaptiveBackgroundImage: "\.\/assets\/android-icon-background-(dev|nightly)\.png",/g,
      '  androidAdaptiveForeground: "./assets/android-icon-foreground-$1.png",\n  androidAdaptiveBackgroundColor: "#00001f",\n  androidAdaptiveBackgroundImage: undefined,',
    )
    .replace(
      'androidAdaptiveBackgroundColor: "#000000"',
      'androidAdaptiveBackgroundColor: "#00001f"',
    );
}

function transform(file, source, version = upstreamTag.slice(1), hasWrapped = true) {
  if (!/^0\.1\.1[2-7]$/.test(version)) source = require("./scroll-to-prompt.cjs")(file, source);
  // Stable releases through v0.1.17 predate the shared composer search and issue scopes.
  if (!/^0\.1\.1[2-6]$/.test(version)) source = require("./composer-issues.cjs")(file, source);
  if (file === "apps/web/src/index.css") {
    // Dev snapshots lose their Git boundary on exit. Never auto-scan the Vite root.
    assert.match(source, /^@import "tailwindcss";$/m);
    return source.replace(
      '@import "tailwindcss";',
      `@import "tailwindcss" source(none);
@source "./";
@source "../*.html";`,
    );
  }
  const { name, id, home, port, command, repository } = product;
  // Keep protocol identifiers, workspace imports and the bundled t3 executable.
  let text = links
    .threadLinks(file, hasWrapped ? wrapped(file, source) : source)
    .replaceAll("T3 Code", name)
    .replaceAll("t3code_home", "talos_home")
    .replaceAll("T3CODE://", "TALOS://")
    .replace(/\bT3 home\b/g, name + " home")
    .replace(/\bT3CODE_(HOME|PORT|CLI_PATH|NPM_LAUNCHER_PATH|RELEASE_BASE_URL)\b/g, "TALOS_$1")
    .replaceAll("com.t3tools.t3code", id)
    .replaceAll("com.t3tools.T3Code", id)
    .replace(
      /\bt3code(?=:(?=\/|["'])|-dev\b|-preview\b|-v2\b|\.service\b|\.adm[xl]|\.mobileconfig|\(\?:-|\(-dev)/g,
      command,
    )

    .replace(/\b3773\b/g, String(port))
    .replace(/(?<=\/|readlink |["'])\.t3(?=\/|["'`} )])/g, home)
    .replaceAll("https://t3.codes/download", "https://github.com/" + repository + "/releases")
    .replaceAll(
      "https://t3.codes/install.",
      "https://github.com/" + repository + "/releases/latest/download/install.",
    )
    .replaceAll("pingdotgg/t3code", repository)
    .replaceAll("pingdotgg%2Ft3code", encodeURIComponent(repository))
    .replaceAll("Run t3 to ", "Run talos to ")
    .replaceAll("Keep using npx t3.", "Use the executable directly.")
    .replace(/(\\?`)t3(\\?`)/g, "$1talos$2")
    .replace(
      /\bt3 (?=service\b|up\b|install\b|uninstall\b|update\b|serve\b|pair\b|doctor\b|--|\$\{(?:input\.subcommand|subcommand)\})/g,
      command + " ",
    )
    .replaceAll("command -v t3 ", "command -v " + command + " ")
    .replaceAll('resolveCommandPath("t3")', 'resolveCommandPath("talos")');
  if (
    /Desktop|snapShot|bootService|app.config|Protocol|[Ll]ink|[Ss]cheme|[Aa]uth|[Pp]air|mobile-native-client|build-desktop-artifact|electron-launcher|mobile-e2e/.test(
      file,
    )
  ) {
    text = text.replace(/(["'])t3code\1/g, "$1talos$1");
  }
  if (/managedPolicy|policyTemplates|\/cli\/policy|bootService/.test(file)) {
    text = text
      .replaceAll("T3Tools", "RJSchie")
      .replaceAll("T3Code", name)
      .replaceAll("/etc/t3code", "/etc/talos");
  }
  // Public launchers live on PATH. Archive entries and npm package manifests keep their upstream names.
  if (
    /DesktopCli|wslCliCommand|\/cli\/(install|uninstall|update|invocation)\b|pinnedRuntime|\/install\.(sh|ps1|test)/.test(
      file,
    )
  ) {
    text = text
      .replace(
        /(?<=bin_dir\}\/|bin\/|binDir\\|binDir\/|%s|pwd\)\/|alias\/|shadow-dir\/|shadow-file\/)t3\b(?!\.mjs)/g,
        command,
      )
      .replace(/\bt3 (?=command|launcher|at |is already)/g, command + " ")
      .replaceAll("t3.cmd", "talos.cmd")
      .replaceAll("t3\\.cmd", "talos\\.cmd")
      .replace(
        /(?<=\b(?:bin|binDir|dir|globalBin|dirBin|nonExecBin|customBinDir|scriptDir|otherBin|installBin|linked|launcherAlias|otherWinBin|candidateDir|directBinDir|sameDir|path|aliasDir|home, ".local bin"), ")t3(?=")/g,
        command,
      )
      .replaceAll('resolve("t3")', 'resolve("talos")')
      .replaceAll('directory || ".", "t3"', 'directory || ".", "talos"')
      .replaceAll(
        '        "t3",\n      ),\n      ...recorded',
        '        "talos",\n      ),\n      ...recorded',
      )
      .replaceAll('"talos.cmd" : "t3"', '"talos.cmd" : "talos"')
      .replaceAll('["talos.cmd", "t3.exe"] : ["t3"]', '["talos.cmd", "talos.exe"] : ["talos"]')
      .replaceAll('["t3", "update"]', '["talos", "update"]');
    if (/DesktopCli|wslCliCommand/.test(file))
      text = text
        .replace(/(?<=entry\/|entry%\/\}\/|\$dir\/|aliasDir\}\/)t3\b/g, command)
        .replace(/(?<=directory, |"bin", |: \[)"t3"/g, '"talos"');
    if (file.includes("install.test"))
      text = text
        .replaceAll("))}/t3\\n", "))}/talos\\n")
        .replaceAll('Bin, "t3.exe"', 'Bin, "talos.EXE"')
        .replaceAll('Dir, "t3.exe"', 'Dir, "talos.EXE"');
    if (file.endsWith("/invocation.ts"))
      text = text.replaceAll('path.join(prefix, "bin/talos")', 'path.join(prefix, "bin/t3")');
    if (file.includes("invocation.test"))
      text = text.replaceAll(
        'const globalBin = path.join(prefix, "bin/talos")',
        'const globalBin = path.join(prefix, "bin/t3")',
      );
  }
  text = text
    .replaceAll("t3code-${domain}-", "talos-${domain}-")
    .replaceAll("t3code-PC-", "talos-PC-")
    .replaceAll("host t3 ", "host talos ");
  // Only the published filename changes. Windows extracts the original t3- directory.
  if (file === "packages/shared/src/cliRelease.ts")
    text = text.replace(
      "return `t3-${version}-",
      'const prefix = version === "0.2.0" ? "t3" : "talos";\n  return `${prefix}-${version}-',
    );
  if (file === "packages/ssh/src/tunnel.ts")
    text = text.replace(
      'T3_ARCHIVE="t3-',
      'T3_PREFIX=talos\n  if [ "$T3_ARCHIVE_VERSION" = "0.2.0" ]; then T3_PREFIX=t3; fi\n  T3_ARCHIVE="$T3_PREFIX-',
    );
  if (file === "scripts/install.sh")
    text = text.replace(
      'stem="t3-',
      'prefix=talos\nif [ "$version" = "0.2.0" ]; then prefix=t3; fi\nstem="${prefix}-',
    );
  if (file === "scripts/install.ps1")
    text = text.replace(
      '$archive = "$stem.zip"',
      '$archive = if ($version -eq "0.2.0") { "$stem.zip" } else { "talos-$version-win32-$arch.zip" }',
    );
  if (
    [
      "apps/server/src/cloud/pinnedRuntime.test.ts",
      "apps/server/src/cloud/selfUpdate.test.ts",
      "scripts/install.test.ts",
    ].includes(file)
  )
    text = text
      .replaceAll("t3-${version}-linux-", "talos-${version}-linux-")
      .replaceAll("t3-1.1.0-linux-", "talos-1.1.0-linux-");
  if (file === "apps/server/src/cloud/selfUpdate.test.ts") {
    // Pruning compares the running binary with the installed path. The archive still contains t3.
    text = text.replace(
      /(directory|input.servicePlistStarts|packageJson.version), "t3"\)/g,
      '$1, "talos")',
    );
  }
  if (file === "scripts/install.sh" || file === "scripts/install.ps1") {
    text = text
      .replaceAll("t3 $", "Talos $")
      .replace(
        /; releases before the self-contained CLI[^"\n]*/g,
        ". Check https://github.com/rjschie/talos/releases for available builds.",
      )
      .replaceAll("A t3 earlier", "A talos earlier")
      .replaceAll("another t3.", "another talos.")
      .replaceAll("so t3 works", "so talos works")
      .replace("dir//t3", "dir//talos");
  }
  if (file === "scripts/install.sh")
    text = text
      .replace("\\nt3 install:", "\\ntalos install:")
      .replace(
        "; use the desktop app or npm",
        ". See https://github.com/rjschie/talos/releases for supported platforms.",
      )
      .replace(/there is no t3 CLI for Intel Macs[^"\n]*/, "Talos requires Apple silicon on macOS.")
      .replace(/^(  printf .*█.*\n)+/m, "  printf '  Talos CLI installer\\n' >&2\n");
  if (file.endsWith("install.ps1"))
    text = text
      .replace("~\\.t3)", "~\\.talos)")
      .replace("where t3.exe is linked", "where talos.cmd is created")
      .replace(
        /  # Block characters[^]*?\n\}(?=\nStep "Finding your release)/,
        '  [Console]::Error.WriteLine("  ${bold}Talos CLI installer$reset")\n}',
      )
      .replaceAll("Get-Command t3 ", "Get-Command talos ")
      .replaceAll("${bold}t3$", "${bold}talos$");
  if (/binCli\.|\/bin\.ts$/.test(file)) text = text.replaceAll('"t3"', '"talos"');
  if (/cliVersion|packages\/ssh\/|binCli/.test(file))
    text = text
      .replaceAll("t3 v", "talos v")
      .replaceAll("1mt3\\x1b", "1mtalos\\x1b")
      .replaceAll('join(bin, "t3")', 'join(bin, "talos")');
  if (file.includes("invocation.test"))
    text = text.replaceAll('"PATH=$PATH" t3 browser', '"PATH=$PATH" talos browser');
  // Archives and older launchers still need t3 or t3.exe. Give the same binary its
  // Talos name before validation, including on upgrades from a cached install.
  if (file === "apps/server/src/cloud/pinnedRuntime.ts")
    text = text
      .replace(
        'platform === "win32" ? "t3.exe" : "t3"',
        'platform === "win32" ? "talos.exe" : "talos"',
      )
      .replace("/^t3(?:\\.exe)?$/i", "/^(?:t3|talos)(?:\\.exe)?$/i")
      .replace(
        "const installFromArchive =",
        `const archiveEntry = (input: PinnedRuntimeInstallInput, dir: string) =>
  input.path.join(dir, input.platform === "win32" ? "t3.exe" : "t3");

const linkTalosRuntime = (input: PinnedRuntimeInstallInput, dir: string) =>
  input.fs.link(archiveEntry(input, dir), input.path.join(dir, input.platform === "win32" ? "talos.exe" : "talos")).pipe(
    Effect.mapError((cause) => new PinnedRuntimeInstallError({ step: "linking the Talos runtime", cause })),
  );

const installFromArchive =`,
      )
      .replace(
        "yield* installFromArchive(input, stagingDir, archive);",
        "$&\n    yield* linkTalosRuntime(input, stagingDir);",
      )
      .replace(
        /const alreadyPinned =\s+entryExists && Option.isSome\(sentinel\) && sentinel.value.trim\(\) === input.version;/,
        `const complete = Option.isSome(sentinel) && sentinel.value.trim() === input.version;
  const legacy = complete && !entryExists &&
    (yield* fs.exists(archiveEntry(input, paths.versionDir)).pipe(
      Effect.mapError((cause) => new PinnedRuntimeInstallError({ step: "checking the legacy runtime", cause })),
    ));
  if (legacy) yield* linkTalosRuntime(input, paths.versionDir);
  const alreadyPinned = complete && (entryExists || legacy);`,
      );
  if (file === "apps/server/src/cloud/bootService.ts")
    text = text
      .replace("  serviceTaskName,", "  serviceTaskDomain,\n  serviceTaskName,")
      .replaceAll('yield* windowsVariable("USERDOMAIN")', "taskDomain")
      .replace(
        "const windowsSession: WindowsSession",
        'const taskDomain = serviceTaskDomain(yield* windowsVariable("USERDOMAIN"));\n  const windowsSession: WindowsSession',
      );
  if (file === "apps/server/src/serviceLauncher.ts")
    text = text
      .replace(
        /serviceTaskName\(((?:process\.)?env\.USERDOMAIN \?\? "")/g,
        "serviceTaskName(serviceTaskDomain($1)",
      )
      .replace(
        "/** Task Scheduler names",
        `// Windows OpenSSH can report WORKGROUP instead of the local account's machine.
export function serviceTaskDomain(domain: string) {
  if (domain.toUpperCase() !== "WORKGROUP") return domain;
  const result = NodeChildProcess.spawnSync(windowsSystem32Path(process.env, "whoami.exe"), [], {
    windowsHide: true,
    encoding: "utf8",
    timeout: 3000,
  });
  const owner = result.status === 0 && result.stdout.trim().split("\\\\", 2);
  return owner && owner.length === 2 && owner[0] ? owner[0].toUpperCase() : domain;
}

/** Task Scheduler names`,
      )
      .replace('join(localAppData, "t3code", unitName)', 'join(localAppData, "talos", unitName)')
      .replace(
        'process.platform === "win32" ? "t3.exe" : "t3"',
        `process.platform === "win32" ? "talos.exe" : "talos";
  const preferred = NodePath.join(versionDir, executableName);
  const legacy = NodePath.join(versionDir, executableName.replace("talos", "t3"))`,
      )
      .replace(
        "entryPath: NodePath.join(versionDir, executableName)",
        "entryPath: NodeFS.existsSync(preferred) ? preferred : legacy",
      )
      .replaceAll(String.raw`[\\/]t3`, String.raw`[\\/](?:talos|t3)`)
      .replaceAll(
        'const [, prefix = "", current = "", suffix = ""] = match;',
        'const [, prefix = "", current = "", oldSuffix = ""] = match;\n  const suffix = oldSuffix.replace("t3", "talos");',
      )
      .replace(
        "SERVICE_UNIT_LAUNCHER_COPY.test(contents) ? contents",
        'SERVICE_UNIT_LAUNCHER_COPY.test(contents) ? contents.replace(SERVICE_UNIT_LAUNCHER_COPY, (path) => path.replace("t3", "talos"))',
      )
      .replaceAll("NodePath.basename(entryPath)", '"talos"')
      .replace(
        "compareExactServiceVersions(current, version) >= 0) return;",
        '(compareExactServiceVersions(current, version) > 0 || (current === version && NodeFS.existsSync(NodePath.join(launcherDir, "talos"))))) return;',
      );
  if (file.endsWith("/servicePreflight.ts"))
    text = text
      .replace("t3(?:\\.exe)?", "(?:t3|talos)(?:\\.exe)?")
      .replaceAll("\\/t3$/", "\\/(?:t3|talos)$/")
      .replace(
        '!program.endsWith("/runtime/launcher/t3")',
        String.raw`!/\/runtime\/launcher\/(?:t3|talos)$/.test(program)`,
      )
      .replace("/^t3 v/", "/^(?:t3|talos) v/i");
  if (file.endsWith("/cli/invocation.ts"))
    text = text
      .replace("\\/t3$/", "\\/(?:t3|talos)$/")
      .replace('resolveCommandPath("t3")', 'resolveCommandPath("talos")');
  if (file.includes("serviceLauncherClient"))
    text = text
      .replaceAll("t3.cmd", "talos.cmd")
      .replaceAll("t3.exe", "talos.exe")
      .replaceAll('"t3"', '"talos"')
      .replaceAll('/t3"', '/talos"');
  if (file === "scripts/install.sh")
    text = text
      .replace(
        '  "${staging}/t3" --version',
        '  ln "${staging}/t3" "${staging}/talos"\n  "${staging}/talos" --version',
      )
      .replace(
        'step "Setting up the',
        '[ -x "${target_dir}/talos" ] || ln "${target_dir}/t3" "${target_dir}/talos"\n\nstep "Setting up the',
      )
      .replace("*/t3) return", "*/t3|*/talos) return")
      .replace('launcher_script "${target_dir}/t3"', 'launcher_script "${target_dir}/talos"')
      .replace("run ${target_dir}/t3 directly", "run ${target_dir}/talos directly");
  if (file === "packages/ssh/src/tunnel.ts")
    text = text
      .replace(
        'if ! "$T3_STAGING/t3"',
        'ln "$T3_STAGING/t3" "$T3_STAGING/talos"\n  if ! "$T3_STAGING/talos"',
      )
      .replace(
        'if t3_runtime_ready; then exec "$T3_RUNTIME_DIR/t3"',
        'if t3_runtime_ready && [ -x "$T3_RUNTIME_DIR/talos" ]; then exec "$T3_RUNTIME_DIR/talos"',
      )
      .replace(
        'mv "$T3_STAGING" "$T3_RUNTIME_DIR"\nfi',
        'mv "$T3_STAGING" "$T3_RUNTIME_DIR"\nelif [ ! -x "$T3_RUNTIME_DIR/talos" ]; then\n  ln "$T3_RUNTIME_DIR/t3" "$T3_RUNTIME_DIR/talos"\nfi',
      )
      .replace('exec "$T3_RUNTIME_DIR/t3"', 'exec "$T3_RUNTIME_DIR/talos"');
  if (file.endsWith("/cli/update.test.ts"))
    text = text.replaceAll('HostProcess.InvokedAs, "t3"', 'HostProcess.InvokedAs, "talos"');
  if (file.endsWith("/bootService.test.ts"))
    text = text.replace('"versions", "1.2.4", "t3"', '"versions", "1.2.4", "talos"');
  if (file.endsWith("/pinnedRuntime.test.ts"))
    text = text.replace('paths.versionDir, "t3"', 'paths.versionDir, "talos"');
  if (/\/(serviceLauncher|bootService|install)\.test\.ts$/.test(file))
    text = text
      .replace(/(versions\/[^/"\s]+|runtime\/launcher)\/t3\b(?!\.exe)/g, "$1/talos")
      .replaceAll('launcherDir, "t3"', 'launcherDir, "talos"')
      .replaceAll('versionDir, "t3"', 'versionDir, "talos"');
  if (file === "scripts/install.ps1")
    text = text
      .replace(
        '    & (Join-Path $staging "t3.exe")',
        '    New-Item -ItemType HardLink -Path (Join-Path $staging "talos.exe") -Target (Join-Path $staging "t3.exe") | Out-Null\n    & (Join-Path $staging "talos.exe")',
      )
      .replace(
        'Step "Setting up the',
        `if (-not (Test-Path -LiteralPath (Join-Path $targetDir "talos.exe"))) {
  New-Item -ItemType HardLink -Path (Join-Path $targetDir "talos.exe") -Target (Join-Path $targetDir "t3.exe") | Out-Null
}

Step "Setting up the`,
      )
      .replace("t3\\.exe$", "(?:t3|talos)\\.exe$")
      .replaceAll("$targetDir 't3.exe'", "$targetDir 'talos.exe'");
  if (file === "scripts/install.test.ts")
    text = text.replace('upgrade.target, "t3.exe"', 'upgrade.target, "talos.exe"');
  if (file.includes("bootService"))
    text = text
      .replaceAll("t3code-PC-", "talos-PC-")
      .replaceAll("t3code-task.xml", "talos-task.xml");
  // Keep the Beta IPC label so existing installs still recognize the stable channel.
  if (file === "apps/desktop/resources/installer.nsh") {
    text = text
      .replace("'Talos (Beta)'", "'Talos', 'Talos (Beta)'")
      .replace(
        '${OrIf} $1 == "Talos (Beta)"',
        '${OrIf} $1 == "Talos"\n      ${OrIf} $1 == "Talos (Beta)"',
      );
  } else if (file.startsWith("apps/desktop/")) {
    text = text
      .replaceAll("Talos (Beta)", name)
      .replace(
        "displayName: `${APP_BASE_NAME} (${stageLabel})`",
        'displayName: stageLabel === "Beta" ? APP_BASE_NAME : `${APP_BASE_NAME} (${stageLabel})`',
      )
      .replace(
        "`${environment.branding.baseName} ${environment.branding.stageLabel}`",
        'environment.displayName.replace(/[()]/g, "")',
      )
      .replace(
        "`${baseName} (${incoming.value.stageLabel})`",
        'incoming.value.stageLabel === "Beta" ? baseName : `${baseName} (${incoming.value.stageLabel})`',
      )
      .replace("`Talos ${stage}`", 'stage === "Beta" ? "Talos" : `Talos ${stage}`')
      .replace("`Talos (${stage})`", 'stage === "Beta" ? "Talos" : `Talos (${stage})`');
  }
  if (/Desktop(?:LinuxUrlHandler|PreReadyPlatform)\.test\.ts$/.test(file))
    text = text
      .replaceAll("x-scheme-handler/t3code", "x-scheme-handler/talos")
      .replaceAll("/opt/Talos/t3code", "/opt/Talos With Spaces/talos-desktop")
      .replaceAll('"/opt/T3"', '"/opt/Talos"')
      .replaceAll("com.rjschie.talos/t3code %U", "com.rjschie.talos/talos %U");
  if (file === "apps/web/src/branding.logic.ts")
    text = text.replace(
      'input.stageLabel.trim().toLowerCase() === "latest"',
      '["latest", "beta"].includes(input.stageLabel.trim().toLowerCase())',
    );
  if (file.includes("DesktopUpdates")) text = text.replaceAll('"pingdotgg"', '"rjschie"');
  if (file.includes("/resources/linux/"))
    text = text
      .replaceAll("t3code", "talos-desktop")
      .replaceAll("com.t3tools", "com.rjschie")
      .replaceAll("T3 Tools Inc.", "Talos contributors")
      .replaceAll("https://t3.codes", "https://github.com/" + repository);
  if (file.startsWith("apps/desktop/"))
    text = text
      .replaceAll("snap-shot@t3.codes", "snap-shot@talos.rjschie.github.io")
      .replaceAll("T3SnapShot", "TalosSnapShot")
      .replaceAll("com.rjschie.talos.Development", "com.rjschie.talos.dev");
  if (file.startsWith("apps/mobile-nitro/")) {
    text = text.replace(
      /applicationId = "com.t3tools.nitrotrial"/g,
      'applicationId = "com.rjschie.talos.nitro"',
    );
    if (/\.(pbxproj|entitlements|plist)$/.test(file))
      text = text
        .replaceAll("com.t3tools.nitrotrial", "com.rjschie.talos.nitro")
        .replace(
          /\s*<key>com.apple.developer.associated-domains<\/key>\s*<array>[^]*?<\/array>/g,
          "",
        );
  }
  text = text
    .replaceAll("https://t3.codes/mobile", "https://github.com/" + repository + "/releases")
    .replaceAll("npx t3 triage", "talos triage")
    .replace(/\bT3 (?=server\b|threads?\b|projects?\b|environments?\b)/g, name + " ")
    .replace(/\b(Open|in) T3\b(?! Connect| Chat)/g, "$1 Talos")
    .replaceAll('app: "T3"', 'app: "Talos"')
    .replace(/\bt3 (?=command\b|triage\b|auth\b|status\b)/g, command + " ");
  if (file.endsWith("/InstallT3Commands.tsx"))
    text = text
      .replace(
        /      <p [^>]+>macOS, Linux<\/p>[^]*?      <p ([^>]+)>\n        <T>Then/,
        '      <a className="text-xs underline" href="https://github.com/' +
          repository +
          '/releases">Talos</a>\n      <p $1>\n        <T>Then',
      )
      .replace(/      <p [^>]+>\n        <T>\n          Skip the install[^]*?<\/p>\n/, "");
  if (file.startsWith("scripts/")) text = text.replaceAll("T3CodeDev", name + "Dev");
  if (file === "scripts/build-desktop-artifact.ts")
    text = text.replace('"scripts/sign-macos.ts"', '"talos/sign-macos.mjs"');
  if (file === "apps/mobile/app.config.ts") text = mobileConfig(text, version);
  if (file === "apps/mobile-nitro/ios/ReactNitro.xcodeproj/project.pbxproj")
    text = text.replace(/MARKETING_VERSION = [\d.]+;/g, `MARKETING_VERSION = ${version};`);
  if (file === "apps/mobile-nitro/android/app/build.gradle.kts")
    text = text.replace(/(nitroVersionName"\).orNull \?: )"[\d.]+"/, `$1"${version}"`);
  if (devBuild && file === "packages/contracts/src/settings.ts")
    text = text.replace(
      /(persistComposerContextStrip: Schema.Boolean.pipe\(\s*Schema.withDecodingDefault\(Effect.succeed\()false/,
      "$1true",
    );
  if (devBuild && file === "apps/desktop/src/preload.ts") {
    const bridge = 'contextBridge.exposeInMainWorld("desktopBridge", {';
    assert.ok(text.includes(bridge), file);
    text = text.replace(
      bridge,
      `if (process.env.TALOS_DEV_TITLE) {
  contextBridge.exposeInMainWorld("talosDevTitle", process.env.TALOS_DEV_TITLE);
}

${bridge}`,
    );
  }
  if (devBuild && file === "apps/web/src/branding.ts") {
    text += `
export const devBranch = import.meta.env.VITE_TALOS_DEV_BRANCH;
export const devTitle = (globalThis as { talosDevTitle?: string }).talosDevTitle;
export const devLabel = devTitle || devBranch?.split("/").pop()?.replace(/[-_]+/g, " ");
`;
  }
  if (devBuild && file === "apps/web/src/components/Sidebar.tsx") {
    const header = "      <SidebarChromeHeader isElectron={isElectron} />";
    assert.ok(text.includes(header), file);
    text =
      'import { devBranch, devLabel, devTitle } from "../branding";\n' +
      text.replace(
        header,
        String.raw`${header}
      {devBranch && (
        <div className="mx-3 mb-1 flex shrink-0 items-center gap-2 text-xs"
          title={[devTitle, devBranch].filter(Boolean).join("\n")}>
          <span className="rounded bg-primary/10 px-1.5 py-0.5 font-medium text-primary">Dev</span>
          <span className="truncate text-muted-foreground" dir="auto">{devLabel}</span>
        </div>
      )}`,
      );
  }
  if (devBuild && file === "apps/web/src/components/DevReplayHost.tsx") {
    const primary = "const environmentId = usePrimaryEnvironmentId();";
    assert.ok(text.includes(primary), file);
    text =
      'import { useDevStudio } from "./useDevStudio";\n' +
      text.replace(primary, primary + "\n  useDevStudio(environmentId);");
  }
  if (devBuild && file === "apps/server/src/cli/config.ts") {
    const start = "  const privateNetworkOnly =\n    Option.isNone(explicitHost) &&";
    const end = "  const host = Option.getOrElse(explicitHost, () =>";
    assert.ok(text.includes(start) && text.includes(end), file);
    // The physical phone launcher holds this checkout's lock for Metro's lifetime.
    text = text
      .replace(
        start,
        `  const phoneSession = devUrl !== undefined &&
    path.basename(baseDir) === "profile" && path.basename(path.dirname(baseDir)) === "dev" &&
    path.basename(path.resolve(baseDir, "../..")) === ".talos" &&
    (yield* fs.readFileString(path.resolve(baseDir, "../../ios/run.lock")).pipe(
      Effect.map((value) => {
        if (!/^[1-9][0-9]*$/.test(value.trim())) return false;
        try { process.kill(Number(value), 0); return true; } catch { return false; }
      }),
      Effect.orElseSucceed(() => false),
    ));
  const privateNetworkOnly = phoneSession ||
    Option.isNone(explicitHost) &&`,
      )
      .replace(
        end,
        '  const host = phoneSession ? "0.0.0.0" : Option.getOrElse(explicitHost, () =>',
      );
  }
  if (devBuild && file === "apps/mobile/src/App.tsx") {
    const launch = "function ConnectLaunch() {";
    const pending = "const pending = !isSignedIn &&";
    assert.ok(text.includes(launch) && text.includes(pending), file);
    text =
      `import { File as DevFile, Paths as DevPaths } from "expo-file-system";
import { EnvironmentId as DevEnvironmentId } from "@t3tools/contracts/baseSchemas";
import { pairEnvironment as pairDevEnvironment } from "./state/use-remote-environment-registry";
` +
      text
        .replace(
          launch,
          `// Installed only into this dev client's sandbox, never served by Metro.
function readDevPairing() {
  if (!__DEV__ || Platform.OS !== "ios") return null;
  try {
    const file = new DevFile(DevPaths.cache, "talos-dev-pairing.json");
    if (!file.exists) return null;
    const data = JSON.parse(file.textSync()) as { id: string; urls: string[]; expires: string };
    if (data.id !== process.env.EXPO_PUBLIC_TALOS_DEV_ENVIRONMENT_ID) return null;
    file.delete();
    if (Date.parse(data.expires) > Date.now() && data.id && Array.isArray(data.urls)) return data;
  } catch {
    console.warn("Could not load Talos Dev pairing.");
  }
  return null;
}

const devPairing = readDevPairing();
const devConnection = devPairing && Promise.any(devPairing.urls.map(async (url) => {
  const result = await pairDevEnvironment(url, DevEnvironmentId.make(devPairing.id));
  if (!result.ok) throw new Error("Could not connect");
})).then(() => true, () => false);

function ConnectLaunch() {
  const [pairing, setPairing] = useState(devConnection !== null);
  useEffect(() => {
    if (!devConnection) return;
    let mounted = true;
    void devConnection.then((connected) => {
      if (!mounted) return;
      setPairing(false);
      if (!connected) {
        console.warn("Talos Dev could not pair with this checkout. Run the iPhone script again.");
      }
    });
    return () => { mounted = false; };
  }, []);`,
        )
        .replace(pending, "const pending = pairing || !isSignedIn &&");
  }
  if (devBuild && file === "apps/mobile/src/persistence/mobile-preferences.ts")
    text = text.replace(
      "parsed === null ? {} : sanitizePreferences(parsed)",
      () => `sanitizePreferences({ ...${mobileSeed({ themeId: "grove" })}, ...parsed })`,
    );
  if (devBuild && file === "apps/mobile-nitro/src/state/preferences.ts")
    text = text.replace(
      "raw === undefined ? DEFAULT_PREFERENCES : decodePreferences(raw)",
      () =>
        `decodePreferences(raw ?? ${JSON.stringify(mobileSeed({ lightThemeId: "grove", darkThemeId: "grove" }))})`,
    );
  if (devBuild && file === "scripts/dev-runner.ts") {
    const wait = "Effect.raceFirst(enforceDevMemoryLimit(memoryLimitBytes)),";
    const spawn = 'const spawnCommand = yield* resolveSpawnCommand("vp", args, { env });';
    assert.ok(text.includes(spawn) && text.includes(wait), file);
    text = text
      .replace(
        spawn,
        `const spawnCommand = env.TALOS_DEV_SESSION && (yield* HostProcess.Platform) !== "win32"
    ? {
        command: process.execPath,
        args: ["--import", "./talos/dev-parent.mjs", "node_modules/vite-plus/bin/vp", ...args],
        shell: false,
      }
    : yield* resolveSpawnCommand("vp", args, { env });`,
      )
      .replace("import * as Schema", 'import * as Stream from "effect/Stream";\nimport * as Schema')
      .replace(
        'input.mode !== "dev:server" &&',
        'input.mode !== "dev:desktop" && input.mode !== "dev:server" &&',
      )
      .replace(
        wait,
        `$&
    Effect.raceFirst(
      input.mode === "dev:desktop" && env.TALOS_DEV_SESSION
        ? (yield* FileSystem.FileSystem).watch(env.TALOS_DEV_SESSION).pipe(
            Stream.filter((event) => event.path === "quit"),
            Stream.runHead,
            Effect.as(0),
          )
        : Effect.never,
    ),`,
      );
  }
  if (devBuild && file === "apps/desktop/src/backend/DesktopBackendConfiguration.ts") {
    const anchor = "        environment.backendEntryPath,";
    assert.ok(text.includes(anchor), file);
    text = text.replace(
      anchor,
      `        "--import", environment.path.join(environment.serverRoot, "talos/dev-server.mjs"),
        environment.path.join(environment.serverRoot, "apps/server/src/bin.ts"),`,
    );
  }
  if (devBuild && file === "apps/server/vite.config.ts") {
    // Keep the running backend's lazy chunks available until the replacement succeeds.
    assert.ok(text.includes("clean: true,"), file);
    text = text.replace(
      "clean: true,",
      'clean: process.env.TALOS_SERVER_RELOAD !== "1", report: false,',
    );
  }
  if (devBuild && file === "apps/desktop/scripts/dev-electron.mjs") {
    const restart = '  { directory: "../server/dist", files: new Set(["bin.mjs"]) },';
    assert.ok(text.includes(restart), file);
    const exit = "const exitedAbnormally = signal !== null || code !== 0;";
    assert.ok(text.includes(exit), file);
    // Only the runner owns the whole process group, including Vite.
    text = text.replace(restart, "").replace(
      exit,
      `$&
    if (!exitedAbnormally && !shuttingDown && !expectedExits.has(app)) {
      const session = process.env.TALOS_DEV_SESSION;
      if (session) NodeFS.writeFileSync(NodePath.join(session, "quit"), "");
    }`,
    );
  }
  if (devBuild && file === "apps/desktop/src/app/DesktopApp.ts") {
    const anchor = "yield* Effect.forkScoped(restartOnFeatureFlagChange(primaryBackend));";
    assert.ok(text.includes(anchor), file);
    text =
      'import * as FileSystem from "effect/FileSystem";\n' +
      text.replace(
        anchor,
        `$&
  if (environment.isDevelopment) {
    const fs = yield* FileSystem.FileSystem;
    const directory = environment.path.join(environment.serverRoot, "apps/server/node_modules");
    yield* fs.watch(directory).pipe(
      Stream.filter((event) => event.path === ".talos-server-ready"),
      Stream.debounce("15 millis"),
      Stream.runForEach(Effect.fnUntraced(function* () {
        if (yield* Ref.get(state.quitting)) return;
        yield* logBootstrapInfo("reloading Talos Dev backend");
        yield* primaryBackend.stop();
        if (!(yield* Ref.get(state.quitting))) yield* primaryBackend.start;
      })),
      Effect.catch(Effect.logError),
      Effect.forkScoped,
    );
  }`,
      );
  }
  if (devBuild && file === "apps/server/src/http.ts")
    text = text.replace(
      "if (!staticDir && config.devUrl) {",
      `$&
      const fs = yield* FileSystem.FileSystem;
      const paths = yield* Path.Path;
      yield* fs.writeFileString(paths.join(config.baseDir, "web-requested"), "").pipe(Effect.ignore);`,
    );
  if (devBuild && file === "apps/desktop/scripts/electron-launcher.mjs") {
    text = require("./dev-mac.cjs")(text);
    const cached =
      "if (writeDevelopmentLauncherScript(launcherBinaryPath, runtimeElectronBinaryPath)) {";
    const plist = "CFBundleDisplayName: APP_DISPLAY_NAME,\n    CFBundleName: APP_DISPLAY_NAME,";
    const target =
      "const targetAppBundlePath = NodePath.join(runtimeDir, `${APP_DISPLAY_NAME}.app`);";
    const suffix = "const devBundleIdSuffix = NodePath.basename(repoRoot)";
    for (const anchor of [cached, plist, target, suffix]) assert.ok(text.includes(anchor), file);
    text = text
      .replace(
        "const APP_BUNDLE_ID =",
        String.raw`// The Dock uses the .app filename, while the menu bar reads the bundle name.
function devBundleName() {
  const branch = process.env.VITE_TALOS_DEV_BRANCH?.split("/").pop()?.replace(/[-_]+/g, " ");
  const topic = (process.env.TALOS_DEV_TITLE || branch || "")
    .replace(/[/\\:\x00-\x1f]/g, " ").trim()
    .replace(/^(?:add|fix|show|update|implement|improve|support)\s+/i, "")
    .replace(/^Talos Dev\s+/i, "")
    .replace(/\s+/g, " ");
  const words = topic.split(" ");
  const short = topic.length > 22 && words.length > 2 ? words[0] + " " + words.at(-1) : topic;
  const label = short.charAt(0).toUpperCase() + short.slice(1);
  const display = label.length > 22 ? label.slice(0, 21).trimEnd() + "…" : label;
  return display ? "Talos · " + display : APP_DISPLAY_NAME;
}
const bundleName = isDevelopment ? devBundleName() : APP_DISPLAY_NAME;
const APP_BUNDLE_ID =`,
      )
      .replace(
        suffix,
        "const devBundleIdSuffix = (process.env.T3CODE_DEV_INSTANCE || NodePath.basename(repoRoot))",
      )
      .replace(
        target,
        `const previous = isDevelopment && NodeFS.existsSync(runtimeDir)
    ? NodeFS.readdirSync(runtimeDir).find(name =>
        name === APP_DISPLAY_NAME + ".app" || (name.startsWith("Talos · ") && name.endsWith(".app")))
    : undefined;
  const filename = previous && process.env.TALOS_PREPARE_DESKTOP ? previous : bundleName + ".app";
  const targetAppBundlePath = NodePath.join(runtimeDir, filename);
  if (previous && previous !== filename && !NodeFS.existsSync(targetAppBundlePath)) {
    NodeFS.renameSync(NodePath.join(runtimeDir, previous), targetAppBundlePath);
  }`,
      )
      .replace(plist, "CFBundleDisplayName: bundleName,\n    CFBundleName: bundleName,")
      .replace(
        cached,
        `const info = NodePath.join(targetAppBundlePath, "Contents", "Info.plist");
      const renamed = !process.env.TALOS_PREPARE_DESKTOP &&
        NodeChildProcess.execFileSync("plutil", ["-extract", "CFBundleName", "raw", info], { encoding: "utf8" }).trim() !== bundleName;
      if (renamed) {
        setPlistString(info, "CFBundleName", bundleName);
        setPlistString(info, "CFBundleDisplayName", bundleName);
      }
      if (writeDevelopmentLauncherScript(launcherBinaryPath, runtimeElectronBinaryPath) || renamed) {`,
      )
      .replace(
        "Boolean(process.env.VITE_DEV_SERVER_URL)",
        "Boolean(process.env.VITE_DEV_SERVER_URL || process.env.TALOS_PREPARE_DESKTOP)",
      )
      .replace(
        "function registerMacLauncherBundle(appBundlePath) {",
        "let registered = false;\n$&\n  if (registered || process.env.TALOS_PREPARE_DESKTOP) return;\n  registered = true;",
      );
  }
  if (devBuild && file === "apps/desktop/vite.config.ts")
    text = text
      .replace("clean: true,", "clean: false,")
      .replace(
        /      dev: \{[\s\S]*?dependsOn: \["t3#build"\],/,
        `      dev: {\n        command: "node scripts/dev-electron.mjs",`,
      );
  if (devBuild && file === "apps/web/vite.config.ts") {
    // Only the static client served by the backend can travel between worktrees.
    text = text.replace(
      '"import.meta.env.VITE_WS_URL": JSON.stringify(configuredWsUrl ?? ""),',
      '$&\n      ...(isSingleOriginDev ? { "import.meta.env.VITE_DEV_SERVER_URL": JSON.stringify("") } : {}),',
    );
    const tasks = "      tasks: {";
    assert.ok(text.includes(tasks), file);
    text = text.replace(
      tasks,
      `${tasks}
        "build:dev": {
          command: "env VITE_DEV_SERVER_URL= T3CODE_SINGLE_ORIGIN_DEV=1 T3CODE_WEB_SOURCEMAP=0 vp build",
          cache: {
            remote: false,
            input: [{ auto: true }, "!**/node_modules/.vite/**", "!**/node_modules/.vite-temp/**"],
            output: ["dist/**"],
            env: Object.keys(process.env).filter(key =>
              /^(VITE_|T3CODE_|VERCEL_|APP_VERSION$|GITHUB_REPOSITORY$)/.test(key)),
          },
        },`,
    );
  }
  if (devBuild && file === "apps/desktop/src/window/DesktopWindow.ts") {
    text = text.replace(
      '    if (environment.isDevelopment) {\n      window.webContents.openDevTools({ mode: "detach" });\n    }\n',
      "",
    );
    assert.ok(!text.includes("window.webContents.openDevTools("), file);
    const splash = "const showConnectingSplash = Effect.gen(function* () {";
    const reveal = "pendingMainReveals.delete(window);";
    assert.ok(text.includes(splash) && text.includes(reveal), file);
    // Keep the hidden renderer running for automation. Dock activation can still reveal it.
    text = text
      .replace(splash, '$&\n    if (env.TALOS_DEV_BACKGROUND === "1") return;')
      .replace(reveal, '$&\n      if (env.TALOS_DEV_BACKGROUND === "1") return;');
  }
  if (devBuild && file === "packages/shared/src/HostProcess.ts") {
    // Resolving the Mac's own Bonjour name prompts for LAN access during SSH discovery.
    const hostname = "const hostname = NodeOS.hostname();";
    assert.ok(text.includes(hostname), file);
    text = text.replace(
      hostname,
      hostname +
        '\n      if (hostname.toLowerCase().endsWith(".local")) return new Set(interfaces);',
    );
  }
  if (file === "apps/web/src/components/ChatView.tsx") {
    const toolbar = /className="relative z-0"(?=\s*>\s*\{showComposerContextStrip &&)/;
    assert.match(text, toolbar);
    text = text.replace(
      toolbar,
      `className={cn(
                              "relative z-0",
                              !isDraftHeroState &&
                                showComposerContextStrip &&
                                "before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-(--radius-2xl) before:bg-background",
                            )}`,
    );
    const spacer =
      "h-[calc(env(safe-area-inset-bottom)+1rem)] sm:h-[calc(env(safe-area-inset-bottom)+1.25rem)]";
    assert.ok(text.includes(`className="${spacer}"`), file);
    text = text.replace(
      `className="${spacer}"`,
      `className={cn(
                        "${spacer}",
                        !isDraftHeroState && showComposerContextStrip && "surface-glass",
                      )}`,
    );
  }
  // Let macOS choose the history gesture. Electron handles native swipes in DesktopWindow.
  if (file === "apps/web/src/components/AppSidebarLayout.tsx")
    text = text
      .replace('import { HistorySwipeNavigation } from "./HistorySwipeNavigation";\n', "")
      .replace("        {isElectron ? <HistorySwipeNavigation /> : null}\n", "");
  if (file === "apps/web/src/components/sidebar/SidebarChrome.tsx")
    text = text
      .replace('<T3Wordmark aria-label="T3"', "<T3Wordmark aria-hidden")
      .replace(
        / +\{\/\* oxlint-disable-next-line t3code\/no-untranslated-copy -- product wordmark \*\/\}\n/,
        "",
      )
      .replace('{"Code"}', `{"${name}"}`);
  if (file.endsWith("CompactBrandTitle.tsx"))
    text = text.replace('WORDMARK_SUFFIX = "Code"', 'WORDMARK_SUFFIX = "Talos"');
  if (file.endsWith("project.pbxproj"))
    text = text.replace(/(APP_DISPLAY_NAME = "?)T3Nitro/g, "$1TalosNitro");
  if (file === "scripts/smoke-desktop-app.ts") {
    // The smoke test uses the real login home for Keychain. Never link its temporary CLI there.
    text = text.replace(
      "NodeFS.copyFileSync(FIXTURE_DB,",
      'NodeFS.writeFileSync(NodePath.join(t3Home, "userdata/cli-command-first-launch"), "");\nNodeFS.copyFileSync(FIXTURE_DB,',
    );
  }
  if (file.includes("build-desktop-artifact")) {
    text = text
      // Chromium splits the installed Linux sandbox helper path at spaces.
      .replace(
        "productName: resolveDesktopProductName(version),",
        'productName: platform === "linux" ? "Talos" : resolveDesktopProductName(version),',
      )
      .replace("buildConfig.dmg = {", "buildConfig.dmg = { sign: signed,")
      .replaceAll("T3-Code-", "Talos-")
      .replace(
        'options.platform === "mac" && options.signed\n      ? yield* Effect.try({',
        'options.platform === "mac" && options.signed && process.env.T3CODE_MACOS_PROVISIONING_PROFILE\n      ? yield* Effect.try({',
      )
      .replaceAll('name: "talos"', 'name: "talos-desktop"')
      .replaceAll('executableName: "talos"', 'executableName: "talos-desktop"')
      .replaceAll("/usr/share/doc/t3code/", "/usr/share/doc/talos-desktop/")
      .replaceAll("T3 Tools <hello@t3.codes>", "Talos <rjschie@users.noreply.github.com>")
      .replaceAll(
        'homepage: "https://t3.codes"',
        'homepage: "https://github.com/' + repository + '"',
      )
      .replaceAll('author: "T3 Tools"', 'author: "Talos contributors"');
  }
  if (file === "apps/web/src/components/settings/AboutVersionTitle.tsx")
    text = text
      .replace(
        "inline-flex items-baseline gap-2",
        "inline-flex flex-wrap items-baseline gap-x-2 gap-y-1",
      )
      .replace("{APP_VERSION}", "Talos {APP_VERSION}")
      .replace(
        "</code>",
        `</code>\n      <span className="text-2xs text-muted-foreground">${upstreamLabel}</span>`,
      );
  if (file === "apps/mobile/src/features/settings/SettingsAboutRouteScreen.tsx")
    text = text
      .replace(
        "{versionLabel}</Text>",
        `Talos {versionLabel}</Text>\n        <Text className="text-sm text-foreground-muted">${upstreamLabel}</Text>`,
      )
      .replace(
        "version: versionLabel",
        'version: "Talos " + versionLabel + ", ' + upstreamLabel + '"',
      );
  if (file === "apps/mobile-nitro/src/features/settings/AboutScreens.tsx")
    text = text.replace(
      "detail={t3Platform().appVersion()}",
      'detail={"Talos " + t3Platform().appVersion() + " · ' + upstreamLabel + '"}',
    );
  text = require("./browser-checks.cjs")(file, text);
  // Earlier replay snapshots predate desktop recording signals and the painting sweep.
  if (!/^0\.1\.1[2-6]$/.test(version)) {
    text = require("./preview-lifecycle.cjs")(file, text);
    text = require("./cleanup-settings.cjs")(file, text);
    if (version !== "0.1.17") text = require("./settings-header.cjs")(file, text);
    text = require("./windows-startup.cjs")(file, text);
  }
  text = privacy.transform(file, text);
  text = require("./project-config.cjs")(file, text);
  if (!/^0\.1\.1[2-7]$/.test(version)) text = require("./draft-project-icon.cjs")(file, text);
  text = require("./script-terminal.cjs")(file, text);
  text = require("./script-activity.cjs")(file, text);
  text = require("./script-close.cjs")(file, text);
  if (!/^0\.1\.1[2-7]$/.test(version)) text = require("./cycle-workspace.cjs")(file, text);
  text = require("./script-order.cjs")(file, text);
  // Older replay releases lack the current desktop socket retry and fleet update APIs.
  if (!/^0\.1\.1[2-5]$/.test(version)) {
    text = require("./connected-desktop/overlay.cjs")(file, text);
  }
  text = require("./import-overlay.cjs")(file, text);
  // Earlier releases lack the quiet-mode switch.
  if (/^0\.1\.1[2-6]$/.test(version)) return text;
  const notified = notifications.transform(file, text);
  if (version === "0.1.17") return notified;
  return require("./move-worktree.cjs")(file, require("./push/overlay.cjs")(file, notified));
}

function isSource(file) {
  if (file === "apps/web/src/index.css") return true;
  return sources.test(file) && !/\/(?:vendor|deps|generated|third-party-licenses)\//.test(file);
}

const sharedMark = "apps/web/src/components/t3WordmarkPath.ts";
function transformSource(file, source, version, wordmarkSource, hasWrapped = true) {
  const updated = transform(file, source, version, hasWrapped);
  // Wrapped reflects the glyph around the bottom of its original 94.3941 x 56.96 box.
  const wrappedMark =
    "M63 37L66.84 39.56C77.72 42.76 85.4 51.72 86.04 61.32L86.68 65.8L85.4 67.08V76.04Q85.4 79.88 82.2 83.08L71.96 93.32V73.48L83.48 67.72V62.6Q75.16 58.12 66.84 61.96V74.76L63 79.24L59.16 74.76V61.96Q50.84 58.12 42.52 62.6V67.72L54.04 73.48V93.32L43.8 83.08Q40.6 79.88 40.6 76.04V67.08L39.32 65.8L39.96 61.32C40.6 51.72 48.28 42.76 59.16 39.56ZM46.36 64.52H56.6V67.72H46.36ZM69.4 64.52H79.64V67.72H69.4Z";
  if (
    wordmarkSource &&
    (((file === sharedMark || file === "packages/client-runtime/src/state/wrapped.ts") &&
      updated.includes("T3_WORDMARK_PATH")) ||
      file === "apps/mobile/src/features/wrapped/wrappedWebBundle.generated.json")
  ) {
    const original = wordmarkSource.match(/T3_WORDMARK_PATH =\s*"(M[^"]+)"/)[1];
    assert.ok(updated.includes(original), file + ": missing wordmark");
    return updated.replaceAll(original, wrappedMark);
  }
  return updated;
}

function apply(dir, files) {
  const read = (file) => fs.readFileSync(path.join(dir, file), "utf8");
  const version = JSON.parse(read("apps/web/package.json")).version;
  const expect = (file, value) =>
    assert.ok(read(file).includes(value), file + ": missing " + value);
  const hasWrapped = read("apps/web/src/components/sidebar/SidebarChrome.tsx").includes(
    "label={gt`Wrapped 2026`}",
  );
  const wordmarkSource = files.includes(sharedMark) ? read(sharedMark) : undefined;
  for (const file of files) {
    if (!isSource(file)) continue;
    const target = path.join(dir, file);
    if (!fs.lstatSync(target).isFile()) continue;
    const original = read(file);
    const updated = transformSource(file, original, version, wordmarkSource, hasWrapped);
    assert.doesNotMatch(
      updated,
      /\bt3code(?:-dev|-preview)?:\/\//i,
      file + ": upstream app scheme",
    );
    if (original !== updated) fs.writeFileSync(target, updated);
  }
  if (!/^0\.1\.1[2-6]$/.test(version) && files.includes("apps/server/src/server.ts")) {
    fs.mkdirSync(path.join(dir, "apps/server/src/talos"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "apps/server/src/talos/ThreadAlerts.ts"),
      notifications.template("service.ts"),
    );
  }
  const assets = path.join(__dirname, "files");
  for (const file of fs.readdirSync(assets, { recursive: true })) {
    const src = path.join(assets, file);
    if (!fs.statSync(src).isFile()) continue;
    const destination = file.replace(/\.template$/, "").replaceAll(path.sep, "/");
    const anchor = destination
      .replace(/\.icon\/Assets\/sentinel\.png$/, ".icon/icon.json")
      .replace(/welcome-(development|preview)-(light|dark)\.png$/, "welcome-$2.png")
      .replace(/android-icon-foreground-(dev|nightly)\.png$/, "android-icon-foreground.png");
    if (!files.includes(anchor)) continue;
    const target = path.join(dir, destination);
    if (fs.existsSync(target)) assert.ok(fs.lstatSync(target).isFile(), destination);
    fs.copyFileSync(src, target);
  }
  const splash = "apps/mobile/assets/splash/";
  if (files.includes(splash + "welcome-light.png")) {
    for (const scheme of ["light", "dark"]) {
      expect("apps/mobile/app.config.ts", "APP_VARIANT}-" + scheme + ".png`");
      for (const variant of ["", "-development", "-preview"]) {
        const file = splash + "welcome" + variant + "-" + scheme + ".png";
        assert.ok(
          fs.readFileSync(path.join(dir, file)).equals(fs.readFileSync(path.join(assets, file))),
          file,
        );
      }
    }
  }
  const welcome = "apps/mobile/assets/welcome-motion/";
  if (files.includes(welcome + "light/mark.png")) {
    for (const mark of ["mark.png", "light/mark.png"]) {
      const file = welcome + mark;
      assert.ok(
        fs.readFileSync(path.join(dir, file)).equals(fs.readFileSync(path.join(assets, file))),
        file,
      );
    }
  }
  for (const channel of ["dev", "nightly"]) {
    const icon = "android-icon-foreground-" + channel + ".png";
    expect("apps/mobile/app.config.ts", icon);
    assert.ok(fs.existsSync(path.join(dir, "apps/mobile/assets", icon)));
  }
  const meta = "apps/desktop/resources/linux/com.t3tools.t3code.metainfo.xml";
  if (files.includes(meta))
    fs.renameSync(
      path.join(dir, meta),
      path.join(dir, meta.replace("com.t3tools.t3code", product.id)),
    );
  privacy.verify(read, expect);
  assert.equal(JSON.parse(read("apps/desktop/package.json")).productName, product.name);
  expect("apps/desktop/src/app/DesktopEnvironment.ts", 'stageLabel === "Beta" ? APP_BASE_NAME');
  expect("apps/desktop/src/app/DesktopAppIdentity.ts", "environment.displayName.replace");
  expect("apps/web/src/branding.logic.ts", '["latest", "beta"].includes');
  for (const file of [
    "apps/desktop/src/preload.ts",
    "apps/desktop/src/ipc/DesktopIpcHandlers.ts",
    "packages/contracts/src/ipc.ts",
    "apps/web/src/components/settings/SettingsPanels.tsx",
    "apps/web/src/components/onboarding/WelcomePage.tsx",
    "apps/web/src/components/onboarding/DesktopSignInStep.tsx",
  ]) {
    if (files.includes(file)) expect(file, "importT3History");
  }
  expect("apps/desktop/src/app/DesktopLifecycle.ts", "talos-import-history");
  expect("apps/desktop/src/app/DesktopApp.ts", "DEFAULT_DESKTOP_BACKEND_PORT = " + product.port);
  expect("apps/server/src/cloud/bootService.ts", product.id + ".service");
  expect("apps/server/src/cloud/bootService.ts", "serviceTaskName(\n      taskDomain,");
  expect("apps/server/src/serviceLauncher.ts", "serviceTaskDomain(env.USERDOMAIN");
  expect("apps/server/src/serviceLauncher.ts", "serviceTaskDomain(process.env.USERDOMAIN");
  expect("scripts/smoke-desktop-app.ts", "userdata/cli-command-first-launch");
  expect("scripts/build-desktop-artifact.ts", "buildConfig.dmg = { sign: signed,");
  expect("scripts/build-desktop-artifact.ts", 'sign: path.join(repoRoot, "talos/sign-macos.mjs")');
  expect("scripts/build-desktop-artifact.ts", 'productName: platform === "linux" ? "Talos"');
  assert.doesNotMatch(read("scripts/build-desktop-artifact.ts"), /T3-Code-/);
  expect("apps/server/src/cli/config.ts", "TALOS_HOME");
  expect("packages/shared/src/connectAuth.ts", `DEFAULT_HOSTED_APP_URL = "${links.origin}"`);
  expect("packages/shared/src/threadLinks.ts", links.origin);
  expect("packages/shared/src/promptLinks.ts", "talos://new");
  expect("packages/shared/src/remote.ts", "talos://pair");
  expect("packages/shared/src/threadLinks.ts", "includes(new URL(origin).origin) ? TALOS_ORIGIN");
  expect("apps/server/src/cli/config.ts", "TALOS_PORT");
  expect("apps/server/src/config.ts", "DEFAULT_PORT = " + product.port);
  expect("apps/server/src/os-jank.ts", product.home);
  expect("apps/desktop/src/app/DesktopStatePaths.ts", product.home);
  expect("apps/desktop/src/app/DesktopUserData.ts", "talos-v2");
  expect("apps/desktop/src/app/DesktopEnvironment.ts", product.id);
  expect("apps/mobile/app.config.ts", `repoEnv.T3CODE_MOBILE_VERSION ?? "${version}"`);
  expect("apps/mobile/app.config.ts", 'scheme: "talos"');
  expect("apps/mobile/app.config.ts", product.id);
  expect("apps/mobile/app.config.ts", '["expo-dev-client", { toolsButton: false }]');
  expect("apps/mobile/app.config.ts", "https://talos-ota.rjschie.workers.dev/ios");
  const installer = "scripts/mobile-native-client.ts";
  expect(installer, product.id + ".dev");
  expect(installer, product.name + "Dev.xcworkspace");
  expect(installer, '"' + product.name + 'Dev"');
  expect(installer, product.name + "Dev.app");
  assert.doesNotMatch(
    read("apps/mobile/app.config.ts"),
    /ARK85ZXQ4Z|d763fcb8|HOSTED_APP_HOST|clerk\.t3\.codes/,
  );
  for (const file of [
    "apps/web/src/components/settings/AboutVersionTitle.tsx",
    "apps/mobile/src/features/settings/SettingsAboutRouteScreen.tsx",
  ]) {
    expect(file, upstreamLabel);
    expect(file, "Talos {");
  }
  const nitroAbout = "apps/mobile-nitro/src/features/settings/AboutScreens.tsx";
  if (fs.existsSync(path.join(dir, nitroAbout))) expect(nitroAbout, upstreamLabel);
  expect("apps/web/index.html", "Talos");
  expect("packages/shared/src/cliRelease.ts", "${prefix}-${version}-${platformKey}");
  expect("packages/ssh/src/tunnel.ts", "$T3_PREFIX-$T3_ARCHIVE_VERSION-");
  expect("scripts/install.sh", 'stem="${prefix}-${version}-');
  expect("scripts/install.ps1", "talos-$version-win32-$arch.zip");
  expect("packages/ssh/src/tunnel.ts", "command -v talos");
  expect("packages/shared/src/cliRelease.ts", product.repository);
  expect("apps/web/src/components/T3Wordmark.tsx", 'viewBox="20 20 88 88"');
  expect("apps/web/src/components/sidebar/SidebarChrome.tsx", '{"Talos"}');
  if (hasWrapped)
    expect(
      "apps/web/src/components/sidebar/SidebarChrome.tsx",
      "onContextMenu={handleWrappedMenu}",
    );
  assert.doesNotMatch(
    read("apps/web/src/components/AppSidebarLayout.tsx"),
    /HistorySwipeNavigation/,
  );
  expect("apps/mobile/src/components/T3Wordmark.tsx", 'accessibilityLabel="Talos"');
  for (const file of ["scripts/install.sh", "scripts/install.ps1"]) {
    assert.doesNotMatch(read(file), /npm install -g t3@|█|########## ########|~\\\.t3\)/);
  }
  expect("scripts/install.ps1", 'Join-Path $binDir "talos.cmd"');
  expect("scripts/install.ps1", '& (Join-Path $staging "talos.exe") --version');
  expect("apps/server/src/cloud/pinnedRuntime.ts", "yield* linkTalosRuntime(input, stagingDir)");
  expect(
    "apps/server/src/cloud/pinnedRuntime.ts",
    "yield* linkTalosRuntime(input, paths.versionDir)",
  );
  expect("scripts/install.ps1", "Join-Path $targetDir 'talos.exe'");
  expect("apps/server/src/cloud/pinnedRuntime.ts", 'platform === "win32" ? "talos.exe"');
  expect(
    "apps/server/src/serviceLauncher.ts",
    'process.platform === "win32" ? "talos.exe" : "talos"',
  );
  expect(
    "apps/server/src/cloud/pinnedRuntime.ts",
    'entryPath: path.join(versionDir, platform === "win32" ? "talos.exe" : "talos")',
  );
  expect("scripts/install.sh", 'launcher_script "${target_dir}/talos"');
  expect("packages/ssh/src/tunnel.ts", 'ln "$T3_RUNTIME_DIR/t3" "$T3_RUNTIME_DIR/talos"');
  expect("scripts/install.sh", "${bin_dir}/talos");
}
module.exports = { apply, roots, sources, transform, transformSource, isSource, sharedMark };
