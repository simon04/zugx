// What ÖBB-Infrastruktur publishes about the Austrian stations (packages/stations/data,
// src/infra.ts): facilities for the station page, minimum change times for the journeys.
import type {
  ChangeTimes,
  ChangeTimesFile,
  FacilitiesFile,
  StationFacilities,
} from "@zugx/stations";
import type { Leg } from "@zugx/hafas";
import { shallowRef } from "vue";

/** minimum change time where the station's isn't known (abroad, other networks), minutes */
export const DEFAULT_CHANGE = 5;

export async function facilitiesOf(id: string): Promise<StationFacilities | undefined> {
  const f = await import("../../../../packages/stations/data/facilities.toml");
  return (f.default as unknown as FacilitiesFile).stations[id];
}

let times: Promise<ChangeTimesFile["stations"]> | undefined;
/** change times by HAFAS station id */
export function loadChangeTimes(): Promise<ChangeTimesFile["stations"]> {
  times ??= import("../../../../packages/stations/data/change-times.toml").then(
    (f) => (f.default as unknown as ChangeTimesFile).stations,
  );
  return times;
}

/** "8A-C" → "8": the data knows tracks, not their sections */
const track = (platform?: string) => /^\d+/.exec(platform ?? "")?.[0];

/**
 * minimum change time between two platforms of a station in minutes; the station's usual one if a
 * platform isn't known. Staying on the same track takes the station's shortest change (the data
 * has only pairs of different tracks).
 */
export function changeTime(t: ChangeTimes, from?: string, to?: string): number {
  const [usual, ...pairs] = t;
  const at = new Map(
    (pairs as string[]).map((p) => {
      const i = p.indexOf(":");
      return [p.slice(0, i), Number(p.slice(i + 1))];
    }),
  );
  const [a, b] = [track(from), track(to)];
  if (!a || !b) return usual;
  if (a === b) return Math.min(usual, ...at.values());
  return at.get(`${a}-${b}`) ?? at.get(`${b}-${a}`) ?? usual;
}

/** the loaded change times, for {@link neededChange} in templates (empty until loaded) */
const loaded = shallowRef<ChangeTimesFile["stations"]>({});

/**
 * minimum change time between two trains of a journey, by the platforms known now (reactive: the
 * default until the data has loaded). Changing between two stations: the default.
 */
export function neededChange(from: Leg, to: Leg): number {
  const t = from.destination.id === to.origin.id ? loaded.value[from.destination.id] : undefined;
  return t ? changeTime(t, from.arr.platform, to.dep.platform) : DEFAULT_CHANGE;
}

/** load the data for {@link neededChange}; without it the default applies */
export function useChangeTimes() {
  void loadChangeTimes().then(
    (t) => (loaded.value = t),
    () => {
      times = undefined; // offline: try again next time
    },
  );
}
