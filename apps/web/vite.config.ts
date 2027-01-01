import vue from "@vitejs/plugin-vue";
import UnoCSS from "unocss/vite";
import { VitePWA } from "vite-plugin-pwa";
import { execFileSync, spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite-plus";
import { toml } from "@zugx/toml/vite";
import { precompress } from "./precompress.ts";

/**
 * last commit as `<hash>|<YYYY-MM-DD HH:MM>` (committer time in Vienna), empty without a git
 * checkout (e.g. container build)
 */
function gitVersion(): string {
  try {
    return execFileSync(
      "git",
      ["log", "-1", "--date=format-local:%Y-%m-%d %H:%M", "--format=%h|%cd"],
      { encoding: "utf8", env: { ...process.env, TZ: "Europe/Vienna" } },
    ).trim();
  } catch {
    return "";
  }
}
const [commitHash = "", commitDate = ""] = gitVersion().split("|");
// exposed as import.meta.env.VITE_*, unless already set in the environment (CI build args)
process.env.VITE_COMMIT_HASH ??= commitHash;
process.env.VITE_COMMIT_DATE ??= commitDate;

/**
 * licenses.txt lists the bundled npm packages; the journey router (route.wasm) is a Rust port of
 * minotor (MIT), whose notice is added here
 */
function wasmLicenses(): Plugin {
  let outDir = "";
  return {
    name: "zugx:wasm-licenses",
    apply: "build",
    configResolved(c) {
      outDir = c.build.outDir;
    },
    // written by the bundler after the plugins' generateBundle: appended on disk
    writeBundle() {
      const file = `${outDir}/licenses.txt`;
      if (!existsSync(file)) return;
      const mit = readFileSync(new URL("../../crates/route/LICENSE-MIT", import.meta.url), "utf8");
      const head = "## minotor - 13.0.5 (MIT), ported to Rust: route.wasm";
      writeFileSync(file, `${readFileSync(file, "utf8").trimEnd()}\n\n${head}\n\n${mit}`);
    },
  };
}

/**
 * The departure plans (packages/trains/data[/<country>]/departures/<id>.toml, departures:build):
 * - `virtual:departure-ids`: the ids of the stations with one per data directory ("/data/",
 *   "/data/si/", …), for links to them without any map of file loaders
 * - `virtual:departure-files`: per data directory a loader of its own `virtual:departure-files/<sub>`
 *   chunk, which maps station id → loader of its plan. A plan page loads only the maps of the
 *   countries that have the station (Austria's 1,400 entries, not the ~16,000 of all countries in
 *   one 1.8 MB chunk).
 * The dev server reloads them when a plan is added or removed.
 */
function departurePlans(): Plugin {
  const IDS = "virtual:departure-ids";
  const FILES = "virtual:departure-files";
  const data = new URL("../../packages/trains/data/", import.meta.url).pathname;
  const dirOf = (sub: string) => `${data}${sub ? `${sub}/` : ""}departures`;
  const key = (sub: string) => `/data/${sub ? `${sub}/` : ""}`;
  /** the data directories with plans: "" (Austria), "si", … */
  const subs = () =>
    ["", ...readdirSync(data).filter((d) => /^[a-z]{2}$/.test(d))].filter((sub) =>
      existsSync(dirOf(sub)),
    );
  const plans = (sub: string) =>
    readdirSync(dirOf(sub))
      .filter((f) => f.endsWith(".toml"))
      .sort();
  return {
    name: "zugx:departure-plans",
    resolveId: (s) =>
      s === IDS || s === FILES || s.startsWith(`${FILES}/`) ? `\0${s}` : undefined,
    load(s) {
      if (s === `\0${IDS}`) {
        const ids = Object.fromEntries(
          subs().map((sub) => [key(sub), plans(sub).map((f) => f.slice(0, -5))]),
        );
        return `export default JSON.parse(${JSON.stringify(JSON.stringify(ids))});\n`;
      }
      if (s === `\0${FILES}`) {
        const entries = subs().map(
          (sub) =>
            `${JSON.stringify(key(sub))}: () => import(${JSON.stringify(`${FILES}/${sub}`)})`,
        );
        return `export default {\n${entries.join(",\n")}\n};\n`;
      }
      if (!s.startsWith(`\0${FILES}/`)) return;
      const sub = s.slice(FILES.length + 2);
      const entries = plans(sub).map(
        (f) =>
          `${JSON.stringify(f.slice(0, -5))}: () => import(${JSON.stringify(`${dirOf(sub)}/${f}`)})`,
      );
      return `export default {\n${entries.join(",\n")}\n};\n`;
    },
    // (addWatchFile with a directory broke the dev server: it resolved the directory as an import)
    configureServer(server) {
      server.watcher.add(subs().map(dirOf));
      const changed = (file: string) => {
        if (!/\/trains\/data\/(?:[a-z]{2}\/)?departures\/[^/]+\.toml$/.test(file)) return;
        for (const m of server.moduleGraph.idToModuleMap.values())
          if (/^\0virtual:departure-(ids|files)/.test(m.id ?? ""))
            server.moduleGraph.invalidateModule(m);
        server.ws.send({ type: "full-reload" });
      };
      server.watcher.on("add", changed);
      server.watcher.on("unlink", changed);
    },
  };
}

/** a vue-router path ("/station/:id", "/vzg/:line?") as a RegExp source; undefined: other syntax */
function routeRegExp(path: string): string | undefined {
  let re = "";
  for (const seg of path.split("/").slice(1)) {
    if (/^[\w-]+$/.test(seg)) re += `/${seg.replace(/-/g, "\\-")}`;
    else if (/^:\w+$/.test(seg)) re += "/[^/]+";
    else if (/^:\w+\?$/.test(seg)) re += "(?:/[^/]+)?";
    else if (seg !== "") return undefined;
  }
  return `^${re}/?$`;
}

/**
 * Preloads from index.html: the app's chunks, which main.ts imports dynamically (after the
 * Temporal check), so without these the browser would find them only once main.ts has run, a
 * round trip later; and per route (src/router.ts) the page's own chunks, as a JSON data block
 * (#zugx-routes) that main.ts preloads for the current path, before the router has started
 */
function preloadApp(): Plugin {
  return {
    name: "zugx:preload-app",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html, ctx) {
        const bundle = ctx.bundle;
        if (!bundle) return;
        const chunks = Object.values(bundle).filter((c) => c.type === "chunk");
        /** a chunk with its static imports, recursively; their stylesheets */
        const closure = (file: string, js = new Set<string>(), css = new Set<string>()) => {
          const c = bundle[file];
          if (c?.type === "chunk" && !js.has(file)) {
            js.add(file);
            for (const f of c.viteMetadata?.importedCss ?? []) css.add(f);
            for (const f of c.imports) closure(f, js, css);
          }
          return { js, css };
        };
        const app = chunks.find((c) => c.facadeModuleId?.endsWith("/src/app.ts"));
        if (!app) throw new Error("preload-app: no chunk of src/app.ts");
        const { js, css } = closure(app.fileName);
        const routes: [string, string[]][] = [];
        const router = readFileSync(new URL("src/router.ts", import.meta.url), "utf8");
        for (const [, path, page] of router.matchAll(
          /path: "([^"]+)",\s*component: \(\) => import\("\.\/pages\/(\w+)\.vue"\)/g,
        )) {
          const re = routeRegExp(path!);
          const chunk = chunks.find((c) => c.facadeModuleId?.endsWith(`/src/pages/${page}.vue`));
          if (!chunk) throw new Error(`preload-app: no chunk of pages/${page}.vue`);
          if (!re) continue;
          const own = closure(chunk.fileName);
          routes.push([
            re,
            [
              ...[...own.js].filter((f) => !js.has(f)),
              ...[...own.css].filter((f) => !css.has(f)),
            ].map((f) => `/${f}`),
          ]);
        }
        if (routes.length < 20) throw new Error(`preload-app: only ${routes.length} routes found`);
        return [
          ...[...css].map((f) => ({
            tag: "link",
            attrs: { rel: "stylesheet", crossorigin: true, href: `/${f}` },
            injectTo: "head" as const,
          })),
          ...[...js]
            .filter((f) => !html.includes(`/${f}"`))
            .map((f) => ({
              tag: "link",
              attrs: { rel: "modulepreload", crossorigin: true, href: `/${f}` },
              injectTo: "head" as const,
            })),
          {
            tag: "script",
            attrs: { type: "application/json", id: "zugx-routes" },
            children: JSON.stringify(routes).replace(/</g, "\\u003c"),
            injectTo: "head" as const,
          },
        ];
      },
    },
  };
}

