//! minotor's data files (public/route, route:build): stops.bin (StopsMap) and <day>.bin
//! (Timetable), protocol buffers (minotor's src/stops/proto/v1/stops.proto,
//! src/timetable/proto/v1/timetable.proto), decoded here without a protobuf library.

use std::collections::HashMap;

/// a protobuf wire reader
struct Reader<'a> {
    b: &'a [u8],
    i: usize,
}

type R<T> = Result<T, &'static str>;

impl<'a> Reader<'a> {
    fn new(b: &'a [u8]) -> Self {
        Reader { b, i: 0 }
    }
    fn done(&self) -> bool {
        self.i >= self.b.len()
    }
    fn varint(&mut self) -> R<u64> {
        let mut x: u64 = 0;
        let mut shift = 0;
        loop {
            let byte = *self.b.get(self.i).ok_or("truncated varint")?;
            self.i += 1;
            if shift < 64 {
                x |= u64::from(byte & 0x7f) << shift;
            }
            if byte < 0x80 {
                return Ok(x);
            }
            shift += 7;
        }
    }
    fn bytes(&mut self) -> R<&'a [u8]> {
        let n = self.varint()? as usize;
        let end = self
            .i
            .checked_add(n)
            .filter(|&e| e <= self.b.len())
            .ok_or("truncated field")?;
        let s = &self.b[self.i..end];
        self.i = end;
        Ok(s)
    }
    fn fixed32(&mut self) -> R<u32> {
        let s = self.b.get(self.i..self.i + 4).ok_or("truncated fixed32")?;
        self.i += 4;
        Ok(u32::from_le_bytes([s[0], s[1], s[2], s[3]]))
    }
    /// the next field: (number, wire type)
    fn tag(&mut self) -> R<(u32, u8)> {
        let t = self.varint()?;
        Ok(((t >> 3) as u32, (t & 7) as u8))
    }
    fn skip(&mut self, wire: u8) -> R<()> {
        match wire {
            0 => self.varint().map(|_| ()),
            1 => {
                self.i += 8;
                Ok(())
            }
            2 => self.bytes().map(|_| ()),
            5 => self.fixed32().map(|_| ()),
            _ => Err("unknown wire type"),
        }
    }
    /// a repeated uint32: packed (wire 2) or one value (wire 0)
    fn u32s(&mut self, wire: u8, out: &mut Vec<u32>) -> R<()> {
        if wire == 2 {
            let mut r = Reader::new(self.bytes()?);
            while !r.done() {
                out.push(r.varint()? as u32);
            }
        } else {
            out.push(self.varint()? as u32);
        }
        Ok(())
    }
}

fn string(b: &[u8]) -> R<String> {
    String::from_utf8(b.to_vec()).map_err(|_| "invalid UTF-8")
}

pub struct Stop {
    pub name: String,
    pub source: Option<String>,
    /// protobuf float (32 bit), as minotor gives it
    pub lat: Option<f32>,
    pub lon: Option<f32>,
    pub children: Vec<u32>,
    pub parent: Option<u32>,
    pub platform: Option<String>,
}

pub struct Stops {
    pub stops: Vec<Stop>,
    by_source: HashMap<String, u32>,
}

impl Stops {
    pub fn decode(b: &[u8]) -> R<Stops> {
        let mut r = Reader::new(b);
        let mut stops = Vec::new();
        while !r.done() {
            let (f, w) = r.tag()?;
            if f == 2 && w == 2 {
                stops.push(decode_stop(r.bytes()?)?);
            } else {
                r.skip(w)?;
            }
        }
        let mut by_source = HashMap::new();
        for (i, s) in stops.iter().enumerate() {
            if let Some(src) = &s.source {
                by_source.insert(src.clone(), i as u32);
            }
        }
        Ok(Stops { stops, by_source })
    }

    pub fn by_source(&self, id: &str) -> Option<u32> {
        self.by_source.get(id).copied()
    }

    /// the stop and the other platforms of its station (StopsIndex.equivalentStops)
    pub fn equivalent(&self, id: u32) -> Vec<u32> {
        let Some(stop) = self.stops.get(id as usize) else {
            return vec![];
        };
        let others: &[u32] = match stop.parent {
            Some(p) => self.stops.get(p as usize).map_or(&[], |s| &s.children),
            None => &stop.children,
        };
        let mut out = vec![id];
        for &o in others {
            if !out.contains(&o) {
                out.push(o);
            }
        }
        out
    }
}

fn decode_stop(b: &[u8]) -> R<Stop> {
    let mut r = Reader::new(b);
    let mut s = Stop {
        name: String::new(),
        source: None,
        lat: None,
        lon: None,
        children: vec![],
        parent: None,
        platform: None,
    };
    while !r.done() {
        let (f, w) = r.tag()?;
        match (f, w) {
            (1, 2) => s.name = string(r.bytes()?)?,
            (2, 2) => s.source = Some(string(r.bytes()?)?),
            (3, 5) => s.lat = Some(f32::from_bits(r.fixed32()?)),
            (4, 5) => s.lon = Some(f32::from_bits(r.fixed32()?)),
            (5, _) => r.u32s(w, &mut s.children)?,
            (6, 0) => s.parent = Some(r.varint()? as u32),
            (8, 2) => s.platform = Some(string(r.bytes()?)?),
            _ => r.skip(w)?,
        }
    }
    Ok(s)
}

