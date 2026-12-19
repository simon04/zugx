import "virtual:uno.css";
import "./style.css";
import { createApp } from "vue";
import App from "./App.vue";
import { i18n, loadLocale, locale } from "./i18n/index.ts";
import { vTip } from "./lib/tip.ts";
import { router } from "./router.ts";
import { setupUpdates } from "./lib/update.ts";

// the chosen language's messages first (no flash of English); English if they fail to load
await loadLocale(locale.value).catch((e) => console.warn("zugx: messages not loaded:", e));
createApp(App).use(i18n).use(router).directive("tip", vTip).mount("#app");
setupUpdates(router);
