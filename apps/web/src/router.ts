import { useLocalStorage, usePreferredReducedMotion } from "@vueuse/core";
import { nextTick } from "vue";
import { createRouter, createWebHistory } from "vue-router";
import { t, type MessageKey } from "./i18n/index.ts";
import { country, linkCountry, needsCountry } from "./lib/country.ts";

const TITLES: Record<string, MessageKey> = {
  "/trains": "nav.trains",
  "/radar": "nav.radar",
  "/bf": "nav.bildfahrplan",
  "/vzg": "nav.vzg",
  "/netz": "nav.netz",
  "/him": "nav.him",
  "/help": "nav.help",
  "/imprint": "common.imprint",
  "/privacy": "common.privacy",
  "/copyright": "common.copyright",
};

/** the element a #hash names, if there is one (a malformed escape names none) */
function hashTarget(hash: string): HTMLElement | null {
  if (!hash) return null;
  try {
    return document.getElementById(decodeURIComponent(hash.slice(1)));
  } catch {
    return null;
  }
}

export const router = createRouter({
  history: createWebHistory(),
  // an in-page link (#kb-502 in the Kursbuch's contents, the skip link): to its element; other
  // hashes are page state (/j/…#3) and scroll to the top as any navigation
  scrollBehavior: (to, from, saved) => {
    // on a Bildfahrplan sheet the query is its view (a train's panel, time window, options): the
    // page stays where it is, also going back
    if (to.path === from.path && to.hash === from.hash && to.path.startsWith("/bf/")) return false;
    return saved ?? (hashTarget(to.hash) ? { el: to.hash } : { top: 0 });
  },
  routes: [
    { path: "/", component: () => import("./pages/Home.vue") },
    { path: "/s", component: () => import("./pages/StationSearch.vue") },
    {
      path: "/station/:id/tracks",
      component: () => import("./pages/StationTracks.vue"),
      meta: { wide: true },
    },
    {
      path: "/station/:id/clock",
      component: () => import("./pages/StationClock.vue"),
      meta: { wide: true },
    },
    {
      path: "/station/:id/plan",
      component: () => import("./pages/DeparturePoster.vue"),
      meta: { wide: true },
    },
    { path: "/station/:id", component: () => import("./pages/StationBoard.vue") },
    { path: "/stations", component: () => import("./pages/Stations.vue") },
    { path: "/kursbuch", component: () => import("./pages/Kursbuch.vue") },
    { path: "/bahnhoefe", redirect: "/stations" },
    { path: "/j/:from/:to", component: () => import("./pages/Journeys.vue") },
    { path: "/trip/:recon", component: () => import("./pages/JourneyDetail.vue") },
    { path: "/train/:id", component: () => import("./pages/Train.vue") },
    { path: "/him", component: () => import("./pages/Him.vue") },
    { path: "/stats", component: () => import("./pages/Stats.vue") },
    { path: "/trains/:op?/:cat?", component: () => import("./pages/Trains.vue") },
    { path: "/radar", component: () => import("./pages/Radar.vue"), meta: { wide: true } },
    {
      path: "/bf/:corridor?",
      component: () => import("./pages/Bildfahrplan.vue"),
      meta: { wide: true },
    },
    { path: "/buchfahrplan/:train", component: () => import("./pages/Buchfahrplan.vue") },
    { path: "/planung", component: () => import("./pages/Planung.vue") },
    { path: "/vzg/netz", component: () => import("./pages/VzgNetwork.vue") },
    { path: "/vzg/:line/map", component: () => import("./pages/VzgMap.vue") },
    { path: "/vzg/:line?", component: () => import("./pages/Vzg.vue") },
    { path: "/netz/:region?", component: () => import("./pages/Netz.vue") },
    { path: "/help", component: () => import("./pages/Help.vue") },
    { path: "/hilfe", redirect: "/help" },
    { path: "/imprint", component: () => import("./pages/Imprint.vue") },
    { path: "/impressum", redirect: "/imprint" },
    { path: "/privacy", component: () => import("./pages/Privacy.vue") },
    { path: "/datenschutz", redirect: "/privacy" },
    { path: "/copyright", component: () => import("./pages/Copyright.vue") },
    { path: "/:rest(.*)*", component: () => import("./pages/NotFound.vue") },
  ],
});

// the country in the address of the pages that depend on it: a shared link shows the same to everyone
router.beforeEach((to) => {
  if (!needsCountry(to) || linkCountry(to.query)) return;
  return { path: to.path, hash: to.hash, query: { ...to.query, land: country.value } };
});

// document title per page (detail pages set a more specific title themselves)
router.afterEach((to, from) => {
  // query changes on the same page (filters, date, section …): the page's own title stays
  if (to.path === from.path && from.matched.length) return;
  const key = Object.entries(TITLES).find(
    ([p]) => to.path === p || to.path.startsWith(`${p}/`),
  )?.[1];
  document.title = key ? `${t(key)} · zugx` : "zugx";
});

// Start page: the search, or the radar if that was used more recently than the search (feedback:
// some use zugx mainly for the radar, e.g. as a home-screen web app). Only when the app is opened
// at "/" (first navigation, no query); "Search" and the logo in the app still lead to the search.
const start = useLocalStorage<"search" | "radar">("zugx:start", "search");
router.beforeEach((to, from) => {
  if (from.matched.length || to.path !== "/" || Object.keys(to.query).length) return;
  if (start.value === "radar") return { path: "/radar", replace: true };
});
router.afterEach((to) => {
  if (to.path === "/radar") start.value = "radar";
  else if (to.path === "/" || to.path.startsWith("/j/")) start.value = "search";
});

// Page changes as a short crossfade (View Transitions API), only when the user allows motion and only
// for real page changes (not query/hash updates such as sorting or filters).
const motion = usePreferredReducedMotion();
router.beforeResolve((to, from) => {
  if (
    !document.startViewTransition ||
    motion.value === "reduce" ||
    !from.matched.length ||
    to.path === from.path
  )
    return;
  return new Promise<void>((resolve) => {
    document.startViewTransition(async () => {
      resolve(); // let the navigation commit …
      await new Promise<void>((done) => {
        const stop = router.afterEach(() => {
          stop();
          void nextTick(done); // … and snapshot once Vue rendered the new page
        });
      });
    });
  });
});

declare module "vue-router" {
  interface RouteMeta {
    /** page uses the full window width (e.g. the radar map) */
    wide?: boolean;
  }
}
