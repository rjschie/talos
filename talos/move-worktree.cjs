const assert = require("node:assert/strict");

module.exports = function moveWorktree(file, source) {
  let text = source;
  function edit(before, after) {
    const next = text.replace(before, after);
    assert.notEqual(next, text, file + ": missing " + before);
    text = next;
  }

  const locale = file.match(/^apps\/(?:web|mobile)\/src\/i18n\/translations\/(.+)\.json$/)?.[1];
  if (locale) {
    const labels = {
      en: [
        "Ask the agent to move this thread's changes",
        "Continue this conversation in a new worktree.",
      ],
      de: [
        "Den Agenten bitten, die Änderungen dieses Threads zu verschieben",
        "Diese Unterhaltung in einem neuen Worktree fortsetzen.",
      ],
      es: [
        "Pedir al agente que mueva los cambios de este hilo",
        "Continúa esta conversación en un nuevo árbol de trabajo.",
      ],
      fr: [
        "Demander à l’agent de déplacer les modifications de ce fil",
        "Poursuivez cette conversation dans un nouvel arbre de travail.",
      ],
      ja: [
        "このスレッドの変更を移動するようエージェントに依頼",
        "新しいワークツリーでこの会話を続けます。",
      ],
      ko: ["에이전트에게 이 스레드의 변경 사항 이동 요청", "새 워크트리에서 이 대화를 계속합니다."],
      pl: [
        "Poproś agenta o przeniesienie zmian z tego wątku",
        "Kontynuuj tę rozmowę w nowym drzewie roboczym.",
      ],
      "pt-BR": [
        "Pedir ao agente para mover as alterações desta conversa",
        "Continue esta conversa em uma nova árvore de trabalho.",
      ],
      ru: [
        "Попросить агента перенести изменения этой ветки обсуждения",
        "Продолжить этот диалог в новом рабочем дереве.",
      ],
      sv: [
        "Be agenten flytta ändringarna från den här tråden",
        "Fortsätt konversationen i ett nytt arbetsträd.",
      ],
      zh: ["让智能体移动此会话的更改", "在新的工作树中继续此对话。"],
    }[locale];
    if (labels) {
      edit("{", '{\n  "ee336e872a9c3108": ' + JSON.stringify(labels[0]) + ",");
      if (file.startsWith("apps/web/"))
        edit("{", '{\n  "18b7f1023468bdc7": ' + JSON.stringify(labels[1]) + ",");
    }
  }

  switch (file) {
    case "packages/contracts/src/environment.ts":
      edit(
        "  threadWorkspaceMoves:",
        "  threadWorktreeMoves: Schema.optionalKey(Schema.Boolean),\n  threadWorkspaceMoves:",
      );
      break;
    case "apps/server/src/environment/ServerEnvironment.ts":
      edit(
        "threadWorkspaceMoves: true,",
        "threadWorktreeMoves: true,\n      threadWorkspaceMoves: true,",
      );
      break;
    case "packages/contracts/src/rpc.ts":
      edit("  EnvironmentId,\n  IsoDateTime,", "  EnvironmentId,\n  GitRefName,\n  IsoDateTime,");
      edit(
        "export const ThreadWorkspaceDestination = Schema.Union([",
        `$&
  Schema.Struct({
    type: Schema.Literal("worktree"),
    baseRef: GitRefName,
    branch: Schema.optional(GitRefName),
    askAgentToMoveChanges: Schema.optional(Schema.Boolean),
  }),`,
      );
      break;
    case "packages/contracts/src/orchestrationV2.ts":
      edit(
        'type: Schema.Literal("thread.workspace.move"),',
        "$&\n    preparedBranch: Schema.optional(GitRefName),",
      );
      break;
    case "apps/server/src/ws.ts":
      edit("  AuthOrchestrationOperateScope,", "$&\n  AuthSourceControlWriteScope,");
      edit(
        ".moveWorkspace(input)\n              .pipe(",
        `$&
                (move) => input.target.type === "worktree"
                  ? authorizeEffect(AuthSourceControlWriteScope, move)
                  : move,`,
      );
      break;
    case "apps/server/src/orchestration-v2/Orchestrator.ts":
      // A prepared move owns the launch hold. Recheck everything else under the thread lock.
      edit(
        '  const getWorkspaceMoveBlocker: OrchestratorV2Shape["getWorkspaceMoveBlocker"] = Effect.fn(',
        "  const getWorkspaceMoveBlocker = Effect.fn(",
      );
      edit(
        ")(function* (records) {\n    if (threadHasUnfinishedWork(records))",
        `)(function* (
    records: Parameters<OrchestratorV2Shape["getWorkspaceMoveBlocker"]>[0],
    ownsHold = false,
  ) {
    if (threadHasUnfinishedWork(records))`,
      );
      edit(
        "if (yield* worktreeSetupTracker.workspaceIsHeld(records.thread.id))",
        "if (!ownsHold && (yield* worktreeSetupTracker.workspaceIsHeld(records.thread.id)))",
      );
      edit(
        "yield* getWorkspaceMoveBlocker(records);",
        "yield* getWorkspaceMoveBlocker(records, command.preparedBranch !== undefined);",
      );
      edit(
        "...(workspaceChanged ? { branch: null, branchPullRequest: null, updatedAt: now } : {}),",
        "...(workspaceChanged ? { branch: command.preparedBranch ?? null, branchPullRequest: null, updatedAt: now } : {}),",
      );
      break;
    case "apps/server/src/orchestration-v2/runtimeLayer.ts":
      edit(
        "      layerThreadManagementProvided,\n      layerScheduledTaskProvided,",
        "      layerThreadLaunchProvided,\n$&",
      );
      break;
    case "apps/server/src/orchestration-v2/runtimeLayer.test.ts":
      edit(
        "const layerScratchPromotionTest = ThreadWorkspaceService.layer.pipe(",
        "$&\n  Layer.provide(Layer.mock(ThreadLaunchService.ThreadLaunchService)({})),",
      );
      break;
    case "apps/server/src/serverRuntimeStartup.test.ts":
    case "apps/server/src/scheduledTasks/ScheduledTaskService.test.ts":
      edit(
        "resolveClientWorkspaceStrategy:",
        'moveToWorktree: () => Effect.die("unused moveToWorktree"),\n        $&',
      );
      break;
    case "apps/server/src/project/ThreadWorkspaceService.ts":
      edit(
        "import * as ThreadManagementService",
        'import { ThreadLaunchService } from "../orchestration-v2/ThreadLaunchService.ts";\n$&',
      );
      edit("  const threads = yield*", "  const launches = yield* ThreadLaunchService;\n$&");
      edit(
        "      const directoryTarget =",
        `      if (target.type === "worktree") {
        if (isScratch || thread.worktreePath !== null) {
          return yield* new ThreadWorkspaceError({ reason: "Only a local checkout can move to a new worktree." });
        }
        const cwd = yield* launches.moveToWorktree(thread, target).pipe(
          Effect.mapError((reason) => new ThreadWorkspaceError({ reason })),
        );
        return { projectId, cwd };
      }
$&`,
      );
      break;
    case "apps/server/src/orchestration-v2/ThreadLaunchService.ts":
      edit("  type MessageId,", "  MessageId,");
      edit("if (setup.async) {", "if (setup.async && !input.askAgentToMoveChanges) {");
      edit(
        "completion.exitCode !== 0 && !setup.async",
        "completion.exitCode !== 0 && (!setup.async || input.askAgentToMoveChanges)",
      );
      edit(
        "        yield* releaseWorkspace;",
        `$&
        if (input.move && input.askAgentToMoveChanges) {
          yield* threads.dispatch({
            type: "message.dispatch",
            threadId,
            commandId: CommandId.make(input.commandId + ":move-changes"),
            messageId: MessageId.make(input.commandId + ":move-changes"),
            text: "This thread moved to a new worktree. Bring over only this thread's uncommitted changes from " +
              JSON.stringify(project.workspaceRoot) + ". Verify them here, then remove only those changes there. Leave unrelated or uncertain edits alone.",
            attachments: [],
            dispatchMode: { type: "queue_after_active" },
            createdBy: "user",
            creationSource: "server",
          }).pipe(Effect.mapError(mapError(input, "dispatch-message", threadId)));
        }`,
      );
      edit("import * as Duration", 'import * as Deferred from "effect/Deferred";\n$&');
      edit("  OrchestrationV2ThreadProjection,", "$&\n  OrchestrationV2ThreadShell,");
      edit(
        "  readonly reusedWorktree?:",
        "  readonly move?: Deferred.Deferred<string, string>;\n  readonly askAgentToMoveChanges?: boolean;\n$&",
      );
      edit(
        "    readonly launch: (",
        `    readonly moveToWorktree: (
      thread: OrchestrationV2ThreadShell,
      target: { readonly baseRef: string; readonly branch?: string | undefined; readonly askAgentToMoveChanges?: boolean | undefined },
    ) => Effect.Effect<string, string>;
$&`,
      );
      edit(
        '          .dispatch({\n            type: "thread.metadata.update",\n            commandId: CommandId.make(`${input.commandId}:workspace`),',
        `          .dispatch(input.move && recordedBranch !== null ? {
            type: "thread.workspace.move",
            commandId: CommandId.make(\`\${input.commandId}:workspace\`),
            threadId,
            projectId: input.projectId,
            expectedProjectId: input.projectId,
            expectedWorktreePath: null,
            worktreePath,
            preparedBranch: recordedBranch,
          } : {
            type: "thread.metadata.update",
            commandId: CommandId.make(\`\${input.commandId}:workspace\`),`,
      );
      edit(
        "                workspaceRecorded = true;",
        `$&
                if (input.move && worktreePath) Deferred.doneUnsafe(input.move, Effect.succeed(worktreePath));`,
      );
      edit(
        "              yield* remove;\n              yield* threads",
        `              yield* remove;
              if (input.move && !workspaceRecorded) return;
              yield* threads`,
      );
      edit(
        "          runId === null && holdsWorkspace && !Cause.hasInterruptsOnly(cause)",
        `          input.move
            ? Deferred.fail(input.move, Cause.hasInterruptsOnly(cause) ? "Worktree setup cancelled." : failureDetail(Cause.squash(cause)))
            : runId === null && holdsWorkspace && !Cause.hasInterruptsOnly(cause)`,
      );
      edit(
        "  return ThreadLaunchService.of({",
        `  const moveToWorktree: ThreadLaunchService["Service"]["moveToWorktree"] = Effect.fn(
    "ThreadLaunchService.moveToWorktree",
  )(function* (thread, target) {
    const projectId = thread.projectId;
    const settings = yield* serverSettings.getSettings.pipe(Effect.mapError(failureDetail));
    const workspaceStrategy = {
      type: "worktree" as const,
      baseRef: target.baseRef,
      branch: target.branch,
      startFromOrigin: resolveProjectSettings(settings, projectId).settings.newWorktreesStartFromOrigin,
    };
    yield* checkWorktreeBase({ projectId, workspaceStrategy }).pipe(Effect.mapError((error) => error.message));
    const move = yield* Deferred.make<string, string>();
    // Return once bound. Setup holds the workspace until the agent can start.
    yield* schedulePreparation({
      commandId: CommandId.make(\`worktree-move:\${yield* randomUuidV4}\`),
      projectId,
      workspaceStrategy,
      move,
      askAgentToMoveChanges: target.askAgentToMoveChanges === true,
      ...(thread.linkOrigin && { linkOrigin: thread.linkOrigin }),
      ...(target.branch === undefined && { initialMessage: { text: thread.title, attachments: [] } }),
    }, thread.id, null).pipe(Effect.uninterruptible);
    return yield* Deferred.await(move);
  });

$&
    moveToWorktree,`,
      );
      break;
    case "apps/web/src/state/threadWorkspace.ts":
      edit(
        'readonly mode: "project" | "scratch";',
        'readonly mode: "project" | "scratch" | "worktree";',
      );
      break;
    case "apps/web/src/components/BranchToolbar.tsx":
      edit(
        "import { primaryServerKeybindingsAtom }",
        `import { openThreadWorkspaceDialog, canMoveThreadWorkspaceAtom } from "../state/threadWorkspace";
import { threadCanMoveNow } from "@t3tools/client-runtime/state/peerLinks";
import { vcsEnvironment } from "../state/vcs";
import { primaryServerKeybindingsAtom }`,
      );
      edit("import { Switch }", 'import { Button } from "./ui/button";\n$&');
      edit("  DialogTrigger,", "  DialogClose,\n$&");
      edit("  threadId,\n  children,", "  threadId,\n  onMove,\n  children,");
      edit(
        "  threadId: ThreadId;\n  children:",
        "  threadId: ThreadId;\n  onMove?: (() => void) | undefined;\n  children:",
      );
      edit(
        "      <ThreadDetailsEditor environmentId=",
        '      <ThreadDetailsEditor onMove={offersWorkspaceModes && envLocked && !envModeLocked ? () => onEnvModeChange("worktree") : undefined} environmentId=',
      );
      edit(
        "        </DialogPanel>",
        `          {onMove ? (
            <div className="mt-4 flex items-center justify-between gap-4 border-t pt-4">
              <span className="text-sm font-medium">{resolveLockedWorkspaceLabel(null, "local", m)}</span>
              <DialogClose render={<Button variant="outline" size="sm" />} onClick={onMove}>
                <FolderGit2Icon />
                {resolveEnvModeLabel("worktree", m)}
              </DialogClose>
            </div>
          ) : null}
$&`,
      );
      edit("  const ids = useEnvironmentSettings", "  const m = useMessages();\n$&");
      edit(
        "  const envModeLocked = envLocked ||",
        `  const canMove = useAtomValue(canMoveThreadWorkspaceAtom(environmentId));
  const canCreate = useAtomValue(vcsEnvironment.createWorktree.permissionAtom(environmentId));
  const supportsMove = useAtomValue(serverEnvironment.configValueAtom(environmentId),
    (config) => config?.environment.capabilities.threadWorktreeMoves === true);
  const idle = useAtomValue(environmentThreadShells.quietThreadShellAtom(threadRef),
    (thread) => thread !== null && thread.lineage.relationshipToParent !== "subagent" && threadCanMoveNow(thread));
  const moveLocal = isServerThread && envLocked && !activeWorktreePath && !forceNewWorktree &&
    canMove && canCreate && supportsMove && idle;
  const chooseWorkspace = moveLocal
    ? (mode: EnvMode) => {
        if (mode === "worktree") openThreadWorkspaceDialog(threadRef, "worktree");
      }
    : onEnvModeChange;
  const envModeLocked = (envLocked && !moveLocal) ||`,
      );
      edit(
        "    activeWorktreePath,\n    onEnvModeChange,",
        "    activeWorktreePath,\n    onEnvModeChange: chooseWorkspace,",
      );
      edit("onEnvModeChange={onEnvModeChange}", "onEnvModeChange={chooseWorkspace}");
      edit("    : envModeLocked\n", "    : envModeLocked || (envLocked && !activeWorktreePath)\n");
      edit(
        'envLocked || (mode === "machine" ? !showMachineMenu : envModeLocked || !showWorkspaceMenu)',
        'mode === "machine" ? envLocked || !showMachineMenu : envModeLocked || !showWorkspaceMenu',
      );
      edit("              envLocked={envModeLocked}", "$&\n              movingLocal={moveLocal}");
      break;
    case "apps/web/src/components/BranchToolbarEnvModeSelector.tsx":
      edit("  envLocked: boolean;", "$&\n  movingLocal?: boolean;");
      edit("  envLocked,", "$&\n  movingLocal,");
      edit(
        "      label: resolveCurrentWorkspaceLabel(activeWorktreePath, m),",
        '      label: movingLocal ? resolveLockedWorkspaceLabel(null, "local", m) : resolveCurrentWorkspaceLabel(activeWorktreePath, m),',
      );
      break;
    case "apps/web/src/components/chat/ThreadWorkspaceDialog.tsx":
      edit(
        '            {mode === "scratch" ? (',
        '            {mode === "worktree" ? gt`Continue this conversation in a new worktree.` : mode === "scratch" ? (',
      );
      edit(
        "import { useProject,",
        `import { useEnvironmentQuery } from "../../state/query";
import { vcsEnvironment } from "../../state/vcs";
import { Input } from "../ui/input";
import { Checkbox } from "../ui/checkbox";
$&`,
      );
      edit(
        "  const target =\n",
        `  const [askAgentToMoveChanges, setAskAgentToMoveChanges] = useState(true);
  const [base, setBase] = useState<string | null>(null);
  const status = useEnvironmentQuery(mode === "worktree" && current
    ? vcsEnvironment.status({ environmentId: thread.environmentId, input: { cwd: current.workspaceRoot } })
    : null);
  const baseRef = base ?? status.data?.refName ?? "HEAD";
  const target = mode === "worktree"
    ? (baseRef.trim() ? { type: "worktree" as const, baseRef: baseRef.trim(), askAgentToMoveChanges } : null)
    :\n`,
      );
      edit(
        '{mode === "scratch" ? <T>Continue without project</T>',
        '{mode === "worktree" ? gt`New worktree` : mode === "scratch" ? <T>Continue without project</T>',
      );
      edit(
        '            {mode === "project" && source ?',
        `            {mode === "worktree" ? (
              <>
                <label className="grid gap-1.5 text-sm">
                  {gt\`Base branch\`}
                  <Input font="mono" value={baseRef} onValueChange={setBase} disabled={pending} />
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <Checkbox checked={askAgentToMoveChanges} disabled={pending} onCheckedChange={setAskAgentToMoveChanges} />
                  {gt\`Ask the agent to move this thread's changes\`}
                </label>
              </>
            ) : null}
$&`,
      );
      break;
    case "apps/mobile/src/state/use-selected-thread-git-actions.test.ts":
      edit(
        'vi.mock("./atom-registry", () => ({ appAtomRegistry: {} }));',
        `vi.mock("./atom-registry", () => ({ appAtomRegistry: { get: () => null } }));
vi.mock("./projects", () => ({ projectEnvironment: { moveThreadWorkspace: vi.fn() } }));
vi.mock("./server", () => ({ serverEnvironment: { configValueAtom: vi.fn() } }));`,
      );
      break;
    case "packages/client-runtime/src/state/vcs.ts":
      edit(
        "import type { EnvironmentId, ThreadId }",
        `import { sanitizeNewRefName } from "@t3tools/shared/git";
import type { createProjectEnvironmentAtoms } from "./projectCommands.ts";
import { mapAtomCommandResult } from "./runtime.ts";
$&`,
      );
      edit(
        "/** Call on each edit of a draft",
        `// Older hosts and threads already in a worktree use the existing Git action.
export function moveLocalThreadToWorktree(
  registry: AtomRegistry.AtomRegistry,
  projects: Pick<ReturnType<typeof createProjectEnvironmentAtoms>, "moveThreadWorkspace">,
  config: Pick<ServerConfig, "environment"> | null | undefined,
  environmentId: EnvironmentId,
  threadId: ThreadId,
  worktreePath: string | null,
  input: { readonly baseBranch: string; readonly newBranch: string; readonly askAgentToMoveChanges?: boolean },
) {
  if (worktreePath !== null || !config?.environment.capabilities.threadWorktreeMoves) return null;
  const branch = sanitizeNewRefName(input.newBranch);
  return runAtomCommand(registry, projects.moveThreadWorkspace, {
    environmentId,
    input: { threadId, target: { type: "worktree", baseRef: input.baseBranch, branch, askAgentToMoveChanges: input.askAgentToMoveChanges } },
  }, { reportFailure: false }).then((result) =>
    mapAtomCommandResult(result, ({ cwd }) => ({ worktree: { path: cwd, refName: branch } })),
  );
}

$&`,
      );
      break;
    case "apps/mobile/src/features/threads/git/GitBranchesSheet.test.tsx":
      edit("    canChangeThreadBranch: true,", "$&\n    canMoveChanges: true,");
      edit(
        'baseBranch: "release/stable", newBranch: "feature/new-worktree"',
        "$&, askAgentToMoveChanges: true",
      );
      edit(
        '  screen.edit("Worktree base branch", base);',
        `$&\n  screen.press("Ask the agent to move this thread's changes");`,
      );
      edit(
        'baseBranch: base, newBranch: "feature/new-worktree"',
        "$&, askAgentToMoveChanges: false",
      );
      break;
    case "apps/mobile/src/features/threads/git/GitBranchesSheet.tsx":
    case "apps/mobile-nitro/src/features/thread/git/GitBranchesScreen.tsx": {
      const nitro = file.includes("mobile-nitro");
      const state = `  const [askAgentToMoveChanges, setAskAgentToMoveChanges] = useState(true);
`;
      if (nitro) {
        text = 'import { serverEnvironment } from "../../../state/server.ts";\n' + text;
        edit(
          "  const [worktreeBranch,",
          state +
            `  const supported = useAtomValue(serverEnvironment.configValueAtom(threadRef.environmentId),
    (config) => config?.environment.capabilities.threadWorktreeMoves === true);
  const canMoveChanges = supported && target?.worktreePath === null;
$&`,
        );
        edit(
          "                newBranch,\n",
          "$&                ...(canMoveChanges && { askAgentToMoveChanges }),\n",
        );
      } else {
        edit(
          "  const [worktreeBranchName,",
          state + "  const canMoveChanges = gitActions.canMoveChanges;\n$&",
        );
        edit(
          "onCreateSelectedThreadWorktree({ baseBranch, newBranch })",
          "onCreateSelectedThreadWorktree({ baseBranch, newBranch, ...(canMoveChanges && { askAgentToMoveChanges }) })",
        );
      }
      const t = (label) => (nitro ? 'm(msg("' + label + '"))' : "gt`" + label + "`");
      const row = nitro ? "ChoiceRow" : "ListChoiceRow";
      const label = nitro ? "title" : "label";
      const picker = `{canMoveChanges ? (
            <${row} ${nitro ? "" : "multiple"} ${label}={${t("Ask the agent to move this thread's changes")}}
              selected={askAgentToMoveChanges} disabled={busy}
              onPress={() => setAskAgentToMoveChanges(!askAgentToMoveChanges)} />
          ) : null}`;
      if (nitro)
        edit(
          "              onChange={setWorktreeBranch}\n            />",
          "$&\n            " + picker,
        );
      else
        edit(
          '        <SheetActionButton\n          icon="square.split.2x1"',
          "        " + picker + "\n$&",
        );
      break;
    }
    case "apps/mobile/src/state/use-selected-thread-git-actions.ts":
      edit(
        "import { threadEnvironment }",
        'import { projectEnvironment } from "./projects";\nimport { serverEnvironment } from "./server";\n$&',
      );
      edit("    readonly newBranch: string;", "$&\n    readonly askAgentToMoveChanges?: boolean;");
      edit(
        "    onCreateSelectedThreadWorktree,",
        `    canMoveChanges: selectedThread?.worktreePath === null &&
      appAtomRegistry.get(serverEnvironment.configValueAtom(selectedThread.environmentId))?.environment.capabilities.threadWorktreeMoves === true,
$&`,
      );
      edit("  createVcsStatusRevalidationAtomFamily,", "$&\n  moveLocalThreadToWorktree,");
      edit(
        "        const result = await createWorktree({",
        `        const move = moveLocalThreadToWorktree(
          appAtomRegistry, projectEnvironment,
          appAtomRegistry.get(serverEnvironment.configValueAtom(thread.environmentId)),
          thread.environmentId, thread.id, thread.worktreePath, nextWorktree,
        );
        if (move) return move;
$&`,
      );
      break;
    case "apps/mobile-nitro/src/features/thread/git/threadGit.ts":
      edit(
        "import { appAtomRegistry }",
        'import { projectEnvironment } from "../../../state/projects.ts";\n$&',
      );
      edit(
        "readonly newBranch: string },",
        "readonly newBranch: string; readonly askAgentToMoveChanges?: boolean },",
      );
      edit("  createVcsStatusRevalidationAtomFamily,", "$&\n  moveLocalThreadToWorktree,");
      edit(
        "      const result = await runAtomCommand(\n        appAtomRegistry,\n        vcsEnvironment.createWorktree,",
        `      const move = moveLocalThreadToWorktree(
        appAtomRegistry, projectEnvironment,
        appAtomRegistry.get(serverEnvironment.configValueAtom(target.environmentId)),
        target.environmentId, target.threadId, target.worktreePath, input,
      );
      if (move) return move;
$&`,
      );
      break;
    case "apps/server/src/orchestration-v2/ThreadLaunchService.test.ts":
      text += require("node:fs").readFileSync(
        require("node:path").join(__dirname, "move-worktree.test.ts.template"),
        "utf8",
      );
      break;
  }
  return text;
};
