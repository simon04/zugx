# UI components: plan to adopt shadcn-vue

Status: plan only, nothing built yet.

## Why

zugx styles its controls with a global `apps/web/src/style.css` (about 560
lines), which defines its own classes (`btn`, `btn-on`, `input`, `card`,
`dense`, `muted`), plus UnoCSS utilities (`preset-wind4`) and 28
components with their own `<style>`. Each new view adds a few more
one-off styles. Menus, tooltips and pickers handle keyboard, focus and
ARIA on their own, so the quality varies.

[shadcn-vue](https://www.shadcn-vue.com/), the Vue port of shadcn/ui,
is not a CSS framework. It is a set of components copied into the repo,
built on [reka-ui](https://reka-ui.com/) (headless, accessible
primitives) and on Tailwind utilities plus CSS variables
(`--background`, `--foreground`, `--primary`, `--muted`, `--border`,
`--radius` …). The code is ours after copying, so it can be made
compact.

## What changes and what stays

Changes:

- buttons, inputs, selects, checkboxes, cards;
- dialogs, popovers, dropdown menus, tooltips (`v-tip`), tabs,
  comboboxes (station pickers, Quick jump, language and country menu).

Stays custom:

- timetable tables, station boards, departure posters;
- the SVG charts (Bildfahrplan, VzG-Grafik, Netzgrafik, planning
  diagram);
- the maps.

## Defaults

- **Theme:** keep the existing `light-dark()` variables. shadcn's names
  become aliases (`--background: var(--bg)`, `--foreground: var(--fg)`,
  `--primary: var(--accent)`, `--muted-foreground: var(--muted)`,
  `--border: var(--line)`, `--destructive: var(--bad)` …). Light and
  dark mode keep following the system setting; no `.dark` class.
- **Size:** a compact variant is the default (buttons about 24 px high,
  `text-xs`/`text-sm`), matching today's dense look. shadcn's 36 px
  buttons would cost too much space.
- **Styling engine:** stay on UnoCSS with `preset-wind4`. shadcn-vue
  expects Tailwind v4; the utilities are largely the same. `cn()` uses
  `clsx` + `tailwind-merge`, which works on class strings and does not
  care which engine generates the CSS. If UnoCSS cannot handle the
  generated components cleanly, stop and decide again rather than
  switching to Tailwind silently.
- **Location:** components in `apps/web/src/components/ui/`, as the
  shadcn-vue CLI generates them (`components.json`).
- **Icons:** keep the current glyphs; no icon library unless a component
  needs one.

## Steps

One commit per step; the e2e and SVG snapshot tests must pass after
each.

1. **Token aliases.** Add the shadcn variable names to `style.css` as
   aliases of the existing ones. No visual change.
2. **Set up shadcn-vue.** Add `reka-ui`, `clsx`, `tailwind-merge`,
   `class-variance-authority`, `components.json`, `lib/utils.ts` with
   `cn()`. Generate Button, Input, Select, Checkbox, Card, Tooltip and
   check they render with UnoCSS. Add the compact size variant.
3. **Pilot: `/planung`.** Convert the planning view, which is self
   contained, to the new components. Before/after screenshots, light
   and dark, desktop and mobile. Then decide whether to go on.
4. **Shared interactive pieces.** Tooltip (replacing `v-tip`), dropdown
   menus (language, country), Quick jump as a Command/Dialog, station
   pickers as Combobox.
5. **View by view.** Replace `btn`, `input`, `card` in one view per
   commit, starting with the small ones (disruptions, train index,
   stats), then station board, journeys, train run, Bildfahrplan
   panels, VzG, Netzgrafik.
6. **Clean up.** Remove the old classes from `style.css` once nothing
   uses them; keep `muted` and the colour variables.

## Size of the job

Usages in templates today: `btn` 188, `btn-on` 50, `input` 75, `card`
47, `dense` 16, `muted` 244 (`muted` stays as a utility).

## Risks

- **Bundle size:** reka-ui is tree-shaken per component; check the
  build size after step 2 and step 4.
- **Density:** the compact variant must be the default everywhere, or
  views lose information on screen.
- **Snapshots:** visual changes break screenshot tests on purpose; update
  them per step, not in one go.
- **UnoCSS vs Tailwind:** some generated classes (e.g. `data-[state=open]:`
  variants, `animate-*` from `tw-animate-css`) may need UnoCSS rules or
  a preset.
