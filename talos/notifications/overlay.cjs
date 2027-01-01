const fs = require("node:fs");
const assert = require("node:assert/strict");
const path = require("node:path");
const template = (name) => fs.readFileSync(path.join(__dirname, name + ".template"), "utf8");

function transform(file, source) {
  function edit(before, after) {
    assert.ok(source.includes(before), file + ": missing " + before);
    source = source.replace(before, () => after);
  }
  switch (file) {
    case "apps/server/benchmarks/transferBudgetV2.integration.test.ts":
      edit(
        "OrchestrationV2SubscribeShellInput, ShellResumeField",
        'OrchestrationV2SubscribeShellInput, ShellResumeField | "desktopAlerts"',
      );
      edit(
        "    ...CLIENT_SHELL_SUBSCRIPTION,\n    ...resume,\n  });",
        '    ...CLIENT_SHELL_SUBSCRIPTION,\n    ...resume,\n  }).pipe(Stream.filter((item) => item.kind !== "agent-alert"));',
      );
      break;
    case "apps/server/benchmarks/wireTransferBenchmark.integration.test.ts":
      edit(
        'OrchestrationV2SubscribeShellInput,\n    "afterSequence"',
        'OrchestrationV2SubscribeShellInput,\n    "desktopAlerts" | "afterSequence"',
      );
      edit(
        "Stream.runForEach((item) => Queue.offer(shellQueue, item)),",
        'Stream.filter((item) => item.kind !== "agent-alert"),\n        Stream.runForEach((item) => Queue.offer(shellQueue, item)),',
      );
      break;
    case "apps/server/src/provider/agentContextBudget.json": {
      // Measured after Talos branding and tool registration, relative to the upstream budget.
      const budget = JSON.parse(source);
      budget.claudeSystemAppendBytes += 104;
      budget.codexAdditionalContextBytes += 111;
      budget.mcpToolListJsonBytes += 470;
      return JSON.stringify(budget, null, 2) + "\n";
    }
    case "apps/server/src/provider/AgentContextBudget.test.ts":
      source = 'import { ThreadAlerts, makeAlerts } from "../talos/ThreadAlerts.ts";\n' + source;
      edit(
        "McpHttpServer.layerTools.pipe(",
        "McpHttpServer.layerTools.pipe(\n  Layer.provide(Layer.succeed(ThreadAlerts, makeAlerts())),",
      );
      break;
    case "packages/contracts/src/settings.ts":
      for (const field of [
        "snoozePresets: SnoozePresetSettings.pipe(",
        "snoozePresets: Schema.optionalKey(SnoozePresetSettings),",
      ])
        edit(field, "completionThreadIds: Schema.optionalKey(Schema.Array(ThreadId)),\n  " + field);
      break;
    case "packages/client-runtime/src/state/threadAlertKinds.ts":
      source += template("runtime.ts");
      break;
    case "packages/client-runtime/src/state/environmentShells.ts":
      source =
        'import { alertSubscription, receiveAlert } from "./threadAlertKinds.ts";\nimport type { AgentAlert } from "@t3tools/contracts/orchestrationV2";\n' +
        source;
      edit("const omission = {", "const omission = {\n          ...alertSubscription(),");
      edit(
        "[ShellSubscribeInput, OrchestrationV2ShellStreamItem]",
        "[ShellSubscribeInput, OrchestrationV2ShellStreamItem | AgentAlert]",
      );
      edit(
        `entries.flatMap(([input, item]) =>
          input === subscription.input ? [item] : [],
        )`,
        `entries.flatMap(([input, item]) => {
          if (input !== subscription.input) return [];
          if (item.kind !== "agent-alert") return [item];
          receiveAlert(environmentId, item);
          return [];
        })`,
      );
      break;
    case "apps/web/src/components/BranchToolbar.tsx":
      edit(
        "(showGitControls || !showMachine || machineRowHidden)",
        "(isServerThread || showGitControls || !showMachine || machineRowHidden)",
      );
      edit(
        "interface RunContextSelectorProps {",
        template("dialog.tsx") +
          "\ninterface RunContextSelectorProps {\n  editThreadId?: ThreadId;",
      );
      edit(
        "  envModeLocked,\n  environmentId,",
        "  envModeLocked,\n  editThreadId,\n  environmentId,",
      );
      edit(
        "  if (isLocked) {",
        `  if (mode === "workspace" && editThreadId) {
    return (
      <ThreadDetailsEditor environmentId={environmentId} threadId={editThreadId} onContextMenu={handleContextMenu}>
        <WorkspaceIcon className={THREAD_DETAILS_PANEL_ICON_CLASS} aria-hidden />
        <ComposerContextLabel displayMode="panel">{workspaceLabel}</ComposerContextLabel>
      </ThreadDetailsEditor>
    );
  }
  if (isLocked) {`,
      );
      edit(
        '<RunContextSelector {...runContextProps} mode="workspace" />',
        '<RunContextSelector {...runContextProps} mode="workspace" {...(isServerThread ? { editThreadId: threadId } : {})} />',
      );
      break;
    case "apps/web/src/components/ThreadNotificationCoordinator.tsx":
      source =
        'import { registerDesktopAlerts } from "@t3tools/client-runtime/state/thread-alert-kinds";\nimport { readEnvironmentSettings } from "../hooks/useSettings";\n' +
        source;
      edit(
        "    m: MessageResolver,\n  ) => {",
        "    m: MessageResolver,\n    message?: string,\n  ) => {",
      );
      edit(
        'kind === "completion" &&\n      !resolveThreadAlertKinds(notificationsOnlyWhenNeeded).notifyOnCompletion',
        `message === undefined && kind === "completion" &&
      !resolveThreadAlertKinds(notificationsOnlyWhenNeeded).notifyOnCompletion &&
      !readEnvironmentSettings(environmentId).completionThreadIds?.includes(thread.id)`,
      );
      edit(
        'const title =\n      kind === "completion"',
        'const title = message !== undefined ? thread.title :\n      kind === "completion"',
      );
      edit(
        "if (isThreadPopoutFocused(threadRef))",
        "if (!message && isThreadPopoutFocused(threadRef))",
      );
      edit(
        "(!isOnScreen(environmentId, thread) || isThreadPoppedOut(threadRef))",
        "(message || !isOnScreen(environmentId, thread) || isThreadPoppedOut(threadRef))",
      );
      edit("description: thread.title,", "description: message ?? thread.title,");
      edit("body: thread.title,", "body: message ?? thread.title,");
      edit(
        '(document.visibilityState === "visible" && document.hasFocus()) ||',
        '(!message && document.visibilityState === "visible" && document.hasFocus()) ||',
      );
      edit(
        "  const unsubscribeRoute =",
        `  const stopAlerts = registerDesktopAlerts((environmentId, alert) => {
    void getMessages().then((m) => {
      const state = watched.get(environmentId)?.previous.get(alert.threadId);
      if (state) present(environmentId, state, "completion", m, alert.message);
    });
  });
  const unsubscribeRoute =`,
      );
      edit("    unsubscribeRoute();", "    stopAlerts();\n    unsubscribeRoute();");
      break;

    case "packages/contracts/src/orchestrationV2.ts":
      edit(
        "export const OrchestrationV2SubscribeShellInput = Schema.Struct({",
        `export const AgentAlert = Schema.Struct({
  kind: Schema.Literal("agent-alert"),
  threadId: ThreadId,
  message: TrimmedNonEmptyString.check(Schema.isMaxLength(240)),
});
export type AgentAlert = typeof AgentAlert.Type;

export const OrchestrationV2SubscribeShellInput = Schema.Struct({
  desktopAlerts: Schema.optionalKey(Schema.Literal(true)),`,
      );
      edit(
        "output: OrchestrationV2ShellStreamItem,",
        "output: Schema.Union([AgentAlert, OrchestrationV2ShellStreamItem]),",
      );
      break;
    case "apps/server/src/server.ts":
      source = 'import * as ThreadAlerts from "./talos/ThreadAlerts.ts";\n' + source;
      edit(
        "Layer.provide(CloudLink.layer.pipe(",
        "Layer.provide(ThreadAlerts.layer),\n      Layer.provide(CloudLink.layer.pipe(",
      );
      break;
    case "apps/server/src/ws.ts":
      source = 'import { ThreadAlerts } from "./talos/ThreadAlerts.ts";\n' + source;
      edit(
        "Stream.unwrap(subscribeOrchestrationV2Shell(input)),",
        `Stream.unwrap(Effect.gen(function* () {
          const shell = yield* subscribeOrchestrationV2Shell(input);
          if (!input.desktopAlerts) return shell;
          const alerts = yield* Effect.serviceOption(ThreadAlerts);
          return Option.isNone(alerts) ? shell :
            Stream.merge(shell, alerts.value.subscribe(), { haltStrategy: "left" });
        })),`,
      );
      break;
    case "apps/server/src/mcp/toolkits/message/tools.ts":
      source =
        'import { ThreadAlerts } from "../../../talos/ThreadAlerts.ts";\nimport { AgentAlert } from "@t3tools/contracts/orchestrationV2";\n' +
        source;
      edit(
        "export const MessageToolkit = Toolkit.make(SendToUserTool);",
        `const NotifyUserTool = Tool.make("notify_user", {
  description: "Notify connected Talos desktop and web clients with a link to this thread only when asked. For 'notify me when done', call once after finishing. Never include secrets. Returns the connected client count, not proof of display.",
  parameters: Schema.Struct({ message: AgentAlert.fields.message, device: Schema.optional(Schema.Literal("desktop")) }),
  success: Schema.Struct({ desktop: Schema.Number }),
  failure: OrchestratorMcpFailure,
  failureMode: "return",
  dependencies: [McpInvocationContext.McpInvocationContext, ThreadManagementService.ThreadManagementService, ThreadAlerts],
})
  .annotate(Tool.Title, "Notify the user")
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, true)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

export const MessageToolkit = Toolkit.make(SendToUserTool, NotifyUserTool);`,
      );
      break;
    case "apps/server/src/mcp/toolkits/message/handlers.ts":
      source =
        `import { ThreadAlerts } from "../../../talos/ThreadAlerts.ts";
import { McpInvocationContext } from "../../McpInvocationContext.ts";
import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
` + source;
      edit(
        "const handlers = {",
        `const handlers = {
  notify_user: McpToolAccess.actsAsCaller((input) => Effect.gen(function* () {
    const { thread } = yield* McpInvocationContext;
    if (!thread) return yield* new OrchestratorMcpFailure({ code: "thread_credential_required", message: "Requires a thread." });
    const result = yield* (yield* ThreadAlerts).notify({
      threadId: thread.threadId, message: input.message,
    });
    if (!result.desktop)
      return yield* new OrchestratorMcpFailure({ code: "provider_unavailable", message: "No connected Talos desktop or web client." });
    return result;
  })),`,
      );
      break;
    case "packages/shared/src/t3McpToolPresentation.ts":
      edit(
        "  send_to_user: tool(",
        '  notify_user: tool(["Send", "Sending", "Sent", "a notification"], "send-to-user"),\n  send_to_user: tool(',
      );
      break;
    case "apps/web/src/components/ThreadNotificationCoordinator.badge.browser.test.ts":
      source =
        'import { receiveAlert } from "@t3tools/client-runtime/state/thread-alert-kinds";\n' +
        source;
      edit("  onlyWhenNeeded: false,", '  onlyWhenNeeded: false,\n  exception: "",');
      edit(
        "  state.onlyWhenNeeded = false;",
        '  state.onlyWhenNeeded = false;\n  state.exception = "";',
      );
      edit(
        "  getClientSettings: (()",
        '  readEnvironmentSettings: ((id: string) => ({ completionThreadIds: state.exception === id ? ["thread"] : [] })) as never,\n  getClientSettings: (()',
      );
      source += template("web.test.ts");
      break;
    case "apps/server/src/mcp/toolkits/core.test.ts":
      source =
        'import * as Stream from "effect/Stream";\nimport * as Fiber from "effect/Fiber";\n' +
        source +
        template("mcp.test.ts");
      source = 'import { ThreadAlerts, makeAlerts } from "../../talos/ThreadAlerts.ts";\n' + source;
      edit(
        "McpHttpServer.layerMessageToolkit.pipe(",
        "McpHttpServer.layerMessageToolkit.pipe(\n        Layer.provide(Layer.succeed(ThreadAlerts, makeAlerts())),",
      );
      break;
  }
  return source;
}
module.exports = { transform, template };
