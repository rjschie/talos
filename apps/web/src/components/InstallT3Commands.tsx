import { T } from "gt-react";
import { TALOS_RELEASES_URL } from "../branding";
import { cn } from "~/lib/utils";

import { CommandBlock } from "./CommandBlock";

export function InstallT3Commands({
  command,
  className,
}: {
  readonly command: string;
  readonly className?: string;
}) {
  return (
    <div className={cn("space-y-2", className)}>
      <a
        className="text-xs underline"
        href={TALOS_RELEASES_URL}
        target="_blank"
        rel="noreferrer noopener"
      >
        <T>Download</T> Talos
      </a>
      <p className="text-xs text-muted-foreground">
        <T>Then</T>
      </p>
      <CommandBlock command={command} />
    </div>
  );
}
