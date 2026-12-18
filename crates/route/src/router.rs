//! Range RAPTOR as minotor 13.0.5 implements it (src/routing: rangeRouter.ts, rangeState.ts,
//! state.ts, raptor.ts, access.ts, result.ts, route.ts), ported to give the same journeys: the
//! same iteration orders (JavaScript Map/Set insertion order) and tie-breaking.

use crate::data::{IN_SEAT, NOT_AVAILABLE, REQUIRES_MINIMAL_TIME, Stops, Timetable, TripStop};
use std::collections::HashMap;

pub const UNREACHED: i32 = 0xffff;

#[derive(Clone)]
pub struct VehicleEdge {
    pub route: u32,
    /// boarding stop index
    pub stop_index: u32,
    pub trip: u32,
    pub arrival: i32,
    pub hop_off: u32,
    pub continuation_of: Option<Box<VehicleEdge>>,
}

#[derive(Clone)]
pub enum Edge {
    Origin {
        arrival: i32,
    },
    Access {
        arrival: i32,
        from: u32,
        to: u32,
        duration: i32,
    },
    Vehicle(VehicleEdge),
    Transfer {
        arrival: i32,
        from: u32,
        to: u32,
        kind: u8,
        min_transfer_time: Option<i32>,
    },
}

impl Edge {
    fn arrival(&self) -> i32 {
        match self {
            Edge::Origin { arrival } | Edge::Access { arrival, .. } | Edge::Transfer { arrival, .. } => {
                *arrival
            }
            Edge::Vehicle(v) => v.arrival,
        }
    }
}

#[derive(Clone, Copy, PartialEq)]
struct AccessPoint {
    from: u32,
    to: u32,
    duration: i32,
}

pub struct Options {
    pub max_transfers: usize,
    pub min_transfer_time: i32,
}

/// an insertion-ordered set of stops (JavaScript Set semantics for add/iterate/clear)
struct StopSet {
    list: Vec<u32>,
    has: Vec<bool>,
}

impl StopSet {
    fn new(n: usize) -> Self {
        StopSet {
            list: vec![],
            has: vec![false; n],
        }
    }
    fn add(&mut self, s: u32) {
        if !self.has[s as usize] {
            self.has[s as usize] = true;
            self.list.push(s);
        }
    }
    fn clear(&mut self) {
        for &s in &self.list {
            self.has[s as usize] = false;
        }
        self.list.clear();
    }
    fn len(&self) -> usize {
        self.list.len()
    }
}

/// one run's state (RoutingState)
struct Run {
    origins: Vec<u32>,
    destinations: Vec<u32>,
    is_dest: Vec<bool>,
    graph: Vec<Vec<Option<Edge>>>,
    earliest: Vec<i32>,
    legs: Vec<u8>,
    dest_best: i32,
    max_arrival: i32,
    reached: Vec<u32>,
}

impl Run {
    fn new(dep: i32, destinations: &[u32], access: &[AccessPoint], n: usize, max_rounds: usize) -> Run {
        let mut is_dest = vec![false; n];
        for &d in destinations {
            is_dest[d as usize] = true;
        }
        let mut r = Run {
            origins: vec![],
            destinations: destinations.to_vec(),
            is_dest,
            graph: (0..=max_rounds).map(|_| vec![None; n]).collect(),
            earliest: vec![UNREACHED; n],
            legs: vec![0; n],
            dest_best: UNREACHED,
            max_arrival: UNREACHED,
            reached: vec![],
        };
        r.seed(dep, access);
        r
    }

    fn seed(&mut self, dep: i32, access: &[AccessPoint]) {
        let mut seeded: Vec<u32> = vec![];
        for a in access {
            let arrival = dep + a.duration;
            if arrival > self.max_arrival {
                continue;
            }
            let edge = if a.duration == 0 {
                Edge::Origin { arrival: dep }
            } else {
                Edge::Access {
                    arrival,
                    from: a.from,
                    to: a.to,
                    duration: a.duration,
                }
            };
            let stop = a.to as usize;
            if arrival < self.earliest[stop] {
                self.earliest[stop] = arrival;
                self.graph[0][stop] = Some(edge);
            }
            if !seeded.contains(&a.to) {
                seeded.push(a.to);
            }
        }
        self.reached.extend(&seeded);
        self.origins = seeded;
        for &d in &self.destinations {
            let t = self.earliest[d as usize];
            if t < self.dest_best {
                self.dest_best = t;
            }
        }
    }

