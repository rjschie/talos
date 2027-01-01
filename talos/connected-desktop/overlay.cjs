const assert = require("node:assert/strict");
const fs = require("node:fs");
const template = (name) => fs.readFileSync(__dirname + "/" + name + ".ts.template", "utf8");

module.exports = (file, source) => {
  let text = source;
  const replace = (anchor, value) => {
    assert.ok(text.includes(anchor), file + ": missing " + anchor);
    text = text.replace(anchor, () => value);
  };
  const before = (anchor, value) => replace(anchor, value + "\n" + anchor);
  switch (file) {
    case "apps/desktop/src/updates/DesktopUpdates.test.ts":
      text =
        `import type { ConnectedDesktopRequest } from "@t3tools/contracts/server";
import { handleDesktopUpdate } from "../app/DesktopAppActivation.ts";
` +
        text +
        template("desktop-test");
      break;
    case "packages/client-runtime/src/state/server.test.ts":
      before("  diagnosticsHistorySinceTimestamp,", "  discoverDesktops, prepareDesktops,");
      text += template("runtime-test");
      break;
    case "apps/web/src/components/sidebar/SidebarUpdatePill.browser.test.tsx":
      before("        hasUpdates: mocks.hasUpdates,", "        refreshDesktops: async () => {},");
      break;
    case "apps/web/src/components/sidebar/SidebarUpdatePill.tsx":
      replace(
        "[appCheck, checkProviderUpdates({ quiet: true })]",
        "[appCheck, everything.refreshDesktops(true), checkProviderUpdates({ quiet: true })]",
      );
      replace(
        "[appCheck, providersChecked]",
        "[appCheck, everything.refreshDesktops(true), providersChecked]",
      );
      break;
    case "apps/web/src/components/sidebar/UpdateEverythingDialog.tsx":
      before(
        "                      {row.app === null && row.skipped",
        `                      {row.desktopVersion ? <span className="block">{m(APP_LABELS["desktop-app"])} {row.desktopVersion}</span> : null}`,
      );
      replace(
        "row.app !== null ? m(APP_LABELS[row.app])",
        'row.app !== null && !(row.desktopVersion && row.app === "desktop-app") ? m(APP_LABELS[row.app])',
      );
      break;
    case "apps/web/src/components/sidebar/updateEverything.logic.ts":
      before('  readonly app: "this-app"', "  readonly desktopVersion?: string;");
      before(
        "  const done = machines.filter",
        '  if (run.updatingDesktops && active.length === 0) return {tone: "default", label: resolve(msg("Desktop app")), action: null};',
      );
      before('  readonly phase: "updating"', "  readonly updatingDesktops?: boolean;");
      before(
        '    run.machines.every((machine) => machine.result === "done")',
        "    !run.updatingDesktops &&",
      );
      before("  readonly updatedServers: number;", "  readonly desktopLabels?: readonly string[];");
      replace(
        "  const updated = updateTargetsSentence(",
        "  const summary = updateTargetsSentence(",
      );
      before(
        "  const machines = formatConjunctionList(result.restarting",
        `  const updated = [summary, ...(result.desktopLabels ?? [])].filter(Boolean).join(" · ") || null;`,
      );
      break;
    case "apps/web/src/components/sidebar/updateEverythingRun.tsx":
      before(
        "  updatedServers: Schema.Number,",
        "  desktopLabels: Schema.optionalKey(Schema.Array(Schema.String)),",
      );
      before(
        "        updatedServers: result.updatedServers,",
        "        ...(result.desktopLabels ? {desktopLabels: result.desktopLabels} : {}),",
      );
      break;
    case "apps/web/src/components/sidebar/useUpdateEverything.ts":
      replace("import { getMessages, useMessages }", "import { getMessages, msg, useMessages }");
      text =
        `import { useEffect, useEffectEvent, useRef, useState } from "react";
import { discoverDesktops, prepareDesktops, type DesktopTarget } from "@t3tools/client-runtime/state/server";
import type { ConnectedDesktopCommand } from "@t3tools/contracts/server";
` + text;
      before("  const view = describeUpdateEverything(", template("hook"));
      before(
        "  return {\n    hasUpdates:",
        `  const rows = [...view.rows];
  for (const target of desktops) {
    const index = rows.findIndex(row => row.environmentId === target.environmentId);
    const row = rows[index];
    rows[index < 0 ? rows.length : index] = {
      environmentId: target.environmentId, label: target.label, providers: row?.providers ?? [],
      skipped: row?.skipped ?? null, app: row?.app ?? "desktop-app", desktopVersion: target.version,
    };
  }`,
      );
      replace(
        "hasUpdates: servers.length",
        "refreshDesktops, hasUpdates: desktops.length > 0 || servers.length",
      );
      replace(
        "    ...view,",
        `    ...view, rows,
    summary: desktops.length ? [servers.length || providers.machines.length || localUpdateVersion ? view.summary : null, ...desktops.map(d => d.label + " · " + resolve(msg("Desktop app")))].filter(Boolean).join(" · ") : view.summary,`,
      );
      before(
        "        machines: Array.from(machinesById",
        "        updatingDesktops: desktops.length > 0,",
      );
      before(
        "        const outcome = await runUpdateEverything",
        "        const installDesktops = await prepareDesktops(desktops, desktopCall, () => new Promise(resolve => setTimeout(resolve, 1000)));",
      );
      before("        const result = (finished:", template("run"));
      replace(
        "          collectUpdateEverythingResult(",
        "          ({ desktopLabels: desktopLabels.filter((_, i) => desktopResults[i]), ...collectUpdateEverythingResult(",
      );
      replace(
        "              servers: finished,",
        `              servers: [...finished, ...desktopLabels.flatMap((label, i) => desktopResults[i] ? [] : [{ label, outcome: {status: "failed" as const, message: resolve(msg("Update failed"))} }])],`,
      );
      replace(
        "            resolve,\n          );\n        if (",
        "            resolve,\n          )});\n        if (",
      );
      break;

    case "packages/contracts/src/environment.ts":
      before("  serverUpdateStaging:", "  connectedDesktop: Schema.optionalKey(Schema.Boolean),");
      break;
    case "apps/server/src/environment/ServerEnvironment.ts":
      replace(
        "{ serverUpdateStaging: true }",
        "{ serverUpdateStaging: true, connectedDesktop: true }",
      );
      break;
    case "packages/contracts/src/ipc.ts":
      replace(
        "export interface DesktopUpdateState {",
        "export interface DesktopUpdateState {\n  desktopId?: string;",
      );
      replace(
        "export const DesktopUpdateStateSchema = Schema.Struct({",
        "export const DesktopUpdateStateSchema = Schema.Struct({\n  desktopId: Schema.optionalKey(Schema.String),",
      );
      break;
    case "packages/contracts/src/server.ts":
      text += template("contracts");
      break;
    case "packages/contracts/src/rpc.ts":
      before("  ServerSelfUpdateInput,", "  ConnectedDesktopCommand, ConnectedDesktopStatus,");
      before("  serverUpdateServer:", '  serverConnectedDesktop: "server.connectedDesktop",');
      before(
        "const WsServerUpdateServerRpc =",
        `const WsConnectedDesktopRpc = Rpc.make(WS_METHODS.serverConnectedDesktop, {
  payload: ConnectedDesktopCommand, success: ConnectedDesktopStatus,
  error: Schema.Union([ServerSelfUpdateError, EnvironmentAuthorizationError]),
});`,
      );
      before("  WsServerUpdateServerRpc,", "  WsConnectedDesktopRpc,");
      break;
    case "packages/contracts/src/clientRpcPermissions.ts":
      before(
        "  [WS_METHODS.serverReclaimDatabaseSpace]",
        "  [WS_METHODS.serverConnectedDesktop]: AuthEnvironmentMaintainScope,",
      );
      break;
    case "apps/server/src/auth/RpcAuthorization.ts":
      before(
        "  [WS_METHODS.serverUpdateServer]",
        "  [WS_METHODS.serverConnectedDesktop]: AuthEnvironmentMaintainScope,",
      );
      break;
    case "apps/server/src/observability/RpcInstrumentation.ts":
      before(
        "  [WS_METHODS.serverUpdateServer]",
        '  [WS_METHODS.serverConnectedDesktop]: "server",',
      );
      break;
    case "apps/server/src/ws.ts":
      before(
        "          [WS_METHODS.serverUpdateServer]",
        "          [WS_METHODS.serverConnectedDesktop]: (input) => serverSelfUpdate.connectedDesktop(input),",
      );
      break;
    case "packages/client-runtime/src/state/server.ts":
      before(
        "  type ServerSelfUpdateProgressEvent,",
        "  type ConnectedDesktopCommand, type ConnectedDesktopStatus,",
      );
      text += template("runtime");
      before(
        "    stageServerUpdate: createEnvironmentRpcCommand",
        `    connectedDesktop: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:server:connected-desktop",
      tag: WS_METHODS.serverConnectedDesktop,
    }),`,
      );
      break;
    case "apps/server/src/cli/app.ts":
      replace(
        "async function sendDesktopAppActivationRequest(",
        "export async function sendDesktopAppActivationRequest<R extends {readonly requestId:string}>(",
      );
      replace(
        "readonly request: DesktopAppActivationRequest;",
        `readonly request: DesktopAppActivationRequest | import("@t3tools/contracts/server").ConnectedDesktopRequest;
    readonly validate: (value:unknown) => value is R;
    readonly timeoutMs?: number;`,
      );
      replace("): Promise<DesktopAppActivationResponse>", "): Promise<R>");
      replace("readonly response: DesktopAppActivationResponse", "readonly response: R");
      replace("!isDesktopAppActivationResponse(parsed)", "!input.validate(parsed)");
      replace("}, CLI_RESPONSE_TIMEOUT_MS);", "}, input.timeoutMs ?? CLI_RESPONSE_TIMEOUT_MS);");
      replace(
        "{ address: fallbackAddress, userId, request }",
        "{ address: fallbackAddress, userId, request, validate: input.validate }",
      );
      before(
        "        address,\n        userId,",
        "        validate: isDesktopAppActivationResponse,",
      );
      break;
    case "apps/server/src/cloud/selfUpdate.ts":
      text = template("server") + text;
      before(
        "    readonly commitDesktopUpdate:",
        "    readonly connectedDesktop: (input: ConnectedDesktopCommand) => Effect.Effect<ConnectedDesktopStatus, ServerSelfUpdateError>;",
      );
      before("  return ServerSelfUpdate.of({", template("service"));
      before("    commitDesktopUpdate: Effect.fn", "    connectedDesktop,");
      break;
    case "apps/desktop/src/updates/DesktopUpdates.ts":
      before("  const updateStateRef =", "  const desktopId = crypto.randomUUID();");
      replace(
        "getState: Ref.get(updateStateRef),",
        "getState: Ref.get(updateStateRef).pipe(Effect.map(state => ({...state, desktopId}))),",
      );
      break;
    case "apps/desktop/src/app/DesktopAppActivation.ts":
      before("const isDesktopAppActivationRequest =", template("desktop"));
      before(
        "  readonly handle: (request:",
        "  readonly update?: (request: ConnectedDesktopRequest) => Promise<ConnectedDesktopReply>;",
      );
      replace(
        "const finish = (response: DesktopAppActivationResponse)",
        "const finish = (response: DesktopAppActivationResponse | ConnectedDesktopReply)",
      );
      before(
        "      if (!isDesktopAppActivationRequest(parsed))",
        `      if (input.update && isUpdateRequest(parsed)) {
        const request = parsed;
        void input.update(request).then(finish, () => finish(invalidResponse(request.requestId, "Desktop update failed.")));
        return;
      }`,
      );
      before("  const desktopEnvironment = yield*", "  const updates = yield* DesktopUpdates;");
      before(
        "            handle: (request)",
        "            update: request => runPromise(handleDesktopUpdate(updates, request)),",
      );
      break;
  }
  return text;
};
