// The apex needs a proxied origin for the separate /threads/* Worker route.
export default {
  fetch() {
    return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  },
};
