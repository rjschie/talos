const assert = require("node:assert/strict");

module.exports = function draftProjectIcon(file, source) {
  function replace(anchor, replacement) {
    assert.ok(source.includes(anchor), `Missing ${anchor} in ${file}`);
    source = source.replace(anchor, replacement);
  }

  if (file === "apps/web/src/components/chat/DraftHeroHeadline.tsx") {
    const key = '  const activeProjectKey = activeProjectGroup?.projectKey ?? "";';
    replace(key + "\n", "");
    replace("activeProjectKey={activeProjectKey}", "activeProjectGroup={activeProjectGroup}");
    replace("  activeProjectKey,", "  activeProjectGroup,");
    replace(
      "readonly activeProjectKey: string;",
      "readonly activeProjectGroup: SidebarProjectSnapshot | null;",
    );
    replace("  const triggerLabel =", key + "\n  const triggerLabel =");
    replace(
      "        <DraftHeroProjectHeading projectName=",
      "        <DraftHeroProjectHeading hasIcon={shouldShowProjectMenu && activeProjectGroup !== null} projectName=",
    );
    replace(
      "          <DraftProjectName value={triggerLabel} singleLine />",
      `          {activeProjectGroup && !isScratchDraft && resolvedProjectTitle !== null ? (
            <span className="relative min-w-0 ps-[1.1em]">
              <ProjectFavicon
                project={activeProjectGroup}
                fallbackProjects={groupIconFallbacks(activeProjectGroup.memberProjects, activeProjectGroup)}
                className="absolute start-0 top-1/2 size-[0.85em] -translate-y-1/2"
              />
              <DraftProjectName value={triggerLabel} singleLine />
            </span>
          ) : (
            <DraftProjectName value={triggerLabel} singleLine />
          )}`,
    );
  }
  if (file === "apps/web/src/components/chat/DraftHeroProjectHeading.tsx") {
    replace("  projectName,", "  hasIcon,\n  projectName,");
    replace("  projectName: string;", "  hasIcon: boolean;\n  projectName: string;");
    // Reserve the trigger's padding without loading a second favicon in the hidden measurement.
    replace(
      '<span className="font-medium">{projectName}',
      '<span className="font-medium data-[icon=true]:ps-[1.1em]" data-icon={hasIcon}>{projectName}',
    );
  }

  const mobile = file === "apps/mobile/src/features/threads/NewTaskDraftScreen.tsx";
  const nitro = file === "apps/mobile-nitro/src/features/newChat/NewChatScreen.tsx";
  if (mobile || nitro) {
    const project = mobile ? "selectedProject" : "project";
    const component = mobile ? "../../components/ProjectFavicon" : "../../ui/ProjectFavicon.tsx";
    source = `import { ProjectFavicon } from "${component}";\n${source}`;
    const icon = `<ProjectFavicon
              environmentId={${project}.environmentId}
              projectTitle={${project}.title}
              workspaceRoot={${project}.workspaceRoot}
              faviconPath={${project}.faviconPath}
              projectIcon={${project}.projectIcon}
              size={20}
            />`;
    if (mobile) {
      replace(
        `className="min-w-0 max-w-[250px] border-b border-foreground-muted active:opacity-65"
          >
            <Text
              className="text-2xl`,
        `className="min-w-0 max-w-[250px] shrink flex-row items-center gap-1.5 active:opacity-65"
          >
            ${icon}
            <Text
              className="shrink border-b border-foreground-muted text-2xl`,
      );
    } else {
      replace(
        "<Pressable onPress={chooseProject} layout={{ maxWidth: 250, flexShrink: 1 }}>",
        `<Pressable onPress={chooseProject} layout={{ maxWidth: 250, flexShrink: 1, flexDirection: "row", alignItems: "center", gap: 6 }}>
                  ${icon}
                  <View layout={{ flexShrink: 1 }}>`,
      );
      replace(
        "                </Pressable>\n                <Text {...headingText}>{headingAfter}",
        "                  </View>\n                </Pressable>\n                <Text {...headingText}>{headingAfter}",
      );
    }
  }
  return source;
};
