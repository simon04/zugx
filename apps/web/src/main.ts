// Entry: make sure Temporal exists before any app module evaluates. Browsers with native Temporal
// skip the polyfill chunk entirely; the others load it first. The app is imported dynamically
// *after* that, so no module of its graph runs without Temporal (a sibling static import would be
// evaluated before this top-level await settles). (modern-web-guidance: conditional-async-dependencies)
import { reloadOnce } from "./lib/reload.ts";

// a chunk of an older deploy is gone (404): reload once to get the current index.html and its
// chunks; not again within a minute, so a real outage doesn't loop. A second later: a route's
// chunk is handled by the router first (lib/update.ts), with the page navigated to
addEventListener("vite:preloadError", () => {
  const last = Number(sessionStorage.getItem("zugx:reloaded") ?? 0);
  if (Date.now() - last < 60_000) return;
  setTimeout(() => {
    sessionStorage.setItem("zugx:reloaded", String(Date.now()));
    reloadOnce();
  }, 1000);
});
// the current page's chunks (index.html #zugx-routes, vite.config.ts): fetched now, not once the
// app has loaded and the router has started (preloaded only: they run later, from the router)
try {
  const routes = JSON.parse(document.getElementById("zugx-routes")?.textContent || "[]") as [
    string,
    string[],
  ][];
  const files = routes.find(([re]) => new RegExp(re).test(location.pathname))?.[1] ?? [];
  for (const href of files) {
    const link = document.createElement("link");
    if (href.endsWith(".css")) Object.assign(link, { rel: "preload", as: "style" });
    else link.rel = "modulepreload";
    link.crossOrigin = "";
    link.href = href;
    document.head.append(link);
  }
} catch {
  // only a head start: the router loads them anyway
}
if (!("Temporal" in globalThis)) await import("temporal-polyfill/global");
await import("./app.ts");
