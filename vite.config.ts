import { defineConfig } from "vite-plus";

export default defineConfig({
  // default Oxfmt style; only generated data is excluded
  fmt: {
    ignorePatterns: [
      "**/fixtures/**",
      "packages/stations/data/**",
      "packages/trains/data/**",
      "packages/netz/data/**",
      "packages/vzg/data/**",
      "e2e/tests/snapshots/**",
    ],
  },
  lint: {
    ignorePatterns: ["**/dist/**", "**/fixtures/**", "**/*.json"],
    plugins: ["typescript", "vue"],
    options: { typeAware: true, typeCheck: true },
    // Oxlint's ports of eslint-plugin-vue (script rules only): the essential / strongly-recommended /
    // recommended ones, plus type-based defineProps/defineEmits and typed refs
    rules: {
      "vue/no-arrow-functions-in-watch": "error",
      "vue/no-async-in-computed-properties": "error",
      "vue/no-computed-properties-in-data": "error",
      "vue/no-deprecated-data-object-declaration": "error",
      "vue/no-deprecated-delete-set": "error",
      "vue/no-deprecated-destroyed-lifecycle": "error",
      "vue/no-deprecated-events-api": "error",
      "vue/no-deprecated-model-definition": "error",
      "vue/no-deprecated-props-default-this": "error",
      "vue/no-deprecated-vue-config-keycodes": "error",
      "vue/no-dupe-keys": "error",
      "vue/no-export-in-script-setup": "error",
      "vue/no-expose-after-await": "error",
      "vue/no-import-compiler-macros": "error",
      "vue/no-lifecycle-after-await": "error",
      "vue/no-multiple-slot-args": "error",
      "vue/no-reserved-component-names": "error",
      "vue/no-reserved-keys": "error",
      "vue/no-reserved-props": "error",
      "vue/no-shared-component-data": "error",
      "vue/no-side-effects-in-computed-properties": "error",
      "vue/no-watch-after-await": "error",
      "vue/prop-name-casing": "error",
      "vue/require-default-prop": "error",
      "vue/require-prop-type-constructor": "error",
      "vue/require-prop-types": "error",
      "vue/require-render-return": "error",
      "vue/require-slots-as-functions": "error",
      "vue/return-in-computed-property": "error",
      "vue/return-in-emits-validator": "error",
      "vue/valid-define-emits": "error",
      "vue/valid-define-props": "error",
      "vue/valid-next-tick": "error",
      "vue/define-emits-declaration": "error",
      "vue/define-props-declaration": "error",
      "vue/prefer-import-from-vue": "error",
      "vue/require-typed-ref": "error",
    },
  },
  staged: { "*": "vp check --fix" },
  run: {
    cache: true,
    tasks: {
      "gtfs:rail": { command: "cargo run --release -q --bin rail-extract --", cache: false },
      "gtfs:ro": { command: "vpx packages/gtfs/src/ro-xml.ts", cache: false },
      "gtfs:it": { command: "vpx packages/gtfs/src/it-netex.ts", cache: false },
      "gtfs:hafas-numbers": { command: "vpx packages/gtfs/src/hafas-numbers.ts", cache: false },
      "gtfs:no-numbers": { command: "vpx packages/gtfs/src/no-netex-numbers.ts", cache: false },
      "gtfs:ro-stations": { command: "vpx packages/gtfs/src/ro-stations.ts", cache: false },
      "db:build": { command: "vpx packages/db/src/build.ts", cache: false },
      "stations:build": { command: "vpx packages/stations/src/build.ts", cache: false },
      "stations:abbr": { command: "cargo run --release -q --bin stations-abbr --", cache: false },
      // ÖBB-Infrastruktur NeTEx zip (download to .cache/ first) → facilities and change times
      "stations:infra": { command: "vpx packages/stations/src/infra.ts", cache: false },
      "trains:build": { command: "vpx packages/trains/src/build.ts", cache: false },
      // ÖBB-Infrastruktur "Zugfahrten" zip (download to .cache/ first) → data/punctuality-<year>
      "trains:punctuality": { command: "vpx packages/trains/src/punctuality.ts", cache: false },
      "departures:build": { command: "vpx packages/trains/src/departures.ts", cache: false },
      "lines:build": { command: "vpx packages/trains/src/lines.ts", cache: false },
      // routing input per country (committed) from the SQLite → routing data from it (CI, deploy)
      "route:export": { command: "vpx packages/route/src/export.ts", cache: false },
      "route:build": { command: "vpx packages/route/src/build.ts", cache: false },
      // the journey router (crates/route) and route:build's GTFS parser (crates/route-build) as
      // WebAssembly, committed: apps/web/src/lib/route.wasm, packages/route/wasm/route-build.wasm
      "route:wasm": {
        command:
          "cargo build -q --release -p zugx-route -p zugx-route-build --target wasm32-unknown-unknown && cp target/wasm32-unknown-unknown/release/zugx_route.wasm apps/web/src/lib/route.wasm && cp target/wasm32-unknown-unknown/release/zugx_route_build.wasm packages/route/wasm/route-build.wasm",
        cache: false,
      },
      "kursbuch:pdf": { command: "vpx e2e/scripts/kursbuch-pdf.ts", cache: false },
      "netz:build": { command: "vpx packages/netz/src/build.ts", cache: false },
      "netz:check": { command: "vpx packages/netz/scripts/check.ts", cache: false },
      // OSM PBF (Geofabrik, download to .cache/ first) → .cache/osm-rail.json → packages/vzg/data
      // native (Rust, crates/zugx/src/bin/vzg-extract.rs, vzg-build.rs)
      "vzg:extract": { command: "cargo run --release -q --bin vzg-extract --", cache: false },
      "vzg:build": { command: "cargo run --release -q --bin vzg-build --", cache: false },
      // borders of Austria and the federal states for the network map (rarely needed)
      "vzg:boundaries": { command: "vpx packages/vzg/scripts/extract-boundaries.ts", cache: false },
      "vzg:platforms": { command: "cargo run --release -q --bin vzg-platforms --", cache: false },
      // stations and junctions per line from the line files (vzg:build writes it too)
      "vzg:routing": { command: "vpx packages/vzg/scripts/routing.ts", cache: false },
      // terrain along the lines (Mapterhorn tiles, cached in .cache/mapterhorn) → data/elevation
      "vzg:elevation": { command: "vpx packages/vzg/scripts/elevation.ts", cache: false },
      "hafas:canary": { command: "vpx packages/hafas/scripts/canary.ts", cache: false },
      "hafas:record": { command: "vpx packages/hafas/scripts/record-fixtures.ts", cache: false },
    },
  },
});
