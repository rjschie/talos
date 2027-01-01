const page = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Talos push invite</title>
<style>
:root{color-scheme:light dark;font:17px/1.5 system-ui}
main{margin:8vh auto;padding:24px;max-width:26rem}
h1{font-size:1.7rem;line-height:1.15;letter-spacing:-.04em}
output,button{box-sizing:border-box;width:100%;display:block;text-align:center;padding:14px;border-radius:12px}
output{background:#8882;font:clamp(11px,3.6vw,16px) monospace;overflow-wrap:anywhere}
button{font:inherit;font-weight:600;border:none;background:#2260cd;color:white;margin-top:12px;cursor:pointer}
small{display:block;margin-top:20px;opacity:.8}
</style>
<main><strong>Talos</strong><h1>Enable push notifications on your iPhone</h1>
<p>Open Talos on your iPhone. Go to Settings → Notifications, paste this code and tap Redeem invite.</p>
<output id="code">Open the full invite link to see your code.</output>
<button hidden style="display:none">Copy invite code</button>
<small>This invite works on one iPhone. Keep it private. Opening this page won't use it.</small></main>
<script>
const code=location.hash.slice(1);
if (/^[a-f0-9]{32}$/.test(code)) {
  document.querySelector("output").textContent=code;
  const button=document.querySelector("button");
  button.hidden=false;
  button.style.display="block";
  button.onclick=async()=>{
    try { await navigator.clipboard.writeText(code); button.textContent="Copied"; }
    catch { button.textContent="Select and copy the code above"; }
  };
}
</script></html>`;

// The apex also hosts a separate /threads/* Worker route.
export default {
  fetch(request) {
    const invite = ["/invite/push", "/invite/push/"].includes(new URL(request.url).pathname);
    if (!invite || !["GET", "HEAD"].includes(request.method))
      return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
    return new Response(request.method === "HEAD" ? null : page, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        "Content-Security-Policy":
          "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
      },
    });
  },
};
