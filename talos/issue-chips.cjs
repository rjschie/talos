const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

module.exports = function issueChips(file, source) {
  const web = "apps/web/src/components/";
  const mobile = "apps/mobile/src/features/threads/";
  function edit(anchor, replacement) {
    assert.equal(source.split(anchor).length, 2, file + ": " + anchor);
    source = source.replace(anchor, () => replacement);
  }
  function before(anchor, insertion) {
    edit(anchor, insertion + anchor);
  }
  if (file === "packages/contracts/src/composerContext.ts") {
    before(
      "export const PullRequestContextMetadata =",
      `export const IssueContextMetadata = Schema.Struct({
  displayKey: ShortString,
  title: ShortString,
  url: PageUrl,
  closed: Schema.Boolean,
});
export type IssueContextMetadata = typeof IssueContextMetadata.Type;

`,
    );
    before(
      "  pullRequest: Schema.optionalKey(PullRequestContextMetadata)",
      "  issue: Schema.optionalKey(IssueContextMetadata),\n",
    );
  }
  if (file === "packages/client-runtime/src/pullRequestAgentTasks.ts") {
    source = 'import type { ComposerIssueItem } from "./state/issues.ts";\n' + source;
    source += fs.readFileSync(path.join(__dirname, "issue-context.ts.template"), "utf8");
  }
  if (file === "packages/shared/src/reviewCommentFormat.ts") {
    before("  readonly pullRequest?: unknown;", "  readonly issue?: unknown;\n");
    edit(
      "if (comment.pullRequest !== undefined) return false;",
      "if (comment.issue !== undefined || comment.pullRequest !== undefined) return false;",
    );
  }
  if (file === "apps/web/src/reviewCommentContext.ts") {
    edit(
      "import { PullRequestContextMetadata }",
      "import { IssueContextMetadata, PullRequestContextMetadata }",
    );
    before("  pullRequest: Schema.optional(", "  issue: Schema.optional(IssueContextMetadata),\n");
    before("  readonly pullRequest?:", "  readonly issue?: IssueContextMetadata | undefined;\n");
  }
  if (file === "apps/web/src/lib/composerContextRecords.ts") {
    before(
      "  const pullRequestNumber = pullRequestContextNumber(comment);",
      "  if (comment.issue) return comment.issue.displayKey;\n",
    );
    for (const name of ["comment", "record"]) {
      before(
        "    ...(" + name + ".pullRequest !== undefined",
        "    ...(" + name + ".issue ? { issue: " + name + ".issue } : {}),\n",
      );
    }
  }
  if (file === web + "chat/ChatComposer.tsx" || file === mobile + "use-composer-command-menu.ts") {
    edit(
      '    if (item.type === "pull-request") {',
      '    if (item.type === "pull-request" || item.type === "issue") {',
    );
    if (file.startsWith(web)) {
      source =
        'import { issueComposerContext } from "@t3tools/client-runtime/pull-request-agent-tasks";\nimport { reviewCommentFromRecord } from "~/lib/composerContextRecords";\n' +
        source;
      before("    openPullRequest: (event:", "    threadRef: routeThreadRef,\n");
      edit(
        "const comment = buildPullRequestReferenceContext(item.pullRequest);",
        `const comment = item.type === "issue"
        ? reviewCommentFromRecord(issueComposerContext(item, reviewCommentContextId(item.id)))
        : buildPullRequestReferenceContext(item.pullRequest);`,
      );
    } else {
      edit(
        "import { pullRequestComposerContext }",
        "import { issueComposerContext, pullRequestComposerContext }",
      );
      edit(
        "const record = pullRequestComposerContext(item.pullRequest, uuidv4());",
        'const record = item.type === "issue" ? issueComposerContext(item, uuidv4()) : pullRequestComposerContext(item.pullRequest, uuidv4());',
      );
    }
  }
  if (file === web + "composerContextActions.ts") {
    source = 'import type { ScopedThreadRef } from "@t3tools/contracts/environment";\n' + source;
    before("  environmentId: EnvironmentId | null;", "  threadRef?: ScopedThreadRef;\n");
  }
  if (file === web + "contextChipParts.tsx") {
    source =
      `import type { IssueContextMetadata } from "@t3tools/contracts/composerContext";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useOpenIssueLink } from "~/lib/openIssueLink";
import { useOpenLink } from "~/browser/useOpenLink";
import { CircleDotIcon, CircleCheckIcon } from "lucide-react";
` +
      source +
      fs.readFileSync(path.join(__dirname, "issue-chip.tsx.template"), "utf8");
  }
  if (
    file === web + "composerContextPresentation.tsx" ||
    file === web + "chat/UserMessageContextChips.tsx"
  ) {
    const draft = file === web + "composerContextPresentation.tsx";
    before("  PullRequestChip,", "  IssueChip,\n");
    before(
      "  const metadata = props.record.pullRequest;",
      `  if (props.record.issue) return <IssueChip issue={props.record.issue} threadRef={${draft ? "actions.threadRef" : "threadRef"}} ${draft ? "" : "copyMarkdown={props.copyMarkdown}"} />;\n`,
    );
    const record = draft ? "entry.record" : "record";
    edit(
      `if (isPullRequest && ${record}.pullRequest !== undefined)`,
      `if (${record}.issue || (isPullRequest && ${record}.pullRequest !== undefined))`,
    );
  }
  if (file === "apps/mobile-nitro/src/features/thread/ComposerCommandMenu.tsx") {
    edit(
      "import { pullRequestComposerContext }",
      "import { issueComposerContext, pullRequestComposerContext }",
    );
    before('    case "pull-request":\n      return "";', '    case "issue":\n');
    before(
      '      case "pull-request":\n        attach(',
      '      case "issue":\n        attach(issueComposerContext(item, randomUUID()));\n        return;\n',
    );
  }
  if (file === "apps/mobile/src/lib/composerChipPresentation.ts") {
    before("    readonly pullRequest?: {", "    readonly issue?: { readonly closed: boolean };\n");
    before(
      "  const presentationKind =",
      '  if (kind === "review-comment" && record?.issue) return { icon: "circle-dashed", accent: record.issue.closed ? "#8a70dd" : "#009f6e" };\n',
    );
  }
  if (file === "apps/mobile-nitro/src/features/thread/composerChips.ts") {
    before(
      '  if (record.kind === "review-comment" && record.sectionId',
      '  if (record.kind === "review-comment" && record.issue) return { symbol: record.issue.closed ? "checkmark.circle" : "git.issue", icon: "circle-dashed", accent: record.issue.closed ? "#8a70dd" : "#009f6e" } as const;\n',
    );
  }
  if (file === "apps/mobile/src/features/review/reviewCommentSelection.ts") {
    before(
      '      record.sectionId.startsWith("pull-request:") ||',
      "      record.issue !== undefined ||\n",
    );
  }
  if (file === "apps/mobile-nitro/src/state/reviewComments.ts") {
    before(
      "        (item.record.pullRequest !== undefined &&",
      "        (item.record.issue !== undefined && record.issue?.url === item.record.issue.url) ||\n",
    );
    edit(
      "existing.pullRequest?.url === record.pullRequest?.url &&",
      "existing.issue?.url === record.issue?.url && existing.pullRequest?.url === record.pullRequest?.url &&",
    );
  }
  if (file === "apps/mobile/src/components/ComposerContextSheet.tsx") {
    source = 'import { tryOpenWebLink } from "../lib/openExternalUrl";\n' + source;
    edit(
      '{!record.sectionId.startsWith("pull-request:") ? (',
      `{record.issue ? (
                  <Pressable accessibilityRole="link" onPress={() => void tryOpenWebLink(record.issue!.url)}>
                    <ContextField label={record.issue.displayKey} value={record.issue.title + "\\n" + record.issue.url} />
                  </Pressable>
                ) : !record.sectionId.startsWith("pull-request:") ? (`,
    );
  }
  return source;
};
