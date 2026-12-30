const assert = require("node:assert/strict");

const analytics = "apps/server/src/telemetry/AnalyticsService.ts";
const environment = "packages/shared/src/otelEnvironment.ts";
const remote = "packages/client-runtime/src/authorization/remote.ts";
const mobile = "apps/mobile/src/features/observability/";

// Keep the service contract for callers. No queue, install ID, HTTP client or retry worker.
function disableAnalytics(source) {
  if (source.includes("/batch/")) {
    // Releases before v0.1.18 in the upgrade replay predate telemetry tiers.
    return source.replace(/const enabledAtStartup = .*;/, "const enabledAtStartup = false;");
  }
  return source
    .replace(
      /^[^]*?export interface AnalyticsErrorReport/,
      `import { resolveTelemetryStatus } from "@t3tools/shared/otelEnvironment";
import { TelemetryLockedError, type ServerSetTelemetryTierInput, type ServerTelemetryStatus } from "@t3tools/contracts/server";
import type { ServerSettingsError } from "@t3tools/contracts/settings";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import type { TelemetryOwner } from "./Identify.ts";

export interface AnalyticsErrorReport`,
    )
    .replace(
      /interface DeliveryState[^]*?export class AnalyticsService/,
      "export class AnalyticsService",
    )
    .replace(
      /function serverOsFromNodePlatform[^]*?export const layer =/,
      `const status = resolveTelemetryStatus({ env: {} });
export const make = Effect.succeed(AnalyticsService.of({
  status: Effect.succeed(status),
  statusChanges: Stream.succeed(status),
  record: () => Effect.succeed(false),
  recordError: () => Effect.succeed(false),
  recordOwners: () => Effect.void,
  watchOwners: () => Effect.void,
  flush: Effect.void,
  setTier: () => Effect.fail(new TelemetryLockedError({
    lockedBy: "environment", effectiveTier: "off", lockDetail: "Talos",
  })),
}));

export const layer =`,
    );
}

