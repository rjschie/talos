const assert = require("node:assert/strict");

const labels = {
  en: "Edit project actions",
  de: "Projektaktionen bearbeiten",
  es: "Editar acciones del proyecto",
  fr: "Modifier les actions du projet",
  ja: "プロジェクトのアクションを編集",
  ko: "프로젝트 작업 편집",
  pl: "Edytuj akcje projektu",
  "pt-BR": "Editar ações do projeto",
  ru: "Изменить действия проекта",
  sv: "Redigera projektåtgärder",
  zh: "编辑项目操作",
};

module.exports = function scriptOrder(file, text) {
  function edit(before, after) {
    const next = text.replace(before, after);
    assert.notEqual(next, text, file + ": missing " + before);
    text = next;
  }

  const locale = file.match(/^apps\/web\/src\/i18n\/translations\/(.+)\.json$/)?.[1];
  if (locale && labels[locale]) {
    edit("{", '{\n  "eab5f6122e8ad1a6": ' + JSON.stringify(labels[locale]) + ",");
  }

  switch (file) {
    case "apps/web/src/components/ChatView.tsx":
      edit("  deriveLogicalProjectKeyFromSettings,", "  derivePhysicalProjectKey,\n$&");
      edit(
        "                  activeProjectScripts={activeProject ?",
        `                  onEditProjectActions={() => {
                    if (!activeProject) return;
                    void navigate({
                      to: "/settings/projects",
                      search: {
                        project: deriveLogicalProjectKeyFromSettings(activeProject, projectGroupingSettings),
                        machine: activeProject.environmentId,
                        checkout: derivePhysicalProjectKey(activeProject),
                      },
                      hash: "project-actions",
                      hashScrollIntoView: false,
                    });
                  }}
$&`,
      );
      break;
    case "apps/web/src/components/chat/ThreadDetailsPanel.tsx":
      edit("  activeProjectScripts:", "  onEditProjectActions?: () => void;\n$&");
      edit(
        "                scripts={props.activeProjectScripts}",
        "                onEditProjectActions={props.onEditProjectActions}\n$&",
      );
      break;
    case "apps/web/src/components/ProjectScriptsControl.tsx":
      edit(
        "  preferredScriptId?: string | null;",
        "  onEditProjectActions?: (() => void) | undefined;\n$&",
      );
      edit("  preferredScriptId = null,", "  onEditProjectActions,\n$&");
      edit(
        /<MenuItem [^>]*onClick=\{openAddDialog\}>[\s\S]*?<\/MenuItem>/,
        `$&
      {isPanel && onEditProjectActions && (
        <MenuItem onClick={onEditProjectActions}>
          <SettingsIcon className="size-4" />
          <MenuItemLabel>{gt\`Edit project actions\`}</MenuItemLabel>
        </MenuItem>
      )}`,
      );
      break;
    case "apps/web/src/components/settings/ProjectActionsSettings.tsx":
      edit("import { ProjectActionsList }", 'import { arrayMove } from "@dnd-kit/sortable";\n$&');
      edit(
        "  const keybindings =",
        `  const [pendingOrder, setPendingOrder] = useState<typeof scripts | null>(null);
$&`,
      );
      edit(/(<ProjectActionsList\s+)scripts=\{scripts\}/, "$1scripts={pendingOrder ?? scripts}");
      edit(
        "          onEdit={(script)",
        `          onMove={(id, targetId) => {
            const from = scripts.findIndex((script) => script.id === id);
            const to = scripts.findIndex((script) => script.id === targetId);
            if (from < 0 || to < 0) return;
            const next = arrayMove([...scripts], from, to);
            // Commit the new positions in the same render that clears the drag transforms.
            setPendingOrder(next);
            void persist(() => next).finally(() => setPendingOrder(null));
          }}
$&`,
      );
      break;
    case "apps/web/src/components/settings/ProjectActionsList.tsx":
      edit(
        "import { SettingsIcon }",
        `import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { ReactNode } from "react";
import { GripVerticalIcon, SettingsIcon }`,
      );
      edit("  onEdit,", "  onMove,\n$&");
      edit("  onEdit:", "  onMove: (id: string, targetId: string) => void;\n$&");
      edit(
        "  if (scripts.length === 0)",
        `  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
$&`,
      );
      edit(
        "  return scripts.map((script) => {",
        `  return (
    <div>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={[restrictToVerticalAxis, restrictToParentElement]}
        onDragEnd={({ active, over }) => {
          if (!disabled && over && active.id !== over.id) onMove(String(active.id), String(over.id));
        }}
      >
        <SortableContext items={scripts.map((script) => script.id)} strategy={verticalListSortingStrategy}>
          <div className="divide-y divide-border/50">
            {scripts.map((script) => {`,
      );
      edit(
        "      <SettingsRow\n        key={script.id}",
        `      <SortableAction key={script.id} script={script} disabled={disabled} movable={scripts.length > 1}>
      <SettingsRow`,
      );
      edit('className="group py-2"', 'className="group min-w-0 flex-1 py-2"');
      edit(
        /      \/>\n    \);\n  \}\);\n\}/,
        `      />
      </SortableAction>
    );
  })}
          </div>
        </SortableContext>
      </DndContext>
    </div>
  );
}

function SortableAction({ script, disabled, movable, children }: {
  script: ProjectScript;
  disabled: boolean;
  movable: boolean;
  children: ReactNode;
}) {
  const gt = useGT();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: script.id, disabled: disabled || !movable });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={isDragging ? "relative z-10 flex items-center rounded-lg bg-background shadow-md" : "flex items-center"}
    >
      {movable && (
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          disabled={disabled}
          aria-label={gt\`Move \${{ name: script.name }}\`}
          className="ms-2 -me-2 flex size-7 shrink-0 cursor-grab touch-none items-center justify-center rounded text-muted-foreground/70 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring active:cursor-grabbing disabled:cursor-default"
        >
          <GripVerticalIcon className="size-4" />
        </button>
      )}
      {children}
    </div>
  );
}`,
      );
      break;
  }
  return text;
};
