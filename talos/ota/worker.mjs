import certificate from "./certificate.pem";
import { respond } from "./protocol.mjs";

const latest = "https://github.com/rjschie/talos-ota/releases/latest/download/update.json";

export default {
  async fetch(request) {
    try {
      return await respond(request, certificate, async () => {
        const response = await fetch(latest + "?interval=" + Math.floor(Date.now() / 60000), {
          cf: { cacheTtl: 30, cacheEverything: true },
        });
        if (response.status === 404) return null;
        if (!response.ok) throw new Error("Release unavailable");
        return response.json();
      });
    } catch {
      return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
  },
};
