const translations = {
  en: [
    "Edit thread details",
    "Notify when turns finish",
    'Override "Only when a thread needs you" for this thread. Other notification settings still apply.',
  ],
  de: [
    "Thread-Details bearbeiten",
    "Nach jeder Antwort benachrichtigen",
    "Ignoriert „Nur wenn ein Thread dich braucht“ für diesen Thread. Alle anderen Benachrichtigungseinstellungen gelten weiterhin.",
  ],
  es: [
    "Editar detalles del hilo",
    "Avisar al terminar cada turno",
    "Ignora «Solo cuando un hilo te necesite» en este hilo. Los demás ajustes de notificaciones se mantienen.",
  ],
  fr: [
    "Modifier les détails du fil",
    "Me prévenir à la fin de chaque tour",
    "Ignore le réglage « Seulement quand un fil a besoin de vous » pour ce fil. Les autres réglages de notification restent actifs.",
  ],
  ja: [
    "スレッドの詳細を編集",
    "ターンの終了時に通知",
    "このスレッドでは「対応が必要なときのみ」を無視します。他の通知設定は引き続き適用されます。",
  ],
  ko: [
    "스레드 세부 정보 편집",
    "각 턴이 끝나면 알림",
    "이 스레드에서는 '내가 필요할 때만' 설정을 무시합니다. 다른 알림 설정은 그대로 적용됩니다.",
  ],
  pl: [
    "Edytuj szczegóły wątku",
    "Powiadamiaj po każdej turze",
    "Pomija ustawienie „Tylko gdy wątek wymaga uwagi” w tym wątku. Pozostałe ustawienia powiadomień nadal obowiązują.",
  ],
  "pt-BR": [
    "Editar detalhes da conversa",
    "Avisar ao fim de cada turno",
    "Ignora a opção “Só quando a conversa precisar de você” nesta conversa. As outras configurações de notificação continuam valendo.",
  ],
  ru: [
    "Изменить сведения о ветке",
    "Уведомлять по завершении каждого хода",
    "Игнорировать настройку «Только когда требуется ваше внимание» для этой ветки. Остальные настройки уведомлений не меняются.",
  ],
  sv: [
    "Redigera tråddetaljer",
    "Meddela efter varje tur",
    "Åsidosätt ”Bara när en tråd behöver dig” för den här tråden. Övriga aviseringsinställningar gäller fortfarande.",
  ],
  zh: [
    "编辑会话详情",
    "每轮结束时通知我",
    "此会话将忽略“仅在需要你时通知”。其他通知设置仍然有效。",
  ],
};
module.exports = (locale, message) => translations[locale]?.[translations.en.indexOf(message)];