function transform(file, source) {
  if (/^apps\/mobile(?:-nitro)?\/src\/features\/settings\/.*\.tsx$/.test(file)) {
    // A remote T3 host can still advertise its own feedback tools.
    return source.replace(
      /\((\w+)\) => \1\.serverConfig\.environment\.capabilities\.agentFeedback(?: === true)?/g,
      "() => false",
    );
  }
  switch (file) {
    case analytics:
      return disableAnalytics(source);
    case "apps/server/src/telemetry/HealthTelemetry.ts":
      return source.replace(
        /const make = Effect.gen[^]*?export const layer = Layer.effect\(HealthTelemetry, make\);/,
        "export const layer = Layer.succeed(HealthTelemetry, HealthTelemetry.of({ updateSettled: () => Effect.void }));",
      );
    case environment:
      return source
        .replace(/  DEFAULT_TELEMETRY_TIER,\n  isTelemetryTier,\n/, "")
        .replace(
          /\/\/ Variables CI services[^]*?export function resolveTelemetryStatus\(input:/,
          "export function resolveTelemetryStatus(_input:",
        )
        .replace(
          /\): ServerTelemetryStatus \{[^]*?\n\}/,
          `): ServerTelemetryStatus {
  return { configuredTier: "off", effectiveTier: "off", lockedBy: "environment", lockDetail: "Talos" };
}`,
        )
        .replace(
          /export const isRelayTracingEnabled = ([^]*?)=>\n  Config\.all[^]*?\n  \);/,
          "export const isRelayTracingEnabled = $1=> false;",
        );
    case "apps/server/src/serverSettings.ts":
      return source.replaceAll(
        "managed.applyLocks(settings)",
        '({ ...managed.applyLocks(settings), agentFeedback: { mode: "off" as const } })',
      );
    case "apps/server/src/environment/ServerEnvironment.ts":
      return source.replace("agentFeedback: true,", "agentFeedback: false,");
    case "apps/server/src/binCli.ts":
      return source
        .replace(
          /^import (?:type )?\{ feedbackCommand \} .*;\n|^  \| typeof feedbackCommand\n|^      feedbackCommand,\n/gm,
          "",
        )
        .replace(/    \{\n      name: "feedback",[^]*?\n    \},\n/, "");
    case remote:
      return source
        .replace(
          /export const appendClientAnalyticsParams = [^]*?\n\}\);/,
          `export const appendClientAnalyticsParams = (
  _url: URL, _clientMetadata: AuthClientPresentationMetadata | undefined,
  _connectionMethod?: ClientConnectionMethod,
) => Effect.void;`,
        )
        .replace(
          /  const analytics = yield\* ClientCapabilities.AnalyticsDevice;[^]*?  return url.toString\(\);/,
          `  const url = new URL(socketUrl);
  for (const name of CLIENT_ANALYTICS_PARAMS) url.searchParams.delete(name);
  return url.toString();`,
        )
        .replace(
          /export const readClientOwnerParams = Effect.gen[^]*?\n\}\);/,
          "export const readClientOwnerParams = Effect.succeed<ClientOwnerParams>({});",
        )
        .replace(
          /^import .* from "(?:@t3tools\/shared\/telemetryId|effect\/Option|\.\.\/platform\/capabilities\.ts)";\n/gm,
          "",
        );
    case "apps/web/src/appInit.tsx":
      return source.replace(
        /^import \{ start(?:Telemetry|ClientErrorReporting) \} .*;\n|^  start(?:Telemetry|ClientErrorReporting)\(\);\n/gm,
        "",
      );
    case "apps/web/src/cloud/publicConfig.ts":
      return source
        .replace(
          /function resolveRelayTracingConfig\(\) \{[^]*?\n\}/,
          "function resolveRelayTracingConfig() { return null; }",
        )
        .replace("clientTelemetryTier = tier;", 'clientTelemetryTier = "off";')
        .replace("setClientTelemetryTier(tier:", "setClientTelemetryTier(_tier:");
    case "apps/web/src/components/settings/TelemetrySettings.tsx":
      return "export {};\n";
    case "apps/web/src/components/onboarding/WelcomePage.tsx":
      return source
        .replace(/^import \{ (?:PRIVACY_POLICY_URL|useTelemetryLockedOffMessage) \} .*;\n/gm, "")
        .replace("managedTelemetryOffMessage, useManagedPolicy", "useManagedPolicy")
        .replace(/^ +<TelemetryNotice .*\n/m, "")
        .replace(/function TelemetryNotice\([^]*?\n\}\n/, "");
    case "apps/web/src/components/settings/SettingsPanels.tsx":
      return source
        .replace(/^import \{ TelemetrySettings \} .*;\n/m, "")
        .replace(/      <SettingsSection id="privacy"[^]*?<\/SettingsSection>\n/, "")
        .replace("  AgentFeedbackMode,\n", "")
        .replace(/const AGENT_FEEDBACK_MODES = [^]*?\n\}\n/, "")
        .replace("        <AgentFeedbackRow />\n", "");
    case "apps/web/src/components/settings/settingsSearch.ts":
      return source.replace(/  \{\n    id: "(?:telemetry|agent-feedback)",[^]*?\n  \},\n/g, "");
    case "apps/mobile/package.json": {
      const pkg = JSON.parse(source);
      const links = pkg.expo.autolinking;
      links.exclude = [...(links.exclude ?? []), "expo-observe"];
      links.ios.exclude.push("expo-observe");
      return JSON.stringify(pkg, null, 2) + "\n";
    }
    case "apps/mobile/app.config.ts":
      return source
        .replace(
          /\/\/ Compiled into the native project[^]*?"https:\/\/observe.invalid";/,
          'const observeEndpointUrl = "https://observe.invalid";',
        )
        .replace(/    observability: \{\n      tracesUrl:[^]*?\n    \},/, "");
    case "apps/mobile/src/components/RenderErrorBoundary.tsx":
      return source
        .replace('import { Observe } from "expo-observe";\n', "")
        .replace(/    \/\/ A caught render error.*\n    Observe.reportError\(error\);\n/, "")
        .replace("componentDidCatch(error:", "componentDidCatch(_error:");
    case mobile + "observe.ts":
      return `export const crashReportingAvailable = false;
export async function setCrashReportsEnabled(_enabled: boolean) {}
`;
    case mobile + "tracing.ts":
      return source
        .replace(/^import \{ hasTracingPublicConfig, resolveCloudPublicConfig \} .*;\n/m, "")
        .replace(
          /function resolveTracingConfig\(\): TracingConfig \| null \{[^]*?\n\}/,
          "function resolveTracingConfig(): TracingConfig | null { return null; }",
        );
    default:
      if (
        /^(?:apps\/(?:server|desktop|web|mobile|mobile-nitro)|packages\/(?:client-runtime|shared))\/src\/.*\.tsx?$/.test(
          file,
        ) &&
        !file.includes(".test.")
      ) {
        assert.doesNotMatch(
          source,
          /ingest\.t3\.codes|T3CODE_TELEMETRY_HOST|["']expo-observe["']|\/v1\/mobile\/observe/,
          file,
        );
      }
      return source;
  }
}

