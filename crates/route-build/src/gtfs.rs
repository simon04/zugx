//! minotor 13.0.5's GtfsParser (src/gtfs: stops.ts, routes.ts, services.ts, trips.ts,
//! transfers.ts, parser.ts; transfers/straightLineTransferGenerator.ts) for the routing GTFS that
//! route:build writes (no calendar.txt, transfers.txt or frequencies.txt), and the serialisation
//! of its StopsIndex and Timetable (stops.bin, <day>.bin), byte for byte.
use crate::csv::{number, records};
use crate::kd::{KdBush, around, distance};
use crate::proto::Writer;
use std::collections::{HashMap, HashSet};

struct Stop {
    id: u32,
    source: String,
    name: String,
    lat: f64,
    lon: f64,
    /// protobuf LocationType
    location_type: i32,
    platform: Option<String>,
    parent_source: Option<String>,
    parent: Option<u32>,
    children: Vec<u32>,
}

/// a time field: absent column, empty, or minutes (toTime)
#[derive(Clone, Copy)]
enum Time {
    Absent,
    Empty,
    At(u32),
}

impl Time {
    fn truthy(self) -> bool {
        matches!(self, Time::At(_))
    }
}

struct StopTime {
    trip: u32,
    arr: Time,
    dep: Time,
    /// the stop's minotor id (None: unknown stop)
    stop: Option<u32>,
    seq: f64,
    /// pickup_type / drop_off_type: Some(0..=3) for "0".."3", None otherwise
    pickup: Option<u8>,
    dropoff: Option<u8>,
}

struct Transfer {
    destination: u32,
    /// protobuf TransferType
    kind: i32,
    min_transfer_time: Option<u32>,
}

pub struct Feed {
    /// stops.txt in order (a repeated stop_id keeps its first place, with the last row's data)
    stops: Vec<Stop>,
    /// route_id → (route_short_name, protobuf RouteType)
    routes: HashMap<String, (String, i32)>,
    /// trips.txt: (route_id, service_id, trip (interned))
    trips: Vec<(String, String, u32)>,
    stop_times: Vec<StopTime>,
    /// calendar_dates.txt: (service_id, date, exception_type)
    dates: Vec<(String, f64, f64)>,
    /// per stop (position): the straight-line transfer candidates (destination id, minutes), as
    /// StraightLineTransferGenerator finds them (300 m)
    nearby: Vec<Vec<(u32, u32)>>,
}

/// toTime: "H:MM:SS" → minutes, None if malformed (minotor throws)
fn to_time(s: &str) -> Option<u32> {
    let mut it = s.split(':');
    let (h, m, sec) = (it.next()?, it.next()?, it.next()?);
    if h.is_empty() || m.is_empty() || sec.is_empty() {
        return None;
    }
    let p = |x: &str| -> Option<i64> {
        // parseInt: leading digits
        let x = x.trim_start();
        let (neg, d) = match x.strip_prefix('-') {
            Some(r) => (true, r),
            None => (false, x.strip_prefix('+').unwrap_or(x)),
        };
        let digits: String = d.chars().take_while(|c| c.is_ascii_digit()).collect();
        let v: i64 = digits.parse().ok()?;
        Some(if neg { -v } else { v })
    };
    let (h, m, sec) = (p(h)?, p(m)?, p(sec)?);
    if h < 0 || m < 0 || sec < 0 || m >= 60 || sec >= 60 {
        return None;
    }
    let total = (sec + 60 * m + 3600 * h) as f64;
    Some(js_round(total / 60.0) as u32)
}

/// Math.round
fn js_round(x: f64) -> f64 {
    let r = x.floor();
    if x - r >= 0.5 { r + 1.0 } else { r }
}

fn time_field(v: Option<&str>) -> Time {
    match v {
        None => Time::Absent,
        Some("") => Time::Empty,
        Some(s) => to_time(s).map_or(Time::Empty, Time::At),
    }
}

fn pickup_code(v: Option<&str>) -> Option<u8> {
    match v {
        Some("0") => Some(0),
        Some("1") => Some(1),
        Some("2") => Some(2),
        Some("3") => Some(3),
        _ => None,
    }
}

/// minotor's hashIds over a trip's stops
fn hash_ids(ids: &[u32]) -> u32 {
    let mut h: i32 = 0;
    for &id in ids {
        h = (h << 5).wrapping_sub(h).wrapping_add(id as i32);
    }
    h as u32
}

