<script setup lang="ts">
// Copyright and data sources: every source zugx uses (built into the app or loaded live) with its
// licence. Keep in sync with README.md → "Data & licences" and packages/gtfs/countries.toml.
import { useI18n } from "../i18n/index.ts";
import { usePageTitle } from "../lib/title.ts";
import { COUNTRIES } from "../lib/country.ts";
const { t, locale } = useI18n();
usePageTitle(() => [t("common.copyright")]);

const ODBL = "https://opendatacommons.org/licenses/odbl/1-0/";
/** Geofabrik extract page of each country (OSM data for lines, platforms, abbreviations) */
const GEOFABRIK: Record<string, string> = {
  at: "austria",
  de: "germany",
  ch: "switzerland",
  si: "slovenia",
  es: "spain",
  ro: "romania",
  it: "italy",
  hr: "croatia",
  fi: "finland",
  no: "norway",
  se: "sweden",
  dk: "denmark",
  ee: "estonia",
  lv: "latvia",
  lt: "lithuania",
  hu: "hungary",
  lu: "luxembourg",
  fr: "france",
};
/** countries with timetable data (a VzG-only country has no licence to name) */
const LICENSED = COUNTRIES.flatMap((c) => (c.licence ? [{ ...c, licence: c.licence }] : []));
/** HŽPP's terms: the "not an official service" notice, in Croatian as they publish it */
const HR_NOTICE =
  "Ova web-stranica odnosno aplikacija nije službena usluga društva HŽ Putnički prijevoz d.o.o. Za upite, primjedbe i reklamacije povezane s njezinim sadržajem ili radom obratite se administratoru stranice odnosno pružatelju aplikacije. Za službene informacije o putovanju i prigovore vezane uz uslugu prijevoza obratite se HŽ Putničkom prijevozu.";
</script>

