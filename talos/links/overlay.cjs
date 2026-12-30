const { routes } = require("./wrangler.json");
const origin = new URL("https://" + routes[0].pattern).origin;
const previousOrigin = "https://" + routes[1].pattern;

const host = new URL(origin).hostname;
const upstream = "https://app.t3.codes";

function threadLinks(file, source) {
  if (file === "apps/mobile/app.config.ts") return source; // mobileConfig removes the upstream registrations.
  if (file === "packages/shared/src/connectAuth.ts")
    return source.replace(
      'export const DEFAULT_HOSTED_APP_URL = "https://app.t3.codes";',
      `export const CONNECT_APP_URL = "${upstream}";\nexport const DEFAULT_HOSTED_APP_URL = "${origin}";`,
    );
  // Connect sign-in and approval belong to the service that handles the credentials.
  if (
    file === "apps/server/src/cloud/publicConfig.ts" ||
    file === "apps/server/src/auth/mcpOAuthHttp.ts"
  )
    return source.replaceAll("DEFAULT_HOSTED_APP_URL", "CONNECT_APP_URL");
  // Leave the provider callback allowlist unchanged. The link Worker cannot accept OAuth returns.
  if (
    /\/(providerAuthReturnUrl|codexAuthHandoff|CodexAuthCallback|DesktopClerk|McpOAuth|publicConfig)(\.test)?\.ts$/.test(
      file,
    )
  )
    return source.replace("get app.t3.codes thread links", "get Talos thread links");
  if (file === "packages/client-runtime/src/environmentAccess.ts")
    return source.replace(
      'const url = new URL("/pair", hostedAppUrl);',
      `if (new URL(hostedAppUrl).origin === "${origin}") return null;\n  const url = new URL("/pair", hostedAppUrl);`,
    );
  if (file === "packages/client-runtime/src/environmentAccess.test.ts")
    source = source.replace(
      "https://app.t3.codes/pair?host=https%3A%2F%2Fhost.t3.example%2F#token=CODE",
      "https://host.t3.example/pair#token=CODE",
    );
  if (file === "packages/shared/src/promptLinks.test.ts")
    source = source.replace(
      "new URL(link).pathname + new URL(link).search",
      '"/new" + new URL(link).search',
    );
  if (file === "packages/shared/src/promptLinks.ts")
    return source
      .replace(
        "return url.toString();",
        'return url.origin === DEFAULT_HOSTED_APP_URL ? "talos://new" + url.search : url.toString();',
      )
      .replace(
        "if (url.origin !== parseUrl(hostedAppUrl)?.origin) return null;",
        `if ((url.origin === "${previousOrigin}" || url.origin === "${upstream}") && url.pathname.startsWith("/threads/") && !url.search && !url.hash) {
    return THREAD_PATH.test(url.pathname.slice("/threads".length)) ? url.pathname.slice("/threads".length) : null;
  }
  if (url.origin !== parseUrl(hostedAppUrl)?.origin) return null;`,
      );
  if (file.includes("/t3-composer-editor/") && /\.(swift|kt)$/.test(file))
    return source.replace(
      'text.contains("https://app.t3.codes/threads/")',
      [origin, previousOrigin, upstream]
        .map((url) => `text.contains("${url}/threads/")`)
        .join(" || "),
    );
  if (/\/(AgentNotifications\.kt|androidNotifications\.ts|mobile-showcase\.ts)$/.test(file))
    source = source.replaceAll('"t3code"', '"talos"');
  if (file !== "packages/shared/src/threadLinks.ts")
    return source
      .replaceAll("app.t3.codes", host)
      .replaceAll("app\\.t3\\.codes", host.replaceAll(".", "\\."));
  // Keep authentication origins and explicit self-hosted URLs separate from copied links.
  return source
    .replace(
      "const HOSTED_PREFIX = `${DEFAULT_HOSTED_APP_URL}/threads/`;",
      `const TALOS_ORIGIN = "${origin}";
const HOSTED_PREFIX = TALOS_ORIGIN + "/threads/";
const LEGACY_PREFIX = "${upstream}/threads/";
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
      `return new URL(path, ["${upstream}", "${previousOrigin}"].includes(new URL(origin).origin) ? TALOS_ORIGIN : origin).toString();`,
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
