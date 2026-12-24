import "vue"; // load Vue before the DOM stubs below (it probes `document` at load)
import { beforeAll, describe, expect, it, vi } from "vite-plus/test";
import de from "./de.ts";
import en from "./en.ts";
import { LOCALES } from "./locales.ts";

// the module reads browser globals at load time
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
vi.stubGlobal("navigator", { languages: ["en-GB"], language: "en-GB" });
vi.stubGlobal("document", { documentElement: { lang: "" } });
let i18n: typeof import("./index.ts");
beforeAll(async () => {
  i18n = await import("./index.ts");
});

const shape = (o: unknown, p = ""): string[] =>
  typeof o === "object" && o && !Array.isArray(o)
    ? Object.entries(o).flatMap(([k, v]) => shape(v, `${p}${k}.`))
    : [`${p.slice(0, -1)}:${Array.isArray(o) ? `[${o.length}]` : typeof o}`];

/** the placeholders of each message (in any order, once each) */
const placeholders = (o: unknown, p = ""): string[] =>
  typeof o === "object" && o
    ? Object.entries(o).flatMap(([k, v]) => placeholders(v, `${p}${k}.`))
    : [`${p}${[...new Set(String(o).match(/\{\w+\}/g))].toSorted().join()}`];

describe("i18n", () => {
  it.each(LOCALES)("%s has exactly the keys and placeholders of en", async (l) => {
    await i18n.loadLocale(l);
    i18n.setLocale(l);
    const all = Object.fromEntries(Object.keys(en).map((k) => [k, i18n.tm(k as keyof typeof en)]));
    expect(shape(all)).toEqual(shape(en));
    expect(placeholders(all)).toEqual(placeholders(en));
  });
  it("interpolates named params, missing params stay visible", () => {
    i18n.setLocale("en");
    expect(i18n.t("journeys.transfer", { min: 7 })).toBe("Transfer 7 min");
    expect(i18n.t("journeys.transfer")).toBe("Transfer {min} min");
    expect(i18n.t("journeys.transfer", { min: undefined })).toBe("Transfer  min");
  });
  it("follows the reactive locale; tm returns raw values", async () => {
    i18n.setLocale("de");
    await i18n.loadLocale("de");
    expect(i18n.t("nav.trains")).toBe(de.nav.trains);
    expect(i18n.tm("weekdays")).toEqual(de.weekdays);
    expect(i18n.hafasLang()).toBe("deu");
    i18n.setLocale("en");
    expect(i18n.t("nav.trains")).toBe("Trains");
  });
});
