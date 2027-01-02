const assert = require("node:assert/strict");

const labels = {
  en: "Scroll to prompt",
  de: "Zur Eingabe scrollen",
  es: "Ir al mensaje",
  fr: "Revenir à la demande",
  ja: "プロンプトに移動",
  ko: "프롬프트로 이동",
  pl: "Przewiń do polecenia",
  "pt-BR": "Ir para a mensagem",
  ru: "К запросу",
  sv: "Rulla till frågan",
  zh: "滚动到提示词",
};

module.exports = function scrollToPrompt(file, text) {
  function edit(before, after) {
    assert.ok(text.includes(before), file + ": missing " + before);
    text = text.replace(before, after);
  }
  const locale = file.match(/^apps\/(?:web|mobile)\/src\/i18n\/translations\/(.+)\.json$/)?.[1];
  if (locale) {
    assert.ok(labels[locale], locale);
    edit("{", '{\n  "scroll-to-prompt": ' + JSON.stringify(labels[locale]) + ",");
  }
  if (file === "packages/client-runtime/src/work-log/scrollAnchor.ts") {
    text += `
// Row positions exclude the list header. Exclude the composer and footer from both measurements.
export function visibleTurnPrompt(
  state: {
    readonly data: readonly unknown[];
    readonly positionAtIndex: (index: number) => number | undefined;
    readonly sizeAtIndex: (index: number) => number | undefined;
  },
  prompts: readonly number[],
  firstVisible: number | null,
  top: number,
  height: number,
) {
  if (firstVisible == null || height < 100) return -1;
  let low = 0;
  let high = prompts.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (prompts[mid]! <= firstVisible) low = mid + 1;
    else high = mid;
  }
  const prompt = prompts[low - 1];
  if (prompt == null || prompt === firstVisible) return -1;
  const start = state.positionAtIndex(prompt);
  const next = prompts[low];
  const last = (next ?? state.data.length) - 1;
  const lastTop = state.positionAtIndex(last);
  if (start == null || lastTop == null) return -1;
  const end = next == null ? lastTop + (state.sizeAtIndex(last) ?? 0) : state.positionAtIndex(next);
  return end != null && end - start > height && end - top >= 100 ? prompt : -1;
}
`;
  }
  if (file === "apps/web/src/components/chat/TimelineOverlays.tsx") {
    edit("ChevronDownIcon,", "ChevronDownIcon, ChevronUpIcon,");
    text += `
export function ScrollToPromptButton({ onClick }: { onClick: () => void }) {
  return (
    <div className="chat-banner-lane pointer-events-none absolute top-0 z-20 flex justify-center pt-1">
      <Button
        onPointerDown={(event) => event.preventDefault()}
        onClick={onClick}
        className="pointer-events-auto"
        size="xs"
        variant="glass"
      >
        <ChevronUpIcon className="size-3.5" />
        <T>Scroll to prompt</T>
      </Button>
    </div>
  );
}
`;
  }
  if (file === "apps/web/src/components/chat/MessagesTimeline.tsx") {
    edit(
      "import { resolveWorkGroupScrollAnchor }",
      "import { resolveWorkGroupScrollAnchor, visibleTurnPrompt }",
    );
    edit(
      "import { TimelineMinimap }",
      'import { ScrollToPromptButton } from "./TimelineOverlays";\nimport { TimelineMinimap }',
    );
    edit(
      "  const refreshMinimap =",
      `  const [promptIndex, setPromptIndex] = useState(-1);
  const scrollToTurn = (index: number) => {
    navigateTimeline();
    void listRef.current?.scrollToIndex({
      index,
      animated: !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      viewOffset: TIMELINE_MINIMAP_TARGET_OFFSET,
    });
  };
  const refreshMinimap =`,
    );
    edit(
      "    // Long threads share",
      `    setPromptIndex(visibleTurnPrompt(
      state, minimapRowIndices, visibleRange.start, scroll,
      state.scrollLength - contentInsetEndAdjustment,
    ));
    // Long threads share`,
    );
    edit(
      "}, [restoringThreadPosition, scheduleMinimapRefresh]);",
      "}, [restoringThreadPosition, scheduleMinimapRefresh, rows, contentInsetEndAdjustment]);",
    );
    edit(
      "            {timelineScrollNode ? (\n              <TimelineMinimap",
      `            {!findActive && !restoringThreadPosition && promptIndex >= 0 && minimapRowIndices.includes(promptIndex) ? (
              <ScrollToPromptButton onClick={() => scrollToTurn(promptIndex)} />
            ) : null}
            {timelineScrollNode ? (
              <TimelineMinimap`,
    );
    edit(
      `onSelect={(item) => {
                  navigateTimeline();
                  void listRef.current?.scrollToIndex({
                    index: item.rowIndex,
                    animated: !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
                    viewOffset: TIMELINE_MINIMAP_TARGET_OFFSET,
                  });
                }}`,
      "onSelect={(item) => scrollToTurn(item.rowIndex)}",
    );
  }
  if (file === "apps/mobile/src/features/threads/ThreadFeed.tsx") {
    edit(
      "import { AppText as Text }",
      'import { visibleTurnPrompt } from "@t3tools/client-runtime/work-log/scroll-anchor";\nimport { ControlPill } from "../../components/ui/ControlPill";\nimport { AppText as Text }',
    );
    edit(
      "  const pendingFoldMessageId =",
      `  const promptIndices = useMemo(
    () => presentedFeed.flatMap((row, index) => row.type === "message" && row.message.role === "user" ? [index] : []),
    [presentedFeed],
  );
  const [promptIndex, setPromptIndex] = useState(-1);
  const pendingFoldMessageId =`,
    );
    edit(
      "    onIsAtEndChange?.(settling",
      `    setPromptIndex(visibleTurnPrompt(
      state, promptIndices, state.start,
      state.scroll + anchorTopInset - headerSizeRef.current - FEED_PADDING_TOP,
      state.scrollLength - anchorTopInset - contentInsetEndAdjustment.get(),
    ));
    onIsAtEndChange?.(settling`,
    );
    edit(
      "        </View>\n        {presentedFeed.length === 0 &&",
      `          {!settling && promptIndex >= 0 && promptIndices.includes(promptIndex) ? (
            <View className="absolute self-center" style={{ top: anchorTopInset + 8 }}>
              <ControlPill
                variant="pill"
                className="border border-border bg-glass-fallback shadow-md shadow-black/10"
                label={gt\`Scroll to prompt\`}
                icon={{ ios: "chevron.up", android: "keyboard_arrow_up" }}
                onPress={() => {
                  void listRef.current?.scrollToIndex({
                    index: promptIndex,
                    viewPosition: 0,
                    viewOffset: (usesNativeAutomaticInsets ? 0 : anchorTopInset) + CHAT_LIST_ANCHOR_OFFSET,
                    animated: false,
                  });
                }}
              />
            </View>
          ) : null}
        </View>
        {presentedFeed.length === 0 &&`,
    );
  }
  if (file === "apps/mobile-nitro/Modules/T3UIKit/src/KeyboardInsetView.nitro.ts") {
    edit(
      "  anchorsToEnd: boolean;",
      `  anchorsToEnd: boolean;
  observePrompt(indices: number[], listener: ((target: number) => void) | undefined): void;`,
    );
  }
  if (file === "apps/mobile-nitro/Modules/T3UIKit/ios/HybridKeyboardInsetView.swift") {
    edit(
      "  var contentRise: Double",
      `  func observePrompt(indices: [Double], listener: (any Callback<(Double), Void>)?) throws {
    view.prompts = indices.map { Int($0) }
    view.onPrompt = listener
    view.promptTarget = nil
    view.updatePrompt()
  }

  var contentRise: Double`,
    );
    edit(
      "  private func updateScrollToEnd() {",
      `  var prompts: [Int] = []
  var onPrompt: (any Callback<(Double), Void>)?
  var promptTarget: Int?

  private func target(in list: UICollectionView) -> Int {
    guard list.numberOfSections > 0 else { return -1 }
    let count = list.numberOfItems(inSection: 0)
    let top = list.contentOffset.y + list.adjustedContentInset.top
    let height = list.bounds.height - list.adjustedContentInset.top - list.adjustedContentInset.bottom
    func frame(_ index: Int) -> CGRect? {
      guard index >= 0, index < count else { return nil }
      return list.layoutAttributesForItem(at: IndexPath(item: index, section: 0))?.frame
    }
    var low = 0
    var high = prompts.count
    while low < high {
      let mid = (low + high) / 2
      guard let row = frame(prompts[mid]) else { return -1 }
      if row.minY <= top { low = mid + 1 } else { high = mid }
    }
    guard low > 0, height >= 100, let prompt = frame(prompts[low - 1]), prompt.maxY <= top,
      let last = frame((low < prompts.count ? prompts[low] : count) - 1),
      last.maxY - prompt.minY > height, last.maxY - top >= 100 else { return -1 }
    return prompts[low - 1]
  }

  func updatePrompt() {
    guard let onPrompt, let list = insetScrollView as? UICollectionView else { return }
    let index = target(in: list)
    if index != promptTarget {
      promptTarget = index
      onPrompt.callAndForget(Double(index))
    }
  }

  private func updateScrollToEnd() {
    updatePrompt()`,
    );
    edit(
      "    applyInset(totalInset, indicator: overlap, searching: children.dropLast())",
      "$&\n    updatePrompt()",
    );
  }
  if (file.endsWith("/HybridKeyboardInsetView.kt")) {
    edit(
      "import android.content.Context",
      `import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.margelo.nitro.core.Callback
import android.content.Context`,
    );
    edit(
      "  override var anchorsToEnd",
      `  override fun observePrompt(indices: DoubleArray, listener: Callback<(target: Double) -> Unit>?) {
    host.prompts = indices
    host.onPrompt = listener
    host.promptTarget = null
    host.updatePrompt()
  }

  override var anchorsToEnd`,
    );
    edit(
      "  private fun syncBoundList()",
      `  var prompts = DoubleArray(0)
  var onPrompt: Callback<(Double) -> Unit>? = null
  var promptTarget: Int? = null
  private var timeline: RecyclerView? = null
  private val rowHeights = android.util.LongSparseArray<Int>()
  private var measuredWidth = 0

  private fun target(list: RecyclerView, layout: LinearLayoutManager): Int {
    val adapter = list.adapter ?: return -1
    val first = layout.findFirstVisibleItemPosition()
    val height = list.height - list.paddingTop - list.paddingBottom
    if (first < 0 || height < 100 * density || list.hasPendingAdapterUpdates()) return -1
    // History prepends shift positions. Keep measurements by stable item ID until wrapping changes.
    if (measuredWidth != list.width) {
      measuredWidth = list.width
      rowHeights.clear()
    }
    for (i in 0 until layout.childCount) {
      val child = layout.getChildAt(i) ?: continue
      rowHeights.put(list.getChildItemId(child), child.height)
    }
    val found = prompts.binarySearch(first.toDouble())
    if (found >= 0 || found == -1) return -1
    val turn = -found - 2
    val prompt = prompts[turn].toInt()
    val last = (prompts.getOrNull(turn + 1)?.toInt() ?: layout.itemCount) - 1
    if (last < first || last >= layout.itemCount) return -1
    val end = layout.findViewByPosition(last)?.bottom ?: return prompt
    if (end - list.paddingTop < 100 * density) return -1
    var start = layout.findViewByPosition(first)?.top ?: return -1
    for (i in first - 1 downTo prompt) {
      if (end - start > height) break
      start -= rowHeights.get(adapter.getItemId(i)) ?: break
    }
    return if (end - start > height) prompt else -1
  }

  fun updatePrompt() {
    val listener = onPrompt ?: return
    val list = timeline ?: return
    val layout = list.layoutManager as? LinearLayoutManager ?: return
    val index = target(list, layout)
    if (index != promptTarget) {
      promptTarget = index
      listener.callAndForget(index.toDouble())
    }
  }

  private fun syncBoundList()`,
    );
    edit(
      "        return child.endAnchoredList",
      `        val list = child.getChildAt(0) as? RecyclerView
        if (list !== timeline) rowHeights.clear()
        timeline = list
        return child.endAnchoredList`,
    );
    edit(
      "          setScrollToEndVisible(anchorsToEnd",
      "          updatePrompt()\n          setScrollToEndVisible(anchorsToEnd",
    );
    edit("    positionScrollToEndButton(overlayHeight)", "$&\n    updatePrompt()");
  }
  if (file === "apps/mobile-nitro/src/features/thread/ThreadScreen.tsx") {
    edit(
      "import { KeyboardInset }",
      `import type { KeyboardInsetView } from "app-t3uikit";
import { Button } from "../../ui/Button.tsx";
import { KeyboardInset }`,
    );
    edit(
      "  const confirmedStopRunIds =",
      `  const insetRef = useRef<KeyboardInsetView | null>(null);
  const confirmedStopRunIds =`,
    );
    edit("<KeyboardInset anchorsToEnd", "<KeyboardInset ref={insetRef} anchorsToEnd");
    edit("        <ThreadTimelinePane\n", "$&          insetRef={insetRef}\n");
    edit(
      "interface ThreadTimelinePaneProps {",
      "$&\n  readonly insetRef: { readonly current: KeyboardInsetView | null };",
    );
    edit(
      "  const timeline = useMemo(",
      `  const [promptAbove, setPromptAbove] = useState<string | null>(null);
  const [promptAnchor, setPromptAnchor] = useState<{ key: string; alignment: number } | null>(null);
  const { insetRef } = props;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Track the prompt in committed native snapshots, including replacements deferred until scrolling stops.
  useEffect(() => {
    const host = insetRef.current;
    if (!host) return;
    let current: number[] = [];
    let latestKey: string | undefined;
    const update = () => {
      const { entries } = rows.getSnapshot();
      const indices = entries.flatMap(({ item }, i) => item.type === "user-message" ? [i] : []);
      const key = entries[indices.at(-1) ?? -1]?.item.key;
      if (key === latestKey && current.length === indices.length &&
          indices.every((index, i) => current[i] === index)) return;
      if (key !== latestKey) setPromptAnchor(null);
      latestKey = key;
      current = indices;
      setPromptAbove(null);
      host.observePrompt(indices, (index) => {
        if (current !== indices) return;
        const item = rows.getSnapshot().entries[index]?.item;
        setPromptAbove(item?.type === "user-message" ? item.key : null);
      });
    };
    update();
    const stop = rows.subscribe(update);
    return () => {
      stop();
      current = [];
      host.observePrompt([], undefined);
    };
  }, [rows, insetRef]);

  const timeline = useMemo(`,
    );
    edit(
      "          : openAnchorKey\n",
      `          : promptAnchor
            ? { anchorItem: { type: "user-message" as const, ...promptAnchor } }
          : openAnchorKey
`,
    );
    edit("[rows, jumpAnchor, openAnchorKey,", "[rows, jumpAnchor, promptAnchor, openAnchorKey,");
    edit(
      "      {timeline}\n",
      `      <View layout={{ flex: 1 }}>
        {timeline}
        {promptAbove !== null ? (
          <PromptButton onPress={() => {
            setJumpAnchor(null);
            setOpenAnchorKey(null);
            setPromptAnchor((previous) => ({
              key: promptAbove,
              alignment: previous?.alignment === 0 ? 0.001 : 0,
            }));
          }} />
        ) : null}
      </View>
`,
    );
    edit(
      "/** Mounted only when the thread has no messages",
      `function PromptButton({ onPress }: { onPress: () => void }) {
  const { top } = useSafeArea("top");
  const m = useMessages();
  return (
    <View layout={{ position: "absolute", top: top + 8, alignSelf: "center" }}>
      <Button compact icon="chevron.up" label={m(msg("Scroll to prompt"))} onPress={onPress} />
    </View>
  );
}

/** Mounted only when the thread has no messages`,
    );
  }
  return text;
};
