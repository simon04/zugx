/// <reference types="vite-plus/client" />

interface ImportMetaEnv {
  /** abbreviated hash of the last commit at build time, empty if unknown */
  readonly VITE_COMMIT_HASH?: string;
  /** committer date and time (YYYY-MM-DD HH:MM, Vienna) of the last commit at build time */
  readonly VITE_COMMIT_DATE?: string;
}
// Shim for tools without SFC support (tsgolint); vue-tsc type-checks .vue files for real.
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
declare module "virtual:departure-ids" {
  const ids: Record<string, string[]>;
  export default ids;
}
