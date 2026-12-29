// Only the main desktop window can request an import. No paths come from the renderer.
const request = `
import { dialog as importDialog } from "electron";

export const importT3History = makeIpcMethod({
  channel: "talos:import-history",
  payload: Schema.Void,
  result: Schema.Void,
  handler: Effect.fn("talos.importHistory")(function* () {
    const env = yield* DesktopEnvironment.DesktopEnvironment;
    const lifecycle = yield* DesktopLifecycle.DesktopLifecycle;
    const source = env.path.join(env.homeDirectory, ".t3", "userdata");
    const confirmed = yield* Effect.sync(() => {
      try {
        require("../../../../../talos/desktop-import.cjs").checkSource(source, env.stateDir);
      } catch (error) {
        importDialog.showErrorBox("Cannot import from T3 Code", String(error));
        return false;
      }
      return importDialog.showMessageBoxSync({
        type: "warning", title: "Import from T3 Code",
        message: "Import T3 Code history and preferences?",
        detail: "Finish active work and quit T3 Code first. Talos will restart, back up this profile and add projects, new threads and attachments from " + source + ". Threads already in Talos are skipped, including later T3 messages in them. Talos keeps customized preferences and shortcuts. T3 fills missing settings and replaces stock defaults. Talos adds missing actions with automatic runs off. Commands and preview URLs may contain secrets. Talos keeps its accounts, credentials, permissions and pairings. Imported schedules start paused. T3 Code stays unchanged.",
        buttons: ["Cancel", "Import and restart"], defaultId: 0, cancelId: 0,
      }) === 1;
    });
    if (confirmed) yield* lifecycle.relaunch("talos-import-history");
  }),
});
`;

const finish = `
      if (reason === "talos-import-history") {
        yield* Effect.sync(() => {
          const { dialog } = require("electron");
          try {
            const { backup, added, skipped } = require("../../../../talos/desktop-import.cjs").mergeHistory(
              environment.path.join(environment.homeDirectory, ".t3", "userdata"), environment.stateDir,
            );
            dialog.showMessageBoxSync({
              type: "info", title: "Talos", message: "T3 Code import complete",
              detail: "Threads added: " + added + ". Already in Talos: " + skipped + ". Backup: " + backup,
            });
          } catch (error) {
            dialog.showErrorBox("Talos import failed", String(error));
          }
        });
      }
`;

const button =
  '<Button variant="outline" size="sm" onClick={() => void window.desktopBridge?.importT3History?.()}>Import from T3 Code</Button>';
const welcome =
  '{window.desktopBridge?.importT3History && <div className="my-4">' + button + "</div>}";

module.exports = function addHistoryImport(file, text) {
  switch (file) {
    case "packages/contracts/src/ipc.ts":
      return text.replace(
        "getHostEnvironmentId?:",
        "importT3History?: () => Promise<void>;\n  getHostEnvironmentId?:",
      );
    case "apps/desktop/src/preload.ts":
      return text.replace(
        "getHostEnvironmentId: ()",
        'importT3History: () => ipcRenderer.invoke("talos:import-history"),\n  getHostEnvironmentId: ()',
      );
    case "apps/desktop/src/ipc/methods/localEnvironment.ts":
      return text + request;
    case "apps/desktop/src/ipc/DesktopIpcHandlers.ts":
      return text
        .replace("  getHostEnvironmentId,", "  importT3History, getHostEnvironmentId,")
        .replace(
          "yield* ipc.handle(getHostEnvironmentId);",
          "yield* ipc.handle(importT3History);\n  yield* ipc.handle(getHostEnvironmentId);",
        );
    case "apps/desktop/src/app/DesktopLifecycle.ts":
      return text.replace(
        /if \(environment\.isDevelopment(?: && !channelSwitch)?\)/,
        finish + "      $&",
      );
    case "apps/web/src/components/onboarding/WelcomePage.tsx":
      if (!text.includes("{projectsOpen ? ("))
        return text.replace(
          "<AgentsSection\n",
          "{isPrimary && <>" + welcome + "</>}\n            <AgentsSection\n",
        );
      return text.replace(
        "{projectsOpen ? (",
        `{isPrimary && window.desktopBridge?.importT3History && (
        <WelcomeSection title="History">
          <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
            <div className="flex-1">
              <p className="text-sm font-medium">Bring over T3 Code history</p>
              <p className="text-xs text-muted-foreground">Copy projects, threads, attachments, actions, preferences and keyboard shortcuts.</p>
            </div>
            ${button}
          </div>
        </WelcomeSection>
      )}
      {projectsOpen ? (`,
      );
    case "apps/web/src/components/onboarding/DesktopSignInStep.tsx":
      return text.replace("</h1>", "</h1>" + welcome);
    case "apps/web/src/components/settings/SettingsPanels.tsx":
      return text.replace(
        "<MobileAppSettingsRow />",
        '<MobileAppSettingsRow />\n        {window.desktopBridge?.importT3History && <SettingsRow title="T3 Code history" description="Back up Talos, add new threads and actions, and import preferences and keyboard shortcuts." control={' +
          button +
          "} />}",
      );
    default:
      return text;
  }
};