pub const NOT_AVAILABLE: u8 = 1;

pub const IN_SEAT: u8 = 4;
pub const REQUIRES_MINIMAL_TIME: u8 = 3;

#[derive(Clone, Copy)]
pub struct Transfer {
    pub destination: u32,
    pub kind: u8,
    pub min_transfer_time: Option<i32>,
}

#[derive(Default)]
pub struct StopAdjacency {
    pub routes: Vec<u32>,
    pub transfers: Vec<Transfer>,
}

pub struct Route {
    pub id: u32,
    /// [arrival, departure] per trip and stop (minutes)
    times: Vec<u16>,
    pickup_drop_off: Vec<u8>,
    pub stops: Vec<u32>,
    pub service_route: u32,
    pub nb_trips: usize,
}

impl Route {
    pub fn nb_stops(&self) -> usize {
        self.stops.len()
    }
    pub fn offset(&self, trip: u32) -> usize {
        trip as usize * self.stops.len()
    }
    pub fn arrival_at_offset(&self, i: u32, offset: usize) -> i32 {
        i32::from(self.times[(offset + i as usize) * 2])
    }
    pub fn departure_at_offset(&self, i: u32, offset: usize) -> i32 {
        i32::from(self.times[(offset + i as usize) * 2 + 1])
    }
    pub fn arrival_at(&self, i: u32, trip: u32) -> i32 {
        self.arrival_at_offset(i, self.offset(trip))
    }
    pub fn departure_from(&self, i: u32, trip: u32) -> i32 {
        self.departure_at_offset(i, self.offset(trip))
    }
    pub fn drop_off_at_offset(&self, i: u32, offset: usize) -> u8 {
        let g = offset + i as usize;
        let byte = self.pickup_drop_off[g >> 1];
        if g & 1 == 1 { (byte >> 4) & 3 } else { byte & 3 }
    }
    pub fn pick_up_from(&self, i: u32, trip: u32) -> u8 {
        let g = self.offset(trip) + i as usize;
        let byte = self.pickup_drop_off[g >> 1];
        if g & 1 == 1 {
            (byte >> 6) & 3
        } else {
            (byte >> 2) & 3
        }
    }
    pub fn drop_off_at(&self, i: u32, trip: u32) -> u8 {
        self.drop_off_at_offset(i, self.offset(trip))
    }
    /// the first trip departing at stop index `i` at or after `after`, before `before`
    pub fn earliest_trip(&self, i: u32, after: i32, before: Option<u32>) -> Option<u32> {
        if self.nb_trips == 0 {
            return None;
        }
        let mut hi = self.nb_trips as i64 - 1;
        if let Some(b) = before {
            hi = hi.min(i64::from(b) - 1);
        }
        if hi < 0 {
            return None;
        }
        let (mut lo, mut lb) = (0i64, -1i64);
        while lo <= hi {
            let mid = (lo + hi) / 2;
            if self.departure_from(i, mid as u32) < after {
                lo = mid + 1;
            } else {
                lb = mid;
                hi = mid - 1;
            }
        }
        (lb >= 0).then_some(lb as u32)
    }
    /// a stop's indices on the route, in route order (routes are short: a scan)
    pub fn stop_indices(&self, stop: u32) -> impl Iterator<Item = u32> + '_ {
        self.stops
            .iter()
            .enumerate()
            .filter(move |s| *s.1 == stop)
            .map(|s| s.0 as u32)
    }
    pub fn first_index(&self, stop: u32) -> Option<u32> {
        self.stops.iter().position(|&s| s == stop).map(|i| i as u32)
    }
}

/// a trip at a stop of a route
#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
pub struct TripStop {
    pub stop_index: u32,
    pub route: u32,
    pub trip: u32,
}

pub struct ServiceRoute {
    pub kind: u32,
    pub name: String,
}

pub struct Timetable {
    pub stops: Vec<StopAdjacency>,
    pub routes: Vec<Route>,
    pub service_routes: Vec<ServiceRoute>,
    pub continuations: HashMap<TripStop, Vec<TripStop>>,
    pub guaranteed: HashMap<TripStop, Vec<TripStop>>,
}

impl Timetable {
    pub fn decode(b: &[u8]) -> R<Timetable> {
        let mut r = Reader::new(b);
        let mut t = Timetable {
            stops: vec![],
            routes: vec![],
            service_routes: vec![],
            continuations: HashMap::new(),
            guaranteed: HashMap::new(),
        };
        while !r.done() {
            let (f, w) = r.tag()?;
            match (f, w) {
                (1, 2) => t.stops.push(decode_adjacency(r.bytes()?)?),
                (2, 2) => {
                    let id = t.routes.len() as u32;
                    t.routes.push(decode_route(id, r.bytes()?)?);
                }
                (3, 2) => t.service_routes.push(decode_service_route(r.bytes()?)?),
                (4, 2) => decode_trip_transfers(r.bytes()?, &mut t.continuations)?,
                (5, 2) => decode_trip_transfers(r.bytes()?, &mut t.guaranteed)?,
                _ => r.skip(w)?,
            }
        }
        Ok(t)
    }

