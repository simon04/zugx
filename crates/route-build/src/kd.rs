//! kdbush 4.1.0 (static k-d tree) and geokdbush 2.1.0 `around` (nearest points on the sphere, with
//! tinyqueue 3.0.0), ported as they are: the order of points at the same distance depends on the
//! tree and the queue, and minotor's transfers keep that order.
//! kdbush and tinyqueue: ISC License, Copyright (c) Vladimir Agafonkin; geokdbush: ISC License,
//! Copyright (c) Vladimir Agafonkin.
use libm::{atan, cos, exp, floor, log, sin, sqrt, tan};

pub struct KdBush {
    node_size: i64,
    pub ids: Vec<u32>,
    pub coords: Vec<f64>,
}

impl KdBush {
    /// points (x = longitude, y = latitude) in order; node size 64 (kdbush's default)
    pub fn new(points: &[(f64, f64)]) -> KdBush {
        let mut k = KdBush {
            node_size: 64,
            ids: (0..points.len() as u32).collect(),
            coords: points.iter().flat_map(|&(x, y)| [x, y]).collect(),
        };
        let n = points.len() as i64;
        k.sort(0, n - 1, 0);
        k
    }

    fn sort(&mut self, left: i64, right: i64, axis: usize) {
        if right - left <= self.node_size {
            return;
        }
        let m = (left + right) >> 1;
        self.select(m, left, right, axis);
        self.sort(left, m - 1, 1 - axis);
        self.sort(m + 1, right, 1 - axis);
    }

    fn c(&self, i: i64, axis: usize) -> f64 {
        self.coords[2 * i as usize + axis]
    }

    fn select(&mut self, k: i64, mut left: i64, mut right: i64, axis: usize) {
        while right > left {
            if right - left > 600 {
                let n = (right - left + 1) as f64;
                let m = (k - left + 1) as f64;
                let z = log(n);
                let s = 0.5 * exp(2.0 * z / 3.0);
                let sd = 0.5 * sqrt(z * s * (n - s) / n) * if m - n / 2.0 < 0.0 { -1.0 } else { 1.0 };
                let new_left = (left as f64).max(floor(k as f64 - m * s / n + sd)) as i64;
                let new_right = (right as f64).min(floor(k as f64 + (n - m) * s / n + sd)) as i64;
                self.select(k, new_left, new_right, axis);
            }
            let t = self.c(k, axis);
            let mut i = left;
            let mut j = right;
            self.swap_item(left, k);
            if self.c(right, axis) > t {
                self.swap_item(left, right);
            }
            while i < j {
                self.swap_item(i, j);
                i += 1;
                j -= 1;
                while self.c(i, axis) < t {
                    i += 1;
                }
                while self.c(j, axis) > t {
                    j -= 1;
                }
            }
            if self.c(left, axis) == t {
                self.swap_item(left, j);
            } else {
                j += 1;
                self.swap_item(j, right);
            }
            if j <= k {
                left = j + 1;
            }
            if k <= j {
                right = j - 1;
            }
        }
    }

    fn swap_item(&mut self, i: i64, j: i64) {
        let (i, j) = (i as usize, j as usize);
        self.ids.swap(i, j);
        self.coords.swap(2 * i, 2 * j);
        self.coords.swap(2 * i + 1, 2 * j + 1);
    }
}

const EARTH_RADIUS: f64 = 6371.0;
const RAD: f64 = std::f64::consts::PI / 180.0;

#[derive(Clone, Copy)]
struct Node {
    left: i64,
    right: i64,
    axis: usize,
    dist: f64,
    min_lng: f64,
    min_lat: f64,
    max_lng: f64,
    max_lat: f64,
}

#[derive(Clone, Copy)]
enum Item {
    Point { id: u32, dist: f64 },
    Node(Node),
}

impl Item {
    fn dist(&self) -> f64 {
        match self {
            Item::Point { dist, .. } => *dist,
            Item::Node(n) => n.dist,
        }
    }
}

/// tinyqueue: a binary heap by `dist` (compare = a.dist - b.dist)
struct Queue {
    data: Vec<Item>,
}

impl Queue {
    fn cmp(a: &Item, b: &Item) -> f64 {
        a.dist() - b.dist()
    }
    fn push(&mut self, item: Item) {
        self.data.push(item);
        let mut pos = self.data.len() - 1;
        while pos > 0 {
            let parent = (pos - 1) >> 1;
            if Self::cmp(&item, &self.data[parent]) >= 0.0 {
                break;
            }
            self.data[pos] = self.data[parent];
            pos = parent;
        }
        self.data[pos] = item;
    }
    fn pop(&mut self) -> Option<Item> {
        if self.data.is_empty() {
            return None;
        }
        let top = self.data[0];
        let bottom = self.data.pop().unwrap();
        if !self.data.is_empty() {
            self.data[0] = bottom;
            self.down(0);
        }
        Some(top)
    }
    fn down(&mut self, mut pos: usize) {
        let len = self.data.len();
        let half = len >> 1;
        let item = self.data[pos];
        while pos < half {
            let mut best = (pos << 1) + 1;
            let right = best + 1;
            if right < len && Self::cmp(&self.data[right], &self.data[best]) < 0.0 {
                best = right;
            }
            if Self::cmp(&self.data[best], &item) >= 0.0 {
                break;
            }
            self.data[pos] = self.data[best];
            pos = best;
        }
        self.data[pos] = item;
    }
}

