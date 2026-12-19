/// <reference types="vite-plus/client" />

interface ImportMetaEnv {
  /** abbreviated hash of the last commit at build time, empty if unknown */
  readonly VITE_COMMIT_HASH?: string;
  /** committer date and time (YYYY-MM-DD HH:MM, Vienna) of the last commit at build time */
  readonly VITE_COMMIT_DATE?: string;
}
// Shim for vp check's tsrs-lint, which runs no content mapper; `vp run typecheck` checks the .vue files
// for real (tsconfig.vue.json).
declare module "*.vue" {
  import type { DefineComponent } from "vue";
  const component: DefineComponent<object, object, unknown>;
  export default component;
}

// prebuilt data, parsed at build time by the TOML plugin (@zugx/toml/vite)
declare module "*.toml" {
  const data: Record<string, unknown>;
  export default data;
}

// station ids with a departure plan per data directory ("/data/", "/data/si/", …), listed at build
// time (vite.config.ts)
// per data directory a loader of its map station id → loader of the departure plan (vite.config.ts)
declare module "virtual:departure-files" {
  const maps: Record<
    string,
    () => Promise<{ default: Record<string, () => Promise<{ default: unknown }>> }>
  >;
  export default maps;
}

declare module "virtual:departure-ids" {
  const ids: Record<string, string[]>;
  export default ids;
}
