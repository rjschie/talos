const assert = require("node:assert/strict");

const labels = {
  en: "Close terminal on success",
  de: "Terminal bei Erfolg schließen",
  es: "Cerrar el terminal si la acción se completa correctamente",
  fr: "Fermer le terminal en cas de réussite",
  ja: "成功時にターミナルを閉じる",
  ko: "성공 시 터미널 닫기",
  pl: "Zamknij terminal po pomyślnym zakończeniu",
  "pt-BR": "Fechar o terminal em caso de sucesso",
  ru: "Закрывать терминал при успешном завершении",
  sv: "Stäng terminalen vid lyckat resultat",
  zh: "成功后关闭终端",
};

module.exports = function scriptClose(file, source) {
  let text = source;
  function edit(before, after) {
    const next = text.replace(before, after);
    assert.notEqual(next, text, file + ": missing " + before);
    text = next;
  }

  const locale = file.match(/^apps\/web\/src\/i18n\/translations\/(.+)\.json$/)?.[1];
  if (locale && labels[locale]) {
    edit("{", '{\n  "0601209de5922609": ' + JSON.stringify(labels[locale]) + ",");
  }
  switch (file) {
    case "apps/server/src/project/ProjectSetupScriptRunner.ts": {
      // Use the same shell quoting and per-run exit marker as worktree setup.
      const observer = text.match(
        /  const observeTerminalCompletion = Effect\.fn\([\s\S]*?\n  \);\n/,
      );
      assert.ok(observer, file);
      edit(
        observer[0],
        "  const observeTerminalCompletion = completionObserver(terminalManager);\n",
      );
      edit(
        "export const make = Effect.gen(function* () {",
        `function completionObserver(terminalManager: TerminalManager.TerminalManager["Service"]) {
${observer[0]}  return observeTerminalCompletion;
}

export const makeActionWriter = Effect.gen(function* () {
  const terminalManager = yield* TerminalManager.TerminalManager;
  const observe = completionObserver(terminalManager);
  const random = yield* SecureRandom.SecureRandom;

  return Effect.fn("terminal.writeProjectScript")(function* (
    input: import("@t3tools/contracts/terminal").TerminalWriteInput,
    viewerId: string,
  ) {
    const { threadId, terminalId } = input;
    const target = { threadId, terminalId };
    const name = yield* terminalManager.getShell(target).pipe(
      Effect.catchTags({ TerminalNotRunningError: () => Effect.succeed(null) }),
    );
    // Let the normal write recover a shell that exited during startup.
    const shell = name === null ? null : resolveCompletionShell(name);
    if (!shell) return yield* terminalManager.write(input, viewerId);
    const token = (yield* random.uuidV4()).replaceAll("-", "");
    const sentinel = completionSentinel(token);
    const command = input.data.replace(/^ /, "").replace(/\\r$/, "").replaceAll("\\r", "\\n");
    const wrapped = wrapCommandForCompletion(command, shell, sentinel);
    const observed = yield* observe({
      ...target,
      sentinel,
      sentinelPattern: completionSentinelPattern(token),
      echoedWrapperLines: [],
      onOutputLine: undefined,
    });
    yield* terminalManager.write(
      { ...input, data: projectScriptTerminalInput(wrapped) },
      viewerId,
      observed.completion,
    ).pipe(Effect.onError(() => Effect.sync(observed.unsubscribe)));
  });
});

$&`,
      );
      // The shell echoes typed text with arbitrary highlighting and redraws. Delimit
      // the actual output instead of trying to recognize the editor's rendering.
      edit("( __t3_command=$(printf", String.raw`printf '\\036\\037'; $&`);
      edit("return `begin\\r${body}", "return `begin\\rprintf '\\\\036\\\\037'; ${body}");
      edit(
        "`$global:LASTEXITCODE = $null;",
        "`[Console]::Write([string][char]30 + [char]31); $global:LASTEXITCODE = $null;",
      );
      edit('"$env.LAST_EXIT_CODE = 0",', String.raw`'print -n "\\u{1e}\\u{1f}"', $&`);
      edit("terminalManager.subscribe((event) => {", "terminalManager.subscribe((event, raw) => {");
      edit(
        "const text = carry + event.data;",
        "const data = raw ?? event.data;\n          const text = carry + data;",
      );
      edit("lineBuffer += event.data;", "lineBuffer += data;");
      edit(
        "...input, data: projectScriptTerminalInput(wrapped)",
        "...input, ...TerminalManager.scriptDisplay(command, sentinel), data: projectScriptTerminalInput(wrapped)",
      );
      if (text.includes("const writeInput = {"))
        edit(
          "const writeInput = {",
          "$&\n            ...(completionToken ? TerminalManager.scriptDisplay(script.command, completionSentinel(completionToken)) : {}),",
        );
      if (text.includes("if (exitCode !== 0"))
        edit(
          "if (exitCode !== 0",
          'if ((trigger === "setup" && script.closeOnSuccess === false) || exitCode !== 0',
        );
      break;
    }
    case "apps/server/src/project/ProjectSetupScriptRunner.test.ts":
      if (text.includes("predicate(terminalEvent)")) {
        edit(
          "realManager.subscribe((terminalEvent) =>\n        predicate(terminalEvent)",
          'realManager.subscribe((event, raw) => { const terminalEvent = event.type === "output" && raw !== undefined ? { ...event, data: raw } : event; return predicate(terminalEvent)',
        );
        edit(
          "Deferred.succeed(seen, terminalEvent).pipe(Effect.asVoid)\n          : Effect.void,",
          "Deferred.succeed(seen, terminalEvent).pipe(Effect.asVoid)\n          : Effect.void; },",
        );
      }
      break;
    case "apps/server/src/terminal/Manager.test.ts":
      if (text.includes("closes a successful zsh setup shell")) {
        edit("const redrawSeen = yield* Deferred.make<void>();", '$&\n        let displayed = "";');
        edit(
          'manager.subscribe((event) =>\n          event.type === "output" && event.data === lastWrite',
          'manager.subscribe((event) => {\n          if (event.type === "output") displayed += event.data;\n          return event.type === "output" && event.data === lastWrite',
        );
        edit(
          "Deferred.succeed(redrawSeen, undefined).pipe(Effect.asVoid)\n            : Effect.void,",
          "Deferred.succeed(redrawSeen, undefined).pipe(Effect.asVoid)\n            : Effect.void; },",
        );
        edit(
          "shell.emitData(`\\x1b[?2004l\\r\\n\\r\\n${sentinel}0\\r\\n`);",
          'shell.emitData("wrapper echo\\x1b[?2004l\\r\\n\\x1e");\n        shell.emitData(`\\x1fsetup output\\r\\n${sentinel?.slice(0, 5)}`);\n        shell.emitData(`${sentinel?.slice(5)}0\\r\\n`);',
        );
        edit(
          "yield* endRedraw;",
          '$&\n        expect(displayed).toContain("echo setup-ready\\r\\n\\x1b]133;C\\x07setup output");\n        expect(displayed).not.toMatch(/wrapper echo|__T3_SETUP_DONE/);',
        );
      }
      break;
    case "apps/server/src/terminal/Manager.ts":
      if (!text.includes("const performWrite =")) break;
      edit(
        "const resizePtyProcess =",
        String.raw`const displayKey = Symbol("scriptDisplay");
export function scriptDisplay(command: string, sentinel: string) {
  return { [displayKey]: { command, sentinel } };
}

function scriptOutput(clock: Clock.Clock, { command, sentinel }: { command: string; sentinel: string }) {
  let echo = true;
  let carry = "";
  const deadline = clock.currentTimeMillisUnsafe() + 5000;
  return (chunk: string, finish: () => void) => {
    let data = carry + chunk;
    carry = "";
    let prefix = "";
    if (echo) {
      const start = data.indexOf("\x1e\x1f");
      if (start < 0) {
        if (clock.currentTimeMillisUnsafe() > deadline || data.includes("^C")) {
          finish();
          return data;
        }
        carry = data.endsWith("\x1e") ? "\x1e" : "";
        return "";
      }
      echo = false;
      // Fish marks the end of input with OSC 133 C. Without it Ghostty erases
      // the prompt and command on resize, including when a hidden drawer opens.
      prefix = "\x1b[?2004l" + command.replace(/\r?\n/g, "\r\n") + "\r\n\x1b]133;C\x07";
      data = data.slice(start + 2);
    }
    // Both the marker and the status can straddle PTY reads.
    const index = data.lastIndexOf(sentinel);
    if (index >= 0) {
      const tail = data.slice(index + sentinel.length);
      const status = /^-?\d+\r?\n/.exec(tail);
      if (status) {
        finish();
        return prefix + data.slice(0, index) + tail.slice(status[0].length);
      }
      if (/^-?\d{0,12}\r?$/.test(tail)) {
        carry = data.slice(index);
        return prefix + data.slice(0, index);
      }
    }
    for (let i = Math.min(data.length, sentinel.length - 1); i > 0; i--) {
      if (data.endsWith(sentinel.slice(0, i))) {
        carry = data.slice(-i);
        return prefix + data.slice(0, -i);
      }
    }
    return prefix + data;
  };
}

$&`,
      );
      edit(
        "  const activePastes =",
        "  const displays = new WeakMap<PtyAdapter.PtyProcess, ReturnType<typeof scriptOutput>>();\n$&",
      );
      edit(
        "    input: TerminalWriteInput,\n    viewerId: string | undefined,",
        "    input: TerminalWriteInput & Partial<ReturnType<typeof scriptDisplay>>,\n    viewerId: string | undefined,",
      );
      edit(
        "          process.write(PtyAdapter.ptyInput(data, binary));",
        `          const display = input[displayKey];
          if (display) displays.set(process, scriptOutput(clock, display));
          $&`,
      );
      edit(
        'if (nextEvent.type === "output") {',
        `if (nextEvent.type === "output") {
          const process = session.process;
          const filter = displays.get(process);
          const data = filter ? filter(nextEvent.data, () => displays.delete(process)) : nextEvent.data;`,
      );
      edit("            nextEvent.data,", "            data,");
      edit("      history: BoundedTerminalHistory | null;", "$&\n      raw?: string | undefined;");
      edit(
        "            data: nextEvent.data,",
        "            data, raw: filter ? nextEvent.data : undefined,",
      );
      edit(
        "          data: action.data,\n        });",
        "          data: action.data,\n        }, action.raw);",
      );
      edit(
        "listener: (event: TerminalEvent) => Effect.Effect<void>,",
        "listener: (event: TerminalEvent, raw?: string) => Effect.Effect<void>,",
      );
      edit(
        "new Set<(event: TerminalEvent) => Effect.Effect<void>>()",
        "new Set<(event: TerminalEvent, raw?: string) => Effect.Effect<void>>()",
      );
      edit(
        "Effect.fnUntraced(function* (event: TerminalEvent) {",
        "Effect.fnUntraced(function* (event: TerminalEvent, raw?: string) {",
      );
      edit("yield* listener(event).pipe", "yield* listener(event, raw).pipe");
      edit(
        /readonly write: \(\s*input: TerminalWriteInput,\s*viewerId\?: string,/,
        "$&\n      completion?: Effect.Effect<{ readonly exitCode: number | null }>,",
      );
      edit(
        /  const write: TerminalManager\["Service"\]\["write"\] = \(input, viewerId\) =>\n    performWrite\(input, viewerId\).pipe\(Effect.asVoid\);/,
        `  const write: TerminalManager["Service"]["write"] = (input, viewerId, completion) => {
    const send = performWrite(input, viewerId);
    if (!completion) return send.pipe(Effect.asVoid);
    // A mobile client can disconnect as soon as it starts an action.
    return Effect.gen(function* () {
      const { threadId, terminalId } = input;
      const written = yield* send;
      const session = yield* requireSession(threadId, terminalId);
      const expectedPid = session.pid;
      const inputs = session.inputCount;
      yield* completion.pipe(
        Effect.flatMap(({ exitCode }) =>
          written && exitCode === 0 && expectedPid !== null && session.inputCount === inputs
            ? closeIdle({ threadId, terminalId, expectedPid })
            : Effect.void,
        ),
        Effect.forkIn(workerScope),
      );
    });
  };`,
      );
      break;
    case "apps/server/src/ws.ts":
      edit(
        "import * as TerminalManager from",
        'import { makeActionWriter } from "./project/ProjectSetupScriptRunner.ts";\n$&',
      );
      edit(
        "    const terminalManager = yield* TerminalManager.TerminalManager;",
        "$&\n    const writeAction = yield* makeActionWriter;",
      );
      edit(
        "        terminalManager.write(input, terminalViewerId(metadata)),",
        `        input.closeOnSuccess && input.projectScriptId && !input.plainWrite && !input.bracketedPaste
          ? writeAction(input, terminalViewerId(metadata))
          : terminalManager.write(input, terminalViewerId(metadata)),`,
      );
      break;

    case "packages/contracts/src/project.ts":
      edit("  openTerminal:", "  closeOnSuccess: Schema.optional(Schema.Boolean),\n$&");
      break;
    case "packages/contracts/src/t3ProjectFile.ts":
      edit(
        "  openTerminal:",
        `  closeOnSuccess: Schema.optionalKey(
    Schema.Boolean.annotate({
      description: "Close the action's terminal on success. Defaults to true for setup scripts and false otherwise.",
    }),
  ),
$&`,
      );
      break;
    case "packages/contracts/src/terminal.ts":
      edit(
        "export const TerminalWriteInput = Schema.Struct({",
        "$&\n  closeOnSuccess: Schema.optionalKey(Schema.Boolean),",
      );
      break;
    case "apps/web/src/projectScripts.ts":
      edit("  readonly openTerminal?", "  readonly closeOnSuccess?: boolean | undefined;\n$&");
      edit(
        "    ...(input.openTerminal",
        "    ...(input.closeOnSuccess !== undefined ? { closeOnSuccess: input.closeOnSuccess } : {}),\n$&",
      );
      break;
    case "apps/web/src/components/ProjectScriptsControl.tsx":
    case "apps/web/src/components/settings/ProjectActionsSettings.tsx":
      edit(
        "      openTerminal: fileScript",
        "      closeOnSuccess: fileScript.closeOnSuccess,\n$&",
      );
      break;
    case "apps/web/src/components/projectScriptEditor.tsx":
      edit("  openTerminal?:", "  closeOnSuccess?: boolean | undefined;\n$&");
      edit("      openTerminal: script.", "      closeOnSuccess: script.closeOnSuccess,\n$&");
      edit(
        "  const [openTerminal,",
        "  const [closeOnSuccess, setCloseOnSuccess] = useState(request.initial.closeOnSuccess);\n$&",
      );
      edit("        openTerminal,", "        closeOnSuccess,\n$&");
      edit(
        /(            <label className="[^"]+">)\n              <span>\n                <T>Open terminal[\s\S]*?            <\/label>/,
        `$&
$1
              <span>
                <T>Close terminal on success</T>
              </span>
              <Switch checked={closeOnSuccess ?? runOnWorktreeCreate} onCheckedChange={setCloseOnSuccess} />
            </label>`,
      );
      break;
    case "apps/web/src/components/chat/useChatTerminalActions.ts":
      edit(
        "    const reusableTerminalId =",
        "    const closeOnSuccess = script.closeOnSuccess ?? script.runOnWorktreeCreate;\n$&\n      closeOnSuccess ||",
      );
      edit(
        /      place: \(terminalId\) =>\n        (storeEnsureTerminal\(activeThreadRef, terminalId, \{\n          open: script[\s\S]*?\}\)),/,
        `      place: (terminalId) => {
        if (closeOnSuccess && !script.openTerminal) return;
        $1;
      },`,
      );
      edit(
        "      ...(reusableTerminalId === null",
        "      ...(closeOnSuccess ? { terminalId: terminalActions.allocateTerminalId(true) } : {}),\n$&",
      );
      edit(
        'options?.shellHistory === "preserve" ? undefined : script.id,',
        "$&\n      closeOnSuccess,",
      );
      break;
    case "apps/web/src/components/terminal/useThreadTerminalActions.ts":
      edit("const allocateTerminalId = () =>", "const allocateTerminalId = (dedicated = false) =>");
      edit(
        "canReuse ? undefined : randomUUID()",
        "canReuse && !dedicated ? undefined : randomUUID()",
      );
      edit("projectScriptId?: string", "$&, closeOnSuccess = false");
      edit("...(projectScriptId ?", "...(closeOnSuccess ? { closeOnSuccess } : {}), $&");
      break;
    case "apps/mobile/src/features/threads/ThreadRouteScreen.tsx":
    case "apps/mobile-nitro/src/features/terminal/useThreadTerminalMenu.ts":
      edit(
        "        projectScriptId: script.id,",
        "$&\n        closeOnSuccess: script.closeOnSuccess ?? script.runOnWorktreeCreate,",
      );
      edit(
        "      hasRunningTerminal: ",
        `      ...((script.closeOnSuccess ?? script.runOnWorktreeCreate) ? { uniqueSuffix: ${file.includes("mobile-nitro") ? "randomUUID" : "uuidv4"}() } : {}),\n$&`,
      );
      break;
    case "apps/mobile/src/features/terminal/terminalLaunchContext.ts":
    case "apps/mobile-nitro/src/features/terminal/terminalLaunchContext.ts":
      edit("  readonly projectScriptId?", "  readonly closeOnSuccess?: boolean | undefined;\n$&");
      edit(
        "    projectScriptId: input.launch",
        "    closeOnSuccess: input.launch.closeOnSuccess,\n$&",
      );
      break;
    case "apps/mobile/src/features/terminal/ThreadTerminalRouteScreen.tsx":
    case "apps/mobile-nitro/src/features/terminal/ThreadTerminalScreen.tsx":
      edit(
        "      projectScriptId: pendingLaunch",
        "      closeOnSuccess: pendingLaunch?.closeOnSuccess,\n$&",
      );
      break;
    case "packages/client-runtime/src/state/terminal.ts":
      edit("  readonly projectScriptId?", "  readonly closeOnSuccess?: boolean | undefined;\n$&");
      edit("initialInput: string; projectScriptId: string", "$&; closeOnSuccess?: boolean");
      edit(
        "initialInput, projectScriptId, ...location",
        "initialInput, projectScriptId, closeOnSuccess, ...location",
      );
      edit(
        "target, initialInput, projectScriptId)",
        "target, initialInput, projectScriptId, closeOnSuccess)",
      );
      if (text.includes("data, options.projectScriptId)"))
        edit(
          "data, options.projectScriptId)",
          "data, options.projectScriptId, options.closeOnSuccess)",
        );
      edit("  projectScriptId?: string,", "$&\n  closeOnSuccess = false,");
      edit("...(projectScriptId ?", "...(closeOnSuccess ? { closeOnSuccess } : {}), $&");
      break;
  }
  return text;
};
