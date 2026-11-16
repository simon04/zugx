import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { mockApi } from "./mock.ts";

test.beforeEach(async ({ page }) => {
  await mockApi(page);
});

test("home shows search form", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("combobox").first()).toBeVisible();
  await expect(page.locator("h1")).toContainText("zugx");
});

test("station board lists departures with delays", async ({ page }) => {
  await page.goto("/station/8103000");
  const rows = page.locator("table.dense tbody tr[data-row]");
  await expect(rows.first()).toBeVisible();
  expect(await rows.count()).toBeGreaterThan(3);
  await expect(page.locator("sup").first()).toBeVisible();
});

test("station and train page show ÖBB-Infrastruktur data", async ({ page }) => {
  await page.goto("/station/8103000");
  const infra = page.locator("details", { hasText: "ÖBB-Infrastruktur AG" });
  await expect(infra).toContainText("3/4, 5/6"); // platforms of Wien Hbf
  await page.goto("/train/RJX-162");
  await expect(page.locator("section.card", { hasText: "ÖBB-Infrastruktur AG" })).toContainText(
    /\d+ % /,
  );
  // its distribution: the arrow keys read it off, from 5:30 on
  const curve = page.locator("figure", { hasText: "all trains in Austria" });
  await curve.locator("svg").press("ArrowRight");
  await expect(curve.locator(".readout")).toContainText(/< 5:30.*\d+ %/);
  await curve.locator("svg").press("ArrowRight");
  await expect(curve.locator(".readout")).toContainText(/< 6′.*\d+ %/);
});

test("journeys render timeline and details", async ({ page }) => {
  await page.goto("/j/8103000/8100173");
  await expect(page.locator("svg[aria-label=timeline]")).toBeVisible();
  await page.locator("svg[aria-label=timeline] g.cursor-pointer").first().click();
  await expect(page.getByText(/Details|Dettagli/)).toBeVisible();
  // table view toggle
  await page.keyboard.press("v");
  await expect(page.locator("table.dense")).toBeVisible();
});

test("direct journeys have no missed-connection button", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("zugx:lang", "en"));
  await page.goto("/j/8103000/8100173#0");
  const details = page.locator("article");
  await expect(details.getByText("Details", { exact: true })).toBeVisible();
  await expect(details.getByRole("button", { name: "What if I miss it?" })).toHaveCount(0);
});

test("missed connection replans across a walking transfer", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("zugx:lang", "en"));
  // The fifth recorded connection changes platforms at Bruck/Mur (train → walk → train;
  // the walk within the station isn't shown).
  await page.goto("/j/8103000/8100173#4");
  const details = page.locator("article");
  const missed = details.getByRole("button", { name: "What if I miss it?", exact: true });
  await expect(details).toContainText("Transfer 7 min");
  await expect(missed).toHaveCount(1);
  await missed.click();
  // Re-plan from the connecting train's origin, one minute after its planned 16:13 departure.
  await expect(page).toHaveURL(/\/j\/8100032\/8100173\?t=2026-11-13T16(?::|%3A)14$/);
});

test("train page by number", async ({ page }) => {
  await page.goto("/train/RJX-162");
  // JourneyMatch → JourneyDetails (fixture is a different train, so only check the structure)
  await expect(page.locator("h1")).toContainText("→");
  await expect(page.locator("ol li").nth(5)).toBeVisible();
  await expect(page.locator("svg[role=img]").first()).toBeVisible();
});

test("disruptions", async ({ page }) => {
  await page.goto("/him");
  await expect(page.locator("article").first()).toBeVisible();
});

test("command palette jumps to a train", async ({ page }) => {
  await page.goto("/");
  await page.locator("#from").waitFor();
  await page.locator("body").click();
  await page.keyboard.press("Control+k");
  await expect(page.locator("dialog[open] input")).toBeFocused();
  await page.keyboard.type("RJX 162");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/train\/RJX-162/);
});

test("raw API view shows request/response", async ({ page }) => {
  await page.goto("/station/8103000");
  await page.locator("table.dense").waitFor();
  await page.locator("body").click();
  await page.keyboard.press("d");
  await expect(page.getByText("StationBoard").first()).toBeVisible();
});

test("language switch", async ({ page }) => {
  await page.goto("/station/8103000");
  await page.getByRole("button", { name: /Language|Sprache|Lingua|Jezik|Idioma/ }).click();
  await page
    .getByRole("combobox", { name: /^(Language|Sprache|Lingua|Jezik|Idioma)$/ })
    .selectOption("de");
  await expect(page.getByText("Abfahrten").first()).toBeVisible();
});

test("station autocomplete uses the local index", async ({ page }) => {
  await page.goto("/");
  await page.locator("#from").fill("innsbr");
  await expect(page.locator("[role=listbox] [role=option]").first()).toContainText("Innsbruck Hbf");
});

test("train index lists trains and filters", async ({ page }) => {
  await page.goto("/trains?q=transalpin");
  await expect(page.getByText("»Transalpin«").first()).toBeVisible();
});

test("bildfahrplan and netzgrafik render", async ({ page }) => {
  await page.goto("/bf/westbahn?from=7&h=2");
  await expect(page.locator("svg[role=img] path").first()).toBeVisible();
  await page.goto("/netz");
  await expect(page.locator("svg text", { hasText: "Salzburg Hbf" }).first()).toBeVisible();
});

test("netzgrafik of a federal state: select, own data and export", async ({ page }) => {
  await page.goto("/netz");
  await page.getByRole("combobox", { name: /Federal state|Bundesland/ }).selectOption("AT-7");
  await expect(page).toHaveURL(/region=AT-7/);
  // Tirol's own nodes (Seefeld, Reutte via the German feed), not Austria's
  await expect(page.locator("svg text", { hasText: "Seefeld in Tirol" }).first()).toBeVisible();
  await expect(page.locator("svg text", { hasText: "Reutte in Tirol" }).first()).toBeVisible();
  const download = page.getByRole("link", { name: /NGE JSON/ });
  await expect(download).toHaveAttribute("download", "zugx-netzgrafik-at-7-weekday-nge.json");
  const nge = await (await page.request.get((await download.getAttribute("href"))!)).json();
  expect(nge.freeFloatingTexts[0].title).toMatch(/^zugx Netzgrafik Tirol /);
  // the day type switch keeps the region
  await page.getByRole("button", { name: /^(Sat|Sa)$/ }).click();
  await expect(page).toHaveURL(/region=AT-7/);
  await expect(page).toHaveURL(/day=saturday/);
});

test("train index search matches intermediate stops", async ({ page }) => {
  await page.goto("/trains?q=zell%20am%20see");
  await expect(page.getByText("EC 164").first()).toBeVisible();
});

test("add to calendar downloads an .ics with deep link", async ({ page }) => {
  await page.goto("/j/8103000/8100173#1");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /calendar|Kalender|calendario/i }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.ics$/);
  const ics = await (
    await download.createReadStream()
  )
    .toArray()
    .then((c) => Buffer.concat(c).toString("utf8"));
  const unfolded = ics.replace(/\r\n /g, "");
  expect(unfolded).toContain("BEGIN:VEVENT");
  expect(unfolded).toMatch(/^SUMMARY:.+→.+·/m);
  expect(unfolded).toMatch(/^URL:http:\/\/127\.0\.0\.1:5188\/trip\/[\w-]+$/m);
});

