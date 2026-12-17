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

/**
 * the fastest run over samples every `step` km: `limit[i]` permitted km/h at sample i (0 = stop
 * there), `grade[i]` ‰ in the direction of travel. Forward pass with the vehicle's acceleration
 * (it slows on steep climbs), backward pass braking for every lower limit and stop.
 */
export function simulate(veh: Vehicle, limit: number[], grade: number[], step: number): Run {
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
