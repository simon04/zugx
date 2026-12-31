// The departure plan of the station in the address (/station/<id>/…?d=): its file, the chosen day
// (?d=, ←/→, today) and the station names. Shared by the departure poster, the track occupancy and
// the node clock. Data: packages/trains/data/departures (departures:build), one file per station.
import { computed, shallowRef, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "../i18n/index.ts";
import { countryOfPath, countryOfStation } from "./country.ts";
import { departurePlans } from "./departure-files.ts";
import { addDays, daysBetween, viennaDate } from "./format.ts";
import { useKeys } from "./keys.ts";
import { loadStations, stationById } from "./stations.ts";

/**
 * [minutes after midnight of the service day, category, number, destination id, following stop
 * ids, days index, platform, minutes standing before the departure (none: the train starts here)]
 */
export type DepRow = [number, string, string, string, string[], number, string, number?];
/** a train ending here: [minutes, category, number, origin id, days index, platform] */
export type ArrRow = [number, string, string, string, number, string];
export interface Departures {
  id: string;
  name: string;
  begin: string;
  end: string;
  source: string;
  days: string[];
  deps: DepRow[];
  arrs?: ArrRow[];
  names: Record<string, string>;
}

export function useDeparturePlan() {
  const { locale } = useI18n();
  const route = useRoute();
  const router = useRouter();
  const id = computed(() => String(route.params.id));
  const data = shallowRef<Departures>();
  const missing = shallowRef(false);
  /** the country whose data the plan comes from (its trains' lines) */
  const dataCountry = shallowRef<string>();
  watch(
    id,
    async (sid) => {
      // a station abroad can have a plan in several countries' data (București Nord also in
      // Austria's, for ÖBB's trains there): its own country's first, which has all its trains
      const own = countryOfStation(sid);
      const all = await departurePlans<Departures>(sid);
      if (sid !== id.value) return;
      const file = all.find(([p]) => own && countryOfPath(p) === own) ?? all[0];
      dataCountry.value = file && countryOfPath(file[0]);
      missing.value = !file;
      data.value = file ? (await file[1]()).default : undefined;
    },
    { immediate: true },
  );

  // ---- date (like the Bildfahrplan: ?d=, ←/→, today) ----
  const today = viennaDate();
  const date = computed(() => {
    const q = typeof route.query.d === "string" ? route.query.d : "";
    if (/^\d{4}-\d\d-\d\d$/.test(q)) return q;
    const d = data.value;
    return d && (today < d.begin || today > d.end) ? d.begin : today;
  });
  const setDate = (d: string | undefined) =>
    void router.replace({ query: { ...route.query, d: d === today ? undefined : d } });
  useKeys({
    ArrowLeft: () => setDate(addDays(date.value, -1)),
    ArrowRight: () => setDate(addDays(date.value, 1)),
  });
  const weekday = computed(() =>
    Temporal.PlainDate.from(date.value).toLocaleString(locale.value, { weekday: "short" }),
  );
  /** the day in links to the station's other pages, if one is chosen */
  const dayQuery = computed(() => (route.query.d ? { d: route.query.d } : {}));

  const bits = computed(() =>
    (data.value?.days ?? []).map((b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))),
  );
  /** whether a row with this days index runs on the chosen day */
  const runs = computed(() => {
    const i = data.value ? daysBetween(data.value.begin, date.value) : -1;
    const b = bits.value;
    return (di: number) => i >= 0 && ((b[di]?.[i >> 3] ?? 0) >> (7 - (i & 7))) % 2 === 1;
  });

  // names as in the search (station index), else the timetable's, without "Bahnhof"/"Bahnhst"
  const stationsReady = shallowRef(false);
  void loadStations().then(() => (stationsReady.value = true));
  const name = (sid: string) => {
    const n =
      (stationsReady.value ? stationById(sid)?.name : undefined) ??
      data.value?.names[sid] ??
      (sid === data.value?.id ? data.value.name : sid);
    return n.replace(/\s+(Bahnhof|Bahnhst|Bhf)$/, "");
  };

  return {
    ...{ id, data, missing, dataCountry, stationsReady, name },
    ...{ today, date, setDate, weekday, dayQuery, runs },
  };
}