impl Feed {
    pub fn parse(stops: &str, routes: &str, trips: &str, stop_times: &str, dates: &str) -> Feed {
        // stops.ts
        let mut list: Vec<Stop> = Vec::new();
        let mut by_source: HashMap<String, usize> = HashMap::new();
        let mut i = 0u32;
        records(
            stops,
            &[
                "stop_id",
                "stop_name",
                "stop_lat",
                "stop_lon",
                "location_type",
                "parent_station",
                "platform_code",
            ],
            |r| {
                let lt = r[4].map_or(f64::NAN, number);
                let location_type = if lt == 0.0 || lt.is_nan() {
                    1
                } else {
                    match lt as i64 {
                        _ if lt.fract() != 0.0 => 1,
                        1 => 2,
                        2 => 3,
                        3 => 4,
                        4 => 5,
                        _ => 1,
                    }
                };
                let source = r[0].unwrap_or("").to_string();
                let stop = Stop {
                    id: i,
                    source: source.clone(),
                    name: r[1].unwrap_or("").to_string(),
                    lat: r[2].map_or(f64::NAN, number),
                    lon: r[3].map_or(f64::NAN, number),
                    location_type,
                    platform: r[6].filter(|x| !x.is_empty()).map(str::to_string),
                    parent_source: r[5].filter(|x| !x.is_empty()).map(str::to_string),
                    parent: None,
                    children: vec![],
                };
                match by_source.get(&source) {
                    Some(&p) => list[p] = stop,
                    None => {
                        by_source.insert(source, list.len());
                        list.push(stop);
                    }
                }
                i += 1;
            },
        );
        for k in 0..list.len() {
            let Some(ps) = list[k].parent_source.clone() else {
                continue;
            };
            let Some(&p) = by_source.get(&ps) else { continue };
            let pid = list[p].id;
            let id = list[k].id;
            list[k].parent = Some(pid);
            list[p].children.push(id);
        }

        // routes.ts with the standard profile
        let mut route_map = HashMap::new();
        records(routes, &["route_id", "route_short_name", "route_type"], |r| {
            let t = r[2].map_or(f64::NAN, number);
            let kind = match t {
                0.0 => 1,
                1.0 => 2,
                2.0 => 3,
                3.0 => 4,
                4.0 => 5,
                5.0 => 6,
                6.0 => 7,
                7.0 => 8,
                11.0 => 9,
                12.0 => 10,
                _ => return,
            };
            route_map.insert(
                r[0].unwrap_or("").to_string(),
                (r[1].unwrap_or("").to_string(), kind),
            );
        });

        let mut trip_ids: Vec<String> = Vec::new();
        let mut trip_index: HashMap<String, u32> = HashMap::new();
        let mut intern = |s: &str| -> u32 {
            if let Some(&x) = trip_index.get(s) {
                return x;
            }
            let x = trip_ids.len() as u32;
            trip_ids.push(s.to_string());
            trip_index.insert(s.to_string(), x);
            x
        };
        let mut trip_rows = Vec::new();
        records(trips, &["route_id", "service_id", "trip_id"], |r| {
            trip_rows.push((
                r[0].unwrap_or("").to_string(),
                r[1].unwrap_or("").to_string(),
                intern(r[2].unwrap_or("")),
            ));
        });
        let mut st = Vec::new();
        records(
            stop_times,
            &[
                "trip_id",
                "arrival_time",
                "departure_time",
                "stop_id",
                "stop_sequence",
                "pickup_type",
                "drop_off_type",
            ],
            |r| {
                st.push(StopTime {
                    trip: intern(r[0].unwrap_or("")),
                    arr: time_field(r[1]),
                    dep: time_field(r[2]),
                    stop: r[3].and_then(|s| by_source.get(s)).map(|&p| list[p].id),
                    seq: r[4].map_or(f64::NAN, number),
                    pickup: pickup_code(r[5]),
                    dropoff: pickup_code(r[6]),
                });
            },
        );
        let mut date_rows = Vec::new();
        records(dates, &["service_id", "date", "exception_type"], |r| {
            date_rows.push((
                r[0].unwrap_or("").to_string(),
                r[1].map_or(f64::NAN, number),
                r[2].map_or(f64::NAN, number),
            ));
        });

        // StraightLineTransferGenerator over a StopsIndex of all stops: the geo index holds the
        // stops with (truthy) coordinates, by position
        let geo: Vec<usize> = (0..list.len())
            .filter(|&p| {
                list[p].lat != 0.0 && list[p].lon != 0.0 && !list[p].lat.is_nan() && !list[p].lon.is_nan()
            })
            .collect();
        let tree = KdBush::new(
            &geo.iter()
                .map(|&p| (list[p].lon, list[p].lat))
                .collect::<Vec<_>>(),
        );
        let nearby = list
            .iter()
            .map(|o| {
                if o.lat.is_nan() || o.lon.is_nan() {
                    return vec![];
                }
                around(&tree, o.lon, o.lat, 0.3)
                    .into_iter()
                    .filter_map(|k| {
                        let n = &list[geo[k as usize]];
                        if n.id == o.id {
                            return None;
                        }
                        let km = distance(o.lon, o.lat, n.lon, n.lat);
                        let walk = js_round(km * 1.3 / 4.0 * 60.0) as u32;
                        Some((n.id, walk + 3))
                    })
                    .collect()
            })
            .collect();

        Feed {
            stops: list,
            routes: route_map,
            trips: trip_rows,

            stop_times: st,
            dates: date_rows,
            nearby,
        }
    }

