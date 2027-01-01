const assert = require("node:assert/strict");

module.exports = function windowsStartup(file, text) {
  function edit(before, after) {
    const next = text.replace(before, after);
    assert.notEqual(next, text, file + ": missing " + before);
    text = next;
  }

  if (file === "apps/server/src/cloud/bootService.ts") {
    edit(
      "export interface BootServicePlan {",
      `export type WindowsStartup = "boot" | "login";

export interface BootServicePlan {
  readonly windowsStartup?: WindowsStartup;`,
    );
    edit("export interface BootServiceStatus {", "$&\n  readonly windowsStartup?: WindowsStartup;");
    edit(
      /^( +)readonly allowDowngrade\?: boolean;/gm,
      "$&\n$1readonly windowsStartup?: WindowsStartup;",
    );
    // The existing one-minute trigger also fires before login with S4U. Adding a
    // BootTrigger would require elevation on every task registration and repair.
    edit(
      "<LogonType>InteractiveToken</LogonType>",
      '<LogonType>${plan.windowsStartup === "boot" ? "S4U" : "InteractiveToken"}</LogonType>',
    );
    edit(
      "const planForUnit = (unit: string): BootServicePlan => {",
      `const windowsStartupOf = (unit: string): WindowsStartup =>
    unit.includes("<LogonType>S4U</LogonType>") ? "boot" : "login";
  const planForUnit = (unit: string, windowsStartup = windowsStartupOf(unit)): BootServicePlan => {
    const startupPlan = platform === "win32" ? { ...plan, windowsStartup } : plan;`,
    );
    edit(
      "return effectiveInstallBinDir ? { ...plan, installBinDir: effectiveInstallBinDir } : plan;",
      "return effectiveInstallBinDir ? { ...startupPlan, installBinDir: effectiveInstallBinDir } : startupPlan;",
    );
    edit(
      'planForUnit(currentlyInstalled ? yield* readUnit() : "")',
      'planForUnit(currentlyInstalled ? yield* readUnit() : "", options?.windowsStartup)',
    );
    edit(
      "      installed: true,",
      '$&\n      ...(manager.kind === "schtasks" ? { windowsStartup: windowsStartupOf(unit) } : {}),',
    );
  }

  if (file === "apps/server/src/cli/service.ts") {
    edit(
      'import * as Command from "effect/cli/Command";',
      'import * as CliError from "effect/cli/CliError";\n$&',
    );
    edit(
      "  readonly allowDowngrade?: boolean;",
      "$&\n  readonly windowsStartup?: BootService.WindowsStartup;",
    );
    edit(
      "if (status.installed && status.current) {",
      `if (status.installed && status.current &&
    (options?.windowsStartup === undefined || options.windowsStartup === status.windowsStartup)) {`,
    );
    edit(
      'Command.make("install", serviceReconcileFlags)',
      `Command.make("install", {
  ...serviceReconcileFlags,
  windowsStartup: Flag.Literals("windows-startup", ["boot", "login"] as const).pipe(
    Flag.withDescription("Windows only. Start at login by default, or within a minute of boot without signing in. Boot uses S4U, which limits network credentials and encrypted file access."),
    Flag.optional,
  ),
})`,
    );
    edit(
      "        const progress = createUpdateProgress();",
      `        const windowsStartup = Option.getOrUndefined(flags.windowsStartup);
        if (windowsStartup !== undefined && (yield* HostProcess.Platform) !== "win32") {
          return yield* new CliError.UserError({
            cause: windowsStartup,
            userMessage: "--windows-startup is only available on Windows.",
          });
        }
        const progress = createUpdateProgress();`,
    );
    edit(
      "          allowDowngrade: flags.allowDowngrade,",
      "$&\n          ...(windowsStartup === undefined ? {} : { windowsStartup }),",
    );
    edit(
      /^    `  Unit: \${status.unitPath}`,/gm,
      "    ...(status.windowsStartup ? [`  Startup: ${status.windowsStartup}`] : []),\n$&",
    );
  }

  if (file === "apps/server/src/cloud/bootService.test.ts") {
    edit(
      '  it.effect("installs, reports a stopped launcher, and uninstalls on Windows"',
      `  it.effect("keeps Windows boot startup through repair until switched back to login", () =>
    Effect.gen(function* () {
      const { service, fs } = yield* makeHarness("win32");
      const plan = yield* service.install();
      const task = fs.readFile(plan.unitPath).pipe(Effect.map(decodeServiceUnit));
      expect(yield* task).toContain("<LogonType>InteractiveToken</LogonType>");
      yield* service.install({ windowsStartup: "boot" });
      expect((yield* service.status).windowsStartup).toBe("boot");
      yield* service.install({ start: false });
      const repaired = yield* task;
      expect(repaired).toContain("<LogonType>S4U</LogonType>");
      expect(repaired).toContain("<Interval>PT1M</Interval>");
      expect(repaired).toContain("<RunLevel>LeastPrivilege</RunLevel>");
      yield* service.install({ windowsStartup: "login" });
      expect(yield* task).toContain("<LogonType>InteractiveToken</LogonType>");
    }),
  );

$&`,
    );
  }
  return text;
};
