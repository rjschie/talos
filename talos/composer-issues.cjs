const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const issueImport =
  'import type { ComposerIssueItem } from "@t3tools/client-runtime/state/issues";\n';
const mergeImport = 'import { mergeComposerIssues } from "@t3tools/client-runtime/state/issues";\n';

module.exports = function composerIssues(file, source) {
  function edit(anchor, replacement) {
    assert.equal(source.split(anchor).length, 2, file + ": " + anchor);
    source = source.replace(anchor, () => replacement);
  }
  function before(anchor, insertion) {
    edit(anchor, insertion + anchor);
  }
  if (file === "packages/client-runtime/src/state/issues.ts") {
    before(
      "const SIDEBAR_PENDING_DETAILS",
      `export interface ComposerIssueItem {
  readonly type: "issue";
  readonly id: string;
  readonly url: string;
  readonly state: IssueState;
  readonly label: string;
  readonly description: string;
}

export function mergeComposerIssues<T extends { label: string }>(
  rows: readonly T[], issues: readonly ComposerIssueItem[], query: string,
): Array<T | ComposerIssueItem> {
  if (!issues.length) return [...rows];
  const exact = /^\\d+$/.test(query) ? "#" + Number(query) : null;
  const merged: Array<T | ComposerIssueItem> = exact
    ? [...rows.filter(row => row.label === exact), ...issues.filter(issue => issue.label === exact)]
    : [];
  for (let i = 0; i < Math.max(rows.length, issues.length); i++) {
    const pr = rows[i];
    const issue = issues[i];
    if (pr && pr.label !== exact) merged.push(pr);
    if (issue && issue.label !== exact) merged.push(issue);
  }
  return merged;
}

`,
    );
    before(
      "  return {\n    /** The threads an issue",
      fs.readFileSync(path.join(__dirname, "composer-issues.ts.template"), "utf8"),
    );
    before(
      "    refreshList(\n",
      `    composer(environmentId: EnvironmentId | null, projectId: IssueRef["projectId"] | null, query: string | null) {
      return environmentId && projectId && query !== null
        ? composer(JSON.stringify([environmentId, projectId, query.slice(0, 200)]))
        : idleComposer;
    },
`,
    );
  }
  const web = "apps/web/src/components/chat/";
  const mobile = "apps/mobile/src/features/threads/";
  if (file === web + "ComposerCommandMenu.tsx") {
    source = issueImport + source;
    edit(
      "export type ComposerCommandItem =",
      "export type ComposerCommandItem = ComposerIssueItem",
    );
    source = 'import { issueStatePresentation } from "../issue/issuePresentation";\n' + source;
    edit(
      "resolvePullRequestState(props.item.pullRequest, m) : null;",
      'resolvePullRequestState(props.item.pullRequest, m) : props.item.type === "issue" ? issueStatePresentation(props.item.state) : null;',
    );
    edit(
      "props.triggerKind ? m(LISTBOX_LABEL_BY_TRIGGER[props.triggerKind]) : undefined",
      'props.triggerKind === "pull-request" ? m(msg("Pull requests")) + " / " + gt({ context: "sidebar link to the list of issues" })`Issues` : props.triggerKind ? m(LISTBOX_LABEL_BY_TRIGGER[props.triggerKind]) : undefined',
    );
    edit("gt`Finding pull request...`", "gt`Searching…`");
  }
  if (file === web + "useComposerMenuItems.ts") {
    source =
      mergeImport +
      'import { issueEnvironment } from "~/state/issues";\nimport { environmentPresentations } from "~/state/presentation";\n' +
      source;
    before(
      "  const pullRequestListTargets =",
      `  const issueQuery = composerTrigger?.kind === "pull-request" ? composerTrigger.query : null;
  const settledIssue = useDebouncedValue(issueQuery, 180);
  const canReadIssues = useAtomValue(environmentPresentations.serverConfigsAtom,
    configs => issueQuery !== null && configs.get(environmentId)?.environment.capabilities.issues === true);
  const issueSearch = useAtomValue(issueEnvironment.composer(environmentId, pullRequestProjectId,
    canReadIssues && issueQuery === settledIssue ? issueQuery : null));
`,
    );
    edit(
      "    results,\n    isPending:",
      "    results: issueQuery === null ? results : mergeComposerIssues(results, issueSearch.items, issueQuery),\n    isPending:",
    );
    before(
      '    (composerTriggerKind === "path" && workspaceEntries.isPending)',
      "    (canReadIssues && (issueSearch.pending || settledIssue !== issueQuery)) ||\n",
    );
    edit(
      "return composerTrigger?.query\n        ? gt`No pull request matches ${{ query: composerTrigger.query }}.`\n        : gt`No pull requests found in this repository.`;",
      "return gt`No results found.`;",
    );
  }
  if (file === web + "ChatComposer.tsx") {
    edit("gt`Finding pull request...`", "gt`Searching…`");
  }
  if (file === mobile + "ThreadComposer.tsx") {
    before(
      "    pullRequestProjectId:",
      "    issuesEnabled: props.serverConfig?.environment.capabilities.issues === true,\n",
    );
  }
  if (file === mobile + "ComposerCommandPopover.tsx") {
    source = issueImport + 'import { issueStatus } from "../issues/issuePresentation";\n' + source;
    edit(
      "export type ComposerCommandItem =",
      "export type ComposerCommandItem = ComposerIssueItem",
    );
    before(
      '    case "pull-request":\n      return pullRequestStatus',
      '    case "issue": return issueStatus(item.state).icon;\n',
    );
    edit(
      '              : "accent-icon-subtle"',
      '              : props.item.type === "issue" ? issueStatus(props.item.state).tint : "accent-icon-subtle"',
    );
    edit(
      'return resolve(msg("Pull requests"));',
      'return resolve(msg("Pull requests")) + " / " + resolve(msg({ context: "screen title, list of issues" })`Issues`);',
    );
    edit(
      'return resolve(msg("No matching pull requests."));',
      'return resolve(msg("No results."));',
    );
  }
  if (file === mobile + "use-composer-command-menu.test.ts") {
    before(
      'vi.mock("../../state/queries"',
      'vi.mock("../../state/issues", () => ({ issueEnvironment: {} }));\n',
    );
  }
  if (file === mobile + "use-composer-command-menu.ts") {
    source = mergeImport + 'import { issueEnvironment } from "../../state/issues";\n' + source;
    edit("import { useAtomRefresh }", "import { useAtomRefresh, useAtomValue }");
    before("  useComposerPullRequestSearch,", "  useDebouncedValue,\n");
    before("  pullRequestProjectId = null,", "  issuesEnabled = false,\n");
    before("  readonly pullRequestProjectId?:", "  readonly issuesEnabled?: boolean;\n");
    before(
      "  const pullRequestSearch =",
      `  const issueQuery = issuesEnabled && trigger?.kind === "pull-request" ? trigger.query : null;
  const settledIssue = useDebouncedValue(issueQuery, 180);
  const issueSearch = useAtomValue(issueEnvironment.composer(environmentId, pullRequestProjectId,
    issueQuery === settledIssue ? issueQuery : null));
`,
    );
    edit(
      "    results,\n    // Found threads",
      "    results: issueQuery === null ? results : mergeComposerIssues(results, issueSearch.items, issueQuery),\n    // Found threads",
    );
    edit(
      "? pullRequestSearch.isPending : pathSearch.isPending",
      "? pullRequestSearch.isPending || issueSearch.pending || issueQuery !== settledIssue : pathSearch.isPending",
    );
  }
  if (file === "apps/mobile-nitro/src/features/thread/ComposerCommandMenu.tsx") {
    source =
      issueImport +
      mergeImport +
      'import { issueStatus } from "../issues/issuePresentation.ts";\n' +
      source;
    edit("type CommandItem =", "type CommandItem = ComposerIssueItem");
    edit("formatQueryError, pullRequests", "formatQueryError, issues, pullRequests");
    edit(
      'if (item.type === "pull-request") {\n    const status = pullRequestStatus(item.pullRequest);',
      'if (item.type === "pull-request" || item.type === "issue") {\n    const status = item.type === "issue" ? issueStatus(item.state) : pullRequestStatus(item.pullRequest);',
    );
    edit(
      'return resolve(msg("Pull requests"));',
      'return resolve(msg("Pull requests")) + " / " + resolve(msg({ context: "screen title, list of issues" })`Issues`);',
    );
    before("  readonly mentionsEnvironments: boolean;", "  readonly issuesEnabled: boolean;\n");
    before(
      "        mentionsEnvironments={offersLinkedEnvironments",
      "        issuesEnabled={picks.config?.environment.capabilities.issues === true}\n",
    );
    before(
      "  const pullRequestSearch =",
      `  const issueQuery = props.issuesEnabled && trigger.kind === "pull-request" ? trigger.query : null;
  const [settledIssue, setSettledIssue] = useState(issueQuery);
  useEffect(() => {
    const timer = setTimeout(() => setSettledIssue(issueQuery), PULL_REQUEST_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [issueQuery]);
  const issueSearch = useAtomValue(issues.composer(environmentId, props.projectId,
    issueQuery === settledIssue ? issueQuery : null));
`,
    );
    edit(
      "    results,\n    isPending:",
      "    results: issueQuery === null ? results : mergeComposerIssues(results, issueSearch.items, issueQuery),\n    isPending:",
    );
    edit(
      ": pullRequestSearch.pending",
      ": pullRequestSearch.pending || issueSearch.pending || issueQuery !== settledIssue",
    );
    edit('m(msg("No matching pull requests."))', 'm(msg("No results"))');
  }
  return require("./issue-chips.cjs")(file, source);
};
