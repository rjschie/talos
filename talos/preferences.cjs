const fs = require("node:fs");
const path = require("node:path");
const { isDeepStrictEqual } = require("node:util");
const {
  DEFAULT_KEYBINDINGS,
  compileResolvedKeybindingRule,
} = require("../packages/shared/src/keybindings.ts");
const { decodeJsonResult, fromLenientJson } = require("../packages/shared/src/schemaJson.ts");
const { KeybindingsConfig } = require("../packages/contracts/src/keybindings.ts");
const {
  DEFAULT_CLIENT_SETTINGS,
  DEFAULT_SERVER_SETTINGS,
  ClientSettingsSchema,
  ServerSettings,
  SparseServerSettings,
} = require("../packages/contracts/src/settings.ts");

// Both documents also hold machine-specific state. New settings must opt in.
const client = `
  notificationMode hostRequestNotificationsEnabled inAppNotificationsEnabled notificationsOnlyWhenNeeded
  favorites providerModelPreferences
  diffColorScheme chatWidth htmlPreviewWidth usageLimitsShowUsed effortDisplay appearanceContrast
  panelAnimationDurationMs browserDefaultViewport browserDefaultZoomFactor browserDefaultAppearance
  browserRecordingFrameRate browserRecordingShowKeyPresses browserRecordingShowMousePresses
  browserLinkTarget browserSearchEngine browserAutoShowFloatingPreview confirmQuit keepRunningInTray
  confirmThreadArchive confirmTerminalClose confirmThreadDelete confirmThreadUnpin diffFilesCollapsed
  diffIgnoreWhitespace diffLayout environmentIdentificationMode glassOpacity fontSizeInterface
  fontSizePrompt fontSizeCode fontSizeTerminal fontFamilyCode fontFamilyComposer fontFamilySans
  fontFamilyTerminal fontSmoothing persistComposerContextStrip sharedPanelWidth pullRequestLinksOpenInApp
  composerRichTextEnabled sendShortcut followUpBehavior sideThreadOpenTarget fileLinkOpenTarget
  proactivePanelsEnabled showSkillsInSlashMenu boringSidebarEnabled boringSidebarMultilineRows
  threadPopoutWindowsEnabled toolCallVisibility openThreadsAtLastUserMessage screenReaderAnnouncements
  screenReaderWindowTitle threadDetailsUsageEnabled threadDetailsItems threadDetailsOrder sidebarRowLayout
  sidebarRowLayoutSetAt sidebarWorkingShelfEnabled sidebarThreadGroupTint sidebarProjectGroupingMode
  sidebarProjectSortOrder sidebarThreadSortOrder timestampFormat voiceShortcutMode speechLanguage
  speechTranslateToEnglish speechCustomWords speechSilenceFiltering speechStreaming speechRemoveFillerWords
  speechCorrectionWord language snapShotShortcut snapShotPlaySound snapShotSound snapShotFlash
  snapShotAnimations wordWrap broadcastMode mathRenderingEnabled
`;
const server = `
  favorites providerModelPreferences
  fastWorktreeCheckout responseStreamingMode keepAwakeWhileAgentsWork speechAcceleration
  sidebarAutoSettleAfterDays idleCompaction snoozePresets hideTaggedThreads threadGroupsEnabled
  promptSuggestionsEnabled backgroundCompactionEnabled sidebarAutoSettleKeepPullRequests
  sidebarAutoSettleOnMerge defaultTheme defaultThemeSetAt defaultAppearance defaultAppearanceSetAt
  defaultSidebarRowLayout defaultSidebarRowLayoutSetAt defaultThreadEnvMode newWorktreesStartFromOrigin
  worktreeSubmodules ghqCloneLayout branchNamingMode branchNamePrefix removeAgentCreditsOnMerge
  sourceControlWritingStyle reviewGuidesEnabled pullRequestMergeMethod
`;

