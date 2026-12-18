// Document title of a detail view: "<view> · <selection …> · zugx" (e.g.
// "Bildfahrplan · 400 Innsbruck – Bludenz · zugx"); empty parts are left out. Follows the
// selection reactively; the router sets the plain "<view> · zugx" on page changes.
import { useTitle } from "@vueuse/core";

export function usePageTitle(parts: () => (string | undefined | null | false)[]) {
  useTitle(() => [...parts().filter(Boolean), "zugx"].join(" · "));
}