test("bildfahrplan index filters by station", async ({ page }) => {
  await page.goto("/bf?q=horn");
  const link = page.getByRole("link", { name: /Krems.*Horn.*Sigmundsherberg/ });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(/\/bf\/820/);
  // old corridor ids redirect to their ÖBB Fahrplanbild
  await page.goto("/bf/kamptal");
  await expect(page).toHaveURL(/\/bf\/820/);
});

test("radar draws trains without map errors (worker loads in the production build)", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("/radar");
  await expect(page.getByText(/[1-9]\d* (trains|Züge)/)).toBeVisible();
  await page.waitForTimeout(1000);
  expect(errors.filter((e) => /worker/i.test(e))).toEqual([]);
});

test("radar remembers the train filter", async ({ page, isMobile }) => {
  test.skip(isMobile, "the filter dropdown sits on the map there; same code");
  await page.goto("/radar");
  const filter = page.locator("summary", { hasText: /Trains|Züge/ });
  await expect(filter).toContainText("6/7"); // rail by default
  // the first group (high-speed) off
  await page.locator("details", { has: filter }).locator(".ctl-body button").first().click();
  await expect(filter).toContainText("5/7");
  await page.reload();
  await expect(filter).toContainText("5/7");
});

test("radar shows the trains of one federal state, remembered", async ({ page }) => {
  await page.goto("/radar");
  const all = page.getByText(/(\d+) (trains|Züge)/).first();
  await expect(all).toHaveText(/[1-9]\d* (trains|Züge)/);
  const n = Number((await all.textContent())!.match(/\d+/)![0]);
  const region = page.getByRole("combobox", { name: /Region/ });
  await region.selectOption({ label: "Tirol" });
  await expect(all).not.toHaveText(new RegExp(`^${n} `));
  await page.reload();
  await expect(region).toHaveValue("AT-7");
});

test("start page: the radar if it was used more recently than the search", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/radar");
  await expect(page.locator("h1")).toHaveText(/radar/i);
  // opening the app again starts on the radar
  await page.goto("/");
  await expect(page).toHaveURL(/\/radar$/);
  // in the app, the logo still leads to the search; then the search is the start again
  await page.getByRole("link", { name: "zugx home" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
});

test("bildfahrplan section and direction are adjustable", async ({ page }) => {
  await page.goto("/bf/101?from=7&h=2&d=2027-03-09");
  await page.locator("svg[role=img] path").first().waitFor();
  const pickers = page.locator("select.input.max-w-56");
  await pickers.nth(0).selectOption({ label: "Attnang-Puchheim" });
  await expect(page).toHaveURL(/a=Pat/);
  await page
    .getByRole("button", { name: /Swap direction|Richtung tauschen|Inverti direzione/ })
    .click();
  await expect(page).toHaveURL(/rev=1/);
  await expect(pickers.nth(0)).toHaveValue(
    (await pickers.nth(0).locator("option").first().getAttribute("value")) as string,
  );
});

test("bildfahrplan: time under the mouse on the time axis", async ({ page, isMobile }) => {
  test.skip(isMobile, "needs a mouse");
  await page.goto("/bf/westbahn?from=7&h=2&d=2027-03-09");
  const svg = page.locator("svg[role=img]").first();
  const box = (await svg.boundingBox())!;
  // halfway down the plot of a 07:00–09:00 window: about 08:00
  const top = 110;
  const bottom = box.height - 20;
  await page.mouse.move(box.x + box.width / 2, box.y + (top + bottom) / 2);
  await expect(page.locator(".bf-cursor text")).toHaveText(/^0(7:5\d|8:0\d)$/);
  await page.screenshot({ path: "test-results/bf-cursor.png", clip: box });
  await page.mouse.move(0, 0);
  await expect(page.locator(".bf-cursor")).toHaveCount(0);
});

test("bildfahrplan: mouse wheel moves the time only when switched on", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "needs a mouse");
  await page.goto("/bf/westbahn?from=7&h=2&d=2027-03-09");
  const svg = page.locator("svg[role=img]").first();
  const box = (await svg.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 300);
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(/from=7(&|$)/);
  await page.getByRole("button", { name: /Wheel|Mausrad|Rotellina|Kolešček/ }).click();
  await page.mouse.move(box.x + box.width / 2, box.y + 300);
  await page.mouse.wheel(0, 300);
  await expect(page).not.toHaveURL(/from=7(&|$)/);
});

test("bildfahrplan: one direction only", async ({ page }) => {
  await page.goto("/bf/westbahn?from=7&h=2&d=2027-03-09&transpose=1");
  const lines = page.locator("g.cursor-pointer[clip-path], g[clip-path] > g.cursor-pointer");
  await expect(page.locator(".bf-table h2")).toHaveCount(2);
  const all = await lines.count();
  await page.getByRole("button", { name: /^→ Salzburg Hbf$/ }).click();
  await expect(page).toHaveURL(/dir=1/);
  await expect(page.locator(".bf-table h2")).toHaveCount(1);
  await expect(page.locator(".bf-table h2")).toHaveText(/^Wien Hbf – Salzburg Hbf$/);
  expect(await lines.count()).toBeLessThan(all);
  await page.getByRole("button", { name: /^→ Salzburg Hbf$/ }).click();
  await expect(page).not.toHaveURL(/dir=/);
  await expect(page.locator(".bf-table h2")).toHaveCount(2);
});

test("bildfahrplan: timetable tables below the chart, both directions", async ({ page }) => {
  await page.goto("/bf/westbahn?from=7&h=2&d=2027-03-09");
  // single/double track along the top edge (Westbahn: double track)
  await expect(page.locator(".bf-tracks g").first()).toBeAttached();
  expect(await page.locator(".bf-tracks line").count()).toBeGreaterThan(
    await page.locator(".bf-tracks g").count(),
  );
  // default: Kursbuch layout, stations as rows ("an"/"ab"), a column per train
  const book = page.locator(".bf-book table").first();
  await expect(book.locator("tbody th.stn").first()).toHaveText(/^Wien Hbf/);
  await expect(book.locator("tbody th.kind").first()).toHaveText("ab");
  // links to the sheets branching off at a station
  await expect(book.locator("tbody th.stn").first().locator("a.sheet").first()).toHaveAttribute(
    "href",
    /^\/bf\/\w+/,
  );
  // one table for the whole window (horizontal scrolling)
  expect(
    await page.locator(".bf-book").first().locator("thead tr.trains th[data-c]").count(),
  ).toBeGreaterThan(10);
  await expect(book.locator("tbody td", { hasText: /^7\u2009\d\d$/ }).first()).toBeVisible();
  // transposed: a row per train
  await page.getByRole("button", { name: /Transpose|Transponieren|Trasponi/ }).click();
  await expect(page).toHaveURL(/transpose=1/);
  const table = page.locator(".bf-table table").first();
  // second table: the reverse direction
  await expect(page.locator(".bf-table h2").nth(1)).toHaveText(/^Salzburg Hbf – Wien Hbf$/);
  await expect(table.locator("thead th").nth(1)).toHaveText("Wien Hbf");
  expect(await table.locator("tbody tr").count()).toBeGreaterThan(20);
  await expect(table.locator("tbody td", { hasText: /^7:\d\d$/ }).first()).toBeVisible();
  // other direction: the first column becomes the other end
  await page
    .getByRole("button", { name: /Swap direction|Richtung tauschen|Inverti direzione/ })
    .click();
  await expect(table.locator("thead th").nth(1)).not.toHaveText("Wien Hbf");
  // row → the train's run in a panel over the page (?train=), Esc closes it
  await table.locator("tbody a").first().click();
  await expect(page).toHaveURL(/[?&]train=\w+-\d+/);
  await expect(page.locator(".trip-panel")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".trip-panel")).toHaveCount(0);
  await expect(page).not.toHaveURL(/[?&]train=/);
});