const documents = [
  ["client-settings.json", ClientSettingsSchema, client, DEFAULT_CLIENT_SETTINGS],
  ["settings.json", ServerSettings, server, DEFAULT_SERVER_SETTINGS],
];
const marker = "keybindings-migrations";
const files = [...documents.map(([name]) => name), "keybindings.json", marker];

function regularFile(file) {
  const info = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!info) return;
  if (!info.isFile()) throw new Error("Expected a regular file: " + file);
  return true;
}

function read(file) {
  if (regularFile(file)) return fs.readFileSync(file, "utf8");
}

function decode(schema, value, file) {
  const result = decodeJsonResult(schema)(JSON.stringify(value));
  if (result._tag === "Failure") throw new Error("Invalid preferences in " + file);
  return result.success;
}

function write(file, value) {
  regularFile(file);
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + "\n", { mode: 0o600 });
}

function manualScripts(scripts, file) {
  return decode(ServerSettings.fields.defaultProjectScripts, scripts, file).map((script) => ({
    ...script,
    runOnWorktreeCreate: false,
    runOnSettle: false,
  }));
}

function mergeScripts(existing, incoming) {
  const scripts = [...existing];
  for (const script of incoming) {
    if (
      !scripts.some(
        (current) =>
          current.id === script.id ||
          (current.name === script.name && current.command === script.command),
      )
    )
      scripts.push(script);
  }
  return scripts;
}

function projectScripts(settings, id, legacy) {
  const current = settings.projectSettingsOverrides?.[id]?.defaultProjectScripts;
  if (current != null) return current;
  if (Object.hasOwn(settings.projectScriptOverrides ?? {}, id))
    return settings.projectScriptOverrides[id];
  if (!settings.projectSettingsFolded && legacy) {
    const scripts = JSON.parse(legacy);
    if (scripts.length) return scripts;
  }
}

function importActions(incoming, local, projects, file) {
  const inherited = local.defaultProjectScripts ?? [];
  if (incoming.defaultProjectScripts?.length) {
    local.defaultProjectScripts = mergeScripts(
      inherited,
      manualScripts(incoming.defaultProjectScripts, file),
    );
  }
  for (const { id, mapped, scripts, existing } of projects) {
    const actions = projectScripts(incoming, id, scripts);
    if (actions == null) continue;
    const current = projectScripts(local, mapped, existing);
    if (!actions.length && (current != null || inherited.length)) continue;
    const merged = mergeScripts(current ?? inherited, manualScripts(actions, file));
    local.projectSettingsOverrides = {
      ...local.projectSettingsOverrides,
      [mapped]: { ...local.projectSettingsOverrides?.[mapped], defaultProjectScripts: merged },
    };
    local.projectScriptOverrides = { ...local.projectScriptOverrides, [mapped]: merged };
  }
}

function shortcutContext(rule) {
  const resolved = compileResolvedKeybindingRule(rule);
  return JSON.stringify(resolved ? [resolved.shortcut, resolved.whenAst] : [rule.key, rule.when]);
}

function mergeShortcuts(local, incoming) {
  const byCommand = (rules) => Map.groupBy(rules, (rule) => rule.command);
  const stock = byCommand(DEFAULT_KEYBINDINGS);
  const saved = byCommand(local);
  const customized = new Set();
  const reserved = new Set();
  for (const [command, rules] of saved) {
    if (isDeepStrictEqual(rules.map(shortcutContext), stock.get(command)?.map(shortcutContext)))
      continue;
    customized.add(command);
    for (const rule of rules) reserved.add(shortcutContext(rule));
  }
  const additions = incoming.filter(
    (rule) => !customized.has(rule.command) && !reserved.has(shortcutContext(rule)),
  );
  const replaced = byCommand(additions);
  if ([...replaced].every(([command, rules]) => isDeepStrictEqual(rules, saved.get(command))))
    return local;
  // Later rules take priority when shortcut conditions overlap.
  return [...additions, ...local.filter((rule) => !replaced.has(rule.command))];
}

