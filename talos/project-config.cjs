const assert = require("node:assert/strict");

// Keep config lookup separate from literal file reads in the editor.
const configQuery = `
    readProjectConfig: createEnvironmentRpcQueryAtomFamily(runtime, {
      label: "environment-data:projects:config",
      tag: WS_METHODS.projectsReadFile,
      staleTimeMs: 0,
      idleTtlMs: FILE_CACHE_IDLE_TTL_MS,
      execute: (input) =>
        request(WS_METHODS.projectsReadFile, { ...input, relativePath: "talos.json" }).pipe(
          Effect.flatMap((result) => result.exists === false
            ? request(WS_METHODS.projectsReadFile, input)
            : Effect.succeed(result)),
        ),
    }),`;

const configPath = `
export function projectConfigPath(fs: FileSystem.FileSystem, legacy: string) {
  const preferred = legacy.slice(0, -T3_PROJECT_FILE_NAME.length) + "talos.json";
  return fs.stat(preferred).pipe(
    Effect.as(preferred),
    Effect.catch((error) => Effect.succeed(error.reason._tag === "NotFound" ? legacy : preferred)),
  );
}
`;

module.exports = function projectConfig(file, source) {
  // Older releases predate some config readers, including handoff.
  if (
    !source.includes("T3_PROJECT_FILE_NAME") &&
    !source.includes("t3.json") &&
    !file.endsWith("/projectCommands.ts")
  )
    return source;
  let text = source;
  function edit(before, after) {
    const next = text.replace(before, after);
    assert.notEqual(next, text, file + ": missing " + before);
    text = next;
  }
  function resolvePath(prefix, expression) {
    edit(expression, "(yield* projectConfigPath(fileSystem, " + expression + "))");
    text = `import { projectConfigPath } from "${prefix}project/T3ProjectFileLoader.ts";\n` + text;
  }
  switch (file) {
    case "scripts/scenarios/overlapping-project-action-imports-both-persist.e2e.ts":
      edit('"t3.json": JSON.stringify({', '"t3.json": "{}",\n      "talos.json": JSON.stringify({');
      break;
    case "apps/server/src/project/T3ProjectFileLoader.ts":
      edit(
        "const filePath = path.join(workspaceRoot, T3_PROJECT_FILE_NAME);",
        "const filePath = yield* projectConfigPath(fileSystem, path.join(workspaceRoot, T3_PROJECT_FILE_NAME));",
      );
      edit("${T3_PROJECT_FILE_NAME} at", "project config at");
      return text + configPath;
    case "apps/server/src/workspace/WorkspaceFolders.ts":
      resolvePath("../", "path.join(root, T3_PROJECT_FILE_NAME)");
      break;
    case "apps/server/src/workspace/TaskFolders.ts":
      edit(
        "const projectFile = (projectRoot: string) =>",
        "const projectFile = Effect.fnUntraced(function* (projectRoot: string) { return yield*",
      );
      resolvePath("../", "path.join(projectRoot, T3_PROJECT_FILE_NAME)");
      edit("  const worktreeLayout =", "  });\n  const worktreeLayout =");
      edit("in ${T3_PROJECT_FILE_NAME}", "in talos.json or t3.json");
      break;
    case "apps/server/src/mcp/toolkits/project/handlers.ts":
      resolvePath("../../../", "`${workspaceRoot}/${T3_PROJECT_FILE_NAME}`");
      break;
    case "apps/server/src/vcs/GitVcsDriverCore.ts":
    case "apps/server/src/peer/handoff/HandoffGit.ts":
      // Read the same commit as upstream, including before a sparse checkout exists.
      edit(
        /(executeGit\(\s*"GitVcsDriver.createWorktree.readProjectFile",\s*\w+,\s*|git\(repoRoot, )\["show", `(HEAD|\$\{ref\}):\$\{T3_PROJECT_FILE_NAME\}`\](,\s*\{\s*allowNonZeroExit: true,?\s*\},?\s*\))/g,
        (original) =>
          original.replace("${T3_PROJECT_FILE_NAME}", "talos.json") +
          `.pipe(Effect.flatMap((result) => result.exitCode === 0 ? Effect.succeed(result) : ${original}))`,
      );
      text = text
        .replaceAll("t3.json is invalid", "Project config is invalid")
        .replaceAll("t3.json names", "Project config names");
      break;
    case "packages/client-runtime/src/state/projectCommands.ts":
      edit("    readFile,\n", "    readFile," + configQuery + "\n");
      break;
    case "apps/mobile/src/features/threads/use-new-task-project-defaults.ts":
      edit("projectEnvironment.readFile(", "projectEnvironment.readProjectConfig(");
      break;
    case "apps/web/src/components/files/projectFilesQueryState.ts":
      edit(
        "  return projectEnvironment.readFile({",
        `  if (config) return projectEnvironment.readProjectConfig({
    environmentId, input: { cwd, relativePath: T3_PROJECT_FILE_NAME, allowMissing: true },
  });
  return projectEnvironment.readFile({`,
      );
      edit(/(function getProjectFileQueryAtom\([^)]*)\)/, "$1  config = false,\n)");
      edit(/(function useProjectFileQuery\([^)]*)\)/, "$1  config = false,\n)");
      edit(
        "? getProjectFileQueryAtom(environmentId, cwd, relativePath)",
        "? getProjectFileQueryAtom(environmentId, cwd, relativePath, config)",
      );
      edit(
        "optimisticFileAtom(environmentId, cwd, relativePath ?? EMPTY_PROJECT_FILE_PATH)",
        "optimisticFileAtom(environmentId, cwd, (config ? readData?.relativePath : relativePath) ?? EMPTY_PROJECT_FILE_PATH)",
      );
      break;
    case "apps/web/src/hooks/useT3ProjectFileScripts.ts":
      edit(
        "T3_PROJECT_FILE_NAME, cwd !== null)",
        "T3_PROJECT_FILE_NAME, cwd !== null, undefined, true)",
      );
      break;
    case "apps/web/src/lib/t3ProjectFileDefaults.logic.test.ts":
      edit("readFile: () => query", "readProjectConfig: () => query");
      break;
    case "apps/web/src/lib/t3ProjectFileDefaults.ts":
      edit(
        /getProjectFileQueryAtom\(environmentId, workspaceRoot, T3_PROJECT_FILE_NAME\)/g,
        "getProjectFileQueryAtom(environmentId, workspaceRoot, T3_PROJECT_FILE_NAME, true)",
      );
      edit(
        "    T3_PROJECT_FILE_NAME,\n    result,",
        "    result?.relativePath ?? T3_PROJECT_FILE_NAME,\n    result,",
      );
      break;
    case "apps/web/src/components/settings/SettingsScopeContext.tsx":
      edit("workspaceRoot, T3_PROJECT_FILE_NAME),", "workspaceRoot, T3_PROJECT_FILE_NAME, true),");
      edit(
        "const data =\n        get(optimisticFileAtom(environmentId, workspaceRoot, T3_PROJECT_FILE_NAME))?.data ??\n        AsyncResult.getOrElse(result, () => null);",
        `const read = AsyncResult.getOrElse(result, () => null);
      const data = get(optimisticFileAtom(environmentId, workspaceRoot, read?.relativePath ?? T3_PROJECT_FILE_NAME))?.data ?? read;`,
      );
      break;
    case "apps/web/src/components/settings/settingsLayout.tsx":
      return text.replace("repository's t3.json", "repository's talos.json / t3.json");
    case "apps/web/src/components/settings/SettingInheritance.tsx":
      edit('label: "t3.json"', 'label: "talos.json / t3.json"');
      break;
    case "apps/web/src/components/CommandPalette.tsx":
      text = text.replace('"t3.json",', '"talos.json", "t3.json",');
      break;
    default:
      if (
        /\/i18n\/translations\/.*\.json$|\/(ProjectScriptsControl|ProjectActionsSettings|ProjectDefaultsSettings|ProjectWorktreeLayoutSettings|WorktreeLayoutApprovalDialogHost|SettingsServerControlsRouteScreen|ServerSettingsScreen|settingsSearch|policyTemplates)\.tsx?$/.test(
          file,
        )
      ) {
        text = text.replaceAll("t3.json", "talos.json / t3.json");
      }
  }
  return text;
};