test("bildfahrplan planning: node — Taktknoten and transfers", async ({ page }) => {
  await page.goto("/bf/101?from=6&h=3&d=2027-03-09");
  await page.getByRole("button", { name: /^(Knoten|Node|Nodo)$/ }).click();
  await expect(page).toHaveURL(/plan=knoten/);
  const panel = page.locator(".bf-plan");
  // default node: an intermediate major station, not the sheet's end (Linz Hbf)
  await expect(panel.locator("select")).not.toHaveValue(/^0$/);
  await expect(panel).toContainText(/Taktknoten|Clock-face node|Nodo cadenzato/);
  expect(await panel.locator("table").nth(1).locator("tbody tr").count()).toBeGreaterThan(5);
  // another node via the select → in the URL
  await panel.locator("select").selectOption({ label: "Attnang-Puchheim" });
  await expect(page).toHaveURL(/knoten=/);
  // minimum transfer time kept in the browser
  await panel.getByRole("spinbutton").first().fill("5");
  await page.reload();
  await expect(page.locator(".bf-plan").getByRole("spinbutton").first()).toHaveValue("5");
  // source: this sheet only / all lines (HAFAS boards of the node)
  await panel
    .getByRole("button", { name: /^(nur Bildfahrplan|this sheet only|solo questo quadro)$/ })
    .click();
  await expect(
    panel.getByRole("button", { name: /^(alle Linien|all lines|tutte le linee)$/ }),
  ).toHaveAttribute("aria-pressed", "false");
  await expect(panel.locator("th", { hasText: /andere Linien|other lines/ })).toHaveCount(0);
});

test("bildfahrplan planning: crossings on single track", async ({ page }) => {
  await page.goto("/bf/170?from=6&h=4&d=2027-03-09&plan=kreuzung");
  const panel = page.locator(".bf-plan");
  await expect(panel.locator("tbody")).toContainText("Altmünster/Traunsee");
  expect(await panel.locator("tbody tr").count()).toBeGreaterThan(5);
  // markers in the chart and single track shaded
  expect(await page.locator("circle.bf-cross").count()).toBeGreaterThan(5);
  await expect(page.locator("rect.bf-single").first()).toBeAttached();
});

test("route chunk missing after a deploy: one full load instead of a blank page", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("h1")).toContainText("zugx");
  // the old page asks for a chunk the server no longer has (first request fails)
  let failed = false;
  await page.route(/\/assets\/Help-[^/]+\.js$/, (r) => {
    if (failed) return r.continue();
    failed = true;
    return r.fulfill({ status: 404, body: "" });
  });
  // narrow screens: the nav entries are in the menu
  const menu = page.getByRole("button", { name: /^(Menu|Menü|Meni)$/ });
  if (await menu.isVisible()) await menu.click();
  await page
    .getByRole("link", { name: /^(Help|Hilfe|Aiuto)$/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/help$/);
  await expect(page.locator("h1")).toHaveText(/Help|Hilfe/);
  expect(failed).toBe(true);
});

test("departure poster: all departures of a day from the timetable, by hour", async ({ page }) => {
  // Linz has the Linzer Lokalbahn's departures too since 2027: two big days on a loaded runner
  test.slow();
  await page.goto("/station/8100013");
  await page
    .getByRole("link", { name: /^(Abfahrtsplan|Departure poster|Orario partenze)$/ })
    .click();
  await expect(page).toHaveURL(/\/station\/8100013\/plan/);
  await page.goto("/station/8100013/plan?d=2027-03-09");
  // the departure plans are a big data chunk: slow on a loaded CI runner
  await expect(page.locator("h1")).toHaveText(/Linz/, { timeout: 15_000 });
  expect(await page.locator(".dep").count()).toBeGreaterThan(200);
  await expect(page.locator(".hour-head").first()).toBeVisible();
  // a train links to its run on that day, stations to their plans
  await expect(page.locator(".dep .train").first()).toHaveAttribute(
    "href",
    /\/train\/.*d=2027-03-09/,
  );
  await expect(page.locator(".dep .dest-name").first()).toHaveAttribute(
    "href",
    /\/station\/\d+(\/plan)?/,
  );
  // next day
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/d=2027-03-10/);
});

test("node clock: regular pattern, one hour, train link", async ({ page }) => {
  await page.goto("/station/8100013/clock?d=2027-03-09");
  await expect(page.locator("h1")).toHaveText(/Linz/, { timeout: 15_000 });
  await expect(page.locator("svg.node-clock .train").first()).toBeVisible();
  await expect(page.locator(".list")).toContainText("×");
  await page.getByRole("button", { name: "08:00", exact: true }).click();
  await expect(page).toHaveURL(/h=8/);
  await expect(page.locator(".list tbody a").first()).toHaveAttribute(
    "href",
    /\/train\/.*d=2027-03-09.*land=at/,
  );
});

test("document titles: view · selection · zugx", async ({ page }) => {
  await page.goto("/bf/400?from=7&d=2027-03-09");
  await expect(page).toHaveTitle(/^[^·]+ · 400 .+ · zugx$/);
  await page.keyboard.press("ArrowRight"); // query change keeps the title
  await expect(page).toHaveTitle(/^[^·]+ · 400 .+ · zugx$/);
  await page.goto("/vzg/101-01");
  await expect(page).toHaveTitle(/^[^·]+ · 101 01 .+ · zugx$/);
  await page.goto("/vzg/101-01/map");
  await expect(page).toHaveTitle(/ · 101 01 .+ · zugx$/);
  await page.goto("/vzg/netz?region=AT-7");
  await expect(page).toHaveTitle(/ · Tirol · .+ · zugx$/);
});