function importSettings(source, data, projects, dev) {
  for (const [name, schema, keys, defaults] of documents) {
    const from = path.join(source, name);
    const to = path.join(data, name);
    if (dev && regularFile(to)) continue;
    const raw = read(from);
    if (raw === undefined && (schema !== ServerSettings || (!dev && !projects.length))) continue;
    const document = fromLenientJson(SparseServerSettings);
    const settings = (text, file) => {
      const doc = decode(document, text, file);
      const values =
        schema === ClientSettingsSchema && Object.hasOwn(doc, "settings")
          ? decode(SparseServerSettings, doc.settings, file)
          : doc;
      return { doc, values };
    };
    const incoming = settings(raw ?? "{}", from).values;
    const { doc, values } = settings(read(to) ?? "{}", to);
    const customized = (key) =>
      Object.hasOwn(values, key) && !isDeepStrictEqual(values[key], defaults[key]);
    const names = keys.trim().split(/\s+/);
    const protectedKeys = new Set(names.filter(customized));
    for (const key of names) {
      if (Object.hasOwn(incoming, key) && !protectedKeys.has(key.replace(/SetAt$/, "")))
        values[key] = decode(schema.fields[key], incoming[key], from);
    }
    if (schema === ServerSettings) {
      if (dev) {
        values.defaultTheme = "grove";
        values.defaultThemeSetAt = new Date().toISOString();
      } else importActions(incoming, values, projects, from);
    }
    if (doc !== values) doc.settings = values;
    write(to, doc);
  }
}

// These booleans and enums are embedded in the local mobile Dev bundle.
function mobileDevSettings(source) {
  const file = path.join(source, "client-settings.json");
  const doc = decode(fromLenientJson(SparseServerSettings), read(file) ?? "{}", file);
  const values = doc.settings ?? doc;
  const settings = {};
  for (const key of [
    "notificationsOnlyWhenNeeded",
    "usageLimitsShowUsed",
    "followUpBehavior",
    "toolCallVisibility",
    "openThreadsAtLastUserMessage",
    "sidebarProjectGroupingMode",
    "wordWrap",
  ]) {
    if (!Object.hasOwn(values, key)) continue;
    const name =
      { sidebarProjectGroupingMode: "projectGroupingMode", wordWrap: "codeWordBreak" }[key] ?? key;
    settings[name] = decode(ClientSettingsSchema.fields[key], values[key], file);
  }
  return settings;
}

function seedDevSettings(source, data) {
  importSettings(source, data, [], true);
}

function importPreferences(source, data, projects = []) {
  importSettings(source, data, projects, false);
  const from = path.join(source, "keybindings.json");
  const raw = read(from);
  if (raw === undefined) return;
  const to = path.join(data, "keybindings.json");
  const config = fromLenientJson(KeybindingsConfig);
  const local = decode(config, read(to) ?? "[]", to);
  const incoming = decode(config, raw, from);
  write(to, decode(KeybindingsConfig, mergeShortcuts(local, incoming), to));
  // Replaying migrations can put shortcuts the user removed back into the list.
  const known = new Set([
    "thread.next:ctrl+tab",
    "thread.previous:ctrl+shift+tab",
    "thread.next:add-ctrl+tab",
    "thread.previous:add-ctrl+shift+tab",
    "composer.sendBackground:mod+enter",
    "thread.steerQueuedMessage:ctrl+enter",
    "usage.period.month:mod+alt+3",
    "usage.period.quarter:mod+alt+4",
  ]);
  const ids = (read(path.join(source, marker)) ?? "").split(/\r?\n/).filter((id) => known.has(id));
  const target = path.join(data, marker);
  const applied = (read(target) ?? "").split(/\r?\n/).filter(Boolean);
  fs.writeFileSync(target, [...new Set([...applied, ...ids])].join("\n") + "\n", { mode: 0o600 });
}

module.exports = { mobileDevSettings, seedDevSettings, importPreferences, manualScripts, files };
