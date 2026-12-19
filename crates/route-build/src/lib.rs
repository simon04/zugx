//! route:build's routing data for the journey search (minotor's stops.bin and <day>.bin) from the
//! routing GTFS tables, as WebAssembly run by packages/route/src/build.ts (no Rust toolchain needed
//! there: the .wasm is committed, `vp run route:wasm` rebuilds it).
//!
//! Ported from minotor 13.0.5 (https://github.com/aubryio/minotor), MIT License,
//! Copyright (c) 2024-2026 Aubry Cholleton; with kdbush 4.1.0, geokdbush 2.1.0 and tinyqueue 3.0.0
//! (ISC License, Copyright (c) Vladimir Agafonkin).
pub mod csv;
pub mod gtfs;
pub mod kd;
pub mod proto;

use std::cell::RefCell;

thread_local! {
    static TABLES: RefCell<Vec<Vec<u8>>> = const { RefCell::new(Vec::new()) };
    static FEED: RefCell<Option<gtfs::Feed>> = const { RefCell::new(None) };
    static OUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

/// memory for the caller to copy a table into (taken over by `table`)
#[unsafe(no_mangle)]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    let mut v = Vec::<u8>::with_capacity(len);
    let p = v.as_mut_ptr();
    std::mem::forget(v);
    p
}

/// adds the next table (stops, routes, trips, stop_times, calendar_dates: CSV text)
///
/// # Safety
/// `ptr`/`len` must come from `alloc` and hold the table
#[unsafe(no_mangle)]
pub unsafe extern "C" fn table(ptr: *mut u8, len: usize) {
    let b = unsafe { Vec::from_raw_parts(ptr, len, len) };
    TABLES.with(|t| t.borrow_mut().push(b));
}

/// parses the five tables given; 1 if they are UTF-8
#[unsafe(no_mangle)]
pub extern "C" fn parse() -> u32 {
    let t = TABLES.with(|t| std::mem::take(&mut *t.borrow_mut()));
    let s: Vec<&str> = match t.iter().map(|b| std::str::from_utf8(b)).collect::<Result<_, _>>() {
        Ok(s) => s,
        Err(_) => return 0,
    };
    if s.len() != 5 {
        return 0;
    }
    let feed = gtfs::Feed::parse(s[0], s[1], s[2], s[3], s[4]);
    FEED.with(|f| *f.borrow_mut() = Some(feed));
    1
}

fn set_out(b: Vec<u8>) -> *const u8 {
    OUT.with(|o| {
        *o.borrow_mut() = b;
        o.borrow().as_ptr()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn out_len() -> usize {
    OUT.with(|o| o.borrow().len())
}

/// stops.bin
#[unsafe(no_mangle)]
pub extern "C" fn stops_bin() -> *const u8 {
    let b = FEED.with(|f| f.borrow().as_ref().map(|f| f.stops_bin()).unwrap_or_default());
    set_out(b)
}

/// the timetable of a day (YYYYMMDD as a number); empty output if it failed
#[unsafe(no_mangle)]
pub extern "C" fn timetable(date: f64) -> *const u8 {
    let b = FEED.with(|f| {
        f.borrow()
            .as_ref()
            .map(|f| f.timetable(date).unwrap_or_default())
            .unwrap_or_default()
    });
    set_out(b)
}
