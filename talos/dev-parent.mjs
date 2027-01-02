// vp leads the detached group. If the runner dies before its finalizers run,
// only this group can still stop Vite and the desktop supervisor together.
const runner = process.ppid;
const watch = setInterval(() => {
  if (runner !== 1 && process.ppid === runner) return;
  clearInterval(watch);
  process.kill(-process.pid, "SIGTERM");
}, 1000);
watch.unref();
