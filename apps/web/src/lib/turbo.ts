// OpenRailwayMap's speed colours: Google's Turbo colour map over 10–380 km/h, the position raised to
// the power 0.8 and interpolated in HCL like MapLibre's `interpolate-hcl` (proxy/js/styles.mjs of
// hiddewie/OpenRailwayMap-vector). Colour space maths as in d3-color, which MapLibre follows.

/** Turbo stops as [position 0…1, hue, saturation %, lightness %] */
const STOPS: [number, number, number, number][] = [
  [0, 285, 53.2, 15.1],
  [25 / 255, 231, 57, 53.5],
  [50 / 255, 212, 101.1, 62.7],
  [75 / 255, 179, 78.2, 46.7],
  [100 / 255, 145, 92, 45],
  [125 / 255, 91, 100, 45],
  [150 / 255, 62, 75.5, 55],
  [175 / 255, 36, 99, 60.2],
  [200 / 255, 21, 91.7, 52.5],
  [225 / 255, 12, 96.2, 41.4],
  [250 / 255, 3, 97.2, 27.8],
  [1, 1, 95.2, 24.7],
];

type Hcl = [number, number, number];
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  s = clamp01(s / 100);
  l = clamp01(l / 100);
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

const [XN, YN, ZN] = [0.96422, 1, 0.82521];
const T0 = 4 / 29;
const T1 = 6 / 29;
const T2 = 3 * T1 * T1;
const T3 = T1 * T1 * T1;
const toLinear = (x: number) => ((x /= 255) <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
const fromLinear = (x: number) =>
  255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
const xyzToLab = (t: number) => (t > T3 ? Math.cbrt(t) : t / T2 + T0);
const labToXyz = (t: number) => (t > T1 ? t * t * t : T2 * (t - T0));

function rgbToHcl([r, g, b]: [number, number, number]): Hcl {
  [r, g, b] = [toLinear(r), toLinear(g), toLinear(b)];
  const y = xyzToLab((0.2225045 * r + 0.7168786 * g + 0.0606169 * b) / YN);
  const x = xyzToLab((0.4360747 * r + 0.3850649 * g + 0.1430804 * b) / XN);
  const z = xyzToLab((0.0139322 * r + 0.0971045 * g + 0.7141733 * b) / ZN);
  const [l, A, B] = [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  const h = (Math.atan2(B, A) * 180) / Math.PI;
  return [h < 0 ? h + 360 : h, Math.hypot(A, B), l];
}

function hclToHex([h, c, l]: Hcl): string {
  const rad = (h * Math.PI) / 180;
  const A = Math.cos(rad) * c;
  const B = Math.sin(rad) * c;
  let y = (l + 16) / 116;
  let x = y + A / 500;
  let z = y - B / 200;
  x = XN * labToXyz(x);
  y = YN * labToXyz(y);
  z = ZN * labToXyz(z);
  const rgb = [
    3.1338561 * x - 1.6168667 * y - 0.4906146 * z,
    -0.9787684 * x + 1.9161415 * y + 0.033454 * z,
    0.0719453 * x - 0.2289914 * y + 1.4052427 * z,
  ].map((v) => Math.round(Math.min(255, Math.max(0, fromLinear(v)))));
  return `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

const HCL_STOPS = STOPS.map(([p, h, s, l]) => [p, rgbToHcl(hslToRgb(h, s, l))] as const);

/** colour of a permitted speed in km/h, as on OpenRailwayMap's speed layer */
export function speedColor(kmh: number): string {
  const t = ((Math.min(380, Math.max(10, kmh)) - 10) / 370) ** 0.8;
  const j = Math.max(
    1,
    HCL_STOPS.findIndex(([p]) => p >= t),
  );
  const [p0, a] = HCL_STOPS[j - 1]!;
  const [p1, b] = HCL_STOPS[j]!;
  const f = p1 > p0 ? (t - p0) / (p1 - p0) : 0;
  let dh = b[0] - a[0];
  if (dh > 180) dh -= 360;
  else if (dh < -180) dh += 360;
  return hclToHex([a[0] + f * dh, a[1] + f * (b[1] - a[1]), a[2] + f * (b[2] - a[2])]);
}