test("document titles: every page, its subviews and the way back", async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => localStorage.setItem("zugx:lang", "en"));
  for (const [path, title] of [
    ["/", "zugx"],
    ["/s?q=Linz", "Search · Linz · zugx"],
    ["/stations", "Stations · zugx"],
    ["/station/8100013", /^Departures · Linz.* · zugx$/],
    ["/station/8100013?arr", /^Arrivals · Linz.* · zugx$/],
    ["/station/8100013/clock?d=2027-03-09", /^Node clock · Linz.* · zugx$/],
    ["/station/8100013/tracks?d=2027-03-09", /^Track occupancy · Linz.* · zugx$/],
    ["/station/8100013/plan?d=2027-03-09", /^Departure poster · Linz.* · zugx$/],
    ["/j/8100013/8100002", /^Linz.* → Salzburg.* · zugx$/],
    ["/trip/x", /^.+ · zugx$/],
    ["/train/RJX-162?d=2027-03-09", /^.+ · 2027-03-09 · zugx$/],
    ["/trains?land=at", "Train index · Austria · zugx"],
    ["/trains/all/rjx?land=at", "Train index · Austria · RJX · zugx"],
    ["/trains?land=at&g=night", "Train index · Austria · Night · zugx"],
    ["/stats?by=op&d=2027-03-09&land=at", "Statistics · Operator · 2027-03-09 · zugx"],
    ["/radar", /^Live radar.* · zugx$/],
    ["/him?typ=ausfall,sev", /· Cancellation, Replacement service · zugx$/],
    ["/netz?region=AT-7&day=sunday&land=at", "Netzgrafik · Tirol · Sun/holiday · zugx"],
    ["/bf", "Graphic timetable · zugx"],
    [
      "/bf/400?d=2027-03-09&plan=reserve",
      /^Graphic timetable · 400 .+ · Running-time reserve · zugx$/,
    ],
    ["/bf/400?d=2027-03-09&train=RJX-162", /^Graphic timetable · 400 .+ · RJX 162 · zugx$/],
    ["/buchfahrplan/RJX-162", /· RJX 162 · zugx$/],
    ["/kursbuch?d=2027-03-09", "Timetable book · 2027-03-09 · zugx"],
    ["/planung", /^Planning.* · zugx$/],
    ["/vzg", "VzG chart · zugx"],
    ["/help", "Help · zugx"],
    ["/imprint", "Imprint · zugx"],
    ["/privacy", "Privacy · zugx"],
    ["/copyright", "Copyright & data sources · zugx"],
    ["/no/such/page", "404 · zugx"],
  ] as const)
    await test.step(path, async () => {
      await page.goto(path);
      await expect(page).toHaveTitle(title);
    });
  // inside the app: a page doesn't keep the title of the one before
  await page.goto("/help");
  await page.locator('a[href="/imprint"]').first().click();
  await expect(page).toHaveTitle("Imprint · zugx");
  await page.goBack();
  await expect(page).toHaveTitle("Help · zugx");
});

test("bildfahrplan planning: running-time reserve", async ({ page }) => {
  // a smaller sheet than the Westbahn: loads quickly also on slow CI runners
  await page.goto("/bf/101?from=6&h=4&d=2027-03-09&plan=reserve");
  const panel = page.locator(".bf-plan");
  await expect(panel.locator("tbody")).toContainText("Wels Hbf – Gunskirchen", { timeout: 15_000 });
  await expect(panel).toContainText(/ R \d+ %/);
  // other direction
  await panel.getByRole("button", { name: /Linz Hbf/ }).click();
  await expect(panel.locator("tbody")).toContainText("Gunskirchen – Wels Hbf");
  // model assumptions are adjustable and kept; "Defaults" resets them
  const brake = panel.getByLabel(/^(Bremsen|Braking|Frenatura)/);
  await brake.fill("1.2");
  await brake.press("Enter");
  await expect(brake).toHaveValue("1.2");
  await page.reload();
  await expect(panel.getByLabel(/^(Bremsen|Braking|Frenatura)/)).toHaveValue("1.2", {
    timeout: 15_000,
  });
  await panel
    .getByRole("button", { name: /^(Standardwerte|Defaults|Valori predefiniti)$/ })
    .click();
  await expect(panel.getByLabel(/^(Bremsen|Braking|Frenatura)/)).toHaveValue("0.6");
});

test("bildfahrplan planning: punctuality from collected live data", async ({ page }) => {
  // observations collected earlier in this browser: sheet → day → train → [from, to, gain]
  await page.addInitScript(() =>
    localStorage.setItem(
      "zugx:bf-punct",
      JSON.stringify({
        westbahn: {
          "2027-03-08": {
            "RJX 1": [
              [0, 2, 3],
              [2, 2, 1],
            ],
            "RJX 3": [[0, 2, 1]],
          },
          "2027-03-09": { "RJX 5": [[0, 2, 2]] },
        },
      }),
    ),
  );
  await page.goto("/bf/westbahn?from=6&h=4&d=2027-03-09&plan=puenktlichkeit");
  const panel = page.locator(".bf-plan");
  await expect(panel).toContainText(/3 (Fahrten|runs)/, { timeout: 15_000 });
  const first = panel.locator("tbody tr").first();
  await expect(first).toContainText("Wien Hbf → Wien Meidling");
  await expect(first).toContainText("+2′");
  await expect(first).toContainText("67 %");
});

test("bildfahrplan planning: capacity — blocking times per block section", async ({ page }) => {
  await page.goto("/bf/170?from=6&h=3&d=2027-03-09&plan=kapazitaet");
  const panel = page.locator(".bf-plan");
  await expect(panel).toContainText(/Engpass|Bottleneck|Collo/, { timeout: 15_000 });
  expect(await panel.locator("tbody tr").count()).toBeGreaterThan(10);
  // the Sperrzeitentreppe in the chart
  expect(await page.locator(".bf-blocks rect").count()).toBeGreaterThan(50);
  // assumptions kept in the browser
  const app = panel.getByLabel(/^(Vorsignalabstand|Distant signal distance|Distanza)/);
  await app.fill("700");
  await app.press("Enter");
  await page.reload();
  await expect(
    page.locator(".bf-plan").getByLabel(/^(Vorsignalabstand|Distant signal distance|Distanza)/),
  ).toHaveValue("700", { timeout: 15_000 });
});

test("bildfahrplan: table in a second window, view and hover in sync", async ({ page }) => {
  await page.goto("/bf/westbahn?from=7&h=2&d=2027-03-09");
  const [popup] = await Promise.all([
    page.waitForEvent("popup"),
    page
      .getByRole("button", { name: /Table in new window|Tabelle in neuem Fenster|Tabella/ })
      .click(),
  ]);
  await expect(page).toHaveURL(/part=chart/);
  await expect(page.locator(".bf-table")).toHaveCount(0);
  await expect(popup).toHaveURL(/part=table/);
  await expect(popup.locator("svg[role=img]")).toHaveCount(0);
  const row = popup.locator(".bf-table tbody tr").first();
  await row.waitFor();
  // hover in the table window → the train is emphasized in the chart window
  await row.hover();
  await expect(page.locator("path.pointer-events-none[stroke-width='3']")).toHaveCount(1);
  // time window changed in the chart window → the table window follows
  await page.keyboard.press("ArrowDown");
  await expect(popup).toHaveURL(/from=9/);
  await expect(popup).toHaveURL(/part=table/);
  // back to both parts
  await page
    .getByRole("button", {
      name: /Show chart and table|Bildfahrplan und Tabelle|Grafico e tabella/,
    })
    .click();
  await expect(page.locator(".bf-table")).toHaveCount(2);
});

test("bildfahrplan index keeps its sort order after visiting a corridor", async ({ page }) => {
  await page.goto("/bf");
  await page.getByRole("columnheader", { name: /^km/ }).click();
  await expect(page).toHaveURL(/sort=km/);
  // the name links to the sheet (the number links to ÖBB, and only for ÖBB's own sheets)
  const name = page.locator("tbody tr").first().locator("td").nth(1).getByRole("link");
  const first = (await name.innerText()).trim();
  await name.click();
  await expect(page).toHaveURL(/\/bf\/[^?]/);
  await page.goBack();
  await expect(page).toHaveURL(/sort=km/);
  await expect(name).toHaveText(first);
});

