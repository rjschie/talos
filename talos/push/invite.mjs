import * as NodeCrypto from "node:crypto";

const [command, argument, ...extra] = process.argv.slice(2);
const sandbox = command === "create" && argument === "--dev";
const id = sandbox ? undefined : argument;
const admin = process.env.TALOS_PUSH_ADMIN;
if (
  extra.length ||
  !/^[a-f0-9]{64}$/.test(admin) ||
  !["create", "list", "revoke"].includes(command) ||
  (command === "revoke" ? !/^[a-f0-9]{32}$/.test(id) : id !== undefined)
) {
  throw new Error(
    "Set TALOS_PUSH_ADMIN and run node talos/push/invite.mjs create [--dev] | list | revoke <id>",
  );
}
const code = command === "create" ? NodeCrypto.randomBytes(16).toString("hex") : undefined;
const response = await fetch("https://push.talos-ai.app/v2/" + command, {
  method: "POST",
  redirect: "error",
  headers: { authorization: "Bearer " + admin, "content-type": "application/json" },
  body: JSON.stringify({ code, id, sandbox }),
});
if (!response.ok) throw new Error("Invite request failed (" + response.status + ")");
console.table(await response.json());
if (code) console.log("https://talos-ai.app/invite/push/#" + code);
