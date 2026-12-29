const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

function checkStopped(dir, app) {
  const lock = path.join(dir, "server-owner.sqlite");
  if (!fs.existsSync(lock)) return;
  const db = new DatabaseSync(lock, { readOnly: true, timeout: 0 });
  try {
    db.prepare("SELECT 1 FROM sqlite_schema").get();
  } catch {
    throw new Error("Stop the " + app + " background server and try again.");
  } finally {
    db.close();
  }
}

function checkSource(source, state) {
  if (!fs.existsSync(path.join(source, "statev2.sqlite"))) {
    throw new Error("No T3 Code history found in " + source);
  }
  const from = fs.realpathSync(source);
  const to = fs.realpathSync(state);
  if (
    !fs.lstatSync(state).isDirectory() ||
    [from, to].some((dir) => {
      const relative = path.relative(dir, dir === from ? to : from);
      return !relative || (!path.isAbsolute(relative) && relative.split(path.sep)[0] !== "..");
    })
  )
    throw new Error("T3 Code and Talos must have separate profile directories.");
  checkStopped(source, "T3 Code");
}

// Called after DesktopShutdown has released the local server and before relaunch.
function mergeHistory(source, state) {
  checkSource(source, state);
  checkStopped(state, "Talos");
  const backup = fs.mkdtempSync(path.join(path.dirname(state), "before-t3-"));
  const next = path.join(backup, "staged");
  const previous = path.join(backup, "userdata");
  try {
    const result = require("./import.cjs").stageMerge(source, state, next);
    const data = path.join(next, "userdata");
    checkStopped(state, "Talos");
    fs.renameSync(state, previous);
    try {
      fs.renameSync(data, state);
    } catch (error) {
      try {
        fs.renameSync(previous, state);
      } catch {
        throw new Error("Restore your original Talos profile from " + previous);
      }
      throw error;
    }
    return { backup, ...result };
  } finally {
    fs.rmSync(next, { recursive: true, force: true });
    if (!fs.existsSync(previous)) fs.rmdirSync(backup);
  }
}

module.exports = { checkSource, mergeHistory };