test("station board columns are sortable", async ({ page }) => {
  await page.goto("/station/8103000");
  await page.locator("table.dense tbody tr[data-row]").first().waitFor();
  await page.getByRole("columnheader", { name: /^(Pl\.|Bst\.|Bin\.)/ }).click();
  await expect(page).toHaveURL(/sort=platform/);
  await expect(page.getByRole("columnheader", { name: /^(Pl\.|Bst\.|Bin\.)/ })).toHaveAttribute(
    "aria-sort",
    "ascending",
  );
  await expect(
    page.getByRole("columnheader", { name: /^(Pl\.|Bst\.|Bin\.)/ }).getByRole("button"),
  ).toBeFocused();
  const platforms = await page
    .locator("table.dense tbody tr[data-row] td:last-child")
    .allInnerTexts();
  const shown = platforms.map((p) => p.trim()).filter(Boolean);
  const sorted = [...shown].sort(
    new Intl.Collator(undefined, { numeric: true, sensitivity: "base" }).compare,
  );
  expect(shown).toEqual(sorted);
  await page.getByRole("columnheader", { name: /^(Pl\.|Bst\.|Bin\.)/ }).click();
  await expect(page).toHaveURL(/desc=1/);
});

test("footer links the open source licenses (production build, also with the service worker active)", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("link", {
      name: /open source licenses|Open-Source-Lizenzen|licenze open source/,
    }),
  ).toHaveAttribute("href", "/licenses.txt");
  await page.evaluate(() => navigator.serviceWorker?.ready);
  await page.goto("/licenses.txt");
  await expect(page.locator("body")).toContainText("maplibre-gl");
});

test("command palette is a native modal dialog (Esc and backdrop close it)", async ({ page }) => {
  await page.goto("/");
  await page.locator("#from").waitFor(); // app mounted, shortcuts registered
  await page.locator("body").click();
  await page.keyboard.press("Control+k");
  const dlg = page.locator("dialog[open]");
  await expect(dlg).toBeVisible();
  await expect(dlg.locator("input")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dlg).toHaveCount(0);
  await page.keyboard.press("Control+k");
  await expect(page.locator("dialog[open]")).toBeVisible();
  await page.mouse.click(5, 5); // backdrop
  await expect(page.locator("dialog[open]")).toHaveCount(0);
});

test("accessibility basics: lang, skip link, named controls", async ({ page }) => {
  await page.goto("/station/8103000");
  await expect(page.locator("html")).toHaveAttribute("lang", /^[a-z]{2}$/);
  // the app must have rendered (under load, Tab could otherwise land before it exists)
  await expect(page.locator("h1").first()).toBeVisible();
  await page.locator("body").focus();
  await page.keyboard.press("Tab");
  await expect(page.locator(".skip-link")).toBeFocused();
  // every button and text input has an accessible name
  for (const el of await page
    .locator("button, input:not([type=checkbox]):not([type=hidden])")
    .all()) {
    if (!(await el.isVisible())) continue;
    const name = await el.evaluate(
      (e) =>
        (e as HTMLElement).ariaLabel ||
        e.textContent?.trim() ||
        (e as HTMLInputElement).labels?.[0]?.textContent?.trim() ||
        e.getAttribute("title"),
    );
    expect(name, await el.evaluate((e) => e.outerHTML.slice(0, 120))).toBeTruthy();
  }
});

test("connection permalink with #n scrolls the opened connection into view", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 500 });
  await page.goto("/j/8103000/8100173#2");
  const details = page.locator("article.card");
  await expect(details).toBeVisible();
  await expect(details).toBeInViewport();
});

test("running-days toggletip opens next to its button and stays anchored while scrolling", async ({
  page,
}) => {
  await page.goto("/trains?q=transalpin");
  const btn = page.locator(".toggletip-btn").first();
  await btn.click();
  const tip = page.locator(".toggletip:popover-open");
  await expect(tip).toBeVisible();
  const gap = async () => {
    const [b, t] = await Promise.all([btn.boundingBox(), tip.boundingBox()]);
    return Math.min(Math.abs(t!.y - (b!.y + b!.height)), Math.abs(b!.y - (t!.y + t!.height)));
  };
  expect(await gap()).toBeLessThan(12);
  await page.mouse.wheel(0, 120);
  await page.waitForTimeout(200);
  if (await tip.isVisible()) expect(await gap()).toBeLessThan(12);
});

test("footer links imprint and privacy policy (German version authoritative)", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /^(Imprint|Impressum|Note legali)$/ }).click();
  await expect(page).toHaveURL(/\/imprint$/);
  await expect(page.locator("h1")).toHaveText(/Imprint|Impressum/);
  await expect(page.getByText("Innsbruck")).toBeVisible();
  await page
    .getByRole("link", { name: /^(Privacy|Datenschutz)/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/privacy$/);
  await page.getByRole("link", { name: "German version" }).click();
  await expect(page.locator("h1")).toHaveText("Datenschutzerklärung");
  await page.goto("/impressum");
  await expect(page).toHaveURL(/\/imprint$/);
});

test("footer links the copyright page listing every data source", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("link", { name: /^(Copyright & data sources|Copyright & Datenquellen)/ })
    .click();
  await expect(page).toHaveURL(/\/copyright$/);
  const items = page.locator("article ol > li");
  await expect(items.filter({ hasText: "Mobilitätsverbünde Österreich" })).toHaveCount(1);
  await expect(items.filter({ hasText: "opentransportdata.swiss" })).toHaveCount(2);
  await expect(items.filter({ hasText: "ODbL" }).first()).toBeVisible();
  // the footer itself names no data source any more
  await expect(page.locator("footer")).not.toContainText("ÖBB HAFAS");
});

test("bildfahrplan hover tooltip shows train, departure station and destination", async ({
  page,
}) => {
  await page.goto("/bf/westbahn?from=7&h=2&d=2027-03-09");
  const train = page.locator("svg[role=img] g.cursor-pointer").first();
  await train.waitFor({ state: "attached" });
  // the first run may lie partly outside the clipped plot: synthetic mouse hover
  await train.dispatchEvent("pointerenter", { pointerType: "mouse", clientX: 300, clientY: 300 });
  const tip = page.getByRole("tooltip");
  await expect(tip.locator("strong")).toHaveText(/^\S+ \d+$/);
  await expect(tip).toContainText(" → ");
  // hovered train emphasised (drawn again on top), the others faded
  await train.dispatchEvent("mouseenter");
  await expect(page.locator("svg[role=img] path[stroke-width='3']").first()).toBeAttached();
  await expect(train.locator("path").nth(1)).toHaveAttribute("opacity", "1");
  await expect(
    page.locator("svg[role=img] g.cursor-pointer").nth(1).locator("path").nth(1),
  ).toHaveAttribute("opacity", "0.35");
});

