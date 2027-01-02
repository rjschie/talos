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
      edit('  "PORT",', '$&\n  "TALOS_PORT",');
      // The terminal readiness probe was added in v0.1.14.
      if (text.includes("const watchRawInput =")) {
        edit(
          'if (session.status === "exited") return;',
          'if (session.status === "exited" && !input.projectScriptId) return;',
        );
        edit(
          '  const performWrite = Effect.fn("terminal.write")',
          '  const writeOnce = Effect.fn("terminal.write")',
        );
        edit(
          '  const write: TerminalManager["Service"]["write"] =',
          `  const performWrite = Effect.fnUntraced(function* (
    input: TerminalWriteInput,
    viewerId?: string,
    canWrite?: Effect.Effect<boolean>,
  ) {
    if (
      !input.projectScriptId ||
      input.expectedPid !== undefined ||
      input.plainWrite ||
      input.bracketedPaste ||
      canWrite
    ) {
      return yield* writeOnce(input, viewerId, canWrite);
    }
    const { threadId, terminalId } = input;
    let { sessionGeneration } = yield* requireSession(threadId, terminalId);
    let result = yield* Effect.result(writeOnce(input, viewerId));
    // Two shells can exit back to back during startup. Back off outside the thread lock.
    for (const delay of [0, 500]) {
      if (Result.isSuccess(result)) return result.success;
      const error = result.failure;
      if (error._tag !== "TerminalNotRunningError") return yield* error;
      if (delay) yield* Effect.sleep(delay);

      const reopened = yield* withThreadLock(
        threadId,
        Effect.gen(function* () {
          const session = yield* requireSession(threadId, terminalId);
          if (
            session.sessionGeneration !== sessionGeneration ||
            session.status !== "exited" ||
            session.inputCount !== 0
          ) {
            return yield* error;
          }
          return yield* openLocked({
            threadId,
            terminalId,
            cwd: session.cwd,
            worktreePath: session.worktreePath,
            ...(session.runtimeEnv ? { env: session.runtimeEnv } : {}),
            unsetEnv: session.runtimeUnsetEnv,
          });
        }),
      );
      if (reopened.pid === null || !reopened.sessionGeneration) return yield* error;
      sessionGeneration = reopened.sessionGeneration;
      result = yield* Effect.result(writeOnce({ ...input, expectedPid: reopened.pid }, viewerId));
    }
    if (Result.isFailure(result)) return yield* result.failure;
    return result.success;
  });

$&`,
        );
        edit(
          /    \/\/ A command can reach a new shell.*\n    \/\/ would cut waits.*\n/,
          "    // Hold scripts through shell startup, but let typed answers reach startup prompts.\n",
        );
        edit(
          "if (overlong && raw !== true) {",
          "if ((overlong || input.projectScriptId) && raw !== true) {",
        );
        edit(
          /        const ready = yield\* line[\s\S]*?: Deferred\.await\(raw\);/,
          (
            block,
          ) => `        // Shells without a line editor can still accept short commands in canonical mode.
        const waitForShell = overlong
          ? Deferred.await(raw)
          : Deferred.await(raw).pipe(Effect.timeoutOption("5 seconds"), Effect.as(true));
${block.replaceAll("Deferred.await(raw)", "waitForShell")}`,
        );
      }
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
    case "apps/server/src/terminal/Manager.test.ts":
      if (text.includes("holds a new shell's overlong command")) {
        edit(
          '  it.effect.each(["raw", "close", "deadline"] as const)(',
          `  it.effect("delivers a project script once after two shells exit during startup", () =>
    Effect.gen(function* () {
      const probing = yield* Deferred.make<void>();
      const ptyAdapter = new FakePtyAdapter();
      const { manager } = yield* createManager(5, {
        ptyAdapter,
        canonicalInput: () =>
          ptyAdapter.processes.length === 2
            ? Deferred.succeed(probing, undefined).pipe(Effect.as(true))
            : Effect.succeed(false),
      });
      const exited = yield* Deferred.make<void>();
      const unsubscribe = yield* manager.subscribe((event) =>
        event.type === "exited"
          ? Deferred.succeed(exited, undefined).pipe(Effect.asVoid)
          : Effect.void,
      );
      yield* Effect.addFinalizer(() => Effect.sync(unsubscribe));
      yield* manager.open(openInput());
      ptyAdapter.processes[0]!.emitExit({ exitCode: 1, signal: 0 });
      yield* Deferred.await(exited);
      const data = " bash dev.sh\\r";
      const pending = yield* manager.write({
        threadId: "thread-1",
        terminalId: DEFAULT_TERMINAL_ID,
        data,
        projectScriptId: "dev",
      }).pipe(Effect.forkScoped({ startImmediately: true }));
      yield* Deferred.await(probing);
      ptyAdapter.processes[1]!.emitExit({ exitCode: 1, signal: 0 });
      yield* TestClock.adjust("3 seconds");
      yield* Fiber.join(pending);
      const shell = ptyAdapter.processes[2]!;
      shell.onKill = () => shell.emitExit({ exitCode: 0, signal: 0 });
      expect(ptyAdapter.processes.map((shell) => shell.writes)).toEqual([[], [], [data]]);
    }).pipe(Effect.provide([TestClock.layer(), layerWithHostPlatform("linux")])),
  );

  it.effect("holds a project script through shell startup but lets typed answers through", () =>
    Effect.gen(function* () {
      const canonical = yield* Deferred.make<boolean>();
      const { manager, ptyAdapter } = yield* createManager(5, {
        canonicalInput: () => Deferred.await(canonical),
      });
      yield* manager.open(openInput());
      const target = { threadId: "thread-1", terminalId: DEFAULT_TERMINAL_ID };
      const shell = ptyAdapter.processes[0]!;
      shell.onKill = () => shell.emitExit({ exitCode: 0, signal: 0 });
      const data = " bash dev.sh\\r";
      const pending = yield* manager
        .write({ ...target, data, projectScriptId: "dev" })
        .pipe(Effect.forkScoped({ startImmediately: true }));
      yield* manager.write({ ...target, data: "y\\r" });
      expect(shell.writes).toEqual(["y\\r"]);
      yield* Deferred.succeed(canonical, false);
      yield* Fiber.join(pending);
      expect(shell.writes).toEqual(["y\\r", data]);
    }).pipe(Effect.provide([TestClock.layer(), layerWithHostPlatform("linux")])),
  );

$&`,
        );
      }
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
