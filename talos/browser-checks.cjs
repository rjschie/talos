const assert = require("node:assert/strict");

module.exports = function browserChecks(file, text) {
  function replace(pattern, replacement) {
    assert.match(text, pattern, file + ": upstream browser instructions changed");
    text = text.replace(pattern, replacement);
  }

  if (file === "packages/provider-core/src/server/orchestrationInstructions.ts") {
    replace(
      /^- Never use .*? unasked to verify .*? Public pages:/m,
      "- For UI checks, use the built-in thread browser by default, even without an explicit browser request. Call preview_status first. Open a background tab with preview_open(open=false, reuseExistingTab=false) unless you already own a suitable background tab. Leave the UI preview available in the thread for mobile. Only bring it forward on request. Public pages:",
    );
    replace(
      /Close a tab you opened before you reply, unless the user asked for it or uses it\./,
      "Close other tabs you opened unless the user requested them or uses them.",
    );
    replace(/When browser work was asked, /, "For UI checks and requested browser work, ");
  }
  if (file === "apps/server/src/mcp/toolkits/preview/tools.ts") {
    replace(
      /Open a preview tab in this thread and show it\./,
      "Open a preview tab in this thread. For UI checks pass `open=false` unless the user asks to see it.",
    );
    replace(
      /Use it only when the current request asks for browser work.*?earlier turn\./,
      "Inspect the current page for UI checks or requested browser work.",
    );
  }
  return text;
};