    /// StopsIndex.serialize()
    pub fn stops_bin(&self) -> Vec<u8> {
        let mut w = Writer::default();
        for s in &self.stops {
            w.message(2, |m| {
                if !s.name.is_empty() {
                    m.string(1, &s.name);
                }
                m.string(2, &s.source);
                m.float(3, s.lat as f32);
                m.float(4, s.lon as f32);
                if !s.children.is_empty() {
                    m.packed(5, &s.children);
                }
                if let Some(p) = s.parent {
                    m.uint32(6, p);
                }
                if s.location_type != 0 {
                    m.int32(7, s.location_type);
                }
                if let Some(p) = &s.platform {
                    m.string(8, p);
                }
            });
        }
        w.buf
    }

    /// GtfsParser.parseTimetable(date).serialize(); `date` as toGtfsDate gives it (YYYYMMDD)
    pub fn timetable(&self, date: f64) -> Result<Vec<u8>, String> {
        // services.ts (calendar_dates only)
        let mut services: HashSet<&str> = HashSet::new();
        for (sid, d, e) in &self.dates {
            if *d != date {
            } else if *e == 2.0 && services.contains(sid.as_str()) {
                services.remove(sid.as_str());
            } else if *e == 1.0 {
                services.insert(sid);
            }
        }
        // parseTrips
        let mut active: HashMap<u32, &str> = HashMap::new();
        for (route, sid, trip) in &self.trips {
            if !services.contains(sid.as_str()) || !self.routes.contains_key(route) {
                continue;
            }
            active.insert(*trip, route);
        }

        // parseStopTimes
        struct TripB {
            first: u32,
            arr: Vec<u32>,
            dep: Vec<u32>,
            pick: Vec<u8>,
            drop: Vec<u8>,
        }
        struct Builder<'a> {
            service_route: u32,
            stops: Vec<u32>,
            trips: Vec<TripB>,
            _route: &'a str,
        }
        let mut builders: Vec<Builder> = Vec::new();
        let mut builder_of: HashMap<(&str, u32), usize> = HashMap::new();
        let mut service_routes: Vec<&str> = Vec::new();
        let mut service_route_of: HashMap<&str, u32> = HashMap::new();
        let nb = self.stops.len();
        let mut active_stop = vec![false; nb.max(1)];
        let set_active = |a: &mut Vec<bool>, s: u32| {
            if s as usize >= a.len() {
                a.resize(s as usize + 1, false);
            }
            a[s as usize] = true;
        };
        let is_active = |a: &Vec<bool>, s: u32| a.get(s as usize).copied().unwrap_or(false);

        let mut stops: Vec<u32> = vec![];
        let mut arr: Vec<u32> = vec![];
        let mut dep: Vec<u32> = vec![];
        let mut pick: Vec<u8> = vec![];
        let mut drop: Vec<u8> = vec![];
        let mut prev_seq = 0.0f64;
        let mut current: Option<u32> = None;

