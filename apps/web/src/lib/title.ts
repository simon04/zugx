// Document title of a detail view: "<view> · <selection …> · zugx" (e.g.
// "Bildfahrplan · 400 Innsbruck – Bludenz · zugx"); empty parts are left out. Follows the
// selection and the language reactively. Every page calls it (nothing else resets the title on a
// page change), with a title that also holds while its data loads.
import { useTitle } from "@vueuse/core";

export function usePageTitle(parts: () => (string | undefined | null | false)[]) {
  useTitle(() => [...parts().filter(Boolean), "zugx"].join(" · "));
}
