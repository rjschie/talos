// Bootstrap before this worktree has its own node_modules.
const { spawn } = require("node:child_process");
const fs = require("node:fs");
function run(command, args, env = process.env) {
  const child = spawn(command, args, { stdio: "inherit", env });
  child.on("exit", (code) => {
    if (code !== 0) process.exitCode = code ?? 1;
  });
}
// oxlint-disable-next-line t3code/no-global-process-runtime -- This bootstrap runs before workspace dependencies exist.
const mac = process.platform === "darwin";
const modules = "node_modules/.modules.yaml";
const shared =
  mac &&
  (!fs.existsSync(modules) ||
    JSON.parse(fs.readFileSync(modules, "utf8")).virtualStoreDir !== ".pnpm");
run(
  process.execPath,
  [require("node:path").resolve(__dirname, "../scripts/setup-worktree.ts")],
  shared ? { ...process.env, pnpm_config_enable_global_virtual_store: "true" } : process.env,
);
if (mac) run("bash", ["talos/run-dev.sh", "--prepare"]);
