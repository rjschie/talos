const assert = require("node:assert/strict");

module.exports = function scriptTerminal(file, source) {
  let text = source;
  function edit(before, after) {
    const next = text.replace(before, after);
    assert.notEqual(next, text, file + ": missing " + before);
    text = next;
  }

  switch (file) {
    case "packages/contracts/src/project.ts":
      edit(
        "  autoOpenPreview:",
        "  openTerminal: Schema.optional(Schema.Boolean),\n  autoOpenPreview:",
      );
      break;
    case "packages/contracts/src/t3ProjectFile.ts":
      edit(
        "  autoOpenPreview:",
        `  openTerminal: Schema.optionalKey(
    Schema.Boolean.annotate({
      description: "Open the terminal when you run this script. Defaults to false.",
    }),
  ),
  autoOpenPreview:`,
      );
      break;
    case "apps/web/src/projectScripts.ts":
      edit(
        "  readonly autoOpenPreview:",
        "  readonly openTerminal?: boolean;\n  readonly autoOpenPreview:",
      );
      edit(
        "    ...(input.previewUrl",
        "    ...(input.openTerminal ? { openTerminal: true } : {}),\n    ...(input.previewUrl",
      );
      break;
    case "apps/web/src/components/ProjectScriptsControl.tsx":
    case "apps/web/src/components/settings/ProjectActionsSettings.tsx":
      edit(
        "      autoOpenPreview:",
        "      openTerminal: fileScript.openTerminal ?? false,\n      autoOpenPreview:",
      );
      break;
    case "apps/web/src/components/projectScriptEditor.tsx":
      edit("  autoOpenPreview: boolean;", "  openTerminal?: boolean;\n  autoOpenPreview: boolean;");
      edit(
        "      autoOpenPreview: script.",
        "      openTerminal: script.openTerminal ?? false,\n      autoOpenPreview: script.",
      );
      edit(
        "  const [autoOpenPreview",
        "  const [openTerminal, setOpenTerminal] = useState(request.initial.openTerminal ?? false);\n  const [autoOpenPreview",
      );
      edit("        autoOpenPreview:", "        openTerminal,\n        autoOpenPreview:");
      edit(
        /(            <label className="[^"]+">)\n              <span>\n                <T>Run automatically on worktree creation/,
        `$1
              <span>
                <T>Open terminal</T>
              </span>
              <Switch checked={openTerminal} onCheckedChange={setOpenTerminal} />
            </label>
$1
              <span>
                <T>Run automatically on worktree creation`,
      );
      break;
    case "apps/web/src/terminalUiStateStore.ts":
      edit(
        "nextState = newThreadTerminal(nextState, terminalId);",
        `nextState = newThreadTerminal(nextState, terminalId);
                if (options?.open === false) {
                  nextState = { ...nextState, terminalOpen: state.terminalOpen };
                }`,
      );
      break;
    case "apps/web/src/components/chat/useChatTerminalActions.ts":
      edit(
        /      place: \(terminalId\) =>\n        reusableTerminalId === null[\s\S]*?\{ open: true \}\),/,
        `      place: (terminalId) =>
        storeEnsureTerminal(activeThreadRef, terminalId, {
          open: script.openTerminal ?? false,
          active: script.openTerminal || !terminalUiState.terminalOpen,
        }),`,
      );
      edit(
        "    focusTerminal(activeThreadRef, targetTerminalId);",
        "    if (script.openTerminal) focusTerminal(activeThreadRef, targetTerminalId);",
      );
      edit('id: "chat-code-block",', 'id: "chat-code-block",\n        openTerminal: true,');
      break;
    case "packages/client-runtime/src/state/terminal.ts": {
      // Share chunking and split-write recovery with attached terminals.
      const writer = text.match(/  const writeInitialInput = async [\s\S]*?\n  \};/);
      // Before v0.1.16 the session wrote the entire command in one request.
      if (!writer) {
        assert.ok(
          text.includes("initialInputPending = false;") && !text.includes("chunkTerminalWrite"),
          file,
        );
      } else {
        assert.ok(writer[0].includes("      return;"), file);
        edit(writer[0] + "\n\n", "");
        edit(
          "void writeInitialInput(registry, data);",
          "void writeInitialInput(registry, atoms, options.target, data);",
        );
      }
      edit(
        "export interface TerminalSession {",
        `export async function runBackgroundScript(
  registry: AtomRegistry.AtomRegistry,
  atoms: TerminalSessionAtoms,
  target: TerminalSessionOptions["target"],
  launch: Omit<TerminalOpenInput, "threadId" | "terminalId"> & { initialInput: string },
) {
  const { environmentId, threadId, terminalId } = target;
  const { initialInput, ...location } = launch;
  const result = await runAtomCommand(registry, atoms.open, {
    environmentId,
    input: { threadId, terminalId, ...location },
  });
  if (result._tag === "Failure") return result;
  return writeInitialInput(registry, atoms, target, initialInput);
}

async function writeInitialInput(
  registry: AtomRegistry.AtomRegistry,
  atoms: TerminalSessionAtoms,
  target: TerminalSessionOptions["target"],
  data: string,
) {
  const { environmentId, threadId, terminalId } = target;
${
  writer
    ? writer[0]
        .split("\n")
        .slice(1, -1)
        .join("\n")
        .replace("      return;", "      return result;")
        .replace(/^  /gm, "")
    : `  const result = await runAtomCommand(registry, atoms.write, {
    environmentId, input: { threadId, terminalId, data },
  });
  if (result._tag === "Failure") return result;`
}
  return undefined;
}

export interface TerminalSession {`,
      );
      break;
    }
    case "apps/mobile/src/features/threads/ThreadRouteScreen.tsx":
    case "apps/mobile-nitro/src/features/terminal/useThreadTerminalMenu.ts": {
      const nitro = file.startsWith("apps/mobile-nitro/");
      const imports = nitro
        ? 'import { appAtomRegistry } from "../../state/registry.ts";\nimport { alert } from "../../ui/uikit.ts";'
        : 'import { appAtomRegistry } from "../../state/atom-registry";\nimport { terminalEnvironment } from "../../state/terminal";';
      if (nitro)
        edit(
          "import { useKnownTerminalSessions }",
          "import { terminalEnvironment, useKnownTerminalSessions }",
        );
      edit("    stagePendingTerminalLaunch({", "    const pending = {");
      edit(
        /(        initialInput: projectScriptTerminalInput[^}]+},\n)    \}\);/,
        `$1    };
    if (!script.openTerminal) {
      void runBackgroundScript(appAtomRegistry, terminalEnvironment, pending.target, pending.launch).then((failure) => {
        if (failure) ${nitro ? "alert" : "Dialog.alert"}(script.name, atomCommandFailureMessage(failure, m));
      });
      return;
    }
    stagePendingTerminalLaunch(pending);`,
      );
      return `import { atomCommandFailureMessage } from "@t3tools/client-runtime/state/runtime";
import { runBackgroundScript } from "@t3tools/client-runtime/state/terminal";
${imports}
${text}`;
    }
  }
  return text;
};
