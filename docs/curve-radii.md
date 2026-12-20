# Curve radii from OpenStreetMap geometry

How the VzG data estimates curve radii (`curve_sections` in `crates/zugx/src/vzg/lines.rs`), how
that compares with published methods, and what could be better.

## Current method

1. Resample the track every 10 m along its length.
2. Signed curvature at each sample from the heading change between the chord before and the chord
   after it: chords of 100 m, or 30 m where the 100 m chords show a radius below 250 m (long chords
   smear tight curves).
3. Ignore curvature within 100 m of a reversal of the routed path (a turn of more than 150° at one
   node, where the path doubles back at a junction).
4. Cut the line into sections by a penalised least-squares fit of piecewise-constant curvature
   (dynamic programming, sections up to 3 km), on asinh(curvature / 0.5 per km): about the log of
   the radius in tight curves, linear near the straight.
5. Per section the median curvature; sections with a radius below 3000 m are kept, neighbours
   within 10 % merged.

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

## Improvement

Piecewise-linear curvature (equivalently, piecewise-quadratic heading) as the section model, with a
section classified as an arc where its slope is small and as a transition otherwise; the radius of
each arc from a circle fitted to the original nodes. See the commit that implements it for the
effect on the data.
