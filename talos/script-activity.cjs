const assert = require("node:assert/strict");

module.exports = function scriptActivity(file, source) {
  let text = source;
  function edit(before, after) {
    const next = text.replace(before, after);
    assert.notEqual(next, text, file + ": missing " + before);
    text = next;
  }

  switch (file) {
    case "packages/contracts/src/terminal.ts":
      for (const name of ["TerminalWriteInput", "TerminalSummary"]) {
        edit(
          `export const ${name} = Schema.Struct({`,
          `$&
  projectScriptId: Schema.optionalKey(Schema.String.check(Schema.isNonEmpty())),`,
        );
      }
      break;
    case "apps/server/src/terminal/Manager.ts":
      edit("  childCommandLabel: string | null;", "  projectScriptId?: string;\n$&");
      edit(
        "    hasRunningSubprocess: session.hasRunningSubprocess,",
        `$&
    ...(session.hasRunningSubprocess && session.projectScriptId
      ? { projectScriptId: session.projectScriptId }
      : {}),`,
      );
      edit(
        "process.write(PtyAdapter.ptyInput(data, binary));",
        `$&
          // A fast command may finish between polls. Don't attribute the next typed command to it.
          if (input.projectScriptId) {
            session.projectScriptId = input.projectScriptId;
          } else if (!session.hasRunningSubprocess && !input.reply && /[\\r\\n]/.test(data)) {
            delete session.projectScriptId;
          }`,
      );
      edit(
        "liveSession.value.hasRunningSubprocess = next.hasRunningSubprocess;",
        `$&
        if (!next.hasRunningSubprocess) delete liveSession.value.projectScriptId;`,
      );
      edit(/^( +)session.hasRunningSubprocess = false;/gm, "$&\n$1delete session.projectScriptId;");
      break;
    case "apps/server/src/project/ProjectSetupScriptRunner.ts":
      edit(
        /(const writeInput = \{|terminalManager\.write\(\{)\n( +)threadId: input.threadId,/,
        "$&\n$2projectScriptId: script.id,",
      );
      break;
    case "apps/web/src/components/terminal/useThreadTerminalActions.ts":
      edit(
        /const writeToTerminal = (?:async )?\(terminalId: string, data: string(?:, onBlocked: \(\) => void)?/,
        "$&, projectScriptId?: string",
      );
      edit(
        /input: \{ threadId(?:: threadRef.threadId)?, terminalId, data(?:: chunk, \.\.\.framing)? \}/,
        (match) => match.slice(0, -2) + ", ...(projectScriptId ? { projectScriptId } : {}) }",
      );
      break;
    case "apps/web/src/components/chat/useChatTerminalActions.ts":
      edit(
        /: projectScriptTerminalInput\(script.command\),\n(      reportFailure,\n)?/,
        '$&      options?.shellHistory === "preserve" ? undefined : script.id,\n',
      );
      break;
    case "packages/client-runtime/src/state/terminal.ts":
      edit(
        "readonly initialInput?: string",
        "readonly projectScriptId?: string | undefined;\n  readonly initialInput?: string",
      );
      edit(" & { initialInput: string }", " & { initialInput: string; projectScriptId: string }");
      edit(
        "const { initialInput, ...location }",
        "const { initialInput, projectScriptId, ...location }",
      );
      edit(
        "writeInitialInput(registry, atoms, target, initialInput)",
        "writeInitialInput(registry, atoms, target, initialInput, projectScriptId)",
      );
      edit(
        "  data: string,\n) {\n  const { environmentId, threadId, terminalId } = target;",
        "  data: string,\n  projectScriptId?: string,\n) {\n  const { environmentId, threadId, terminalId } = target;",
      );
      if (text.includes("writeInitialInput(registry, atoms, options.target, data)")) {
        edit(
          "writeInitialInput(registry, atoms, options.target, data)",
          "writeInitialInput(registry, atoms, options.target, data, options.projectScriptId)",
        );
        edit(
          "input: { threadId, terminalId, data: chunk,",
          "$& ...(projectScriptId ? { projectScriptId } : {}),",
        );
      } else {
        edit(
          "input: { threadId, terminalId, data }",
          "input: { threadId, terminalId, data, ...(projectScriptId ? { projectScriptId } : {}) }",
        );
      }
      break;
    case "packages/client-runtime/src/state/terminalSession.ts":
      edit(
        "export interface KnownTerminalSession {",
        `export function runningProjectScriptCounts(sessions: ReadonlyArray<KnownTerminalSession>) {
  const counts = new Map<string, number>();
  for (const { state } of sessions) {
    const id = state.summary?.projectScriptId;
    if (id && state.status === "running" && state.hasRunningSubprocess) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return counts;
}

export function scriptRunSuffix(count = 0) {
  return count > 1 ? "  ● " + count : count === 1 ? "  ●" : "";
}

$&`,
      );
      break;
    case "apps/web/src/components/ChatView.tsx":
      edit(
        "                  preferredScriptId={",
        "                  runningScriptCounts={runningProjectScriptCounts(activeThreadKnownSessions)}\n$&",
      );
      return (
        'import { runningProjectScriptCounts } from "@t3tools/client-runtime/state/terminal";\n' +
        text
      );
    case "apps/web/src/components/chat/ThreadDetailsPanel.tsx":
      edit(
        "  preferredScriptId: string | null;",
        "  runningScriptCounts?: ReadonlyMap<string, number> | undefined;\n$&",
      );
      edit(
        "preferredScriptId={props.preferredScriptId}",
        "runningScriptCounts={props.runningScriptCounts}\n                $&",
      );
      break;
    case "apps/web/src/components/ProjectScriptsControl.tsx":
      edit(
        "  preferredScriptId?: string | null;",
        "  runningScriptCounts?: ReadonlyMap<string, number> | undefined;\n$&",
      );
      edit("  preferredScriptId = null,", "  runningScriptCounts,\n$&");
      edit(
        '  const isPanel = displayMode === "panel";',
        `$&
  const running = messages(msg("Running"));
  const runningLabel = (id: string) => {
    const count = runningScriptCounts?.get(id);
    return count ? (count > 1 ? running + " (" + count + ")" : running) : undefined;
  };
  const indicator = (id: string) => {
    const count = runningScriptCounts?.get(id);
    if (!count) return null;
    return (
      <span
        aria-hidden="true"
        title={runningLabel(id)}
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-full bg-emerald-700 dark:bg-emerald-400",
          count > 1
            ? "h-4 min-w-4 px-1 text-[11px] font-semibold leading-none tabular-nums text-white dark:text-emerald-950"
            : "size-2",
        )}
      >
        {count > 1 ? <span className="[text-box:trim-both_cap_alphabetic]">{count}</span> : null}
      </span>
    );
  };`,
      );
      edit(
        "onClick={() => onRunScript?.(script)}",
        "aria-description={runningLabel(script.id)}\n            $&",
      );
      edit(
        '<span className="relative ms-auto flex h-6 min-w-6 items-center justify-end">',
        `<span className="ms-auto flex shrink-0 items-center gap-2">
              {indicator(script.id)}
              <span className="relative flex h-6 min-w-6 items-center justify-end">`,
      );
      edit(/<\/span>\n +<\/MenuItem>\n +\);/, "</span>\n            $&");
      edit(
        /( +)onClick=\{\(\) => onRunScript\?\.\(primaryScript\)\}\n +\/>/,
        "$1aria-description={runningLabel(primaryScript.id)}\n$&",
      );
      edit(
        /\{primaryScript(?:Label|\.name)\}\n +<\/span>/,
        `$&
            {isPanel && runningScriptCounts?.has(primaryScript.id) && (
              <span className="ms-auto flex shrink-0">{indicator(primaryScript.id)}</span>
            )}`,
      );
      return 'import { msg } from "gt-react";\n' + text;
    case "apps/mobile/src/features/terminal/terminalLaunchContext.ts":
    case "apps/mobile-nitro/src/features/terminal/terminalLaunchContext.ts":
      edit(
        "  readonly initialInput?: string;",
        "  readonly projectScriptId?: string | undefined;\n$&",
      );
      edit(
        "    initialInput: input.launch.initialInput,",
        "    projectScriptId: input.launch.projectScriptId,\n$&",
      );
      break;
    case "apps/mobile/src/features/terminal/ThreadTerminalRouteScreen.tsx":
    case "apps/mobile-nitro/src/features/terminal/ThreadTerminalScreen.tsx":
      edit(
        "      initialInput: pendingLaunch?.initialInput,",
        "      projectScriptId: pendingLaunch?.projectScriptId,\n$&",
      );
      break;
    case "apps/mobile/src/features/threads/ThreadRouteScreen.tsx":
    case "apps/mobile-nitro/src/features/terminal/useThreadTerminalMenu.ts":
      edit(
        "        initialInput: projectScriptTerminalInput(script.command),",
        "        projectScriptId: script.id,\n$&",
      );
      if (file.includes("mobile-nitro")) {
        edit(
          "  const scripts = settings",
          "  const running = runningProjectScriptCounts(sessions ?? []);\n$&",
        );
        edit(
          "title: projectScriptMenuLabel(script, m),",
          "title: projectScriptMenuLabel(script, m) + scriptRunSuffix(running.get(script.id)),",
        );
        return (
          'import { runningProjectScriptCounts, scriptRunSuffix } from "@t3tools/client-runtime/state/terminal";\n' +
          text
        );
      }
      break;
    case "apps/mobile/src/features/terminal/terminalMenu.ts":
      if (!text.includes("buildThreadTerminalMenu")) break;
      edit(
        "  readonly displayLabel: string;",
        "  readonly projectScriptId?: string | undefined;\n$&",
      );
      edit(
        "      hasRunningSubprocess: session.state.hasRunningSubprocess,",
        "      projectScriptId: session.state.summary?.projectScriptId,\n$&",
      );
      edit(
        "title: projectScriptMenuLabel(script, resolve),",
        "title: projectScriptMenuLabel(script, resolve) + scriptRunSuffix(props.terminalSessions.filter((s) => s.projectScriptId === script.id).length),",
      );
      return 'import { scriptRunSuffix } from "@t3tools/client-runtime/state/terminal";\n' + text;
  }
  return text;
};
