const headers = {
  "Content-Type": "text/html; charset=utf-8",
  "Content-Security-Policy":
    "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow",
};

function validId(segment) {
  if (!/^(?:[a-zA-Z0-9_.-]|%[0-9a-fA-F]{2})+$/.test(segment)) return false;
  try {
    const id = decodeURIComponent(segment);
    return id.trim() !== "" && !/[\x00-\x1f\x7f]/.test(id);
  } catch {
    return false;
  }
}

export default {
  fetch(request) {
    if (!["GET", "HEAD"].includes(request.method)) {
      return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    }
    const { pathname, search } = new URL(request.url);
    const parts = pathname.split("/");
    if (search || parts.length !== 4 || parts[1] !== "threads" || !parts.slice(2).every(validId)) {
      return new Response(null, { status: 404, headers });
    }
    const html = `<!doctype html>
<html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Open thread in Talos</title>
<style>
body{margin:0;min-height:100svh;display:grid;place-items:center;background:#10151c;color:#f3f6fc;font:17px/1.5 system-ui}
main{max-width:23rem;padding:2rem;text-align:center}
h1{font-size:1.75rem;letter-spacing:-.04em}
p{color:#b6bfcb}
a{color:#91eaff;text-underline-offset:.2em}
.open{display:block;background:#91eaff;color:#10151c;border-radius:.7rem;padding:.85rem;font-weight:650;text-decoration:none;margin:2rem 0 1rem}
</style>
<main><h1>Open thread in Talos</h1>
<p>Use a device already paired with the server that owns this thread.</p>
<a class="open" href="talos:/${pathname}">Open in Talos</a>
<a href="https://github.com/rjschie/talos/releases/latest">Download Talos</a></main></html>`;
    return new Response(request.method === "HEAD" ? null : html, { headers });
  },
};
