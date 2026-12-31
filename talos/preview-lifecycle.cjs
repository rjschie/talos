const assert = require("node:assert/strict");

module.exports = function previewLifecycle(file, text) {
  function edit(before, after) {
    const next = text.replace(before, after);
    assert.notEqual(next, text, file + ": missing " + before);
    text = next;
  }

  if (file === "apps/desktop/src/preview/DesktopBrowserHost.ts") {
    // A focus hold makes Chromium silently disregard the freeze.
    edit('!method.startsWith("Target.") &&', 'method !== "Page.setWebLifecycleState" && $&');
    edit(
      "  const dropRelay = (tab: AttachedTab) => {",
      `  const frozen = new WeakSet<AttachedTab>();
  const resume = (tab: AttachedTab | undefined) => {
    if (tab && frozen.delete(tab)) {
      void tab.debuggee.debugger.sendCommand("Page.setWebLifecycleState", { state: "active" }).catch(() => {});
    }
  };

$&
    resume(tab);`,
    );
    edit(
      "      const navigation = tab.navigation;",
      `      if (method === "Page.setWebLifecycleState") {
        const id = keyOf(tab.key);
        if (params["state"] === "frozen") {
          if (shownTabs.get(id) !== false || recordingTabs.has(id)) return {};
          frozen.add(tab);
        } else frozen.delete(tab);
      }
$&`,
    );
    edit("    shownTabs.set(id, shown);", "$&\n    if (shown) resume(tabs.get(id));");
    edit(
      "    if (recording) recordingTabs.add(id);",
      "    if (recording) resume(tabs.get(id));\n$&",
    );
    edit("    const announced = tab.stopWaiting === null;", "    resume(tab);\n$&");
  }

  if (file === "apps/desktop/src/preview/DesktopBrowserHost.test.ts") {
    edit(
      "      // What Playwright sends, outside any turn",
      `      host.setShown(key, false);
      yield* host.handleCommandLine(encodeJson({
        type: "cdp", ...key,
        message: encodeJson({ id: 80, method: "Page.setWebLifecycleState",
          params: { state: "frozen" }, sessionId: "t3-preview-page" }),
      }));
      yield* settle;
      host.setShown(key, true);
      expect(debuggee.methods.splice(0)).toEqual(["Page.setWebLifecycleState", "Page.setWebLifecycleState"]);
      debuggee.sent.length = 0;
$&`,
    );
  }

  if (file === "apps/server/src/binMain.ts") {
    edit(
      "export async function runCliCommand() {",
      "$&\n  // The dev server belongs to its launcher. Its own agents and terminals do not.\n  delete process.env.TALOS_DEV_THREAD_ID;",
    );
  }

  if (file === "apps/server/src/preview/DesktopBrowserChannel.ts") {
    edit(
      "readonly detached:",
      "readonly activity: Stream.Stream<DesktopTabKey>;\n    readonly detached:",
    );
    edit(
      "const shownReports =",
      "const activity = yield* PubSub.unbounded<DesktopTabKey>();\n  const shownReports =",
    );
    edit(
      "return event.shown ? PubSub.publish(shownReports, id) : Effect.void;",
      "return PubSub.publish(activity, key).pipe(Effect.andThen(event.shown ? PubSub.publish(shownReports, id) : Effect.void));",
    );
    edit(
      "else recordingTabs.delete(id);\n          return Effect.void;",
      "else recordingTabs.delete(id);\n          return PubSub.publish(activity, key);",
    );
    edit("available: true,", "$&\n    activity: Stream.fromPubSub(activity),");
    edit("available: false,", "$&\n      activity: Stream.empty,");
  }

  if (file === "apps/server/src/preview/Manager.ts") {
    edit("  isPreviewUrlNormalizationError,", "  isLoopbackHost,\n$&");
    edit(
      "    readonly open:",
      "    readonly agentThreads: Effect.Effect<ReadonlySet<string>>;\n    readonly usesPort: (port: number) => Effect.Effect<boolean>;\n$&",
    );
    edit(
      "  return PreviewManager.of({",
      `$&
    agentThreads: SynchronizedRef.get(stateRef).pipe(Effect.map(({ sessions }) =>
      new Set([...sessions.values()].flatMap((tab) => tab.automationOwner === undefined ? [] : [tab.threadId])))),
    usesPort: Effect.fn("PreviewManager.usesPort")((port) => SynchronizedRef.get(stateRef).pipe(
      Effect.map(({ sessions }) => sessions.values().some(({ navStatus }) => {
        if (navStatus._tag === "Idle") return false;
        const url = URL.parse(navStatus.url);
        return url !== null && isLoopbackHost(url.hostname) &&
          Number(url.port || (url.protocol === "https:" ? 443 : 80)) === port;
      })),
    )),`,
    );
  }

  if (file === "apps/server/src/preview/ServerBrowser.ts") {
    edit(
      /    \/\/ Tried on Linux only.*\n    const setPainting = .*;/,
      `    // Playwright's focus emulation prevents Chromium from freezing even an unwatched page.
    const setPainting = desktop || (host.platform !== "linux" && !snapshot.automationOwner)
      ? undefined : await pagePainting(page);`,
    );
    edit(
      "readonly attachViewer:",
      `readonly settle: (threadId: ThreadId, current: Effect.Effect<boolean>,
      stop: (urls: readonly string[], safe: (port: number) => Effect.Effect<boolean>) => Effect.Effect<void>) => Effect.Effect<void>;
    readonly attachViewer:`,
    );
    edit("    attachViewer,", "    settle,\n    attachViewer,");
    edit(
      "const agentTurns = yield* (yield* PreviewAgentActivity.PreviewAgentActivity).changes;",
      "const activity = yield* PreviewAgentActivity.PreviewAgentActivity;\n  const agentTurns = yield* activity.changes;",
    );
    edit(
      "const reclaimingTabs =",
      `const busy = (tab: ServerTab) =>
    isVisible(tab) || tab.working > 0 || tab.recording !== null ||
    desktopChannel.isRecording(tab) || tab.dialog !== null || tab.closing;

  const frozen = new WeakSet<ServerTab>();
  const wake = (tab: ServerTab) => {
    tab.usedAt = Date.now();
    if (!frozen.delete(tab)) return;
    void tab.cdp.send("Page.setWebLifecycleState", { state: "active" }).catch(() => frozen.add(tab));
  };

  const settle: ServerBrowser["Service"]["settle"] = Effect.fn("ServerBrowser.settle")(
    function* (threadId, current, stop) {
      const { sessions } = yield* manager.list({ threadId });
      const owned = sessions.filter((session) => session.automationOwner !== undefined);
      const urls = owned.flatMap(({ navStatus }) => navStatus._tag === "Idle" ? [] : [navStatus.url]);
      const safe = Effect.gen(function* () {
        if (!(yield* current) || (yield* activity.active(threadId))) return false;
        return ![...tabs.values()].some((tab) => tab.threadId === threadId && !tab.closing && busy(tab));
      });
      const pending = new Set(owned);
      while (yield* current) {
        if (!(yield* activity.active(threadId))) {
          for (const snapshot of pending) {
            const tab = tabs.get(tabKey(threadId, snapshot.tabId));
            if (tab && busy(tab)) continue;
            if (!(yield* current)) return;
            if (tab !== tabs.get(tabKey(threadId, snapshot.tabId)) || (tab && busy(tab))) continue;
            yield* manager.close({ threadId, tabId: snapshot.tabId }).pipe(Effect.ignore);
            pending.delete(snapshot);
          }
          if (!pending.size && (yield* safe)) {
            return yield* stop(urls, (port) => safe.pipe(
              Effect.flatMap((ok) => ok ? Effect.map(manager.usesPort(port), (used) => !used) : Effect.succeed(false)),
            ));
          }
        }
        yield* Effect.sleep("1 minute");
      }
    },
  );

  const reclaimingTabs =`,
    );
    edit("!isVisible(tab) &&\n        tab.usedAt", "!busy(tab) &&\n        tab.usedAt");
    edit(
      /  \/\/ Desktop browsing bypasses[\s\S]*?  const needsPainting =/,
      `  // Keep the manager session, page history and mobile entry until settlement or capacity pressure.
  const freezeIdleTabs = Effect.fn("ServerBrowser.freezeIdleTabs")(function* (cutoff: number) {
    for (const tab of tabs.values()) {
      if (tab.control.agentId === null || frozen.has(tab) || busy(tab) || (tab.painting && tab.setPainting) ||
          tab.usedAt > cutoff || (yield* activity.active(tab.threadId))) continue;
      frozen.add(tab);
      void tab.cdp.send("Page.setWebLifecycleState", { state: "frozen" })
        .catch(() => frozen.delete(tab));
    }
  });

  const needsPainting =`,
    );
    edit("        if (!existing) closeIdleAgentTabs();\n", "");
    edit("      tab.setPainting(false);\n    }", "$&\n    return cutoff;");
    edit("    closeIdleAgentTabs();\n    stopUnwatchedTabs();", "    return stopUnwatchedTabs();");
    edit(
      "}).pipe(Effect.repeat(Schedule.spaced(IDLE_SWEEP_INTERVAL))",
      "}).pipe(Effect.flatMap(freezeIdleTabs), Effect.repeat(Schedule.spaced(IDLE_SWEEP_INTERVAL))",
    );
    edit("if (agent) tab.usedAt = Date.now();", "if (agent || frozen.has(tab)) wake(tab);");
    edit("tab.usedAt = now;", "wake(tab);");
    edit(
      "const markUsed = (request: PreviewAutomationRequest) => {\n    const now = Date.now();",
      "const markUsed = (request: PreviewAutomationRequest) => {",
    );
    edit(
      "tab.neededAt = Date.now();",
      "$&\n    if (needsPainting(tab) && frozen.has(tab)) wake(tab);",
    );
    edit("const tab = yield* findTab(input.threadId, input.tabId);", "$&\n    wake(tab);");
    edit("void tab.control.close().catch(Function.constVoid);", "wake(tab);\n          $&");

    edit(
      "yield* desktopChannel.detached.pipe(",
      `yield* desktopChannel.activity.pipe(
    Stream.runForEach((key) => Effect.sync(() => {
      const tab = tabs.get(tabKey(key.threadId, key.tabId));
      if (tab) wake(tab);
    })),
    Effect.forkScoped,
  );
  yield* desktopChannel.detached.pipe(`,
    );
    edit(
      "Stream.runForEach((change) => desktopChannel.turn(change.threadId, change.active)),",
      `Stream.runForEach((change) => {
      for (const tab of tabs.values()) if (tab.threadId === change.threadId) wake(tab);
      return desktopChannel.turn(change.threadId, change.active);
    }),`,
    );
  }

  if (file === "apps/server/src/preview/PortScanner.ts") {
    edit(
      "readonly stopServer:",
      `readonly stopAgentServers: (threadId: ThreadId, urls: readonly string[],
      safe: (port: number) => Effect.Effect<boolean>) => Effect.Effect<void>;
    readonly stopServer:`,
    );
    edit(
      'export const AGENT_THREAD_ENV = "T3CODE_THREAD_ID";',
      '$&\nconst DEV_THREAD_ENV = "TALOS_DEV_THREAD_ID";',
    );
    edit(
      "const value = AGENT_THREAD_ASSIGNMENT.exec(match[4]!)?.[1];",
      "const value = AGENT_THREAD_ASSIGNMENT.exec(match[4]!)?.[1] ?? /(?:^|\\s)TALOS_DEV_THREAD_ID=(\\S+)/.exec(match[4]!)?.[1];",
    );
    edit(
      "const prefix = `${AGENT_THREAD_ENV}=`;",
      'const prefix = raw.split("\\0").some((entry) => entry.startsWith(`${AGENT_THREAD_ENV}=`)) ? `${AGENT_THREAD_ENV}=` : `${DEV_THREAD_ENV}=`;',
    );
    edit(
      "input: PreviewStopLocalServerInput,\n  ) {",
      `input: PreviewStopLocalServerInput,
    settlement?: { threadId: ThreadId; previewed: boolean; safe: (port: number) => Effect.Effect<boolean> },
  ) {`,
    );
    edit(
      "const listed = (yield* scanOnce()).some(",
      "const listeners = yield* scanOnce();\n    const listed = listeners.some(",
    );
    edit(
      "server.port === input.port && isOwned(server)",
      `server.port === input.port &&
        (settlement ? server.agent?.threadId === settlement.threadId && !server.terminal : isOwned(server))`,
    );
    edit(
      "const signalGroupFn = yield* ProcessGroupSignaler;",
      `if (settlement) {
      // Every member receives the signal. Reject mixed jobs, terminal and MCP descendants,
      // missing environments and thread assignments appearing only in command arguments.
      const pids = [...table.values()].filter((row) => row.pgid === group).map((row) => row.pid);
      const env = yield* readEnvironmentVariables(pids, [
        AGENT_THREAD_ENV, DEV_THREAD_ENV, AGENT_MCP_SERVER_ENV, "TERM_PROGRAM",
      ]);
      const marked = env.get(input.pid)?.get(DEV_THREAD_ENV) === settlement.threadId;
      if (!settlement.previewed && !marked) return;
      const ancestors = agentJobAncestors(table, input.pid, process.pid);
      for (const pid of pids) {
        // A shell can run an unrelated sibling job in the same group.
        if (env.get(pid)?.get(DEV_THREAD_ENV) !== settlement.threadId && !ancestors.includes(pid) &&
            !agentJobAncestors(table, pid, process.pid).includes(input.pid)) return;
        const vars = env.get(pid);
        if (!vars || vars.has(AGENT_MCP_SERVER_ENV) || vars.get("TERM_PROGRAM") === "t3code" ||
            (vars.get(AGENT_THREAD_ENV) ?? vars.get(DEV_THREAD_ENV)) !== settlement.threadId) return;
      }
      for (const listener of listeners) {
        if (listener.pid !== null && table.get(listener.pid)?.pgid === group &&
            !(yield* settlement.safe(listener.port))) return;
      }
    }
    const signalGroupFn = yield* ProcessGroupSignaler;`,
    );
    edit(
      'yield* signalGroup("SIGKILL");',
      'if (!settlement || (yield* settlement.safe(input.port))) yield* signalGroup("SIGKILL");',
    );
    edit(
      "  const stopServer: PortDiscovery",
      `  const stopAgentServers: PortDiscovery["Service"]["stopAgentServers"] = Effect.fn(
    "PortDiscovery.stopAgentServers",
  )(function* (threadId, urls, safe) {
    if (hostPlatform === "win32" || !listenerDiscovery) return;
    const ports = new Set(urls.flatMap((raw) => {
      const url = parseConfiguredUrl(raw);
      return url ? [urlPort(url)] : [];
    }));
    requestedAgentScan += 1;
    const servers = yield* scanOnce();
    for (const { pid, port, agent, terminal } of servers) {
      if (pid === null || terminal || agent?.threadId !== threadId) continue;
      yield* signalUntilStopped({ pid, port }, { threadId, previewed: ports.has(port), safe }).pipe(
        Effect.catchTags({ PreviewStopLocalServerError: (error) =>
          Effect.logDebug("Skipped settled preview server", { threadId, port, reason: error.reason }) }),
      );
    }
    yield* pollIfRetained;
  });

  const stopServer: PortDiscovery`,
    );
    edit("    stopServer,", "    stopAgentServers,\n    stopServer,");
  }

  if (file === "apps/server/src/server.ts") {
    edit(
      'import * as Cause from "effect/Cause";',
      '$&\nimport * as DateTime from "effect/DateTime";\nimport * as Clock from "effect/Clock";\nimport * as Schedule from "effect/Schedule";\nimport { ThreadId } from "@t3tools/contracts/baseSchemas";',
    );
    edit(
      "const layerMakeRoutes = Layer.mergeAll(",
      `const layerPreviewSettlement = Layer.effectDiscard(
  Effect.gen(function* () {
    const orchestrator = yield* OrchestratorV2;
    const projections = yield* ProjectionStoreV2.ProjectionStoreV2;
    const browser = yield* ServerBrowser.ServerBrowser;
    const ports = yield* PortScanner.PortDiscovery;
    const manager = yield* PreviewManager.PreviewManager;
    const settings = yield* ServerSettings.ServerSettingsService;
    const hours = settings.getSettings.pipe(
      Effect.map((value) => value.settledCleanupHours),
      Effect.orElseSucceed(() => null),
    );
    // Automatic settlement can backdate settledAt to the last activity.
    const settled = new Map<ThreadId, { stamp: number; since: number }>();
    const running = new Set<ThreadId>();
    const scope = yield* Effect.scope;
    const check = Effect.fn("PreviewSettlement.check")(function* (threadId: ThreadId) {
      if (running.has(threadId)) return;
      const stamp = projections.getThreadShell(threadId).pipe(
        Effect.map((thread) => thread?.settledOverride === "settled" && thread.settledAt
          ? DateTime.toEpochMillis(thread.settledAt) : null),
        Effect.orElseSucceed(() => null),
      );
      const at = yield* stamp;
      if (at === null) return;
      const event = settled.get(threadId);
      const since = event?.stamp === at ? event.since : at;
      const due = Effect.gen(function* () {
        const delay = yield* hours;
        return delay !== null && (yield* Clock.currentTimeMillis) >= since + delay * 3600000;
      });
      if (!(yield* due) || running.has(threadId)) return;
      running.add(threadId);
      const current = Effect.gen(function* () {
        return (yield* due) && (yield* stamp) === at && settled.get(threadId) === event;
      });
      yield* browser.settle(threadId, current, (urls, safe) =>
        ports.stopAgentServers(threadId, urls, safe)).pipe(
        Effect.catchCauseIf((cause) => !Cause.hasInterruptsOnly(cause),
          (cause) => Effect.logWarning("Preview cleanup failed", { threadId, cause })),
        Effect.ensuring(Effect.sync(() => running.delete(threadId))),
        Effect.forkIn(scope),
      );
    });
    yield* ServerActivation.forkParked(
      Stream.runForEach(orchestrator.streamReactorEvents("lifecycle"), (event) => {
        if (event.type === "thread.unsettled" || event.type === "thread.deleted") {
          settled.delete(event.threadId);
        }
        if (event.type !== "thread.settled" || !event.payload.settledAt) return Effect.void;
        const stamp = DateTime.toEpochMillis(event.payload.settledAt);
        if (settled.get(event.threadId)?.stamp !== stamp) {
          settled.set(event.threadId, { stamp, since: DateTime.toEpochMillis(event.occurredAt) });
        }
        return check(event.threadId);
      }),
    );
    // Inspect live resources only. Scanning the entire thread history grows with every project.
    const sweep = Effect.fn("PreviewSettlement.sweep")(function* () {
      const ids = new Set([...(yield* manager.agentThreads)].map((id) => ThreadId.make(id)));
      const disabled = (yield* hours) === null;
      if (!disabled) {
        for (const server of yield* ports.scan()) if (server.agent) ids.add(server.agent.threadId);
      }
      for (const id of settled.keys()) if (!ids.has(id) && !running.has(id)) settled.delete(id);
      if (disabled) return;
      yield* Effect.forEach(ids, check, { discard: true });
    });
    yield* ServerActivation.forkParked(sweep().pipe(Effect.repeat(Schedule.spaced("5 minutes"))));
  }),
).pipe(Layer.provide(ProjectionStoreV2.layer));

const layerMakeRoutes = Layer.mergeAll(
  layerPreviewSettlement,`,
    );
  }
  if (file === "apps/server/src/preview/ServerBrowserStream.test.ts") {
    edit(/      clearProfile: \(\) => Effect.void,/g, "      settle: () => Effect.void,\n$&");
  }
  if (file === "apps/server/src/preview/ServerBrowser.test.ts") {
    edit(
      "    available: true,\n    awaitAttached:",
      "    available: true,\n    activity: Stream.empty,\n    awaitAttached:",
    );
    edit(
      'it.effect.skipIf(HostProcess.Platform.defaultValue() !== "linux")(',
      `
it.effect("Chromium freezes an idle preview and resumes the same page", () =>
  Effect.scoped(Effect.gen(function* () {
    const chromiumBrowser = yield* Effect.acquireRelease(
      Effect.promise(() => chromium.launch({ headless: true })),
      (launched) => Effect.promise(() => launched.close()),
    );
    const context = yield* Effect.promise(() => chromiumBrowser.newContext());
    realContextOverride = context;
    const now = vi.spyOn(Date, "now").mockReturnValue(0);
    yield* Effect.addFinalizer(() => Effect.sync(() => now.mockRestore()));
    const { browser, tabId } = yield* ready;
    const page = context.pages()[0]!;
    yield* Effect.promise(() => page.setContent(\`<input value="draft"><script>
      document.addEventListener('freeze', () => console.log('froze'));
      document.addEventListener('resume', () => console.log('resumed'));
      location.hash="draft";
    </script>\`));
    const event = (text: string) => page.waitForEvent("console", {
      predicate: (message) => message.text() === text,
    });
    const freeze = event("froze");
    now.mockReturnValue(3 * 60_000);
    yield* TestClock.adjust("1 minute");
    yield* Effect.promise(() => freeze);
    const resume = event("resumed");
    yield* browser.attachViewer(viewerInput(tabId, false));
    yield* Effect.promise(() => resume);
    expect(page.url()).toContain("#draft");
    expect(yield* Effect.promise(() => page.locator("input").inputValue())).toEqual("draft");
  })).pipe(Effect.provide(layer)),
);

$&`,
    );
    edit(
      'it.effect("a full server takes back',
      `it.effect("settlement spares user tabs and cancels deferred cleanup on reactivation", () =>
  Effect.scoped(Effect.gen(function* () {
    const { browser, broker, tabId } = yield* ready;
    const manager = yield* Manager.PreviewManager;
    const threadId = scope.thread.threadId;
    const user = yield* manager.open({ threadId, runtime: "desktop", url: "http://localhost:4200" });
    desktopRendersNext = true;
    const desktop = yield* broker.invoke<PreviewAutomationStatus>({
      scope, operation: "open", input: { reuseExistingTab: false, open: false },
    });
    shownDesktopTabs.add(desktop.tabId!);
    const viewerScope = yield* Scope.fork(yield* Effect.scope);
    yield* browser.attachViewer(viewerInput(tabId, false)).pipe(Scope.provide(viewerScope));
    let settled = true;
    const stop = vi.fn((_urls: readonly string[], safe: (port: number) => Effect.Effect<boolean>) =>
      Effect.gen(function* () {
        expect(yield* safe(4200)).toBe(false);
        expect(yield* safe(4400)).toBe(true);
      }));
    const cleanup = browser.settle(threadId, Effect.sync(() => settled), stop);
    const first = yield* cleanup.pipe(Effect.forkScoped);
    yield* TestClock.adjust("1 minute");
    expect((yield* manager.list({ threadId })).sessions).toHaveLength(3);
    expect(stop).not.toHaveBeenCalled();
    settled = false;
    shownDesktopTabs.delete(desktop.tabId!);
    yield* Scope.close(viewerScope, Exit.void);
    yield* TestClock.adjust("1 minute");
    yield* Fiber.join(first);
    expect((yield* manager.list({ threadId })).sessions).toHaveLength(3);
    expect(stop).not.toHaveBeenCalled();
    settled = true;
    yield* cleanup;
    expect((yield* manager.list({ threadId })).sessions.map((tab) => tab.tabId)).toEqual([user.tabId]);
    expect(stop).toHaveBeenCalledTimes(1);
  })).pipe(Effect.provide(layer)),
);

$&`,
    );
    edit(
      /        \/\/ Once the viewer actually detaches,[\s\S]*?\{ _tag: "ServerBrowserTabNotFoundError" \}\);/,
      `        yield* Scope.close(viewerScope, Exit.void);
        now.mockReturnValue(62 * 60 * 1000 + 1_000);
        yield* TestClock.adjust("2 minutes");
        const cdp = contexts[0]!.sessions[0]!;
        expect(cdp.send).toHaveBeenCalledWith("Page.setWebLifecycleState", { state: "frozen" });
        yield* browser.attachViewer(viewerInput(tabId, false));
        expect(cdp.send).toHaveBeenCalledWith("Page.setWebLifecycleState", { state: "active" });`,
    );
  }
  if (file === "apps/server/src/preview/PortScanner.test.ts") {
    edit(
      "      yield* scanner.stopServer({ pid: 4242, port });",
      `      const threadId = ThreadId.make("thread-a");
      const urls = ["http://localhost:" + port + "/app"];
      yield* scanner.stopAgentServers(threadId, [], () => Effect.succeed(true));
      yield* scanner.stopAgentServers(threadId, urls, () => Effect.succeed(false));
      yield* scanner.stopAgentServers(ThreadId.make("thread-b"), urls, () => Effect.succeed(true));
      leader.env = "COMMAND=cmd-a TERM_PROGRAM=t3code";
      yield* scanner.stopAgentServers(threadId, urls, () => Effect.succeed(true));
      leader.env = "COMMAND=cmd-a T3CODE_MCP_SERVER=1";
      yield* scanner.stopAgentServers(threadId, urls, () => Effect.succeed(true));
      expect(signal).not.toHaveBeenCalled();
      leader.env = "COMMAND=cmd-a";
      yield* scanner.stopAgentServers(threadId, urls, () => Effect.succeed(true));
      expect(signal).toHaveBeenCalledExactlyOnceWith(4242, "SIGTERM");
      expect(stops).toEqual(["cmd-a"]);
      signal.mockClear();
      stops.length = 0;
$&`,
    );
  }
  return text;
};
