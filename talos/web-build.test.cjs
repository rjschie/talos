const assert = require("node:assert/strict");
const fs = require("node:fs");
const { createRequire } = require("node:module");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { isSource, transformSource } = require("./overlay.cjs");

test("Gitless web build scans app and terminal utilities but skips dependencies", async (t) => {
  const web = createRequire(path.resolve("apps/web/package.json"));
  const { build } = web("vite");
  const tailwind = web("@tailwindcss/vite").default;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "talos-tailwind-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const root = path.join(dir, "apps/web");
  function write(file, contents) {
    const target = path.resolve(root, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, contents);
  }
  const css = "apps/web/src/index.css";
  assert.ok(isSource(css));
  write("src/index.css", transformSource(css, fs.readFileSync(css, "utf8")));
  write("src/ui/button.tsx", '<button className="z-[12341]" />');
  write("epub-preview.html", '<div class="z-[12342]"></div>');
  write("../../packages/terminal-ghostty/src/surface.ts", 'canvas.className = "z-[12343]"');
  write("node_modules/example/index.js", 'export default "z-[12344]"');
  write("deps/example/index.js", 'export default "z-[12345]"');
  write("src/node_modules/example/index.js", 'export default "z-[12346]"');
  for (const file of ["index.css", "package.json"]) {
    write("node_modules/tailwindcss/" + file, fs.readFileSync(web.resolve("tailwindcss/" + file)));
  }
  await build({
    root,
    configFile: false,
    logLevel: "error",
    plugins: [tailwind()],
    build: {
      cssMinify: false,
      rollupOptions: {
        input: path.join(root, "src/index.css"),
        output: { assetFileNames: "app.css" },
      },
    },
  });
  const output = fs.readFileSync(path.join(root, "dist/app.css"), "utf8");
  for (const value of [12341, 12342, 12343]) assert.ok(output.includes("z-index: " + value), value);
  assert.doesNotMatch(output, /1234[456]/);
});
