const assert = require("node:assert/strict");

module.exports = function cleanupSettings(file, text) {
  function edit(before, after) {
    assert.ok(text.includes(before), file + ": missing " + before);
    text = text.replace(before, () => after.replace("$&", before));
  }
  const labels =
    'import { cleanupChoices, cleanupTitle, cleanupDetail } from "@t3tools/client-runtime/contract-labels";\n';
  if (file === "packages/contracts/src/settings.ts") {
    edit(
      "export const ServerSettings = Schema.Struct({",
      `export const SettledCleanupHours = Schema.NullOr(Schema.Literals([0, 1, 3, 6, 12, 24, 48, 72, 168]));

$&
  settledCleanupHours: SettledCleanupHours.pipe(Schema.withDecodingDefault(Effect.succeed(1))),`,
    );
    edit(
      "  snoozeLimitedThreads: Schema.optionalKey(Schema.Boolean),",
      "$&\n  settledCleanupHours: Schema.optionalKey(SettledCleanupHours),",
    );
  }
  if (file === "packages/client-runtime/src/contractLabels.ts") {
    text += `
export const cleanupTitle = msg("Settled thread cleanup");
export const cleanupDetail = msg("Close agent tabs and stop their dev servers after a thread settles. Active previews wait until you leave. Project actions follow their own rules.");
export const cleanupChoices = [
  { value: 0, title: msg("Immediately") },
  { value: 1, title: msg("1h") },
  { value: 3, title: msg("3h") },
  { value: 6, title: msg("6h") },
  { value: 12, title: msg("12h") },
  { value: 24, title: msg("1d") },
  { value: 48, title: msg("2d") },
  { value: 72, title: msg("3d") },
  { value: 168, title: msg("7d") },
  { value: null, title: msg("Never") },
] as const;
`;
  }
  if (file === "apps/web/src/components/settings/settingsSearch.ts") {
    edit(
      '    id: "auto-settle-inactive-threads",',
      `    id: "settled-cleanup",
    title: msg("Settled thread cleanup"),
    to: "/settings/threads",
    searchTerms: [msg("Auto-settle"), msg("Preview browser")],
    requiresThreadAutoSettlement: true,
  },
  {
$&`,
    );
  }
  if (file === "apps/web/src/components/settings/SettingsPanels.tsx") {
    text = labels + text;
    edit(
      "    ...(settings.snoozeLimitedThreads !==",
      "    ...(settings.settledCleanupHours !== DEFAULT_UNIFIED_SETTINGS.settledCleanupHours ? [messages(cleanupTitle)] : []),\n$&",
    );
    edit(
      "      snoozeLimitedThreads: DEFAULT_UNIFIED_SETTINGS.snoozeLimitedThreads,",
      "$&\n      settledCleanupHours: DEFAULT_UNIFIED_SETTINGS.settledCleanupHours,",
    );
    edit(
      "  const mixedResponseStreamingMode =",
      '  const mixedCleanup = useScopedSettingsMixed(["settledCleanupHours"]);\n$&',
    );
    edit(
      '        <SettingsSection id="auto-settle" title={gt`Auto-settle`}>',
      `$&
          {!isProjectScope ? (
            <SettingsRow
              serverScoped
              settingKeys={["settledCleanupHours"]}
              {...setting("settled-cleanup")}
              description={messages(cleanupDetail)}
              control={
                <Select
                  value={mixedCleanup ? null : String(settings.settledCleanupHours)}
                  onValueChange={(id) => {
                    const option = cleanupChoices.find(({ value }) => String(value) === id);
                    if (option) updateSettings({ settledCleanupHours: option.value });
                  }}
                >
                  <SelectTrigger size="sm" className="w-full sm:w-40" aria-label={messages(cleanupTitle)}>
                    <SelectValue>{mixedCleanup ? gt\`Mixed\` : messages(cleanupChoices.find((option) => option.value === settings.settledCleanupHours)?.title ?? cleanupChoices[1].title)}</SelectValue>
                  </SelectTrigger>
                  <SelectPopup>
                    {cleanupChoices.map(({ value, title }) => (
                      <SelectItem key={String(value)} value={String(value)}>{messages(title)}</SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              }
            />
          ) : null}`,
    );
  }
  if (
    file === "apps/mobile/src/features/settings/SettingsServerControlsRouteScreen.tsx" ||
    file === "apps/mobile-nitro/src/features/settings/scopedServerSettings.ts"
  ) {
    edit('  "snoozeLimitedThreads",', '$&\n  "settledCleanupHours",');
  }
  if (file === "apps/mobile/src/features/settings/SettingsServerControlsRouteScreen.test.tsx") {
    edit(
      'vi.mock("../../components/ui/AppText",',
      'vi.mock("../../components/ui/Menu", () => ({ Menu: Children }));\n$&',
    );
    edit(
      '  it("disables auto-settle when',
      `  it("distinguishes Never from mixed cleanup delays", () => {
    const local = environment("local", "Local");
    act(() => root.render(<SettingsThreadsRouteScreen />));
    expect(container.textContent).toContain("Settled thread cleanup1h");
    local.serverConfig.settings.settledCleanupHours = null;
    mocks.targets = [local];
    act(() => root.render(<SettingsThreadsRouteScreen key={mocks.targets.length} />));
    expect(container.textContent).toContain("Settled thread cleanupNever");
    mocks.targets = [local, environment("remote", "Remote")];
    act(() => root.render(<SettingsThreadsRouteScreen key={mocks.targets.length} />));
    expect(container.textContent).toContain("Settled thread cleanupMixed");
  });

$&`,
    );
  }
  if (file === "apps/mobile/src/features/settings/ThreadSettingsSections.tsx") {
    text = labels + 'import { SettingsSelectRow } from "./components/SettingsSelectRow";\n' + text;
    edit(
      "      snoozeLimitedThreads?: boolean;",
      '$&\n      settledCleanupHours?: ServerSettingsPatch["settledCleanupHours"];',
    );
    edit(
      "      <SettingsSection title={gt`Auto-settle`}>",
      `      {!projectSelected ? (
        <SettingsSection footer={m(cleanupDetail)}>
          <SettingsSelectRow
            label={m(cleanupTitle)}
            value={displayTargets.every((target) => target.settings.settledCleanupHours === referenceSettings.settledCleanupHours)
              ? m(cleanupChoices.find((item) => item.value === referenceSettings.settledCleanupHours)?.title ?? cleanupChoices[1].title)
              : gt\`Mixed\`}
            actions={disabledFor("settledCleanupHours") ? [] : cleanupChoices.map(({value, title}) => ({ id: String(value), title: m(title) }))}
            onSelect={(id) => {
              const option = cleanupChoices.find(({value}) => String(value) === id);
              if (option) writeToAll({ settledCleanupHours: option.value });
            }}
          />
        </SettingsSection>
      ) : null}
$&`,
    );
  }
  if (file === "apps/mobile-nitro/src/features/settings/ServerSettingsScreen.tsx") {
    text = labels + text;

    edit(
      "            {!pending && autoSettleSync !== null",
      `            {!projectSelected && autoSettleRef !== null ? (
              <GroupedSection title={m(cleanupTitle)} footer={m(cleanupDetail)}>
                {cleanupChoices.map(({value, title}) => (
                  <ChoiceRow key={String(value)} title={m(title)}
                    selected={!isMixed("settledCleanupHours") && uniform("settledCleanupHours") === value}
                    disabled={disabledFor("settledCleanupHours")}
                    onPress={() => write({ settledCleanupHours: value })} />
                ))}
              </GroupedSection>
            ) : null}
$&`,
    );
  }
  const locale = file.match(/^apps\/(?:mobile|web)\/src\/i18n\/translations\/(.+)\.json$/)?.[1];
  if (locale) {
    const copy = {
      en: [
        "Settled thread cleanup",
        "Close agent tabs and stop their dev servers after a thread settles. Active previews wait until you leave. Project actions follow their own rules.",
        "Immediately",
        "Never",
        "Preview browser",
      ],
      de: [
        "Bereinigung erledigter Threads",
        "Agent-Tabs schließen und deren Entwicklungsserver stoppen, sobald ein Thread erledigt ist. Aktive Vorschauen bleiben bis zum Verlassen offen. Für Projektaktionen gelten eigene Regeln.",
        "Sofort",
        "Nie",
        "Vorschaubrowser",
      ],
      es: [
        "Limpieza de hilos resueltos",
        "Cierra las pestañas del agente y detiene sus servidores de desarrollo al resolver el hilo. Las vistas previas activas esperan hasta que salgas. Las acciones del proyecto tienen sus propias reglas.",
        "Inmediatamente",
        "Nunca",
        "Navegador de vista previa",
      ],
      fr: [
        "Nettoyage des fils terminés",
        "Fermer les onglets de l’agent et arrêter ses serveurs de développement une fois le fil terminé. Les aperçus actifs restent ouverts jusqu’à votre départ. Les actions du projet suivent leurs propres règles.",
        "Immédiatement",
        "Jamais",
        "Navigateur d’aperçu",
      ],
      ja: [
        "完了したスレッドの整理",
        "スレッド完了後にエージェントのタブを閉じ、開発サーバーを停止します。表示中のプレビューは離れるまで維持されます。プロジェクトのアクションには個別のルールが適用されます。",
        "すぐに",
        "しない",
        "プレビューブラウザ",
      ],
      ko: [
        "완료된 스레드 정리",
        "스레드가 완료되면 에이전트 탭을 닫고 개발 서버를 중지합니다. 사용 중인 미리보기는 나갈 때까지 유지됩니다. 프로젝트 작업에는 별도 규칙이 적용됩니다.",
        "즉시",
        "안 함",
        "미리보기 브라우저",
      ],
      pl: [
        "Porządkowanie zakończonych wątków",
        "Zamknij karty agenta i zatrzymaj jego serwery deweloperskie po zakończeniu wątku. Aktywne podglądy pozostaną otwarte do wyjścia. Akcje projektu mają własne reguły.",
        "Natychmiast",
        "Nigdy",
        "Przeglądarka podglądu",
      ],
      "pt-BR": [
        "Limpeza de conversas concluídas",
        "Fechar as abas do agente e parar seus servidores de desenvolvimento após a conclusão da conversa. As prévias ativas aguardam sua saída. As ações do projeto seguem regras próprias.",
        "Imediatamente",
        "Nunca",
        "Navegador de prévia",
      ],
      ru: [
        "Очистка завершённых обсуждений",
        "Закрывать вкладки агента и останавливать его серверы разработки после завершения обсуждения. Активные вкладки останутся открытыми до выхода. Для действий проекта действуют свои правила.",
        "Сразу",
        "Никогда",
        "Браузер предпросмотра",
      ],
      sv: [
        "Rensa avslutade trådar",
        "Stäng agentens flikar och stoppa dess utvecklingsservrar när tråden avslutas. Aktiva förhandsvisningar väntar tills du lämnar dem. Projektåtgärder har egna regler.",
        "Direkt",
        "Aldrig",
        "Förhandsvisning",
      ],
      zh: [
        "已结束会话清理",
        "会话结束后关闭智能体标签页并停止其开发服务器。使用中的预览会保留到您离开。项目操作遵循各自的规则。",
        "立即",
        "从不",
        "预览浏览器",
      ],
    }[locale];
    if (!copy) return text;
    const additions = Object.fromEntries(
      [
        "5a2e081c72d81c03",
        "c24c5381f99950f4",
        "27c5ae7ed9835197",
        "f9f3f5a213e56730",
        "080216bcb7953282",
      ].map((id, i) => [id, copy[i]]),
    );
    for (const [unit, keys] of [
      ["hour", ["d87aed5a50460067", "3458b00d670d8da4", "d7e2184cf630466f", "5acb8ff76f36e56f"]],
      ["day", ["650f5eb5509ed4c8", "957418c1995f5934", "f2112443f885360a", "1057f5f3ef32dcb3"]],
    ]) {
      const format = new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "narrow" });
      const counts = unit === "hour" ? [1, 3, 6, 12] : [1, 2, 3, 7];
      keys.forEach((key, i) => {
        additions[key] = format.format(counts[i]);
      });
    }
    for (const key of Object.keys(additions))
      if (text.includes('"' + key + '"')) delete additions[key];
    if (Object.keys(additions).length) edit("{", JSON.stringify(additions).slice(0, -1) + ",");
  }
  return text;
};
