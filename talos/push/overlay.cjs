const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const template = (file) => fs.readFileSync(path.join(__dirname, file + ".template"), "utf8");

module.exports = function push(file, source) {
  function edit(before, after) {
    assert.ok(source.includes(before), file + ": missing " + before);
    source = source.replace(before, () => after);
  }
  switch (file) {
    case "apps/mobile/src/features/agent-awareness/foregroundNotificationBehavior.ts":
      edit(
        "  const target =",
        '  if (process.env.EXPO_OS === "ios") return SUPPRESS;\n  const target =',
      );
      break;
    case "packages/contracts/src/ipc.ts":
      edit(
        "  revealWindow: () => Promise<void>;",
        "  isSystemActive?: () => Promise<boolean | null>;\n  revealWindow: () => Promise<void>;",
      );
      break;
    case "apps/desktop/src/ipc/channels.ts":
      edit(
        "export const REVEAL_WINDOW_CHANNEL",
        'export const SYSTEM_ACTIVE_CHANNEL = "desktop:system-active";\nexport const REVEAL_WINDOW_CHANNEL',
      );
      break;
    case "apps/desktop/src/ipc/methods/window.ts":
      edit(
        "export const revealWindow =",
        `export const isSystemActive = DesktopIpc.makeIpcMethod({
  channel: IpcChannels.SYSTEM_ACTIVE_CHANNEL,
  payload: Schema.Undefined,
  result: Schema.NullOr(Schema.Boolean),
  handler: () => Effect.sync(() => {
    const state = Electron.powerMonitor.getSystemIdleState(120);
    return state === "unknown" ? null : state === "active";
  }),
});

export const revealWindow =`,
      );
      break;
    case "apps/desktop/src/ipc/DesktopIpcHandlers.ts":
      edit("  revealWindow,", "  isSystemActive,\n  revealWindow,");
      edit(
        "  yield* ipc.handle(revealWindow);",
        "  yield* ipc.handle(isSystemActive);\n  yield* ipc.handle(revealWindow);",
      );
      break;
    case "apps/desktop/src/preload.ts":
      edit(
        "  revealWindow: () =>",
        "  isSystemActive: () => ipcRenderer.invoke(IpcChannels.SYSTEM_ACTIVE_CHANNEL),\n  revealWindow: () =>",
      );
      break;
    case "packages/contracts/src/background.ts":
      for (const key of ["ClientActivityReportInput", "ClientActivityLease"]) {
        const start = "export const " + key + " = Schema.Struct({";
        edit(
          start,
          start +
            '\n  desktopAlerts: Schema.optionalKey(Schema.Literals(["all", "attention", "away"])),',
        );
      }
      break;
    case "apps/server/src/background/BackgroundPolicy.ts":
      edit(
        "      recentlyInteracted: input.recentlyInteracted,",
        `      recentlyInteracted: input.recentlyInteracted,
      ...(input.desktopAlerts !== undefined ? { desktopAlerts: input.desktopAlerts } : {}),`,
      );
      break;
    case "apps/web/src/components/ThreadNotificationCoordinator.tsx":
      source = 'import { monitorDesktopAlerts } from "../lib/documentActivity";\n' + source;
      edit(
        "  const onSettings = () => {",
        `  const coverage = monitorDesktopAlerts(() => {
    const { notificationMode, notificationsOnlyWhenNeeded } = getClientSettings();
    if (!hasDesktopNotifications(notificationMode) ||
        typeof Notification === "undefined" || Notification.permission !== "granted") return undefined;
    return resolveThreadAlertKinds(notificationsOnlyWhenNeeded).notifyOnCompletion ? "all" : "attention";
  });
  const onSettings = () => {
    coverage.refresh();`,
      );
      edit("    unsubscribeSettings();", "    coverage.stop();\n    unsubscribeSettings();");
      break;
    case "apps/web/src/lib/documentActivity.ts":
      return source + template("desktop.ts") + template("coverage.ts");
    case "apps/web/src/lib/backgroundActivityReporter.ts":
      source =
        'import { desktopAlerts, subscribeDesktopAlerts, desktopIsIdle, subscribeDesktopInput } from "./documentActivity";\n' +
        source;
      edit(
        "    clientKind: resolveClientKind(),",
        "    clientKind: resolveClientKind(),\n    ...(desktopAlerts !== undefined ? { desktopAlerts } : {}),",
      );
      edit(
        "    report.recentlyInteracted,",
        "    report.recentlyInteracted,\n    report.desktopAlerts,",
      );
      edit(
        "recentlyInteracted: wasRecentlyInteracted(",
        "recentlyInteracted: window.desktopBridge ? !desktopIsIdle(window) : wasRecentlyInteracted(",
      );
      edit(
        "    let lastInteractionAtMs =",
        "    let stopDesktopInput: (() => void) | undefined;\n    let lastInteractionAtMs =",
      );
      edit(
        '        window.addEventListener("pointermove", recordInteraction);',
        `        if (window.desktopBridge) {
          const stopInput = subscribeDesktopInput(window, requestReport);
          const stopAlerts = subscribeDesktopAlerts(requestReport);
          stopDesktopInput = () => { stopInput(); stopAlerts(); };
          return;
        }
        window.addEventListener("pointermove", recordInteraction);`,
      );
      edit(
        "          retainedScopeListeners.delete(requestReport);",
        "          stopDesktopInput?.();\n          retainedScopeListeners.delete(requestReport);",
      );
      break;
    case "apps/web/src/components/chat/ThreadVisitWatermark.tsx":
      edit(
        "import { getDocumentActivity,",
        "import { desktopAlerts, subscribeDesktopAlerts, desktopIsIdle, subscribeDesktopInput, getDocumentActivity,",
      );
      edit(
        "return activity.visible && activity.focused;",
        'return activity.visible && activity.focused && desktopAlerts !== "away" && !desktopIsIdle(view);',
      );
      edit(
        "      get.addFinalizer(subscribeDocumentActivity",
        "      get.addFinalizer(subscribeDesktopAlerts(() => get.setSelf(isViewed())));\n      get.addFinalizer(subscribeDesktopInput(view, () => get.setSelf(isViewed())));\n      get.addFinalizer(subscribeDocumentActivity",
      );
      break;
    case "apps/server/src/talos/push.ts":
      return template("server.ts");
    case "apps/mobile/src/features/settings/TalosNotifications.tsx":
      return template("mobile.tsx");
    case "packages/contracts/src/environmentHttp.ts":
      edit(
        'HttpApiEndpoint.post("talosPush", "/api/talos/push", {\n      headers: OptionalBearerHeaders,\n      payload: Schema.Struct({',
        `HttpApiEndpoint.post("talosPush", "/api/talos/push", {
      headers: OptionalBearerHeaders,
      payload: Schema.Struct({
        showThreadTitles: Schema.optionalKey(Schema.Boolean),
        onlyWhenNeeded: Schema.optionalKey(Schema.Boolean),`,
      );
      // A null device tells older hosts to unregister. They must reject grants instead.
      edit(
        "device: Schema.NullOr(Schema.String.check(Schema.isPattern(/^([0-9a-f]{2}){1,256}$/))),",
        "device: Schema.NullOr(Schema.String.check(Schema.isPattern(/^(?:([0-9a-f]{2}){1,256}|grant:[0-9a-f]{64})$/))),",
      );
      edit(
        "success: Schema.Struct({ enabled: Schema.Boolean }),\n      error: EnvironmentHttpCloudErrors,",
        'success: Schema.Struct({ enabled: Schema.Boolean, reason: Schema.optionalKey(Schema.Literals(["invite", "configuration"])) }),\n      error: EnvironmentHttpCloudErrors,',
      );
      break;
    case "apps/server/src/cloud/http.ts":
      edit(
        "registerDevice(secrets, session.sessionId, payload.device)",
        "registerDevice(secrets, session.sessionId, payload.device, payload.onlyWhenNeeded, payload.showThreadTitles)",
      );
      break;
    case "apps/server/src/orchestration-v2/ProjectionStore.ts":
      edit(
        'export type AgentAwarenessThread = ProjectThreadAwarenessV2Input["thread"] &',
        'export type AgentAwarenessThread = ProjectThreadAwarenessV2Input["thread"] & Partial<Pick<OrchestrationV2ThreadShell, "lastVisitedAt">> &',
      );
      edit(
        "Effect.map((state): AgentAwarenessThread => ({",
        "Effect.map((state): AgentAwarenessThread => ({\n              lastVisitedAt: state.thread.lastVisitedAt,",
      );
      break;
    case "apps/server/src/relay/AgentAwarenessRelay.ts":
      source =
        'import { BackgroundPolicy } from "../background/BackgroundPolicy.ts";\nimport { ServerSettingsService } from "../serverSettings.ts";\n' +
        source;
      edit(
        "  const push = makePush(secrets);",
        `  const push = makePush(secrets);
  const settings = yield* Effect.serviceOption(ServerSettingsService);
  const background = yield* Effect.serviceOption(BackgroundPolicy);
  const pendingPush = new Set<string>();`,
      );
      edit(
        'if (Option.isNone(auth) || Option.isNone(yield* secrets.get("talos-push"))) return;',
        `if (Option.isNone(auth) || (Option.isNone(yield* secrets.get("talos-push")) && Option.isNone(yield* secrets.get("talos-invited")))) return;
    const sessions = auth.value.listSessions();`,
      );
      edit(
        "    yield* push({\n      environmentId,\n      threadId,\n      phase: state.phase,\n      identity,\n      timestamp,\n      sessions: auth.value.listSessions(),\n    });",
        template("delay.ts"),
      );
      break;
    case "packages/client-runtime/src/state/threadVisits.ts":
      edit(
        "interface VisitedShell {",
        `interface VisitedShell {
  readonly hasPendingApprovals?: boolean;
  readonly hasPendingUserInput?: boolean;
  readonly pendingSubagentRequest?: unknown;`,
      );
      edit(
        "      hasUnseenCompletion ||",
        `      hasUnseenCompletion ||
      shell.hasPendingApprovals ||
      shell.hasPendingUserInput ||
      shell.pendingSubagentRequest != null ||`,
      );
      break;
    case "apps/mobile/src/features/threads/ThreadDetailScreen.tsx":
      edit(
        "  useAtomMount(threadStreamHaptics(threadRef));",
        "  useAtomMount(threadVisitTracker(threadRef));\n  useAtomMount(threadStreamHaptics(threadRef));",
      );
      edit(
        `  // Showing the thread counts as viewing it, before its live shell arrives too.
  useAtomMount(
    threadVisitTracker(
      showContent && !props.draftMode
        ? { environmentId: props.environmentId, threadId: props.selectedThread.id }
        : null,
    ),
  );
`,
        "",
      );
      edit(
        "<ThreadViewEffects threadRef={props.selectedThreadDetailRef} />",
        "<ThreadViewEffects threadRef={showContent && !props.draftMode ? props.selectedThreadDetailRef : null} />",
      );
      break;
    case "apps/mobile-nitro/src/features/thread/ThreadScreen.tsx":
      source =
        `import { appThreadOpens } from "@t3tools/client-runtime/state/thread-search";
import { createThreadVisitTracker } from "@t3tools/client-runtime/state/thread-visits";
` + source;
      edit("import { useIsFocused }", "import { useAppForeground, useIsFocused }");
      edit(
        "import { environmentPresentations }",
        "import { environmentCatalog, environmentPresentations }",
      );
      edit("  visitThread,\n", "");
      edit(
        "export function ThreadScreen(",
        `const trackVisit = createThreadVisitTracker({
  threadOpens: appThreadOpens,
  threadShellAtom: environmentThreadShells.threadShellAtom,
  sessionGenerationAtom: environmentCatalog.sessionGenerationAtom,
  visit: threadEnvironment.visit,
});

export function ThreadScreen(`,
      );
      edit(
        `  useEffect(() => {
    void visitThread(threadRef);
  }, [threadRef]);

  const focused = useIsFocused();`,
        `  const focused = useIsFocused();
  const foreground = useAppForeground();
  useAtomMount(trackVisit(focused && foreground && inspectorPreview === undefined ? threadRef : null));`,
      );
      break;
  }
  const locale = file.match(/^apps\/mobile\/src\/i18n\/translations\/([^/]+)\.json$/)?.[1];
  if (locale) {
    const catalog = JSON.parse(source);
    for (const [key, values] of Object.entries(require("./messages.json"))) {
      assert.ok(values[locale], "Missing push translation for " + locale);
      catalog[key] = values[locale];
    }
    return JSON.stringify(catalog, null, 2) + "\n";
  }
  return source;
};
