import * as NodeTimersPromises from "node:timers/promises";
import sign from "../scripts/sign-macos.ts";

// electron-builder's default retry policy doesn't run for custom signers.
export default async function signWithRetries(options) {
  for (const seconds of [5, 15, 30, 60]) {
    try {
      return await sign(options);
    } catch (error) {
      if (
        !(error instanceof Error) ||
        !error.message.startsWith("Command failed: codesign --sign ") ||
        !error.message.includes("The timestamp service is not available.")
      ) {
        throw error;
      }
      console.warn(`Apple timestamp service unavailable. Retrying signing in ${seconds}s.`);
      await NodeTimersPromises.setTimeout(seconds * 1000);
    }
  }
  return sign(options);
}