    pub fn transfers(&self, stop: u32) -> &[Transfer] {
        &self.stops[stop as usize].transfers
    }

    pub fn routes_through(&self, stop: u32) -> impl Iterator<Item = &Route> {
        self.stops
            .get(stop as usize)
            .into_iter()
            .flat_map(|s| s.routes.iter().filter_map(|&r| self.routes.get(r as usize)))
    }

    pub fn is_guaranteed(&self, from: TripStop, to: TripStop) -> bool {
        self.guaranteed.get(&from).is_some_and(|l| l.contains(&to))
    }
}

fn decode_adjacency(b: &[u8]) -> R<StopAdjacency> {
    let mut r = Reader::new(b);
    let mut s = StopAdjacency::default();
    while !r.done() {
        let (f, w) = r.tag()?;
        match (f, w) {
            (1, _) => r.u32s(w, &mut s.routes)?,
            (2, 2) => {
                let mut t = Reader::new(r.bytes()?);
                let mut x = Transfer {
                    destination: 0,
                    kind: 0,
                    min_transfer_time: None,
                };
                while !t.done() {
                    let (f, w) = t.tag()?;
                    match (f, w) {
                        (1, 0) => x.destination = t.varint()? as u32,
                        (2, 0) => x.kind = t.varint()? as u8,
                        (3, 0) => x.min_transfer_time = Some(t.varint()? as i32),
                        _ => t.skip(w)?,
                    }
                }
                if !(1..=4).contains(&x.kind) {
                    return Err("unspecified transfer type");
                }
                s.transfers.push(x);
            }
            _ => r.skip(w)?,
        }
    }
    Ok(s)
}

fn decode_route(id: u32, b: &[u8]) -> R<Route> {
    let mut r = Reader::new(b);
    let (mut times, mut pd, mut stops, mut service_route) = (vec![], vec![], vec![], 0);
    while !r.done() {
        let (f, w) = r.tag()?;
        match (f, w) {
            (1, 2) => {
                times = r
                    .bytes()?
                    .as_chunks::<2>()
                    .0
                    .iter()
                    .map(|c| u16::from_le_bytes([c[0], c[1]]))
                    .collect()
            }
            (2, 2) => pd = r.bytes()?.to_vec(),
            (3, 2) => {
                stops = r
                    .bytes()?
                    .as_chunks::<4>()
                    .0
                    .iter()
                    .map(|c| u32::from_le_bytes([c[0], c[1], c[2], c[3]]))
                    .collect()
            }
            (4, 0) => service_route = r.varint()? as u32,
            _ => r.skip(w)?,
        }
    }
    let nb_trips = if stops.is_empty() {
        0
    } else {
        times.len() / (stops.len() * 2)
    };
    Ok(Route {
        id,
        times,
        pickup_drop_off: pd,
        stops,
        service_route,
        nb_trips,
    })
}

fn decode_service_route(b: &[u8]) -> R<ServiceRoute> {
    let mut r = Reader::new(b);
    let mut s = ServiceRoute {
        kind: 0,
        name: String::new(),
    };
    while !r.done() {
        let (f, w) = r.tag()?;
        match (f, w) {
            (1, 0) => s.kind = r.varint()? as u32,
            (2, 2) => s.name = string(r.bytes()?)?,
            _ => r.skip(w)?,
        }
    }
    Ok(s)
}

fn decode_trip_stop(b: &[u8]) -> R<TripStop> {
    let mut r = Reader::new(b);
    let mut t = TripStop {
        stop_index: 0,
        route: 0,
        trip: 0,
    };
    while !r.done() {
        let (f, w) = r.tag()?;
        match (f, w) {
            (1, 0) => t.stop_index = r.varint()? as u32,
            (2, 0) => t.route = r.varint()? as u32,
            (3, 0) => t.trip = r.varint()? as u32,
            _ => r.skip(w)?,
        }
    }
    Ok(t)
}

fn decode_trip_transfers(b: &[u8], out: &mut HashMap<TripStop, Vec<TripStop>>) -> R<()> {
    let mut r = Reader::new(b);
    let mut origin = TripStop {
        stop_index: 0,
        route: 0,
        trip: 0,
    };
    let mut dests = vec![];
    while !r.done() {
        let (f, w) = r.tag()?;
        match (f, w) {
            (1, 2) => origin = decode_trip_stop(r.bytes()?)?,
            (2, 2) => dests.push(decode_trip_stop(r.bytes()?)?),
            _ => r.skip(w)?,
        }
    }
    out.insert(origin, dests);
    Ok(())
}