test("netzgrafik opens the Netzgrafik-Editor with the network in the URL fragment", async ({
  page,
  context,
}) => {
  await context.route("https://openrailassociation.github.io/**", (r) =>
    r.fulfill({ contentType: "text/html", body: "<title>NGE</title>" }),
  );
  await page.goto("/netz");
  const [popup] = await Promise.all([
    page.waitForEvent("popup"),
    page.getByRole("link", { name: /Netzgrafik-Editor/ }).click(),
  ]);
  await popup.waitForURL(/#netzgrafik=/);
  const data = new URL(popup.url()).hash.replace("#netzgrafik=", "");
  expect(data).toMatch(/^[\w-]{1000,}$/);
});

test("station board: Later appends the next departures and keeps the shown ones", async ({
  page,
}) => {
  // the 2nd StationBoard request answers with the same trains one day later (new entries)
  const fixture = JSON.parse(
    readFileSync(
      new URL("../../packages/hafas/fixtures/station-board.json", import.meta.url),
      "utf8",
    ),
  ).response;
  let boards = 0;
  await page.route("**/api/mgate", async (route) => {
    const req = route.request().postDataJSON().svcReqL[0];
    if (req.meth !== "StationBoard" || req.req.type === "ARR") return route.fallback();
    const res = structuredClone(fixture);
    if (boards++ > 0) for (const j of res.svcResL[0].res.jnyL) j.date = String(Number(j.date) + 1);
    await route.fulfill({ json: res });
  });
  await page.goto("/station/8103000");
  const rows = page.locator("table.dense tbody tr[data-row]");
  await rows.first().waitFor();
  const n = await rows.count();
  const first = (await rows.first().textContent()) ?? "";
  await page.getByRole("button", { name: /^▼ (Later|Später|Dopo)/ }).click();
  await expect(rows).toHaveCount(2 * n);
  await expect(rows.first()).toHaveText(first);
  await expect(page).not.toHaveURL(/[?&]t=/);
});

test("bildfahrplan: station name opens its departure board; VzG railway lines", async ({
  page,
}) => {
  await page.goto("/bf/500?from=14&h=2&d=2027-03-09");
  await page.locator("svg[role=img] path").first().waitFor();
  // sheet lines: the VzG lines through its stations (build time), linked to the VzG chart
  await expect(page.getByRole("link", { name: /^105 01/ })).toHaveAttribute("href", "/vzg/105-01");
  await page
    .locator("a.bf-station")
    .filter({ hasText: /^\s*Semmering\s*$/ })
    .click();
  // the station name opens its departure board (which links to Wikidata)
  await expect(page).toHaveURL(/\/station\/8100028/);
  await expect(page.getByRole("link", { name: /Wikidata/ })).toHaveAttribute(
    "href",
    "https://dinodata.toolforge.org/#P954=8100028",
  );
});

test("VzG index filters by line number and station, opens a line", async ({ page }) => {
  await page.goto("/vzg");
  // tooltip (popover, not a title attribute) on hover, also exposed as accessible description
  const full = "Verzeichnis der örtlich zulässigen Geschwindigkeiten und Besonderheiten";
  await expect(page.locator("h1 abbr")).toHaveAttribute("aria-description", full);
  if (!test.info().project.name.includes("mobile")) {
    await page.locator("h1 abbr").hover();
    await expect(page.getByRole("tooltip")).toHaveText(full);
  }
  await page.getByRole("searchbox").fill("10101");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.getByRole("searchbox").fill("Maria Anzbach");
  await expect(page.locator("tbody tr").first()).toContainText("101 01");
  await page.getByRole("searchbox").press("Enter");
  await expect(page).toHaveURL(/\/vzg\/101-01/);
  const svg = page.locator("svg.vzg");
  await expect(svg.locator("text", { hasText: "Maria Anzbach" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Wikidata" })).toHaveAttribute(
    "href",
    /^https:\/\/dinodata\.toolforge\.org\/#Q\d+$/,
  );
  // Regelgleis 2 (direction of decreasing km): speed changes of the ÖBB VzG page
  await page.getByRole("button", { name: "2", exact: true }).click();
  await expect(page).toHaveURL(/t=2/);
  for (const km of ["30.558", "32.863", "34.629"])
    await expect(svg.locator("text", { hasText: km })).toHaveCount(1);
});

test("bildfahrplan live overlay: only for today, follows the global Live switch", async ({
  page,
}) => {
  // "today" must lie in the sheet's timetable period (else the page shows the reference day,
  // where Live is off): a fixed day of the committed data, independent of the real date
  await page.clock.setFixedTime(new Date("2027-11-09T10:00:00+01:00"));
  await page.goto("/bf/westbahn?from=7&h=2&d=2027-03-09");
  const live = page.locator("main").getByRole("button", { name: /Live|Echtzeit|Tempo reale/ });
  await expect(live).toBeDisabled();
  // today: on by default (the global Live switch); the button switches it off and on again
  await page.goto("/bf/westbahn?from=7&h=2");
  await expect(live).toHaveAttribute("aria-pressed", "true");
  await live.click();
  await expect(live).toHaveAttribute("aria-pressed", "false");
  await expect(page).not.toHaveURL(/live=1/);
  await live.click();
  await expect(page).toHaveURL(/live=1/);
  await expect(live).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("status").first()).toBeVisible();
});

test("VzG also lists railways without an ÖBB line number", async ({ page }) => {
  await page.goto("/vzg?q=fulpmes");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr").first()).toContainText("1000 mm");
  await page.getByRole("searchbox").press("Enter");
  await expect(page).toHaveURL(/\/vzg\/stubaitalbahn/);
  await expect(page.locator("svg.vzg text", { hasText: "Fulpmes" }).first()).toBeVisible();
});

test("bildfahrplan keeps date and time window when switching sheets via the index", async ({
  page,
}) => {
  await page.goto("/bf/westbahn?from=7&h=2&d=2027-03-09");
  await expect(page).toHaveURL(/\/bf\/[^?]+\?.*d=2027-03-09/);
  await page.locator("svg[role=img] path").first().waitFor(); // mounted (and remembered)
  await page.goto("/bf");
  await page.locator("tbody tr td:nth-child(2) a").nth(3).click();
  await expect(page).toHaveURL(/\/bf\/[^?]+\?/);
  await expect(page).toHaveURL(/d=2027-03-09/);
  await expect(page).toHaveURL(/from=7/);
  await expect(page).toHaveURL(/h=2/);
});

test("bildfahrplan: arrow keys zap through days and hours", async ({ page }) => {
  await page.goto("/bf/westbahn?from=7&h=2&d=2027-03-09");
  await page.locator("svg[role=img] path").first().waitFor();
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/d=2027-03-10/);
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect(page).toHaveURL(/d=2027-03-08/);
  await page.keyboard.press("ArrowDown");
  await expect(page).toHaveURL(/from=9/);
  await page.keyboard.press("Shift+ArrowDown");
  await expect(page).toHaveURL(/from=11/);
  await page.keyboard.press("ArrowUp");
  await expect(page).toHaveURL(/from=9/);
  await page.keyboard.press("h");
  await expect(page).toHaveURL(/from=8/);
  // Maßstab: + stretches the time axis (2×), the button back to 1×
  const svg = page.locator("svg[role=img]");
  const h1 = (await svg.boundingBox())!.height;
  await page.keyboard.press("+");
  await expect(page).toHaveURL(/y=2/);
  await expect.poll(async () => (await svg.boundingBox())!.height).toBeGreaterThan(h1 * 1.7);
  await page.getByRole("button", { name: "1×" }).click();
  await expect(page).not.toHaveURL(/y=/);
  // start time typed into the time input
  await page.getByLabel(/^(Start time|Startzeit|Ora di inizio)$/).fill("14:30");
  await expect(page).toHaveURL(/from=14.5/);
});

test("journeys: placeholder rows while loading later connections, new rows appended", async ({
  page,
}) => {
  await page.goto("/j/8103000/8100002");
  await expect(page.getByRole("button", { name: /Later|Später|Più tardi/ })).toBeEnabled();
  // slow down the next API answer to see the loading state
  await page.route("**/api/mgate", async (route) => {
    await new Promise((r) => setTimeout(r, 800));
    await route.fallback();
  });
  await page.getByRole("button", { name: /Later|Später|Più tardi/ }).click();
  await expect(page.locator(".skeleton").first()).toBeVisible();
  await expect(page.locator(".card[aria-busy=true]")).toBeVisible();
  await expect(page.locator(".skeleton")).toHaveCount(0);
});

test("shortcuts ignore Ctrl/⌘ combinations of the same letter (Ctrl+R reloads, no radar)", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("h1").waitFor();
  await page.locator("body").click({ position: { x: 5, y: 5 } }); // focus outside the search field
  await page.keyboard.press("Control+r");
  await page.keyboard.press("Meta+t");
  await page.waitForTimeout(300);
  await expect(page).toHaveURL(/\/$/);
  // the start page may focus its search field once loaded: keys typed there are no shortcuts
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("r");
  await expect(page).toHaveURL(/\/radar$/);
});