fn haver_sin(theta: f64) -> f64 {
    let s = sin(theta / 2.0);
    s * s
}

fn haver_sin_dist_partial(haver_sin_dlng: f64, cos_lat1: f64, lat1: f64, lat2: f64) -> f64 {
    cos_lat1 * cos(lat2 * RAD) * haver_sin_dlng + haver_sin((lat1 - lat2) * RAD)
}

fn haver_sin_dist(lng1: f64, lat1: f64, lng2: f64, lat2: f64, cos_lat1: f64) -> f64 {
    let h = haver_sin((lng1 - lng2) * RAD);
    haver_sin_dist_partial(h, cos_lat1, lat1, lat2)
}

/// great-circle distance in km (geokdbush `distance`)
pub fn distance(lng1: f64, lat1: f64, lng2: f64, lat2: f64) -> f64 {
    let h = haver_sin_dist(lng1, lat1, lng2, lat2, cos(lat1 * RAD));
    2.0 * EARTH_RADIUS * libm::asin(sqrt(h))
}

fn vertex_lat(lat: f64, haver_sin_dlng: f64) -> f64 {
    let cos_dlng = 1.0 - 2.0 * haver_sin_dlng;
    if cos_dlng <= 0.0 {
        return if lat > 0.0 { 90.0 } else { -90.0 };
    }
    atan(tan(lat * RAD) / cos_dlng) / RAD
}

fn box_dist(lng: f64, lat: f64, cos_lat: f64, n: &Node) -> f64 {
    if lng >= n.min_lng && lng <= n.max_lng {
        if lat < n.min_lat {
            return haver_sin((lat - n.min_lat) * RAD);
        }
        if lat > n.max_lat {
            return haver_sin((lat - n.max_lat) * RAD);
        }
        return 0.0;
    }
    let h = haver_sin((lng - n.min_lng) * RAD).min(haver_sin((lng - n.max_lng) * RAD));
    let ext = vertex_lat(lat, h);
    if ext > n.min_lat && ext < n.max_lat {
        return haver_sin_dist_partial(h, cos_lat, lat, ext);
    }
    haver_sin_dist_partial(h, cos_lat, lat, n.min_lat).min(haver_sin_dist_partial(h, cos_lat, lat, n.max_lat))
}

/// the points within `max_km` of (lng, lat), nearest first (geokdbush `around` without a result
/// limit): their ids (indexes of the points given to the tree)
pub fn around(index: &KdBush, lng: f64, lat: f64, max_km: f64) -> Vec<u32> {
    let max_h = haver_sin(max_km / EARTH_RADIUS);
    let mut result = Vec::new();
    let mut q = Queue { data: Vec::new() };
    let mut node = Some(Node {
        left: 0,
        right: index.ids.len() as i64 - 1,
        axis: 0,
        dist: 0.0,
        min_lng: -180.0,
        min_lat: -90.0,
        max_lng: 180.0,
        max_lat: 90.0,
    });
    let cos_lat = cos(lat * RAD);
    let c = |i: i64, a: usize| index.coords[2 * i as usize + a];
    while let Some(nd) = node {
        let (left, right) = (nd.left, nd.right);
        if right - left <= index.node_size {
            for i in left..=right {
                let dist = haver_sin_dist(lng, lat, c(i, 0), c(i, 1), cos_lat);
                q.push(Item::Point {
                    id: index.ids[i as usize],
                    dist,
                });
            }
        } else {
            let m = (left + right) >> 1;
            let (mid_lng, mid_lat) = (c(m, 0), c(m, 1));
            let dist = haver_sin_dist(lng, lat, mid_lng, mid_lat, cos_lat);
            q.push(Item::Point {
                id: index.ids[m as usize],
                dist,
            });
            let next = (nd.axis + 1) % 2;
            let mut l = Node {
                left,
                right: m - 1,
                axis: next,
                min_lng: nd.min_lng,
                min_lat: nd.min_lat,
                max_lng: if nd.axis == 0 { mid_lng } else { nd.max_lng },
                max_lat: if nd.axis == 1 { mid_lat } else { nd.max_lat },
                dist: 0.0,
            };
            let mut r = Node {
                left: m + 1,
                right,
                axis: next,
                min_lng: if nd.axis == 0 { mid_lng } else { nd.min_lng },
                min_lat: if nd.axis == 1 { mid_lat } else { nd.min_lat },
                max_lng: nd.max_lng,
                max_lat: nd.max_lat,
                dist: 0.0,
            };
            l.dist = box_dist(lng, lat, cos_lat, &l);
            r.dist = box_dist(lng, lat, cos_lat, &r);
            q.push(Item::Node(l));
            q.push(Item::Node(r));
        }
        node = None;
        while let Some(cand) = q.pop() {
            match cand {
                Item::Point { id, dist } => {
                    if dist > max_h {
                        return result;
                    }
                    result.push(id);
                }
                Item::Node(n) => {
                    node = Some(n);
                    break;
                }
            }
        }
    }
    result
}
