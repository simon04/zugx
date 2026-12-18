// Running-time calculation (Fahrzeitrechnung): the speed a train can run along a route under the
// permitted speeds, with its tractive effort, running resistance and the gradient, braking ahead
// of every lower limit and every stop. Typical values per train category (no exact rolling stock
// in the open data); see docs/planning-features.md.

/** a vehicle model: a train of the category as typically formed */
export interface Vehicle {
  /** top speed, km/h */
  vmax: number;
  /** starting acceleration on the level, m/s² */
  a0: number;
  /** power at the wheel per mass, W/kg (= kW/t): tractive force per mass F/m = min(a0, P/v) */
  power: number;
  /** service braking deceleration, m/s² */
  brake: number;
  /** specific running resistance r = r0 + k·v² (‰ = N/kN, v in km/h) */
  r0: number;
  k: number;
  /** train mass, t (for the energy; the dynamics are per mass) */
  mass?: number;
}

/** multiple units (Cityjet, Talent, FLIRT …): quick to start, light */
const MU: Vehicle = { vmax: 160, a0: 0.9, power: 14, brake: 0.8, r0: 2, k: 0.00025, mass: 150 };
/** locomotive-hauled long-distance trains (Taurus/Vectron with 7–9 coaches, Railjet) */
const LOCO: Vehicle = {
  vmax: 200,
  a0: 0.45,
  power: 13,
  brake: 0.6,
  r0: 1.8,
  k: 0.00022,
  mass: 450,
};

/** typical vehicle per category (top speeds as in Austria) */
export const VEHICLES: Record<string, Vehicle> = {
  RJX: { ...LOCO, vmax: 230, power: 14 },
  RJ: { ...LOCO, vmax: 230, power: 14 },
  ICE: { ...LOCO, vmax: 250, a0: 0.55, power: 16, brake: 0.7 },
  EC: LOCO,
  IC: LOCO,
  EN: { ...LOCO, a0: 0.35, power: 9 },
  NJ: { ...LOCO, vmax: 230, a0: 0.35, power: 9 },
  D: { ...LOCO, vmax: 160, a0: 0.35, power: 10 },
  WB: { ...MU, vmax: 200, a0: 0.8, power: 12 },
  REX: MU,
  CJX: MU,
  R: { ...MU, vmax: 140 },
  S: { ...MU, vmax: 140 },
};
/** a vehicle type: rolling stock as typically formed (planning: the type, not the category) */
export interface VehicleType extends Vehicle {
  name: string;
  /** electric / diesel multiple unit, loco-hauled passenger train, freight train */
  group: "emu" | "dmu" | "loco" | "freight";
  /** train length, m */
  length: number;
  mass: number;
}

/**
 * Typical vehicle types in Austria. Power and mass from the published specifications (power at
 * the rail ≈ rated power, mass with a typical load); starting acceleration and braking typical
 * of the type, not measured.
 */
export const VEHICLE_TYPES: Record<string, VehicleType> = {
  "4024": {
    ...MU,
    name: "4024 Talent",
    group: "emu",
    vmax: 140,
    a0: 1.0,
    power: 11.5,
    mass: 132,
    length: 67,
  },
  "4744": {
    ...MU,
    name: "4744/4746 Cityjet",
    group: "emu",
    vmax: 160,
    a0: 1.0,
    power: 16.5,
    mass: 158,
    length: 75,
  },
  "4020": {
    ...MU,
    name: "4020",
    group: "emu",
    vmax: 120,
    a0: 0.7,
    power: 8.5,
    mass: 140,
    length: 69,
  },
  KISS: {
    ...MU,
    name: "KISS (6 cars)",
    group: "emu",
    vmax: 200,
    a0: 0.9,
    power: 20,
    mass: 300,
    length: 150,
  },
  "5022": {
    ...MU,
    name: "5022 Desiro",
    group: "dmu",
    vmax: 120,
    a0: 0.8,
    power: 7.5,
    mass: 75,
    length: 42,
  },
  "5047": {
    ...MU,
    name: "5047",
    group: "dmu",
    vmax: 120,
    a0: 0.7,
    power: 8.5,
    mass: 50,
    length: 25,
  },
  RJ7: {
    ...LOCO,
    name: "Railjet (1116 + 7)",
    group: "loco",
    vmax: 230,
    a0: 0.45,
    power: 13.3,
    mass: 480,
    length: 205,
  },
  CS5: {
    ...LOCO,
    name: "1144 + 5 CityShuttle",
    group: "loco",
    vmax: 140,
    a0: 0.55,
    power: 16,
    mass: 330,
    length: 140,
  },
  NJ10: {
    ...LOCO,
    name: "Nightjet (1116 + 10)",
    group: "loco",
    vmax: 230,
    a0: 0.35,
    power: 10.5,
    mass: 610,
    length: 270,
  },
  G1200: {
    name: "Freight 1200 t (1116)",
    group: "freight",
    vmax: 100,
    a0: 0.2,
    power: 5.3,
    brake: 0.35,
    r0: 1.5,
    k: 0.0004,
    mass: 1200,
    length: 550,
  },
  G2000: {
    name: "Freight 2000 t (1116)",
    group: "freight",
    vmax: 100,
    a0: 0.13,
    power: 3.2,
    brake: 0.3,
    r0: 1.4,
    k: 0.0004,
    mass: 2000,
    length: 650,
  },
};

