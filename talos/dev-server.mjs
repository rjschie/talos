// Loaded by Electron's Node process before the dev server imports its TypeScript entry.
import * as NodeModule from "node:module";
import * as NodeFS from "node:fs";

NodeModule.enableCompileCache();
const file = new URL("../apps/server/node_modules/.talos-server-resolutions", import.meta.url);
const resolutions = new Map(
  NodeFS.existsSync(file) ? JSON.parse(NodeFS.readFileSync(file, "utf8")) : [],
);
const initialSize = resolutions.size;

// The launcher clears this on each Dev App launch. Never cache module contents.
NodeModule.registerHooks({
  resolve(specifier, context, next) {
    const key = [context.parentURL, specifier, ...context.conditions].join("\0");
    const cached = resolutions.get(key);
    if (cached) return { ...cached, shortCircuit: true };
    const result = next(specifier, context);
    if (result.url.startsWith("file:")) resolutions.set(key, result);
    return result;
  },
});
process.once("exit", () => {
  if (resolutions.size <= initialSize) return;
  const temp = new URL(".talos-server-resolutions.tmp", file);
  NodeFS.writeFileSync(temp, JSON.stringify([...resolutions]));
  NodeFS.renameSync(temp, file);
});
