//! Journey search on the timetable (Live off) in the browser, as WebAssembly: the routing data
//! of `vp run route:build` (minotor's stops.bin and <day>.bin) decoded, and minotor's range
//! RAPTOR ported (apps/web/src/lib/timetable-routing.ts calls it; route-wasm.ts loads it).
//!
//! Ported from minotor 13.0.5 (https://github.com/aubryio/minotor), MIT License,
//! Copyright (c) 2024-2026 Aubry Cholleton.
//!
//! The interface is plain exports over the module's memory (no bindings generator): the caller
//! copies a file into memory from `alloc`, `load_stops` / `load_day` decode it; results are JSON
//! in an output buffer (`out_ptr`, `out_len`).

pub mod data;
pub mod router;

use data::{Stops, Timetable};
use router::{Leg, Options, Router};
use std::cell::RefCell;

thread_local! {
    static STOPS: RefCell<Option<Stops>> = const { RefCell::new(None) };
    static DAYS: RefCell<Vec<Option<Timetable>>> = const { RefCell::new(Vec::new()) };
    static OUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

fn json_str(out: &mut String, s: &str) {
    out.push('"');
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
}

/// a number as JavaScript prints it
fn json_num(out: &mut String, x: f64) {
    out.push_str(ryu_js::Buffer::new().format(x));
}

fn set_out(s: String) -> *const u8 {
    OUT.with(|o| {
        let mut o = o.borrow_mut();
        *o = s.into_bytes();
        o.as_ptr()
    })
}

/// memory for the caller to copy a file into (freed by the load functions)
#[unsafe(no_mangle)]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    let mut v = Vec::<u8>::with_capacity(len);
    let p = v.as_mut_ptr();
    std::mem::forget(v);
    p
}

unsafe fn take(ptr: *mut u8, len: usize) -> Vec<u8> {
    unsafe { Vec::from_raw_parts(ptr, len, len) }
}

#[unsafe(no_mangle)]
pub extern "C" fn out_len() -> usize {
    OUT.with(|o| o.borrow().len())
}

/// decodes stops.bin; 1 if it worked
///
/// # Safety
/// `ptr`/`len` must come from `alloc` and hold the file
#[unsafe(no_mangle)]
pub unsafe extern "C" fn load_stops(ptr: *mut u8, len: usize) -> u32 {
    let b = unsafe { take(ptr, len) };
    match Stops::decode(&b) {
        Ok(s) => {
            STOPS.with(|x| *x.borrow_mut() = Some(s));
            1
        }
        Err(_) => 0,
    }
}