        let mut add_trip = |trip: u32,
                            stops: &mut Vec<u32>,
                            arr: &mut Vec<u32>,
                            dep: &mut Vec<u32>,
                            pick: &mut Vec<u8>,
                            drop: &mut Vec<u8>,
                            active_stop: &mut Vec<bool>| {
            let route = active.get(&trip).copied().filter(|r| !r.is_empty());
            let take = |v: &mut Vec<u32>| std::mem::take(v);
            let (s, a, d, p, o) = (
                take(stops),
                take(arr),
                take(dep),
                std::mem::take(pick),
                std::mem::take(drop),
            );
            let Some(route) = route else { return };
            if s.is_empty() {
                return;
            }
            let Some(&first) = d.first() else { return };
            let key = (route, hash_ids(&s));
            let b = match builder_of.get(&key) {
                Some(&b) => b,
                None => {
                    let sr = *service_route_of.entry(route).or_insert_with(|| {
                        service_routes.push(route);
                        service_routes.len() as u32 - 1
                    });
                    for &x in &s {
                        set_active(active_stop, x);
                    }
                    builders.push(Builder {
                        service_route: sr,
                        stops: s,
                        trips: vec![],
                        _route: route,
                    });
                    builder_of.insert(key, builders.len() - 1);
                    builders.len() - 1
                }
            };
            builders[b].trips.push(TripB {
                first,
                arr: a,
                dep: d,
                pick: p,
                drop: o,
            });
        };

        for l in &self.stop_times {
            if current == Some(l.trip) && l.seq <= prev_seq {
                continue;
            }
            if !l.arr.truthy() && !l.dep.truthy() {
                continue;
            }
            if l.pickup == Some(1) && l.dropoff == Some(1) {
                continue;
            }
            if let Some(c) = current
                && c != l.trip
                && !stops.is_empty()
            {
                add_trip(
                    c,
                    &mut stops,
                    &mut arr,
                    &mut dep,
                    &mut pick,
                    &mut drop,
                    &mut active_stop,
                );
            }
            current = Some(l.trip);
            let Some(stop) = l.stop else { continue };
            stops.push(stop);
            // departure_time ?? arrival_time: only an absent column falls back
            let departure = if matches!(l.dep, Time::Absent) {
                l.arr
            } else {
                l.dep
            };
            let arrival = if matches!(l.arr, Time::Absent) {
                l.dep
            } else {
                l.arr
            };
            let (Time::At(a), Time::At(d)) = (arrival, departure) else {
                continue;
            };
            arr.push(a);
            dep.push(d);
            pick.push(l.pickup.unwrap_or(0));
            drop.push(l.dropoff.unwrap_or(0));
            prev_seq = l.seq;
        }
        if let Some(c) = current {
            add_trip(
                c,
                &mut stops,
                &mut arr,
                &mut dep,
                &mut pick,
                &mut drop,
                &mut active_stop,
            );
        }

        // finalizeRouteFromBuilder
        struct Route {
            stop_times: Vec<u8>,
            pickup: Vec<u8>,
            stops: Vec<u8>,
            service_route: u32,
            stop_ids: Vec<u32>,
        }
        let mut routes: Vec<Route> = Vec::with_capacity(builders.len());
        for b in &mut builders {
            b.trips.sort_by_key(|x| x.first);
            let n = b.stops.len();
            let mut times = Vec::with_capacity(n * b.trips.len() * 4);
            let mut picks = Vec::with_capacity(n * b.trips.len());
            let mut drops = Vec::with_capacity(n * b.trips.len());
            for t in &b.trips {
                for k in 0..n {
                    let (Some(&a), Some(&d), Some(&p), Some(&o)) =
                        (t.arr.get(k), t.dep.get(k), t.pick.get(k), t.drop.get(k))
                    else {
                        return Err(format!("missing trip data at stop {k}"));
                    };
                    times.extend_from_slice(&(a as u16).to_le_bytes());
                    times.extend_from_slice(&(d as u16).to_le_bytes());
                    picks.push(p);
                    drops.push(o);
                }
            }
            let mut enc = vec![0u8; picks.len().div_ceil(2)];
            for k in 0..picks.len() {
                if k % 2 == 1 {
                    enc[k / 2] |= (drops[k] << 4) | (picks[k] << 6);
                } else {
                    enc[k / 2] |= drops[k] | (picks[k] << 2);
                }
            }
            routes.push(Route {
                stop_times: times,
                pickup: enc,
                stops: b.stops.iter().flat_map(|s| s.to_le_bytes()).collect(),
                service_route: b.service_route,
                stop_ids: b.stops.clone(),
            });
        }
        // indexRoutes
        let mut sr_routes: Vec<Vec<u32>> = vec![vec![]; service_routes.len()];

