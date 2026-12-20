# Curve radii from OpenStreetMap geometry

How the VzG data estimates curve radii (`curve_sections` in `crates/zugx/src/vzg/lines.rs`), how
that compares with published methods, and what could be better.

## How it works

1. **Curvature:** every 10 m along the track, the heading change between the chord before and the
   chord after the point. Chords of 100 m, or 30 m where those show R < 250 m (long chords smear
   tight curves). Within 100 m of a reversal of the routed path (> 150° at one node, where it
   doubles back at a junction) the curvature is ignored.
2. **Sections:** a penalised least-squares fit (dynamic programming, sections up to 3 km) cuts
   the curvature into sections of near-constant curvature. It runs on asinh(curvature / 0.5 per
   km), about the log of the radius in tight curves and linear near the straight, so tight curves
   in S-bends and hairpins keep their own section while gentle main-line curves are still found.
3. **Radius:** a least-squares circle (Kåsa fit) through the mapped nodes of each section, if it
   fits: at least 4 nodes, RMS distance ≤ max(1 m, 2 % of R), 0.4–2.5 times the median estimate,
   at least 0.03 rad of turn. Otherwise the median of the chord estimates. On synthetic arcs the
   circle is within 1–12 %; the median alone overstated short arcs by 15–60 % (see below).
4. **Output:** sections with R < 3000 m as `[km from, km to, R]`, R rounded to 10 m; neighbours
   within 10 % merged.

**Limits:** transition curves are not detected, so a section with a tight core and a gentle
approach gets one radius, close to the core's. Accuracy depends on how densely and carefully the
track is mapped in OSM.

The first version (±100 m chords, one median per stretch below 3000 m) lost tight curves inside
S-bends: the R 50 m hairpin at Mutters (Stubaitalbahn) came out as 190 m.

## Published methods

- **Curvature diagram.** Identifying tangents, circular arcs and transition curves from the
  curvature along the line is the traditional and most widely used approach, because each element
  has a characteristic curvature pattern; element boundaries are found from thresholds or extrema
  of the diagram ([Railway Engineering Science 2024](https://link.springer.com/10.1007/s40534-024-00348-2)).
  The current method belongs to this family.
- **Heading instead of curvature.** Curvature is the derivative of the heading and amplifies
  noise; some authors segment the heading (bearing) diagram instead. Heading piecewise linear in
  the distance means circular arcs, piecewise quadratic means clothoids (patent
  [US 7152022](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/7152022)).
- **Piecewise-linear curvature.** Approximating the curvature profile by a polyline (Douglas–Peucker)
  and taking its vertices and zero crossings as element boundaries gives clothoid geometry directly
  (patents [US 10060749](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/10060749),
  [US 9858487](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/9858487)).
- **Refinement on the points.** After a first segmentation, the element parameters are fitted to
  the measured points by constrained optimisation (Railway Engineering Science 2024, above) or an
  energy model of distance, orientation and curvature
  ([ISPRS Annals 2026, UAV LiDAR](https://isprs-annals.copernicus.org/articles/XI-2-2026/101/2026/)).
- **From OpenStreetMap.** An open-data method derives horizontal track curvature from OSM geometry,
  rated by a quadratic error function; accuracy is high for small radii and decreases for large
  ones, so it suits light rail and gives only a rough estimate on main lines
  ([Proc. IMechE Part F, 2022](https://sage.cnpereading.com/doi/10.1177/09544097221106851)). For
  curvature from a spline through map points, thinning the points first (Ramer–Douglas–Peucker)
  gave the most accurate curvature ([arXiv 2406.02339](https://arxiv.org/pdf/2406.02339)).
  Related: [TU Wien 2026, tram networks](https://repositum.tuwien.at/handle/20.500.12708/228225),
  [TU Wien 2024, track extraction from OSM](https://repositum.tuwien.at/handle/20.500.12708/198295).

## Gaps of the current method

- **No transition curves.** Real alignments run tangent → clothoid → arc. A piecewise-constant fit
  approximates a clothoid by steps and leaves short sections of intermediate radius at the ends of
  each curve.
- **Chord estimates as the radius.** The section radius is the median of chord-based estimates,
  not a fit to the mapped nodes.
- **The data limits accuracy.** Node spacing and care of mapping vary; no official radius list is
  available for validation (the ÖBB VzG pages do not list radii).

## Tried: piecewise-linear curvature

Fitting piecewise-linear curvature (arcs and clothoids) with the same dynamic programming, weighted
by the noise of the curvature estimates (estimated per line from the second differences: 100 times
larger on some lines than on others, depending on how densely the nodes are mapped), and
alternatively piecewise-linear in asinh(curvature):

- Main line 330 01: clean arcs with clothoids between them.
- Stubaitalbahn: with a small penalty the line breaks into hundreds of short "transitions"; with a
  larger one the fit runs a straight line through the R 50 m hairpin at Mutters and reports it as
  a transition of 790 m. In asinh space the gentle main-line curves disappear.

Hand-mapped tram curves do not follow tangent–clothoid–arc closely enough for this model; it was
not adopted.

## Adopted: circle fit per section

Synthetic tracks (straight, clothoid, arc, clothoid, straight; nodes every 5–50 m, 0.2–0.5 m
Gaussian noise; 5 seeds each), radius of the tightest section:

| R      | clothoids | arc   | node spacing | chord median | circle fit on the section |
| ------ | --------- | ----- | ------------ | ------------ | ------------------------- |
| 50 m   | 15 m      | 60 m  | 5–10 m       | 60–80 m      | 49–58 m                   |
| 100 m  | 20 m      | 80 m  | 5–15 m       | 120–130 m    | 99–106 m                  |
| 300 m  | 40 m      | 150 m | 10–25 m      | 370–430 m    | 305–318 m                 |
| 1000 m | 80 m      | 400 m | 20–50 m      | 1120–1160 m  | 997–1043 m                |
| 2500 m | 150 m     | 800 m | 50 m         | 2490–2790 m  | 2515–2527 m               |

The chord median overstates short arcs by 15–60 %; the circle fit is within about 1–12 %. On the
OSM data (all countries, 140 645 sections) the radius falls by 5 % in the median and by more than
10 % in 38 % of the sections. On the Stubaitalbahn the circle radii match the local curvature, e.g.
km 7.13–7.28 (local 40–42 m): 60 → 40 m; km 4.41–4.51 (local 200–220 m): 530 → 250 m.

## Further improvement

Transition curves are still not modelled: a section that contains a tight core and a gentle
approach gets one radius (the circle fit leans towards the core). A segmentation that finds arcs
and transitions robustly on hand-mapped geometry, e.g. on the heading diagram with constraints from
the design rules, remains open.