/// decodes a day's timetable; its handle (≥ 1), 0 if it failed
///
/// # Safety
/// `ptr`/`len` must come from `alloc` and hold the file
#[unsafe(no_mangle)]
pub unsafe extern "C" fn load_day(ptr: *mut u8, len: usize) -> u32 {
    let b = unsafe { take(ptr, len) };
    match Timetable::decode(&b) {
        Ok(t) => DAYS.with(|d| {
            let mut d = d.borrow_mut();
            d.push(Some(t));
            d.len() as u32
        }),
        Err(_) => 0,
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn free_day(handle: u32) {
    DAYS.with(|d| {
        if let Some(x) = d.borrow_mut().get_mut(handle as usize - 1) {
            *x = None;
        }
    });
}

/// the stops as JSON: [[name, source id, lat, lon, parent, platform], …] (index = stop id;
/// absent values null)
#[unsafe(no_mangle)]
pub extern "C" fn stops_json() -> *const u8 {
    let s = STOPS.with(|s| {
        let s = s.borrow();
        let mut out = String::from("[");
        for (i, st) in s
            .as_ref()
            .map_or(&[][..], |s| s.stops.as_slice())
            .iter()
            .enumerate()
        {
            if i > 0 {
                out.push(',');
            }
            out.push('[');
            json_str(&mut out, &st.name);
            out.push(',');
            match &st.source {
                Some(x) => json_str(&mut out, x),
                None => out.push_str("null"),
            }
            for v in [st.lat, st.lon] {
                out.push(',');
                match v {
                    Some(x) => json_num(&mut out, f64::from(x)),
                    None => out.push_str("null"),
                }
            }
            out.push(',');
            match st.parent {
                Some(p) => out.push_str(&p.to_string()),
                None => out.push_str("null"),
            }
            out.push(',');
            match &st.platform {
                Some(x) => json_str(&mut out, x),
                None => out.push_str("null"),
            }
            out.push(']');
        }
        out.push(']');
        out
    });
    set_out(s)
}

/// the source stop id's stop, -1 if unknown
///
/// # Safety
/// `ptr`/`len` must come from `alloc` and hold the id (UTF-8)
#[unsafe(no_mangle)]
pub unsafe extern "C" fn stop_by_source(ptr: *mut u8, len: usize) -> i32 {
    let b = unsafe { take(ptr, len) };
    let id = String::from_utf8_lossy(&b);
    STOPS.with(|s| {
        s.borrow()
            .as_ref()
            .and_then(|s| s.by_source(&id))
            .map_or(-1, |x| x as i32)
    })
}

/// all Pareto-optimal journeys (minotor's rangeRoute, then routes()) as JSON:
/// [{"dep":…,"arr":…,"legs":[[from, to, name, dep, arr], …]}, …], vehicle legs only
#[unsafe(no_mangle)]
pub extern "C" fn range_route(
    day: u32,
    from: u32,
    to: u32,
    earliest: i32,
    latest: i32,
    max_transfers: u32,
    min_transfer_time: i32,
) -> *const u8 {
    let s = STOPS.with(|s| {
        DAYS.with(|d| {
            let s = s.borrow();
            let d = d.borrow();
            let (Some(stops), Some(Some(tt))) = (s.as_ref(), d.get(day as usize - 1)) else {
                return "[]".to_string();
            };
            let o = Options {
                max_transfers: max_transfers as usize,
                min_transfer_time,
            };
            let journeys = Router::new(tt, stops).range_route(from, to, earliest, latest, &o);
            let mut out = String::from("[");
            for (i, j) in journeys.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                out.push_str(&format!("{{\"dep\":{},\"arr\":{},\"legs\":[", j.dep, j.arr));
                let mut first = true;
                for l in &j.legs {
                    if let Leg::Vehicle {
                        from,
                        to,
                        name,
                        dep,
                        arr,
                    } = l
                    {
                        if !first {
                            out.push(',');
                        }
                        first = false;
                        out.push_str(&format!("[{from},{to},"));
                        json_str(&mut out, name);
                        out.push_str(&format!(",{dep},{arr}]"));
                    }
                }
                out.push_str("]}");
            }
            out.push(']');
            out
        })
    });
    set_out(s)
}

/// the day's routes as JSON: [[name, nb trips], …] (index = route id)
#[unsafe(no_mangle)]
pub extern "C" fn routes_json(day: u32) -> *const u8 {
    let s = DAYS.with(|d| {
        let d = d.borrow();
        let Some(Some(tt)) = d.get(day as usize - 1) else {
            return "[]".to_string();
        };
        let mut out = String::from("[");
        for (i, r) in tt.routes.iter().enumerate() {
            if i > 0 {
                out.push(',');
            }
            out.push('[');
            json_str(
                &mut out,
                tt.service_routes
                    .get(r.service_route as usize)
                    .map_or("", |s| s.name.as_str()),
            );
            out.push_str(&format!(",{}]", r.nb_trips));
        }
        out.push(']');
        out
    });
    set_out(s)
}

/// a route's stops and times as JSON: {"stops":[…],"times":[[arr, dep, arr, dep, …] per trip]}
#[unsafe(no_mangle)]
pub extern "C" fn route_json(day: u32, route: u32) -> *const u8 {
    let s = DAYS.with(|d| {
        let d = d.borrow();
        let Some(Some(tt)) = d.get(day as usize - 1) else {
            return "null".to_string();
        };
        let Some(r) = tt.routes.get(route as usize) else {
            return "null".to_string();
        };
        let stops: Vec<String> = r.stops.iter().map(u32::to_string).collect();
        let mut out = format!("{{\"stops\":[{}],\"times\":[", stops.join(","));
        for t in 0..r.nb_trips as u32 {
            if t > 0 {
                out.push(',');
            }
            let times: Vec<String> = (0..r.nb_stops() as u32)
                .map(|i| format!("{},{}", r.arrival_at(i, t), r.departure_from(i, t)))
                .collect();
            out.push_str(&format!("[{}]", times.join(",")));
        }
        out.push_str("]}");
        out
    });
    set_out(s)
}