        // addMissingSiblingTransfers, then the generator's transfers (addGeneratedTransfers): per
        // stop one list, in the map once it has an entry (insertion order kept)
        let mut transfers: Vec<Option<Vec<Transfer>>> = (0..nb).map(|_| None).collect();
        let mut transfer_order: Vec<u32> = vec![];
        let mut add = |from: u32, candidates: &mut dyn Iterator<Item = Transfer>| {
            let f = from as usize;
            if f >= transfers.len() {
                transfers.resize_with(f + 1, || None);
            }
            let mut connected: HashSet<u32> = transfers[f].iter().flatten().map(|t| t.destination).collect();
            for t in candidates {
                if connected.contains(&t.destination) {
                    continue;
                }
                connected.insert(t.destination);
                match &mut transfers[f] {
                    Some(list) => list.push(t),
                    None => {
                        transfers[f] = Some(vec![t]);
                        transfer_order.push(from);
                    }
                }
            }
        };
        for parent in &self.stops {
            let children: Vec<u32> = parent
                .children
                .iter()
                .copied()
                .filter(|&c| is_active(&active_stop, c))
                .collect();
            if children.len() < 2 {
                continue;
            }
            for &from in &children {
                add(
                    from,
                    &mut children.iter().filter(|&&to| to != from).map(|&to| Transfer {
                        destination: to,
                        kind: 3,
                        min_transfer_time: None,
                    }),
                );
            }
        }
        // the generator's origins: active stops with coordinates, in order
        for (p, o) in self.stops.iter().enumerate() {
            if !is_active(&active_stop, o.id) {
                continue;
            }
            add(
                o.id,
                &mut self.nearby[p]
                    .iter()
                    .filter(|(to, _)| is_active(&active_stop, *to))
                    .map(|&(to, mtt)| Transfer {
                        destination: to,
                        kind: 3,
                        min_transfer_time: Some(mtt),
                    }),
            );
        }

        // buildStopsAdjacencyStructure
        let mut adj_routes: Vec<Vec<u32>> = vec![vec![]; nb];
        let mut adj_transfers: Vec<Option<Vec<&Transfer>>> = (0..nb).map(|_| None).collect();
        for (index, r) in routes.iter().enumerate() {
            for &s in &r.stop_ids {
                if is_active(&active_stop, s) {
                    adj_routes[s as usize].push(index as u32);
                }
            }
            sr_routes[r.service_route as usize].push(index as u32);
        }
        for &stop in &transfer_order {
            let Some(list) = &transfers[stop as usize] else {
                continue;
            };
            for t in list {
                if is_active(&active_stop, stop) || is_active(&active_stop, t.destination) {
                    adj_transfers[stop as usize].get_or_insert_with(Vec::new).push(t);
                    set_active(&mut active_stop, t.destination);
                    set_active(&mut active_stop, stop);
                }
            }
        }

        // Timetable.serialize()
        let mut w = Writer::default();
        for s in 0..nb {
            w.message(1, |m| {
                if !adj_routes[s].is_empty() {
                    m.packed(1, &adj_routes[s]);
                }
                for t in adj_transfers[s].iter().flatten() {
                    m.message(2, |x| {
                        if t.destination != 0 {
                            x.uint32(1, t.destination);
                        }
                        if t.kind != 0 {
                            x.int32(2, t.kind);
                        }
                        if let Some(v) = t.min_transfer_time {
                            x.uint32(3, v);
                        }
                    });
                }
            });
        }
        for r in &routes {
            w.message(2, |m| {
                if !r.stop_times.is_empty() {
                    m.bytes(1, &r.stop_times);
                }
                if !r.pickup.is_empty() {
                    m.bytes(2, &r.pickup);
                }
                if !r.stops.is_empty() {
                    m.bytes(3, &r.stops);
                }
                if r.service_route != 0 {
                    m.uint32(4, r.service_route);
                }
            });
        }
        for (k, name) in service_routes.iter().enumerate() {
            let (n, kind) = &self.routes[*name];
            w.message(3, |m| {
                if *kind != 0 {
                    m.int32(1, *kind);
                }
                if !n.is_empty() {
                    m.string(2, n);
                }
                if !sr_routes[k].is_empty() {
                    m.packed(3, &sr_routes[k]);
                }
            });
        }
        Ok(w.buf)
    }
}