test("VzG chart exports a standalone SVG with caption and data sources", async ({ page }) => {
  await page.goto("/vzg/101-01?t=2");
  await page.locator("svg.vzg").waitFor();
  const [dl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /SVG/ }).first().click(), // the view's own (the elevation diagram has one, too)
  ]);
  expect(dl.suggestedFilename()).toMatch(/^zugx_VzG_101_01_Westbahn_.+_2\.svg$/);
  const svg = await new Promise<string>((resolve) => {
    void dl.createReadStream().then((s) => {
      let t = "";
      s.on("data", (c: Buffer) => (t += c.toString()));
      s.on("end", () => resolve(t));
    });
  });
  expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
  expect(svg).toMatch(/<title>.*101 01 Westbahn/);
  expect(svg).toContain("OpenStreetMap");
  expect(svg).toContain("zugx");
  expect(svg).not.toContain("class=");
  expect(svg).not.toContain("var(--");
  expect(svg).toContain("font-family:Liberation Sans, Arial");
});

test("VzG line profile: key figures of the line", async ({ page }) => {
  // a line with trains on the reference day (MVO: the Kamptalbahn trips have no shapes)
  await page.goto("/vzg/462-01");
  const prof = page
    .locator("section section")
    .filter({ has: page.getByRole("heading", { name: /Line profile|Streckenprofil|Profilo/ }) });
  await expect(prof).toContainText(/Length|Länge|Lunghezza/);
  await expect(prof).toContainText(/80 km\/h/);
  await expect(prof).toContainText(/(trains per day|Züge pro Tag|treni al giorno)/);
});

test("VzG chart: section from/to station cuts chart and elevation profile", async ({ page }) => {
  await page.goto("/vzg/222-01");
  await page.locator("svg.vzg").waitFor();
  const from = page.getByLabel(/^(From|Von|Da)/);
  const to = page.getByLabel(/^(To|Nach|A)\b/);
  await from.selectOption({ label: "Bad Hofgastein" });
  await to.selectOption({ label: "Kolbnitz" });
  await expect(page).toHaveURL(/a=Bad\+Hofgastein&b=Kolbnitz/);
  await expect(page.locator("svg.vzg")).toContainText("19.262");
  await expect(page.locator("svg.vzg")).not.toContainText("Schwarzach");
  // swap: other direction, same section
  await page
    .getByRole("button", { name: /swap|tausch/i })
    .first()
    .click();
  await expect(page).toHaveURL(/rev=1/);
  await expect(from).toHaveValue("Kolbnitz");
  await page.getByRole("button", { name: /Whole route|Ganze/ }).click();
  await expect(page).toHaveURL(/\/vzg\/222-01\?land=at$/);
});

test("VzG chart links connecting lines at junction stations", async ({ page }) => {
  await page.goto("/vzg/101-03");
  await page.locator("svg.vzg").waitFor();
  const list = page.locator("section section", {
    has: page.getByRole("heading", { name: /Connecting|Anschluss|coincidenza/ }),
  });
  await expect(list).toContainText("Schwarzach");
  await list.getByRole("link", { name: /^222 01/ }).click();
  await expect(page).toHaveURL(/\/vzg\/222-01\?km=/);
  await expect(page.locator("svg.vzg")).toBeVisible();
});

test("help page explains the views and data sources", async ({ page }) => {
  if (test.info().project.name.includes("mobile")) {
    await page.goto("/hilfe"); // nav behind the menu button on phones; German alias redirects
  } else {
    await page.goto("/");
    // the inline nav collapses behind "Menu" when the header row is too narrow (fonts differ)
    const menu = page.getByRole("button", { name: /^(Menu|Menü|Meni)$/ });
    if (await menu.isVisible()) await menu.click();
    await page
      .getByRole("navigation")
      .getByRole("link", { name: /^(Help|Hilfe|Aiuto|Pomoč)$/ })
      .click();
  }
  await expect(page).toHaveURL(/\/help$/);
  await expect(page.locator("h1")).toHaveText(/Help|Hilfe/);
  await expect(page.locator("#bildfahrplan")).toBeVisible();
  await expect(page.getByText(/OpenStreetMap/).first()).toBeVisible();
});

test("VzG line map: drawn from the line's geometry, exportable as SVG", async ({ page }) => {
  await page.goto("/vzg/101-03");
  await page.getByRole("link", { name: /^(Map|Karte|Mappa)$/ }).click();
  await expect(page).toHaveURL(/\/vzg\/101-03\/map\?land=at$/);
  const svg = page.locator(".map-card svg");
  await expect(svg.locator("text", { hasText: "Salzburg-Tiroler-Bahn" }).first()).toBeVisible();
  await expect(svg.locator("text", { hasText: "Wörgl" }).first()).toBeVisible();
  await expect(svg.locator("text", { hasText: "OpenStreetMap" })).toBeVisible();
  const [dl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /SVG/ }).first().click(), // the view's own (the elevation diagram has one, too)
  ]);
  expect(dl.suggestedFilename()).toMatch(/^zugx_.*101_03.*\.svg$/);
  const file = await new Promise<string>((resolve) => {
    void dl.createReadStream().then((st) => {
      let t = "";
      st.on("data", (c: Buffer) => (t += c.toString()));
      st.on("end", () => resolve(t));
    });
  });
  expect(file).not.toContain("href=");
  // colour by permitted speed (OpenRailwayMap's Turbo scale + legend, 300 km/h = #e6500e)
  await page.getByRole("button", { name: /By speed|Nach Geschwindigkeit|Per velocità/ }).click();
  await expect(page).toHaveURL(/farbe=v/);
  await expect(svg.locator("text", { hasText: /^300$/ })).toBeVisible();
  await expect(svg.locator("rect[fill='#e6500e']")).toBeAttached();
  // the line itself in several speed colours
  const strokes = await svg
    .locator("path[stroke]")
    .evaluateAll((ps) => new Set(ps.map((p) => p.getAttribute("stroke"))).size);
  expect(strokes).toBeGreaterThan(3);
  // links: connecting line → its map, station → departure board
  await svg.locator("a", { hasText: "222 01" }).first().click();
  await expect(page).toHaveURL(/\/vzg\/222-01\/map\?land=at$/);
  await page.locator(".map-card svg a", { hasText: "Schwarzach" }).first().click();
  await expect(page).toHaveURL(/\/station\/\d+/);
});