/**
 * Empties the output directory by moving it into node_modules/.cache and deleting it there in the
 * background: Vite's own emptying of the ~45,000 files (data chunks and their .gz/.zst) took over a
 * second of each build
 */
function emptyOutDirAside(): Plugin {
  return {
    name: "zugx:empty-out-dir",
    apply: "build",
    configResolved(c) {
      const dir = resolve(c.root, c.build.outDir);
      if (c.build.emptyOutDir === false || !existsSync(dir)) return;
      const trash = resolve(c.root, "node_modules/.cache/zugx-old-dist");
      mkdirSync(trash, { recursive: true });
      renameSync(dir, resolve(trash, String(Date.now())));
      // also what an earlier, interrupted deletion left
      spawn("rm", ["-rf", trash], { detached: true, stdio: "ignore" }).unref();
    },
  };
}

export default defineConfig({
  plugins: [
    emptyOutDirAside(),
    preloadApp(),
    wasmLicenses(),
    departurePlans(),
    // prebuilt data (packages/*/data/*.toml) imported like JSON
    toml(),
    vue({
      // <search> is an HTML element (the search landmark) Vue's compiler doesn't know yet: without
      // this, each render looked it up as a component (and warned in dev)
      template: { compilerOptions: { isCustomElement: (tag) => tag === "search" } },
    }),
    UnoCSS(),
    // .gz/.zst siblings of the text assets for Caddy's precompressed file_server
    precompress(),
    VitePWA({
      // "prompt": the new worker waits until lib/update.ts applies it (next navigation, or a tab
      // in the background) — never in the middle of what the user is doing
      registerType: "prompt",
      manifest: {
        name: "zugx",
        short_name: "zugx",
        description:
          "Trains in Austria and more of Europe, fast: departures, connections, train runs, live",
        theme_color: "#0b0d10",
        background_color: "#0b0d10",
        display: "standalone",
        // opening a zugx link while the installed app is open: navigate it to the link
        // (default may just focus the existing window, staying on e.g. /radar)
        launch_handler: { client_mode: ["navigate-existing", "auto"] },
        id: "/",
        start_url: "/",
        scope: "/",
        lang: "de",
        categories: ["travel", "navigation", "utilities"],
        icons: [
          { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
          { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          {
            src: "/icons/maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
        shortcuts: [
          {
            name: "Radar",
            url: "/radar",
            icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
          },
          {
            name: "Züge / Trains",
            url: "/trains",
            icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
          },
          {
            name: "Bildfahrplan",
            url: "/bf",
            icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
          },
          {
            name: "Störungen / Disruptions",
            url: "/him",
            icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,mjs,css,html,svg,png,json,woff2,wasm}"],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallbackDenylist: [/^\/api\//, /\.txt$/],
        // big, rarely used data (67 Bildfahrplan corridors, 156 VzG lines, full train index): not precached on
        // install, cached on first use instead (hashed file names → cache-first is safe)
        globIgnores: [
          "**/corridor-*.js",
          "**/vzg-*.js",
          "**/dep-*.js",
          "**/runs-*.js",
          // vehicle workings per train-number bucket (~830 files) and the statistics page's data
          "**/work-*.js",
          "**/stats-2*.js",
          "**/region-stats-2*.js",
          "**/trains-*.full-*.js",
          "**/punctuality-2*.js",
          // the federal states' Netzgrafiks and all Netzgrafik-Editor exports
          "**/netzr-*.js",
          "**/nge-*.json",
          // the countries' maps of departure plan loaders: only the plan pages need them
          "**/departure-files-*.js",
        ],
        runtimeCaching: [
          {
            urlPattern:
              /\/assets\/((corridor-|vzg-|dep-|runs-|work-|netzr-|departure-files-|(?:region-)?stats-\d{4}-|trains-\d{4}\.full-|punctuality-\d{4}-)[^/]+\.js|nge-[^/]+\.json)$/,
            handler: "CacheFirst",
            options: { cacheName: "zugx-data", expiration: { maxEntries: 40 } },
          },
        ],
      },
    }),
  ],
  // maplibre-gl loads its worker via new URL(..., import.meta.url); pre-bundling breaks that
  optimizeDeps: { exclude: ["maplibre-gl"] },
  server: {
    proxy: {
      "/api/mgate": {
        target: "https://fahrplan.oebb.at",
        changeOrigin: true,
        rewrite: () => "/bin/mgate.exe",
        headers: { "User-Agent": "zugx-dev (https://zugx.legner.me)" },
      },
    },
  },
  build: {
    // third-party licenses of the bundled dependencies (production build only); not under /assets/,
    // which is served as immutable
    license: { fileName: "licenses.txt" },
    target: "es2023",
    // the only chunk above this is data: the full train index (trains-<year>.full, ~3 MB, ~160 KB
    // gzip), loaded on demand and not precached; code chunks stay well below (MapLibre ~1.1 MB)
    chunkSizeWarningLimit: 3200,
    rollupOptions: {
      output: {
        // recognisable names for corridor / VzG data chunks (excluded from the service worker
        // precache)
        chunkFileNames: (chunk) => {
          const id = chunk.facadeModuleId ?? "";
          if (id.endsWith("/index.toml")) return "assets/[name]-[hash].js";
          // a country's map of departure plan loaders (Austria: "at")
          if (id.startsWith("\0virtual:departure-files/"))
            return `assets/departure-files-${id.split("/")[1] || "at"}-[hash].js`;
          // Austria's data in data/, the other countries' in data/<country>/
          if (/\/netz\/data\/(?:[a-z]{2}\/)?corridors\//.test(id))
            return "assets/corridor-[name]-[hash].js";
          if (id.includes("/vzg/data/")) return "assets/vzg-[name]-[hash].js";
          if (id.includes("/netz/data/regions/")) return "assets/netzr-[name]-[hash].js";
          if (/\/trains\/data\/(?:[a-z]{2}\/)?departures\//.test(id))
            return "assets/dep-[name]-[hash].js";
          // stops and times of trains HAFAS doesn't know (runs-<year>/<nn>.toml)
          if (/\/trains\/data\/(?:[a-z]{2}\/)?runs-\d{4}\//.test(id))
            return "assets/runs-[name]-[hash].js";
          // vehicle workings per train-number bucket (workings-<year>/<nn>.toml)
          if (/\/netz\/data\/(?:[a-z]{2}\/)?workings-\d{4}\//.test(id))
            return "assets/work-[name]-[hash].js";
          return "assets/[name]-[hash].js";
        },
      },
    },
  },
  run: {
    tasks: {
      // the footer version comes from env (CI/container) or from git: never replay a cached
      // build (git HEAD is not a tracked input), and pass the variables through
      build: {
        command: "vp build",
        cache: false,
      },
    },
  },
  test: {
    include: ["src/**/*.test.ts"],
  },
});
