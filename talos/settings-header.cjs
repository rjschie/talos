const assert = require("node:assert/strict");

const prefixes = {
  de: ["Einstellungen gelten für", "Einstellungen für"],
  en: ["Applying settings for", "Settings for"],
  es: ["Aplicando ajustes para", "Ajustes para"],
  fr: ["Paramètres appliqués à", "Paramètres pour"],
  ko: ["설정 적용 대상:", "설정 대상:"],
  pl: ["Stosowanie ustawień dla", "Ustawienia dla"],
  "pt-BR": ["Aplicando configurações para", "Configurações para"],
  ru: ["Применение настроек для", "Настройки для"],
  sv: ["Tillämpar inställningar för", "Inställningar för"],
  zh: ["设置应用于", "设置对象"],
};

module.exports = function settingsHeader(file, text) {
  function edit(before, after) {
    const updated = text.replace(before, after);
    assert.ok(updated !== text, file + ": missing " + before);
    text = updated;
  }

  if (file === "apps/web/src/routes/_chat.settings.tsx") {
    edit(
      "import { SETTINGS_DEVICE_ONLY_PATHS }",
      "import { SETTINGS_DEVICE_ONLY_PATHS, SettingsScopeSentence }",
    );
    edit(
      "flex h-12 shrink-0 items-center gap-3 border-b",
      "flex min-h-12 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b py-2",
    );
    edit("ms-auto flex shrink-0 items-center gap-1", "ms-auto flex min-w-0 items-center gap-2");
    edit("<AppRouteModalClose />", "<SettingsScopeSentence />\n              $&");
  }
  if (file === "apps/web/src/components/settings/settingsLayout.tsx") {
    edit('import { SettingsScopeSentence } from "./SettingsScopeSentence";\n', "");
    edit("          <SettingsScopeSentence />\n", "");
    edit("Goes above the scope sentence.", "Goes above the page content.");
  }
  if (file === "apps/web/src/components/settings/SettingsScopeSentence.tsx") {
    edit(/  const onEnvironment = .*;\n/, "");
    edit(/onEnvironment && hasCheckouts \? \([\s\S]*?\) : hasCheckouts \?/, "hasCheckouts ?");
    edit(/Applying settings for/g, "Settings for");
    edit(
      /px-3 text-sm text-muted-foreground sm:px-4/g,
      "justify-end text-sm text-muted-foreground",
    );
  }

  // prepare.cjs matches regenerated messages to translations by English text.
  const locale = file.match(/^apps\/web\/src\/i18n\/translations\/(.+)\.json$/)?.[1];
  if (locale === "ja") {
    edit(/"の設定を"/g, '"の設定"');
    edit(/"全体に適用中"/g, '"全体"');
    edit(/"に適用中"/g, '"内"');
  } else if (locale && prefixes[locale]) {
    const [before, after] = prefixes[locale];
    edit(new RegExp('"' + before + '"', "g"), '"' + after + '"');
  }
  return text;
};