    fn reset(&mut self, dep: i32, access: &[AccessPoint]) {
        for &s in &self.reached {
            let s = s as usize;
            self.earliest[s] = UNREACHED;
            self.legs[s] = 0;
            for round in &mut self.graph {
                round[s] = None;
            }
        }
        self.reached.clear();
        self.dest_best = UNREACHED;
        self.max_arrival = UNREACHED;
        self.seed(dep, access);
    }

    fn get_arrival(&self, stop: u32) -> Option<(i32, u8)> {
        let t = self.earliest[stop as usize];
        (t < UNREACHED).then(|| (t, self.legs[stop as usize]))
    }

    fn update(&mut self, stop: u32, time: i32, leg: usize) {
        let s = stop as usize;
        if self.earliest[s] == UNREACHED {
            self.reached.push(stop);
        }
        self.earliest[s] = time;
        self.legs[s] = leg as u8;
        if self.is_dest[s] && time < self.dest_best {
            self.dest_best = time;
        }
    }
}

/// the labels shared by the runs of a range query (RangeRaptorState)
struct Range {
    labels: Vec<Vec<i32>>,
    changed: Vec<Vec<u32>>,
    dest_best: i32,
}

impl Range {
    fn update(&mut self, run: &mut Run, stop: u32, time: i32, round: usize) {
        let improves = match run.get_arrival(stop) {
            None => true,
            Some((a, leg)) => time < a || (time == a && round < leg as usize),
        };
        if improves {
            run.update(stop, time, round);
        }
        if time < self.labels[round][stop as usize] {
            self.labels[round][stop as usize] = time;
            self.changed[round].push(stop);
            if run.is_dest[stop as usize] && time < self.dest_best {
                self.dest_best = time;
            }
        }
    }

    fn set_run(&mut self, run: &mut Run) {
        for i in 0..run.origins.len() {
            let stop = run.origins[i];
            if let Some(a) = run.graph[0][stop as usize].as_ref().map(Edge::arrival) {
                self.update(run, stop, a, 0);
            }
        }
    }

    fn init_round(&mut self, round: usize) {
        if self.changed[round - 1].is_empty() {
            return;
        }
        let changed = std::mem::take(&mut self.changed[round - 1]);
        for &s in &changed {
            let s = s as usize;
            if self.labels[round - 1][s] < self.labels[round][s] {
                self.labels[round][s] = self.labels[round - 1][s];
            }
        }
        // the array is emptied in place (JS: changed.length = 0); keep its capacity
        let mut changed = changed;
        changed.clear();
        self.changed[round - 1] = changed;
    }
}

pub struct Router<'a> {
    tt: &'a Timetable,
    stops: &'a Stops,
}

/// buffers reused by the runs of a query
struct Scratch {
    marked: StopSet,
    newly: StopSet,
    from_conts: StopSet,
    /// reachable_routes: a route's position in the list (u32::MAX: not in it)
    route_pos: Vec<u32>,
}

struct RunOpts<'o> {
    o: &'o Options,
    /// Some(0) for the range runs, None for the one beyond the latest departure
    max_initial_waiting: Option<i32>,
}

impl<'a> Router<'a> {
    pub fn new(tt: &'a Timetable, stops: &'a Stops) -> Self {
        Router { tt, stops }
    }

    fn nb_stops(&self) -> usize {
        self.tt.stops.len()
    }

    fn access_paths(&self, origin: u32, fallback: i32) -> Vec<AccessPoint> {
        let mut paths: Vec<AccessPoint> = vec![];
        let mut at: HashMap<u32, usize> = HashMap::new();
        let set = |paths: &mut Vec<AccessPoint>, at: &mut HashMap<u32, usize>, k: u32, v: AccessPoint| {
            if let Some(&i) = at.get(&k) {
                paths[i] = v;
            } else {
                at.insert(k, paths.len());
                paths.push(v);
            }
        };
        for o in self.stops.equivalent(origin) {
            let existing = at.get(&o).map(|&i| paths[i]);
            if existing.is_none_or(|e| e.duration > 0) {
                set(
                    &mut paths,
                    &mut at,
                    o,
                    AccessPoint {
                        from: o,
                        to: o,
                        duration: 0,
                    },
                );
            }
            for t in self.tt.transfers(o) {
                if t.kind == REQUIRES_MINIMAL_TIME {
                    let duration = t.min_transfer_time.unwrap_or(fallback);
                    let existing = at.get(&t.destination).map(|&i| paths[i]);
                    if existing.is_none_or(|e| e.duration != 0 && duration < e.duration) {
                        set(
                            &mut paths,
                            &mut at,
                            t.destination,
                            AccessPoint {
                                from: o,
                                to: t.destination,
                                duration,
                            },
                        );
                    }
                }
            }
        }
        paths
    }