/** download a view's SVG and compare it with e2e/tests/snapshots/<file> (UPDATE_SNAPSHOTS=1 writes) */
async function svgSnapshot(page: import("@playwright/test").Page, url: string, file: string) {
  await page.goto(url);
  await page.locator(".map-card svg, svg.vzg, svg.vzg-band").first().waitFor();
  await page.waitForTimeout(300); // station links (station index) are resolved asynchronously
  const [dl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /SVG/ }).first().click(), // the view's own (the elevation diagram has one, too)
  ]);
  const svg = await new Promise<string>((resolve) => {
    void dl.createReadStream().then((st) => {
      let t = "";
      st.on("data", (c: Buffer) => (t += c.toString()));
      st.on("end", () => resolve(t));
    });
  });
  // the link back depends on the test server's address
  const normalized = svg.replace(/https?:\/\/[^/\s<]+\/vzg\//g, "https://zugx.legner.me/vzg/");
  const path = new URL(`snapshots/${file}`, import.meta.url);
  if (process.env.UPDATE_SNAPSHOTS) {
    mkdirSync(new URL("snapshots/", import.meta.url), { recursive: true });
    writeFileSync(path, normalized);
  }
  expect(normalized).toBe(readFileSync(path, "utf8"));
}

test.describe("SVG snapshots of the Kamptalbahn (174 01)", () => {
  test.skip(({ isMobile }) => isMobile, "same SVG in every project");
  test("VzG chart", ({ page }) => svgSnapshot(page, "/vzg/174-01", "174-01-vzg.svg"));
  test("Streckenband", ({ page }) =>
    svgSnapshot(page, "/vzg/174-01?ansicht=band", "174-01-streckenband.svg"));
  test("line map", ({ page }) => svgSnapshot(page, "/vzg/174-01/map", "174-01-map.svg"));
});

test("network map: all lines, colour by attribute, line links", async ({ page }) => {
  await page.goto("/vzg");
  await page
    .getByRole("link", {
      name: /Infrastructure network map|Infrastrukturnetzkarte|infrastruttura di rete/,
    })
    .click();
  await expect(page).toHaveURL(/\/vzg\/netz\?land=at$/);
  const svg = page.locator(".map-card svg");
  await expect(svg.locator("a.net-line").first()).toBeAttached();
  expect(await svg.locator("a.net-line").count()).toBeGreaterThan(150);
  await page.getByRole("button", { name: /^(Operator|Betreiber|Gestore)$/ }).click();
  await expect(page).toHaveURL(/attr=operator/);
  await expect(svg.locator("text", { hasText: "ÖBB-Infrastruktur AG" })).toBeVisible();
  // traffic density: trains per day from the GTFS, colour/width classes
  await page.getByRole("button", { name: /^(Trains\/day|Züge\/Tag|Treni\/giorno)$/ }).click();
  await expect(page).toHaveURL(/attr=density/);
  await expect(svg.locator("text", { hasText: "> 200" })).toBeVisible();
  await expect(svg.locator("path[stroke='#bd0026']").first()).toBeAttached();
  // region switch: zoom into a federal state
  await page.getByRole("combobox", { name: /^(Region|Regione)$/ }).selectOption("AT-7");
  await expect(page).toHaveURL(/region=AT-7/);
  await expect(page).toHaveURL(/attr=density/);
  await expect(svg.locator("text", { hasText: "Tirol" }).first()).toBeVisible();
});

test("station index: A–Z with abbreviations, filter by abbreviation, opens the departure plan", async ({
  page,
}) => {
  await page.goto("/stations");
  await expect(page.locator(".row").first()).toBeVisible();
  expect(await page.locator(".row").count()).toBeGreaterThan(500);
  await page.locator('input[type="search"]').fill("Vb");
  await expect(page.locator(".row").first()).toContainText("Villach Hbf");
  await expect(page.locator(".row .abbr").first()).toHaveText("Vb");
  // Live on (default): the live board; Live off: the departure plan from the timetable
  await expect(page.locator(".row a.name").first()).toHaveAttribute("href", /^\/station\/\d+$/);
  await page.locator("header").getByRole("button", { name: "Live" }).click();
  await page.locator(".row a.name").first().click();
  await expect(page).toHaveURL(/\/station\/\d+\/plan/);
});

test("a plan is named, downloaded and uploaded again", async ({ page }) => {
  await page.goto("/planung");
  const header = page.locator("section > div").first();
  const name = header.locator("input[type=text]");
  const stored = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem("zugx:planung") ?? "{}"));
  await name.fill("Takt 2030");
  await expect(page).toHaveTitle(/Takt 2030/);
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    header.locator("button").first().click(),
  ]);
  expect(file.suggestedFilename()).toBe("zugx-planung-Takt-2030.json");
  const plan = JSON.parse(readFileSync(await file.path(), "utf8"));
  expect(plan.name).toBe("Takt 2030");

  // a route plan keeps its own speed sections
  const route = {
    ...plan,
    name: "Westbahn",
    mode: "route",
    route: [
      { id: "8100173", name: "Innsbruck Hbf" },
      { id: "8103000", name: "Wien Hbf" },
    ],
    overrides: [[1, 2, 60]],
  };
  const upload = (content: string) =>
    header.locator("input[type=file]").setInputFiles({
      name: "plan.json",
      mimeType: "application/json",
      buffer: Buffer.from(content),
    });
  await upload(JSON.stringify(route));
  await expect(name).toHaveValue("Westbahn");
  await expect(page.locator("strong", { hasText: /^\d+\.\d km$/ })).toBeVisible();
  expect((await stored()).overrides).toEqual([[1, 2, 60]]);

  // another file: a message, the plan stays
  const dialog = page.waitForEvent("dialog").then((d) => d.accept());
  await upload("{}");
  await dialog;
  await expect(name).toHaveValue("Westbahn");
});

test("statistics: only one federal state", async ({ page }) => {
  await page.goto("/stats?d=2027-03-09&land=at");
  const km = async () =>
    Number((await page.locator("tfoot th").nth(2).innerText()).replace(/\D/g, ""));
  await expect.poll(km, { timeout: 15_000 }).toBeGreaterThan(100_000);
  const all = await km();
  await page.locator("select", { hasText: "Tirol" }).selectOption("AT-7");
  await expect(page).toHaveURL(/region=AT-7/);
  // never zeros while the state's file is loading
  await expect.poll(km, { timeout: 15_000 }).not.toBe(all);
  expect(await km()).toBeLessThan(all / 5);
  expect(await km()).toBeGreaterThan(all / 50);
});
