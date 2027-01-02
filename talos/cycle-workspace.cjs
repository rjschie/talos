const assert = require("node:assert/strict");

const labels = {
  en: "Composer: Cycle Workspace",
  de: "Eingabefeld: Arbeitsbereich wechseln",
  es: "Cuadro de mensaje: cambiar de espacio de trabajo",
  fr: "Zone de saisie : changer d’espace de travail",
  ja: "入力欄: ワークスペースを切り替え",
  ko: "입력창: 작업 영역 전환",
  pl: "Composer: Przełącz obszar roboczy",
  "pt-BR": "Editor: alternar workspace",
  ru: "Поле ввода: переключить рабочую область",
  sv: "Inmatningsfält: växla arbetsyta",
  zh: "输入框：循环切换工作区",
};

module.exports = function cycleWorkspace(file, source) {
  const locale = file.match(/^apps\/web\/src\/i18n\/translations\/(.+)\.json$/)?.[1];
  if (locale && labels[locale]) {
    return source.replace("{", '{\n  "6796e7d53c62634b": ' + JSON.stringify(labels[locale]) + ",");
  }
  function edit(before, after) {
    assert.ok(source.includes(before), file + ": missing " + before);
    source = source.replace(before, after);
  }
  switch (file) {
    case "packages/contracts/src/keybindings.ts":
      edit('"composer.workspace",', '$&\n  "composer.cycleWorkspace",');
      break;
    case "apps/web/src/components/settings/KeybindingsSettings.logic.ts":
      edit(
        '"composer.workspace": msg("Composer: Workspace"),',
        `$&\n  "composer.cycleWorkspace": msg("${labels.en}"),`,
      );
      break;
    case "apps/web/src/components/ChatView.tsx":
      edit(
        '"composer.cycleHost": ({ event }) => {',
        `"composer.cycleWorkspace": ({ event }) => {
        if (
          !workspaceModesOffered ||
          workspaceLocked ||
          multipleModelSelections !== null ||
          (!isLocalDraftThread && !canOverrideServerThreadEnvMode)
        ) return false;
        if (!event.repeat) onEnvModeChangeStable(envMode === "local" ? "worktree" : "local");
      },
      $&`,
      );
      break;
    case "apps/mobile/src/features/keyboard/hardwareKeyboardCommands.ts":
    case "apps/mobile-nitro/src/features/keyboard/hardwareKeyboardCommands.logic.ts":
      edit('| "cycleHost"', '$&\n  | "cycleWorkspace"');
      break;
    case "apps/mobile/src/features/threads/NewTaskDraftScreen.tsx":
      edit(
        "useHardwareKeyboardCommand(cycleEnvironmentCommands, cycleEnvironment);",
        `$&
  const canCycleWorkspace =
    flow.canChooseWorkspace && !isComposerInteractionLocked && (flow.isGitRepo || flow.tracksGitRepositories);
  const cycleWorkspace = () => flow.setWorkspaceMode(flow.workspaceMode === "local" ? "worktree" : "local");
  useHardwareKeyboardCommand(canCycleWorkspace ? "cycleWorkspace" : [], cycleWorkspace);`,
      );
      edit(
        "disabled={isComposerInteractionLocked || !(flow.isGitRepo || flow.tracksGitRepositories)}",
        "disabled={!canCycleWorkspace}",
      );
      edit(
        'onPress={() => flow.setWorkspaceMode(flow.workspaceMode === "local" ? "worktree" : "local")}',
        "onPress={cycleWorkspace}",
      );
      break;
    case "apps/mobile-nitro/src/features/newChat/NewChatScreen.tsx":
      edit(
        "import { MACHINE_SYMBOLS }",
        'import { useHardwareKeyboardCommand } from "../keyboard/hardwareKeyboardCommands.ts";\n$&',
      );
      edit(
        'const worktree = workspaceMode === "worktree";',
        `$&
  const cycleWorkspace = () => updateNewChat({ workspaceMode: worktree ? "local" : "worktree" });
  useHardwareKeyboardCommand(!isScratchDraft && context.canWorktree ? "cycleWorkspace" : [], cycleWorkspace);`,
      );
      edit(
        'onPress: () => updateNewChat({ workspaceMode: worktree ? "local" : "worktree" }),',
        "onPress: cycleWorkspace,",
      );
      break;
    case "apps/mobile/modules/t3-native-controls/ios/T3KeyboardCommandsModule.swift":
      edit(
        'enabledCommand("cycleHost"',
        'enabledCommand("cycleWorkspace", input: "x", modifiers: [.command, .shift], action: #selector(cycleWorkspace), title: "Cycle Workspace"),\n      $&',
      );
      edit(
        "@objc private func cycleHost()",
        '@objc private func cycleWorkspace() { emit("cycleWorkspace") }\n  $&',
      );
      break;
    case "apps/mobile-nitro/Modules/T3UIKit/ios/HardwareKeyboardManager.swift":
      edit(
        'add("cycleHost"',
        'add("cycleWorkspace", "x", [.command, .shift], "Cycle Workspace")\n    $&',
      );
      break;
    case "apps/mobile/modules/t3-native-controls/android/src/main/java/expo/modules/t3nativecontrols/T3KeyboardCommandsModule.kt":
      edit(
        "event.keyCode == KeyEvent.KEYCODE_H",
        'event.keyCode == KeyEvent.KEYCODE_X && event.isShiftPressed && !event.isAltPressed ->\n        "cycleWorkspace"\n      $&',
      );
      break;
    case "apps/mobile-nitro/Modules/T3UIKit/android/src/main/java/com/margelo/nitro/app/t3uikit/HybridT3UIKit.kt":
      edit(
        'KeyEvent.KEYCODE_H -> "cycleHost"',
        '$&\n          KeyEvent.KEYCODE_X -> "cycleWorkspace"',
      );
      break;
  }
  return source;
};