    fn departure_slots(&self, paths: &[AccessPoint], from: i32, to: i32) -> Vec<(i32, Vec<AccessPoint>)> {
        let mut slots: HashMap<i32, Vec<AccessPoint>> = HashMap::new();
        for p in paths {
            let (sf, st) = (from + p.duration, to + p.duration);
            for route in self.tt.routes_through(p.to) {
                for i in route.stop_indices(p.to) {
                    let Some(mut trip) = route.earliest_trip(i, sf, None) else {
                        continue;
                    };
                    while (trip as usize) < route.nb_trips {
                        let dep = route.departure_from(i, trip);
                        if dep > st {
                            break;
                        }
                        if route.pick_up_from(i, trip) != NOT_AVAILABLE {
                            let l = slots.entry(dep - p.duration).or_default();
                            if !l.contains(p) {
                                l.push(*p);
                            }
                        }
                        trip += 1;
                    }
                }
            }
        }
        let mut out: Vec<(i32, Vec<AccessPoint>)> = slots.into_iter().collect();
        out.sort_by_key(|a| std::cmp::Reverse(a.0));
        out
    }

    /// all Pareto-optimal journeys departing in [earliest, latest] (RangeRouter.rangeRoute),
    /// earliest departure first (RangeResult.routes())
    pub fn range_route(&self, from: u32, to: u32, earliest: i32, latest: i32, o: &Options) -> Vec<Journey> {
        let n = self.nb_stops();
        let destinations: Vec<u32> = self.stops.equivalent(to);
        let no_dest = destinations.is_empty();
        let access = self.access_paths(from, o.min_transfer_time);
        let slots = self.departure_slots(&access, earliest, latest);
        if slots.is_empty() {
            return vec![];
        }
        let max_rounds = o.max_transfers + 1;
        let mut range = Range {
            labels: (0..max_rounds + 2).map(|_| vec![UNREACHED; n]).collect(),
            changed: (0..max_rounds + 2).map(|_| vec![]).collect(),
            dest_best: UNREACHED,
        };
        let mut pareto_best: HashMap<u32, i32> = destinations.iter().map(|&d| (d, UNREACHED)).collect();
        let trivial: Vec<u32> = access
            .iter()
            .map(|a| a.to)
            .filter(|t| destinations.contains(t))
            .collect();
        let mut covered: Vec<u32> = vec![];
        // the Pareto runs' journeys, built when a run is kept (its state no longer changes):
        // minotor keeps the run and starts a new one; here it is reset and reused (the same:
        // reset clears every stop the run touched)
        let mut journeys: Vec<Option<Journey>> = vec![];
        let mut sc = Scratch {
            marked: StopSet::new(n),
            newly: StopSet::new(n),
            from_conts: StopSet::new(n),
            route_pos: vec![u32::MAX; self.tt.routes.len()],
        };

        // optimizeBeyondLatestDeparture (minotor's default)
        let mut run = Run::new(latest + 1, &destinations, &access, n, max_rounds);
        {
            let r = &mut run;
            range.set_run(r);
            self.raptor(
                &RunOpts {
                    o,
                    max_initial_waiting: None,
                },
                &mut range,
                r,
                &mut sc,
            );
            if !no_dest {
                for &d in &destinations {
                    let t = r.earliest[d as usize];
                    if t < *pareto_best.get(&d).unwrap_or(&UNREACHED) {
                        pareto_best.insert(d, t);
                    }
                }
            }
        }
        for (dep, legs) in &slots {
            if !no_dest && covered.len() == destinations.len() {
                break;
            }
            run.reset(*dep, legs);
            let r = &mut run;
            range.set_run(r);
            self.raptor(
                &RunOpts {
                    o,
                    max_initial_waiting: Some(0),
                },
                &mut range,
                r,
                &mut sc,
            );
            let mut pareto = no_dest;
            if !no_dest {
                for &d in &destinations {
                    let arrival = r.earliest[d as usize];
                    if arrival >= *pareto_best.get(&d).unwrap_or(&UNREACHED) {
                        continue;
                    }
                    if trivial.contains(&d) && covered.contains(&d) {
                        pareto_best.insert(d, arrival);
                        continue;
                    }
                    pareto_best.insert(d, arrival);
                    if trivial.contains(&d) && !covered.contains(&d) {
                        covered.push(d);
                    }
                    pareto = true;
                }
            }
            if pareto {
                journeys.push(self.best_route(r));
            }
        }
        journeys.into_iter().rev().flatten().collect()
    }