<template>
  <article class="legal max-w-3xl">
    <h1>{{ t("copyright.title") }}</h1>
    <p>{{ t("copyright.intro") }}</p>
    <ol>
      <li v-for="c in LICENSED" :key="c.id">
        {{ t("copyright.timetable", { country: c.name[locale] }) }}:
        <a :href="c.licence.page">{{ c.licence.source }}</a>,
        <a :href="c.licence.url" rel="license">{{ c.licence.name }}</a>
        <template v-if="c.licence.name.includes('BY-SA')">
          ({{ t("copyright.shareAlike") }})</template
        >
        <template v-if="c.id === 'hr'">
          (<a href="https://www.hzpp.hr/GTFS_files.zip">GTFS vozni red</a>;
          {{ t("copyright.hrData", { date: "2026-12-08" }) }})
        </template>
      </li>
      <li>
        {{ t("copyright.chFields") }}:
        <a href="https://data.opentransportdata.swiss/dataset/timetable-field-number-v2"
          >opentransportdata.swiss</a
        >, <a href="https://opentransportdata.swiss/en/terms-of-use/" rel="license">terms of use</a>
      </li>
      <li>{{ t("copyright.roCorridors") }}</li>
      <li>
        {{ t("copyright.itLines") }}:
        <a href="https://www.trenitalia.com">Trenitalia, In Treno – Orario Tutt'Italia</a>
      </li>
      <li>
        {{ t("copyright.frLines") }}:
        <a href="https://data.sncf.com/explore/dataset/liste-des-gares/">SNCF Réseau</a>,
        <a :href="ODBL" rel="license">ODbL 1.0</a>
      </li>
      <li>
        {{ t("copyright.realtime") }}: <a href="https://fahrplan.oebb.at/">ÖBB HAFAS</a> ({{
          t("copyright.unofficial")
        }})
      </li>
      <li>
        {{ t("copyright.punctuality") }}: {{ t("common.dataSource") }}:
        <a href="http://infrastruktur.oebb.at/de/">ÖBB-Infrastruktur AG</a>,
        <a href="https://creativecommons.org/licenses/by/3.0/at/" rel="license">CC BY 3.0 AT</a>
      </li>
      <li>
        {{ t("copyright.stationInfra") }}: {{ t("common.dataSource") }}:
        <a href="http://infrastruktur.oebb.at/de/">ÖBB-Infrastruktur AG</a>,
        <a href="https://creativecommons.org/licenses/by/3.0/at/" rel="license">CC BY 3.0 AT</a>
      </li>
      <li>
        {{ t("copyright.osm") }}:
        <a href="https://www.openstreetmap.org/copyright">{{ t("copyright.osmBy") }}</a>
        (<template v-for="(g, id, k) in GEOFABRIK" :key="id"
          >{{ k ? ", " : ""
          }}<a :href="`https://download.geofabrik.de/europe/${g}.html`">{{ id }}</a></template
        >), <a :href="ODBL" rel="license">ODbL 1.0</a>
      </li>
      <li>
        {{ t("copyright.wikidata") }}: <a href="https://www.wikidata.org/">Wikidata</a>,
        <a href="https://creativecommons.org/publicdomain/zero/1.0/" rel="license">CC0 1.0</a>
      </li>
      <li>
        {{ t("copyright.coast") }}:
        <a href="https://www.naturalearthdata.com/">Natural Earth</a> (<a
          href="https://www.naturalearthdata.com/about/terms-of-use/"
          rel="license"
          >{{ t("copyright.publicDomain") }}</a
        >)
      </li>
      <li>
        {{ t("copyright.terrain") }}: <a href="https://mapterhorn.com/attribution">Mapterhorn</a> —
        Austria:
        <a
          href="https://www.bev.gv.at/Services/Produkte/Digitales-Gelaendehoehenmodell/ALS-Hoehenraster.html"
          >BEV ALS-DGM</a
        >,
        <a href="https://www.data.gv.at/datasets/b5de6975-417b-4320-afdb-eb2a9e2a1dbf"
          >geoland.at DEM</a
        >, Land Burgenland, Land Kärnten, Land Oberösterreich, Land Salzburg (<a
          href="https://creativecommons.org/licenses/by/4.0/"
          rel="license"
          >CC BY 4.0</a
        >); elsewhere Copernicus GLO-30 (© DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH
        2014–2018, provided under COPERNICUS by the European Union and ESA)
      </li>
      <li>
        {{ t("copyright.basemap") }}: <a href="https://openfreemap.org/">OpenFreeMap</a>,
        <a href="https://openmaptiles.org/">© OpenMapTiles</a>,
        <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>
        (<a :href="ODBL" rel="license">ODbL 1.0</a>)
      </li>
      <li>
        {{ t("copyright.stationMap") }}:
        <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>
        (<a :href="ODBL" rel="license">ODbL 1.0</a>),
        <a href="https://operations.osmfoundation.org/policies/tiles/">tile usage policy</a>
      </li>
      <li>
        {{ t("copyright.railOverlay") }}:
        <a href="https://www.openrailwaymap.org/">OpenRailwayMap</a>
        (<a href="https://creativecommons.org/licenses/by-sa/2.0/" rel="license">CC BY-SA 2.0</a>),
        <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>
        (<a :href="ODBL" rel="license">ODbL 1.0</a>)
      </li>
      <li>
        {{ t("copyright.code") }}: <a href="https://github.com/simon04/zugx">zugx</a>, © Simon
        Legner,
        <a href="https://github.com/simon04/zugx/blob/master/LICENSE" rel="license">AGPL-3.0</a>
        (<a href="/licenses.txt" target="_blank">{{ t("common.ossLicenses") }}</a>)
      </li>
    </ol>
    <p>
      {{ t("copyright.hrNotice") }}<br />
      <span lang="hr">{{ HR_NOTICE }}</span>
    </p>
    <p class="muted">{{ t("copyright.noWarranty") }}</p>
  </article>
</template>
