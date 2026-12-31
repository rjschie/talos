const assert = require("node:assert/strict");

const messages = {
  en: "Hide Wrapped 2026 from the sidebar? You can still open it from the command palette.",
  de: "Wrapped 2026 in der Seitenleiste ausblenden? Du kannst es weiterhin über die Befehlspalette öffnen.",
  es: "¿Ocultar Wrapped 2026 de la barra lateral? Podrás seguir abriéndolo desde la paleta de comandos.",
  fr: "Masquer Wrapped 2026 dans la barre latérale ? Vous pourrez toujours l’ouvrir depuis la palette de commandes.",
  ja: "サイドバーで Wrapped 2026 を非表示にしますか？コマンドパレットから引き続き開けます。",
  ko: "사이드바에서 Wrapped 2026을 숨길까요? 명령 팔레트에서 계속 열 수 있습니다.",
  pl: "Ukryć Wrapped 2026 na pasku bocznym? Nadal możesz otworzyć podsumowanie z palety poleceń.",
  "pt-BR":
    "Ocultar o Wrapped 2026 na barra lateral? Você ainda poderá abri-lo pela paleta de comandos.",
  ru: "Скрыть Wrapped 2026 на боковой панели? Его по-прежнему можно открыть через палитру команд.",
  sv: "Dölj Wrapped 2026 i sidofältet? Du kan fortfarande öppna det via kommandopaletten.",
  zh: "在侧边栏中隐藏 Wrapped 2026？你仍可从命令面板打开它。",
};

module.exports = function wrapped(file, text) {
  const locale = file.match(/^apps\/web\/src\/i18n\/translations\/(.+)\.json$/)?.[1];
  if (locale) {
    assert.ok(messages[locale], file);
    // prepare.cjs remaps this temporary key to the generated message hash.
    return text.replace("{", `{\n  "hideWrapped": ${JSON.stringify(messages[locale])},`);
  }
  if (file === "apps/web/src/hooks/useHiddenNavigationEntries.ts")
    return (
      text
        .replace(
          "import { OPTIONAL_NAVIGATION_ENTRIES }",
          "import { OPTIONAL_NAVIGATION_ENTRIES as sharedEntries }",
        )
        .replace("Schema.Literals(OPTIONAL_NAVIGATION_ENTRIES)", "Schema.Literals(sharedEntries)")
        .replace(
          "export function useHiddenNavigationEntries()",
          "function useSharedHiddenEntries()",
        ) +
      `
// Keep seasonal entries out of the permanent list. Older clients reject the whole list for one unknown entry.
export const OPTIONAL_NAVIGATION_ENTRIES = [...sharedEntries, "wrapped2026"] as const;
type Hidden = ReadonlyArray<(typeof OPTIONAL_NAVIGATION_ENTRIES)[number]>;

export function useHiddenNavigationEntries() {
  const [shared, setShared] = useSharedHiddenEntries();
  const [wrapped, setWrapped] = useLocalStorage("talos.wrapped2026.hidden", false, Schema.Boolean);
  const hidden: Hidden = wrapped ? [...shared, "wrapped2026"] : shared;
  const update = (value: Hidden | ((current: Hidden) => Hidden)) => {
    const next = typeof value === "function" ? value(hidden) : value;
    if (sharedEntries.some((entry) => shared.includes(entry) !== next.includes(entry))) {
      setShared(next.filter((entry) => entry !== "wrapped2026"));
    }
    if (wrapped !== next.includes("wrapped2026")) setWrapped(!wrapped);
  };
  return [hidden, update] as const;
}
`
    );
  if (file === "apps/web/src/components/settings/SidebarNavigationSettings.browser.test.tsx")
    return text
      .replaceAll("3 of 3 on", "4 of 4 on")
      .replaceAll("2 of 3 on", "3 of 4 on")
      .replaceAll(', Usage"', ', Usage, Wrapped 2026"');
  if (file === "apps/web/src/components/settings/SidebarNavigationSettings.tsx")
    return text
      .replace(
        "ChartNoAxesColumnIcon, ChevronDownIcon",
        "ChartNoAxesColumnIcon, ChevronDownIcon, GiftIcon",
      )
      .replace(
        "import {\n  NAVIGATION_ENTRY_LABELS,\n  OPTIONAL_NAVIGATION_ENTRIES,\n}",
        "import { NAVIGATION_ENTRY_LABELS }",
      )
      .replace(
        "import { useHiddenNavigationEntries }",
        "import {\n  OPTIONAL_NAVIGATION_ENTRIES,\n  useHiddenNavigationEntries,\n}",
      )
      .replace(
        "usage: ChartNoAxesColumnIcon,",
        "usage: ChartNoAxesColumnIcon,\n  wrapped2026: GiftIcon,",
      )
      .replace(
        "visible.map((entry) => m(NAVIGATION_ENTRY_LABELS[entry]))",
        'visible.map((entry) =>\n            entry === "wrapped2026" ? gt`Wrapped 2026` : m(NAVIGATION_ENTRY_LABELS[entry]),\n          )',
      )
      .replace(
        "const label = m(NAVIGATION_ENTRY_LABELS[entry])",
        'const label =\n                entry === "wrapped2026" ? gt`Wrapped 2026` : m(NAVIGATION_ENTRY_LABELS[entry])',
      );
  if (
    file !== "apps/web/src/components/sidebar/SidebarChrome.tsx" ||
    !text.includes("useWrappedUnopened")
  )
    return text;
  return text
    .replace(
      "import { useWrappedUnopened }",
      `import { requestConfirmDialog } from "../../confirmDialog";
import { contextMenuSourceOf, openContextMenuFromKeyboard } from "../../contextMenuSource";
import { readLocalApi } from "../../localApi";
import { useWrappedUnopened }`,
    )
    .replace("  onClick,\n}: {\n  icon:", "  onClick,\n  onContextMenu,\n}: {\n  icon:")
    .replace(
      "  onClick: () => void;",
      "  onClick: () => void;\n  onContextMenu?: React.MouseEventHandler<HTMLButtonElement>;",
    )
    .replace(
      '<SidebarMenuButton aria-label={label} onClick={onClick} size="icon">',
      `<SidebarMenuButton
            aria-label={label}
            onClick={onClick}
            onContextMenu={onContextMenu}
            onKeyDown={onContextMenu ? openContextMenuFromKeyboard : undefined}
            size="icon"
          >`,
    )
    .replace(
      "const [hiddenEntries] = useHiddenNavigationEntries();",
      `const [hiddenEntries, setHiddenEntries] = useHiddenNavigationEntries();

  const handleWrappedMenu = async (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const action = await readLocalApi()?.contextMenu.show(
      [{ id: "hide", label: gt\`Hide\` }],
      { x: event.clientX, y: event.clientY },
      contextMenuSourceOf(event),
    );
    if (action !== "hide") return;
    const confirmed = await requestConfirmDialog(
      gt\`${messages.en}\`,
    );
    if (confirmed) {
      setHiddenEntries((current) =>
        current.includes("wrapped2026") ? current : [...current, "wrapped2026"],
      );
    }
  };`,
    )
    .replace(
      /(          <SidebarUtilityItem\n +icon=\{\n +<>\n +<GiftIcon \/>[^]*?onClick=\{handleWrappedClick\})\n          \/>/,
      (_, item) => `          {!hiddenEntries.includes("wrapped2026") ? (
${item.replace(/^/gm, "  ")}
              onContextMenu={handleWrappedMenu}
            />
          ) : null}`,
    );
};