    fn raptor(&self, ro: &RunOpts, range: &mut Range, run: &mut Run, sc: &mut Scratch) {
        let Scratch {
            marked,
            newly,
            from_conts,
            route_pos,
        } = sc;
        marked.clear();
        for &o in &run.origins {
            marked.add(o);
        }
        for round in 1..=ro.o.max_transfers + 1 {
            range.init_round(round);
            let reachable = self.reachable_routes(&marked.list, route_pos);
            marked.clear();
            for (route, hop_on) in reachable {
                newly.clear();
                self.scan_route(route, hop_on, round, range, run, ro, newly);
                for &s in &newly.list {
                    marked.add(s);
                }
            }
            let mut conts = self.continuations(&marked.list, &run.graph[round]);
            while !conts.is_empty() {
                from_conts.clear();
                for (ts, prev) in &conts {
                    newly.clear();
                    self.scan_continuation(*ts, prev, round, range, run, newly);
                    for &s in &newly.list {
                        from_conts.add(s);
                        marked.add(s);
                    }
                }
                conts = self.continuations(&from_conts.list, &run.graph[round]);
            }
            newly.clear();
            self.consider_transfers(ro.o, round, &marked.list, range, run, newly);
            for &s in &newly.list {
                marked.add(s);
            }
            if marked.len() == 0 {
                break;
            }
        }
    }

    /// routes through the marked stops with the earliest marked stop index (Map insertion order)
    fn reachable_routes(&self, from: &[u32], pos: &mut [u32]) -> Vec<(u32, u32)> {
        let mut out: Vec<(u32, u32)> = vec![];
        for &s in from {
            let Some(adj) = self.tt.stops.get(s as usize) else {
                continue;
            };
            for &rid in &adj.routes {
                let Some(route) = self.tt.routes.get(rid as usize) else {
                    continue;
                };
                let i = route.first_index(s).unwrap_or(0);
                match pos[rid as usize] {
                    u32::MAX => {
                        pos[rid as usize] = out.len() as u32;
                        out.push((rid, i));
                    }
                    k => {
                        if i < out[k as usize].1 {
                            out[k as usize].1 = i;
                        }
                    }
                }
            }
        }
        for &(rid, _) in &out {
            pos[rid as usize] = u32::MAX;
        }
        out
    }

    fn continuations(&self, marked: &[u32], round: &[Option<Edge>]) -> Vec<(TripStop, VehicleEdge)> {
        let mut out = vec![];
        if self.tt.continuations.is_empty() {
            return out;
        }
        for &s in marked {
            let Some(Edge::Vehicle(v)) = &round[s as usize] else {
                continue;
            };
            let key = TripStop {
                stop_index: v.hop_off,
                route: v.route,
                trip: v.trip,
            };
            for ts in self.tt.continuations.get(&key).into_iter().flatten() {
                out.push((*ts, v.clone()));
            }
        }
        out
    }