function verify(read, expect) {
  const legacy = read(analytics).includes("/batch/");
  if (legacy) {
    expect(analytics, "const enabledAtStartup = false;");
    expect(remote, "Effect.succeed<ClientOwnerParams>({})");
  } else {
    expect(environment, 'effectiveTier: "off", lockedBy: "environment", lockDetail: "Talos"');
    expect(analytics, "record: () => Effect.succeed(false)");
    assert.doesNotMatch(read(analytics), /HttpClient|ingestHost|getTelemetryIdentity/);
    expect("apps/server/src/telemetry/HealthTelemetry.ts", "updateSettled: () => Effect.void");
    expect(remote, "for (const name of CLIENT_ANALYTICS_PARAMS) url.searchParams.delete(name);");
    assert.doesNotMatch(
      read("apps/web/src/appInit.tsx"),
      /startTelemetry|startClientErrorReporting/,
    );
    expect("apps/web/src/cloud/publicConfig.ts", 'clientTelemetryTier = "off";');
  }
  assert.match(read(environment), /export const isRelayTracingEnabled = [^;]+=> false;/);
  expect("apps/web/src/cloud/publicConfig.ts", "resolveRelayTracingConfig() { return null; }");
  expect("apps/server/src/serverSettings.ts", 'agentFeedback: { mode: "off" as const }');
  expect("apps/server/src/environment/ServerEnvironment.ts", "agentFeedback: false,");
  assert.doesNotMatch(read("apps/server/src/binCli.ts"), /feedbackCommand|name: "feedback"/);
  assert.doesNotMatch(read(remote), /hashTelemetryId|AnalyticsDevice/);
  assert.doesNotMatch(
    read("apps/web/src/components/settings/SettingsPanels.tsx"),
    /TelemetrySettings|AgentFeedbackRow/,
  );
  assert.doesNotMatch(
    read("apps/web/src/components/settings/settingsSearch.ts"),
    /id: "(telemetry|agent-feedback)"/,
  );
  assert.doesNotMatch(
    read("apps/web/src/components/onboarding/WelcomePage.tsx"),
    /TelemetryNotice/,
  );
  expect(mobile + "observe.ts", "crashReportingAvailable = false");
  expect(mobile + "tracing.ts", "resolveTracingConfig(): TracingConfig | null { return null; }");
  assert.doesNotMatch(read("apps/mobile/src/components/RenderErrorBoundary.tsx"), /expo-observe/);
  assert.doesNotMatch(read("apps/mobile/app.config.ts"), /\/v1\/mobile\/observe|api\.axiom\.co/);
  const links = JSON.parse(read("apps/mobile/package.json")).expo.autolinking;
  for (const config of [links, links.ios]) assert.ok(config.exclude.includes("expo-observe"));
}

module.exports = { transform, verify };
