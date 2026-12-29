const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { importPreferences } = require("./preferences.cjs");

test("reimport preferences without transferring accounts, access or unknown fields", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "talos-preferences-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const source = fs.mkdirSync(path.join(root, "source"), { recursive: true });
  const data = fs.mkdirSync(path.join(root, "data"), { recursive: true });
  const put = (dir, name, value) => fs.writeFileSync(path.join(dir, name), JSON.stringify(value));
  const get = (name) => JSON.parse(fs.readFileSync(path.join(data, name), "utf8"));
  const local = { providerInstances: { local: {} }, requireConnectDeviceApproval: true };
  put(data, "settings.json", local);
  put(source, "settings.json", {
    providerInstances: { other: {} },
    cloudSpeechCredentials: { token: "private" },
    requireConnectDeviceApproval: false,
    favorites: [{ provider: "codex", model: "example", token: "private" }],
    futureSecret: "private",
    fastWorktreeCheckout: false,
  });
  put(source, "client-settings.json", {
    settings: { language: "de", browserProfiles: ["private"] },
  });
  put(data, "client-settings.json", { language: "en", browserProfiles: ["local"] });
  const rule = { key: "ctrl+tab", command: "thread.next", when: "isDesktop" };
  put(source, "keybindings.json", [{ ...rule, token: "private" }]);
  put(data, "keybindings.json", []);
  importPreferences(source, data);
  assert.deepEqual(get("settings.json"), {
    ...local,
    favorites: [{ provider: "codex", model: "example" }],
    fastWorktreeCheckout: false,
  });
  assert.deepEqual(get("client-settings.json"), { language: "de", browserProfiles: ["local"] });
  assert.deepEqual(get("keybindings.json"), [rule]);
  fs.unlinkSync(path.join(source, "keybindings.json"));
  put(source, "client-settings.json", { language: "fr" });
  importPreferences(source, data);
  assert.equal(get("client-settings.json").language, "de");
  assert.deepEqual(get("keybindings.json"), [rule]);
});

test("merge actions by workspace without replacing local commands or enabling automatic runs", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "talos-actions-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const source = fs.mkdirSync(path.join(root, "source"), { recursive: true });
  const data = fs.mkdirSync(path.join(root, "data"), { recursive: true });
  const local = {
    id: "build",
    name: "Build",
    icon: "build",
    command: "make",
    runOnWorktreeCreate: true,
  };
  const action = { ...local, id: "test", name: "Test", command: "make test", runOnSettle: true };
  fs.writeFileSync(
    path.join(source, "settings.json"),
    JSON.stringify({
      projectSettingsOverrides: {
        old: {
          enableAgentDeviceAccess: true,
          defaultProjectScripts: [{ ...local, command: "other" }, action],
        },
      },
      projectScriptOverrides: { other: [action] },
      defaultProjectScripts: [action],
    }),
  );
  const file = path.join(data, "settings.json");
  fs.writeFileSync(
    file,
    JSON.stringify({
      projectSettingsOverrides: {
        current: { defaultProjectScripts: [local], defaultAutoPull: false },
      },
    }),
  );
  const projects = [
    { id: "old", mapped: "current" },
    { id: "other", mapped: "other" },
    { id: "legacy", mapped: "legacy", scripts: JSON.stringify([action]) },
  ];
  importPreferences(source, data, projects);
  importPreferences(source, data, projects);
  const settings = JSON.parse(fs.readFileSync(file, "utf8"));
  const manual = { ...action, runOnWorktreeCreate: false, runOnSettle: false };
  assert.deepEqual(settings.defaultProjectScripts, [manual]);
  assert.deepEqual(settings.projectSettingsOverrides.current, {
    defaultAutoPull: false,
    defaultProjectScripts: [local, manual],
  });
  assert.deepEqual(settings.projectScriptOverrides, {
    current: [local, manual],
    other: [manual],
    legacy: [manual],
  });
  assert.equal(settings.projectSettingsOverrides.old, undefined);
});

test("customized Talos settings and shortcuts win, stock values accept T3 changes", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "talos-conflicts-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const source = fs.mkdirSync(path.join(root, "source"), { recursive: true });
  const data = fs.mkdirSync(path.join(root, "data"), { recursive: true });
  const put = (dir, name, value) => fs.writeFileSync(path.join(dir, name), JSON.stringify(value));
  const get = (name) => JSON.parse(fs.readFileSync(path.join(data, name), "utf8"));
  const { DEFAULT_KEYBINDINGS } = require("../packages/shared/src/keybindings.ts");
  const stock = DEFAULT_KEYBINDINGS.filter((rule) => rule.command === "sidebar.toggle");
  const custom = { command: "thread.next", key: "ctrl+shift+k", when: "isDesktop" };
  const imported = { command: "sidebar.toggle", key: "mod+alt+b" };
  put(data, "keybindings.json", [...stock, custom]);
  put(source, "keybindings.json", [
    imported,
    { ...custom, key: "ctrl+tab" },
    { command: "thread.previous", key: "Shift+Control+K", when: "isDesktop" },
  ]);
  put(data, "settings.json", { fastWorktreeCheckout: true, backgroundCompactionEnabled: false });
  put(source, "settings.json", { fastWorktreeCheckout: false, backgroundCompactionEnabled: true });
  put(data, "client-settings.json", { settings: { language: "fr", threadDetailsOrder: ["mine"] } });
  put(source, "client-settings.json", {
    language: "de",
    threadDetailsOrder: ["other"],
    sendShortcut: "mod-enter",
  });
  for (let i = 0; i < 2; i++) {
    importPreferences(source, data);
    assert.deepEqual(get("settings.json"), {
      fastWorktreeCheckout: true,
      backgroundCompactionEnabled: true,
    });
    assert.deepEqual(get("client-settings.json").settings, {
      language: "fr",
      threadDetailsOrder: ["mine"],
      sendShortcut: "mod-enter",
    });
    assert.deepEqual(get("keybindings.json"), [imported, custom]);
  }
});