    fn scan_continuation(
        &self,
        ts: TripStop,
        prev: &VehicleEdge,
        round: usize,
        range: &mut Range,
        run: &mut Run,
        newly: &mut StopSet,
    ) {
        let route = &self.tt.routes[ts.route as usize];
        let offset = route.offset(ts.trip);
        for i in ts.stop_index..route.nb_stops() as u32 {
            let stop = route.stops[i as usize];
            let arrival = route.arrival_at_offset(i, offset);
            if route.drop_off_at_offset(i, offset) != NOT_AVAILABLE
                && arrival <= run.max_arrival
                && arrival < range.labels[round][stop as usize]
                && arrival < range.dest_best
            {
                run.graph[round][stop as usize] = Some(Edge::Vehicle(VehicleEdge {
                    route: route.id,
                    stop_index: ts.stop_index,
                    trip: ts.trip,
                    arrival,
                    hop_off: i,
                    continuation_of: Some(Box::new(prev.clone())),
                }));
                range.update(run, stop, arrival, round);
                newly.add(stop);
            }
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn scan_route(
        &self,
        rid: u32,
        hop_on: u32,
        round: usize,
        range: &mut Range,
        run: &mut Run,
        ro: &RunOpts,
        newly: &mut StopSet,
    ) {
        let route = &self.tt.routes[rid as usize];
        let mut active: Option<u32> = None;
        let mut board = hop_on;
        let mut offset = 0usize;
        for i in hop_on..route.nb_stops() as u32 {
            let stop = route.stops[i as usize];
            if let Some(trip) = active {
                let arrival = route.arrival_at_offset(i, offset);
                if route.drop_off_at_offset(i, offset) != NOT_AVAILABLE
                    && arrival <= run.max_arrival
                    && arrival < range.labels[round][stop as usize]
                    && arrival < range.dest_best
                {
                    run.graph[round][stop as usize] = Some(Edge::Vehicle(VehicleEdge {
                        route: rid,
                        stop_index: board,
                        trip,
                        arrival,
                        hop_off: i,
                        continuation_of: None,
                    }));
                    range.update(run, stop, arrival, round);
                    newly.add(stop);
                }
            }
            let prev = &run.graph[round - 1][stop as usize];
            let Some(earliest) = prev.as_ref().map(Edge::arrival) else {
                continue;
            };
            if active.is_some() && earliest > route.departure_at_offset(i, offset) {
                continue;
            }
            let Some(earliest_trip) = route.earliest_trip(i, earliest, active) else {
                continue;
            };
            let from_trip = match prev {
                Some(Edge::Vehicle(v)) => Some(TripStop {
                    stop_index: v.hop_off,
                    route: v.route,
                    trip: v.trip,
                }),
                _ => None,
            };
            // Timetable.findFirstBoardableTrip
            let mut first = None;
            for t in earliest_trip..active.unwrap_or(route.nb_trips as u32) {
                if route.pick_up_from(i, t) == NOT_AVAILABLE {
                    continue;
                }
                let Some(ft) = from_trip else {
                    first = Some(t);
                    break;
                };
                if self.tt.is_guaranteed(
                    ft,
                    TripStop {
                        stop_index: i,
                        route: rid,
                        trip: t,
                    },
                ) {
                    first = Some(t);
                    break;
                }
                if route.departure_from(i, t) >= earliest + ro.o.min_transfer_time {
                    first = Some(t);
                    break;
                }
            }
            if let Some(t) = first {
                let dep = route.departure_from(i, t);
                let exceeds_wait = round == 1 && ro.max_initial_waiting.is_some_and(|w| dep - earliest > w);
                if !exceeds_wait && dep <= run.max_arrival {
                    active = Some(t);
                    board = i;
                    offset = route.offset(t);
                }
            }
        }
    }

    fn consider_transfers(
        &self,
        o: &Options,
        round: usize,
        marked: &[u32],
        range: &mut Range,
        run: &mut Run,
        newly: &mut StopSet,
    ) {
        for &stop in marked {
            let arrival = match &run.graph[round][stop as usize] {
                None | Some(Edge::Transfer { .. }) => continue,
                Some(e) => e.arrival(),
            };
            for t in self.tt.transfers(stop) {
                let time = match t.min_transfer_time {
                    Some(m) if m != 0 => m,
                    _ if t.kind == IN_SEAT => 0,
                    _ => o.min_transfer_time,
                };
                let after = arrival + time;
                let d = t.destination as usize;
                if after <= run.max_arrival && after < range.labels[round][d] && after < range.dest_best {
                    run.graph[round][d] = Some(Edge::Transfer {
                        arrival: after,
                        from: stop,
                        to: t.destination,
                        kind: t.kind,
                        min_transfer_time: (time != 0).then_some(time),
                    });
                    range.update(run, t.destination, after, round);
                    newly.add(t.destination);
                }
            }
        }
    }

    /// the run's journey to its earliest-reached destination (Result.bestRoute)
    fn best_route(&self, run: &Run) -> Option<Journey> {
        let mut dests: Vec<u32> = vec![];
        for &t in &run.destinations {
            for e in self.stops.equivalent(t) {
                if !dests.contains(&e) {
                    dests.push(e);
                }
            }
        }
        let mut best: Option<(u32, i32, u8)> = None;
        for d in dests {
            if let Some((a, leg)) = run.get_arrival(d)
                && best.is_none_or(|b| a < b.1)
            {
                best = Some((d, a, leg));
            }
        }
        let (mut stop, _, leg) = best?;
        let mut round = leg as i64;
        let mut legs: Vec<Leg> = vec![];
        let mut prev_vehicle: Option<VehicleEdge> = None;
        while round >= 0 {
            let Some(edge) = run.graph[round as usize][stop as usize].as_ref() else {
                if round == 0 {
                    break;
                }
                return None;
            };
            let leg = match edge {
                Edge::Vehicle(v) => {
                    let mut chain = vec![v.clone()];
                    let mut e = v;
                    while let Some(c) = &e.continuation_of {
                        chain.push((**c).clone());
                        e = c;
                    }
                    let boarding = chain.last().unwrap().clone();
                    let leg = self.vehicle_leg(&chain);
                    if let Some(p) = &prev_vehicle {
                        let from = TripStop {
                            stop_index: boarding.hop_off,
                            route: boarding.route,
                            trip: boarding.trip,
                        };
                        let to = TripStop {
                            stop_index: p.stop_index,
                            route: p.route,
                            trip: p.trip,
                        };
                        if self.tt.is_guaranteed(from, to) {
                            let fs = self.tt.routes[boarding.route as usize].stops[boarding.hop_off as usize];
                            let ts = self.tt.routes[p.route as usize].stops[p.stop_index as usize];
                            legs.push(Leg::Transfer {
                                from: fs,
                                to: ts,
                                min_transfer_time: None,
                            });
                        }
                    }
                    prev_vehicle = Some(boarding);
                    leg
                }
                Edge::Transfer {
                    from,
                    to,
                    min_transfer_time,
                    ..
                } => {
                    prev_vehicle = None;
                    Leg::Transfer {
                        from: *from,
                        to: *to,
                        min_transfer_time: *min_transfer_time,
                    }
                }
                Edge::Access {
                    from, to, duration, ..
                } => {
                    prev_vehicle = None;
                    Leg::Access {
                        from: *from,
                        to: *to,
                        duration: *duration,
                    }
                }
                Edge::Origin { .. } => break,
            };
            stop = leg.from();
            let vehicle = matches!(edge, Edge::Vehicle(_));
            legs.push(leg);
            if vehicle {
                round -= 1;
            }
        }
        legs.reverse();
        Journey::of(legs)
    }

    fn vehicle_leg(&self, chain: &[VehicleEdge]) -> Leg {
        let first = chain.last().unwrap();
        let last = &chain[0];
        let fr = &self.tt.routes[first.route as usize];
        let lr = &self.tt.routes[last.route as usize];
        Leg::Vehicle {
            from: fr.stops[first.stop_index as usize],
            to: lr.stops[last.hop_off as usize],
            name: self
                .tt
                .service_routes
                .get(fr.service_route as usize)
                .map_or(String::new(), |s| s.name.clone()),
            dep: fr.departure_from(first.stop_index, first.trip),
            arr: last.arrival,
        }
    }
}

pub enum Leg {
    Vehicle {
        from: u32,
        to: u32,
        name: String,
        dep: i32,
        arr: i32,
    },
    Transfer {
        from: u32,
        to: u32,
        min_transfer_time: Option<i32>,
    },
    Access {
        from: u32,
        to: u32,
        duration: i32,
    },
}

impl Leg {
    fn from(&self) -> u32 {
        match self {
            Leg::Vehicle { from, .. } | Leg::Transfer { from, .. } | Leg::Access { from, .. } => *from,
        }
    }
}

pub struct Journey {
    pub legs: Vec<Leg>,
    /// Route.departureTime(): the first vehicle's departure less the access walks before it
    pub dep: i32,
    /// Route.arrivalTime(): the last vehicle's arrival plus the transfer times after it
    pub arr: i32,
}

impl Journey {
    fn of(legs: Vec<Leg>) -> Option<Journey> {
        let mut access = 0;
        let mut dep = None;
        for l in &legs {
            match l {
                Leg::Vehicle { dep: d, .. } => {
                    dep = Some(d - access);
                    break;
                }
                Leg::Access { duration, .. } if *duration != 0 => access += duration,
                _ => {}
            }
        }
        let mut transfer = 0;
        let mut arr = None;
        for l in legs.iter().rev() {
            match l {
                Leg::Vehicle { arr: a, .. } => {
                    arr = Some(a + transfer);
                    break;
                }
                Leg::Transfer {
                    min_transfer_time: Some(m),
                    ..
                } if *m != 0 => transfer += m,
                _ => {}
            }
        }
        // minotor throws without a vehicle leg; such a route is skipped
        Some(Journey {
            dep: dep?,
            arr: arr?,
            legs,
        })
    }
}
