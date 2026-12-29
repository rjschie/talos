import * as NodeFS from "node:fs";
import { envelope } from "./package.mjs";

const { RUNTIME, TALOS_OTA_KEY, TAG, MODE } = process.env;
const payload = MODE === "rollback" ? null : JSON.parse(NodeFS.readFileSync("payload.json"));
const update = envelope(RUNTIME, TALOS_OTA_KEY, payload, TAG);
NodeFS.writeFileSync("update.json", JSON.stringify(update), { flag: "wx" });
