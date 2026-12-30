const { routes } = require("./wrangler.json");
const origin = new URL("https://" + routes[0].pattern).origin;
const previousOrigin = "https://" + routes[1].pattern;

function threadLinks(file, source) {
  if (file.endsWith(".test.ts") || file.endsWith(".test.tsx")) {
    return file.endsWith("/promptLinks.test.ts")
      ? source
      : source.replaceAll("https://app.t3.codes/threads/", origin + "/threads/");
  }
  if (file === "packages/shared/src/promptLinks.ts")
    return source.replace(
      "if (url.origin !== parseUrl(hostedAppUrl)?.origin) return null;",
      `if ((url.origin === "${origin}" || url.origin === "${previousOrigin}") && url.pathname.startsWith("/threads/") && !url.search && !url.hash) {
    const match = THREAD_PATH.exec(url.pathname.slice("/threads".length));
    return match ? url.pathname.slice("/threads".length) : null;
  }
  if (url.origin !== parseUrl(hostedAppUrl)?.origin) return null;`,
    );
  if (file === "apps/server/src/auth/McpOAuth.ts")
    return source.replace("get app.t3.codes thread links", "get Talos thread links");
  if (file !== "packages/shared/src/threadLinks.ts") return source;
  // Keep authentication origins and explicit self-hosted URLs separate from copied links.
  return source
    .replace(
      "const HOSTED_PREFIX = `${DEFAULT_HOSTED_APP_URL}/threads/`;",
      `const TALOS_ORIGIN = "${origin}";
const HOSTED_PREFIX = TALOS_ORIGIN + "/threads/";
const LEGACY_PREFIX = DEFAULT_HOSTED_APP_URL + "/threads/";
const hostedPrefixes = [HOSTED_PREFIX, "${previousOrigin}/threads/", LEGACY_PREFIX];`,
    )
    .replace(
      /const HOSTED_LINK = .*?\$\{HOSTED_PREFIX\.replace(.*?)\}\$\{HOSTED_SEGMENT\}/,
      (_, escape) =>
        "const hostedOrigins = hostedPrefixes.map((prefix) => prefix.replace" +
        escape +
        ').join("|");\n' +
        "const HOSTED_LINK = `(?:${hostedOrigins})${HOSTED_SEGMENT}",
    )
    .replace(
      "return new URL(path, origin).toString();",
      "return new URL(path, new URL(origin).origin === DEFAULT_HOSTED_APP_URL ? TALOS_ORIGIN : origin).toString();",
    )
    .replaceAll(
      "href.startsWith(HOSTED_PREFIX)",
      "hostedPrefixes.some((prefix) => href.startsWith(prefix))",
    )
    .replaceAll(
      "href.slice(HOSTED_PREFIX.length)",
      "href.slice(href.indexOf('/threads/') + '/threads/'.length)",
    )
    .replace(
      "markdown.includes(HOSTED_PREFIX)",
      "hostedPrefixes.some((prefix) => markdown.includes(prefix))",
    )
    .replace(
      "decoded.startsWith(HOSTED_PREFIX)",
      "hostedPrefixes.some((prefix) => decoded.startsWith(prefix))",
    );
}

module.exports = { origin, threadLinks };