/** the model for a category (unknown: a regional multiple unit) */
export const vehicleFor = (cat: string): Vehicle => VEHICLES[cat.toUpperCase()] ?? MU;

const G = 9.81;
/** rotating masses: the effective mass is ~6 % above the train's */
const ROT = 1.06;

/** acceleration at speed `v` (m/s) on a gradient `grade` (‰, positive uphill), full power */
export function acceleration(veh: Vehicle, v: number, grade: number): number {
  const f = Math.min(veh.a0 + (G * veh.r0) / 1000, veh.power / Math.max(v, 1));
  const kmh = v * 3.6;
  const resist = (G * (veh.r0 + veh.k * kmh * kmh + grade)) / 1000;
  return (f - resist) / ROT;
}

export interface Run {
  /** position of each sample along the route, km (from the start) */
  s: number[];
  /** speed, km/h */
  v: number[];
  /** time from the start, s */
  t: number[];
  /** traction work at the wheel from the start, J per kg of train (no recovery when braking) */
  e: number[];
}

/** efficiency from the overhead line to the wheel (transformer, converters, motors, gears) */
export const EFFICIENCY = 0.85;

/** traction energy from the overhead line in kWh for `work` J/kg (Run.e) of a train of `mass` t */
export const kWh = (work: number, mass: number) => (work * mass * 1000) / 3.6e6 / EFFICIENCY;

export interface SimOptions {
  /**
   * minimum cruise time, s: between the end of accelerating and the start of braking the train
   * holds its speed at least this long (a speed peak is lowered until it does) — as planned
   * running times do, against "pointed" runs that save little time but cost much energy. 0 = off.
   */
  cruise?: number;
}

/**
 * the fastest run over samples every `step` km: `limit[i]` permitted km/h at sample i (0 = stop
 * there), `grade[i]` ‰ in the direction of travel. Forward pass with the vehicle's acceleration
 * (it slows on steep climbs), backward pass braking for every lower limit and stop, then the
 * minimum cruise time (options).
 */
export function simulate(
  veh: Vehicle,
  limit: number[],
  grade: number[],
  step: number,
  opts: SimOptions = {},
): Run {
  const n = limit.length;
  const ds = step * 1000;
  const lim = limit.map((x) => Math.min(x, veh.vmax) / 3.6);
  const v = new Array<number>(n).fill(0);
  v[0] = Math.min(lim[0]!, 0);
  for (let i = 1; i < n; i++) {
    const a = acceleration(veh, v[i - 1]!, grade[i - 1] ?? 0);
    const sq = v[i - 1]! ** 2 + 2 * a * ds;
    // a climb it can't hold: it slows (not below 5 km/h, it would stall with too little power)
    v[i] = Math.min(lim[i]!, Math.sqrt(Math.max(sq, (5 / 3.6) ** 2)));
  }
  for (let i = n - 2; i >= 0; i--)
    v[i] = Math.min(v[i]!, Math.sqrt(v[i + 1]! ** 2 + 2 * veh.brake * ds));
  if (opts.cruise) holdPeaks(v, ds, opts.cruise);
  const t = [0];
  const e = [0];
  for (let i = 1; i < n; i++) {
    t.push(t[i - 1]! + ds / Math.max(0.3, (v[i - 1]! + v[i]!) / 2));
    // force per mass the motors give: the speed change (with the rotating masses) plus the
    // resistance and gradient; braking (negative) is not counted
    const kmh = ((v[i - 1]! + v[i]!) / 2) * 3.6;
    const f =
      (ROT * (v[i]! ** 2 - v[i - 1]! ** 2)) / (2 * ds) +
      (G * (veh.r0 + veh.k * kmh * kmh + (grade[i - 1] ?? 0))) / 1000;
    e.push(e[i - 1]! + Math.max(0, f) * ds);
  }
  return { s: limit.map((_, i) => i * step), v: v.map((x) => x * 3.6), t, e };
}

/**
 * lower every speed peak (a sample or a level stretch higher than both neighbours) until the
 * train holds the level for `cruise` s: widen the stretch to the higher neighbour, the level
 * dropping to it, until the stretch at that level takes long enough (stops end the widening)
 */
function holdPeaks(v: number[], ds: number, cruise: number) {
  const n = v.length;
  const same = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  let i = 1;
  while (i < n - 1) {
    let b = i;
    while (b + 1 < n && same(v[b + 1]!, v[i]!)) b++;
    const peak = v[i]! > 0 && b < n - 1 && v[i]! > v[i - 1]! && v[i]! > v[b + 1]!;
    if (!peak) {
      i = b + 1;
      continue;
    }
    let l = i;
    let r = b;
    let level = v[i]!;
    while (((r - l) * ds) / level < cruise) {
      const nl = l > 0 ? v[l - 1]! : 0;
      const nr = r < n - 1 ? v[r + 1]! : 0;
      const next = Math.max(nl, nr);
      if (next < 1) break; // a stop on both sides: as level as it gets
      if (nl >= nr) l--;
      else r++;
      level = Math.min(level, next);
    }
    for (let k = l; k <= r; k++) v[k] = Math.min(v[k]!, level);
    i = r + 1;
  }
}
