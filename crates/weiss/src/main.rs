//! `weiss`: blank-sheet timetable experiments for docs/weisser-fahrplan.md.
//!
//! ```sh
//! cargo run --release -p zugx-weiss -- pesp packages/netz/data/netz.toml --out /tmp/weiss
//! ```

mod basemap;
mod check;
mod durch;
mod figures;
mod grow;
mod minutes;
mod model;
mod opt;
mod scenario;
mod speed;
mod svg;
mod taktmap;
mod travel;

use opt::{Params, Problem};
use rayon::prelude::*;
use std::path::PathBuf;

fn arg(args: &[String], name: &str) -> Option<String> {
    args.iter()
        .position(|a| a == name)
        .and_then(|i| args.get(i + 1).cloned())
}

fn params(args: &[String]) -> Params {
    let mut p = Params::default();
    if let Some(v) = arg(args, "--iter") {
        p.iterations = v.parse().unwrap();
    }
    if let Some(v) = arg(args, "--restarts") {
        p.restarts = v.parse().unwrap();
    }
    if let Some(v) = arg(args, "--vehicle") {
        p.w_vehicle = v.parse().unwrap();
    }
    if args.iter().any(|a| a == "--sym") {
        p.sym = true;
    }
    if let Some(v) = arg(args, "--headway-weight") {
        p.w_headway = v.parse().unwrap();
    }
    if let Some(v) = arg(args, "--t0") {
        p.t0 = v.parse().unwrap();
    }
    if args.iter().any(|a| a == "--free-border") {
        p.fix_border = false;
    }
    p
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.iter().any(|a| a == "--strict-takt") {
        model::STRICT.store(1, std::sync::atomic::Ordering::Relaxed);
    }
    if args.iter().any(|a| a == "--coarse") {
        travel::COARSE.store(1, std::sync::atomic::Ordering::Relaxed);
    }
    if let Some(v) = arg(&args, "--penalty") {
        travel::PENALTY.store(v.parse().unwrap(), std::sync::atomic::Ordering::Relaxed);
    }
    match args.first().map(String::as_str) {
        Some("pesp") => pesp(&args),
        Some("check") => check_cmd(&args),
        Some("explore") => explore(&args),
        Some("minutes") => minutes_cmd(&args),
        Some("travel") => travel_cmd(&args),
        Some("knots") => knots_cmd(&args),
        Some("scenarios") => scenarios_cmd(&args),
        Some("durch") => durch_cmd(&args),
        Some("angebot") => angebot_cmd(&args),
        Some("speed") => speed_cmd(&args),
        Some("bench") => {
            let net = model::load(&args[1]);
            let prob = Problem::new(&net, params(&args));
            let mut tr = travel::Travel::new(&net, prob.p.mct);
            if let Some(v) = arg(&args, "--step") {
                tr.step = v.parse().unwrap();
            }
            let today = prob.today();
            let t = std::time::Instant::now();
            let m = tr.matrix(&net, &today);
            let pairs = m
                .iter()
                .flatten()
                .filter(|t| **t > 0.0 && **t < travel::WINDOW as f64)
                .count();
            println!(
                "{} nodes, {} directions, {pairs} connected pairs: mean travel time today {:.2}′, one evaluation {:.1} ms",
                net.nodes.len(),
                net.dirs.len(),
                tr.mean(&m),
                t.elapsed().as_secs_f64() * 1000.0
            );
            // nodes that reach or are reached by the fewest others (islands, gaps)
            if args.iter().any(|a| a == "--unreached") {
                let n = net.nodes.len();
                let mut miss: Vec<(usize, usize)> = (0..n)
                    .map(|u| {
                        let c = (0..n)
                            .filter(|&v| {
                                v != u
                                    && (m[u][v] >= travel::WINDOW as f64 || m[v][u] >= travel::WINDOW as f64)
                            })
                            .count();
                        (c, u)
                    })
                    .filter(|x| x.0 > 0)
                    .collect();
                miss.sort_by(|a, b| b.cmp(a));
                for (c, u) in miss.iter().take(40) {
                    println!("{c:4} {}", net.nodes[*u].name);
                }
            }
        }
        Some("rails") => {
            // add the cross-border rails to maps drawn without them: after the last base-map rail
            let root = arg(&args, "--root").unwrap_or_else(|| ".".into());
            let extra = basemap::cross_border_paths(&root);
            let rail = r##"stroke="#cfcfcf" stroke-width="1"/>"##;
            for f in args.iter().skip(2).filter(|a| a.ends_with(".svg")) {
                let s = std::fs::read_to_string(f).unwrap();
                if s.contains(&extra) {
                    continue;
                }
                let Some(i) = s.rfind(rail) else { continue };
                let i = i + rail.len();
                std::fs::write(f, format!("{}{extra}{}", &s[..i], &s[i..])).unwrap();
                eprintln!("{f}");
            }
        }
        Some("taktmap") => {
            let root = arg(&args, "--root").unwrap_or_else(|| ".".into());
            let out = PathBuf::from(arg(&args, "--out").unwrap_or_else(|| "/tmp/weiss".into()));
            std::fs::create_dir_all(&out).unwrap();
            // --netz DIR: the day's models (netz-tag.sh) with their density.toml
            let dir = arg(&args, "--netz").unwrap_or_else(|| format!("{root}/packages/netz/data"));
            let density = format!("{dir}/density.toml");
            let day = std::fs::read_to_string(&density)
                .ok()
                .and_then(|t| t.parse::<toml::Table>().ok())
                .and_then(|t| t.get("day").and_then(|d| d.as_str()).map(String::from))
                .unwrap_or_default();
            let segs = taktmap::load(&root, &density);
            let base = basemap::load(&root);
            std::fs::write(
                out.join("takt-km.svg"),
                taktmap::map(
                    &base,
                    &segs,
                    &format!("Grundtakt je Streckenkilometer heute ({day})"),
                    "Alle Personenzüge der österreichischen Fahrplandaten (auch der Korridor über Rosenheim), Takt aus der Zugdichte, gezeichnet an den km-Steinen der VzG-Strecken.",
                ),
            )
            .unwrap();
            eprintln!("{} km", segs.len());
        }
        _ => {
            eprintln!(
                "usage: weiss pesp <netz.toml> [--out dir] [--iter n] [--restarts n] [--vehicle w] [--free-border]"
            );
            std::process::exit(2);
        }
    }
}

fn pesp(args: &[String]) {
    let net = model::load(&args[1]);
    let p = params(args);
    let out = PathBuf::from(arg(args, "--out").unwrap_or_else(|| "/tmp/weiss".into()));
    std::fs::create_dir_all(&out).unwrap();
    let prob = Problem::new(&net, p.clone());
    let nt = prob.terms.len();
    eprintln!(
        "{} nodes, {} lines, {} directions ({} movable), {} terms, irregular {}",
        net.nodes.len(),
        net.lines.len(),
        net.dirs.len(),
        prob.movable.iter().filter(|&&m| m).count(),
        nt,
        net.irregular.len()
    );
    let today = prob.today();
    let mt = prob.metrics(&today);
    let t = std::time::Instant::now();
    let runs: Vec<(String, Vec<i32>, f64)> = (0..p.restarts * 2)
        .into_par_iter()
        .map(|k| {
            let (name, start) = if k % 2 == 0 {
                ("heute", today.clone())
            } else {
                ("weiss", prob.random(k as u64 + 1))
            };
            let (o, c) = prob.anneal(&start, k as u64 + 7);
            (name.to_string(), o, c)
        })
        .collect();
    eprintln!("annealing {:.1} s", t.elapsed().as_secs_f64());
    println!(
        "| Lösung | Kosten | Ø Umsteigewartezeit | Anschlüsse ≤ {}′ | Fahrzeuge | Konflikte (min) |",
        p.mct + 5
    );
    println!("| --- | --- | --- | --- | --- | --- |");
    let row = |name: &str, m: &opt::Metrics| {
        println!(
            "| {name} | {:.0} | {:.1}′ | {:.0} % | {:.0} | {} ({:.0}) |",
            m.cost,
            m.avg_wait(),
            100.0 * m.good_share(),
            m.vehicles,
            m.conflicts,
            m.conflict_min
        )
    };
    row("heute", &mt);
    let mut best: Option<&(String, Vec<i32>, f64)> = None;
    for r in &runs {
        if best.is_none_or(|b| r.2 < b.2) {
            best = Some(r);
        }
    }
    for kind in ["heute", "weiss"] {
        let costs: Vec<f64> = runs.iter().filter(|r| r.0 == kind).map(|r| r.2).collect();
        let b = runs
            .iter()
            .filter(|r| r.0 == kind)
            .min_by(|a, b| a.2.total_cmp(&b.2))
            .unwrap();
        row(
            &format!("ab {kind}, beste von {}", costs.len()),
            &prob.metrics(&b.1),
        );
        eprintln!(
            "{kind}: min {:.0} median {:.0} max {:.0}",
            costs.iter().cloned().fold(f64::INFINITY, f64::min),
            median(&costs),
            costs.iter().cloned().fold(0.0, f64::max)
        );
    }
    let best = best.unwrap();
    let j = serde_json::json!({
        "params": format!("{:?}", p),
        "today": today,
        "best": best.1,
        "runs": runs.iter().map(|r| serde_json::json!({"start": r.0, "cost": r.2, "offsets": r.1})).collect::<Vec<_>>(),
    });
    std::fs::write(out.join("pesp.json"), serde_json::to_string(&j).unwrap()).unwrap();
    std::fs::write(
        out.join("model-heute.json"),
        net.to_json(&today, "heute").to_string(),
    )
    .unwrap();
    std::fs::write(
        out.join("model-weiss.json"),
        net.to_json(&best.1, "weiß").to_string(),
    )
    .unwrap();
    // nodes with the most stopping events
    let mut nodes: Vec<usize> = (0..net.nodes.len()).filter(|&n| !net.nodes[n].border).collect();
    nodes.sort_by_key(|&n| std::cmp::Reverse(figures::events(&net, &today, n).len()));
    nodes.truncate(arg(args, "--clocks").map(|v| v.parse().unwrap()).unwrap_or(12));
    let (mut st, mut sb) = (0.0, 0.0);
    for &n in &nodes {
        let a = figures::knot_share(&figures::events(&net, &today, n));
        let b = figures::knot_share(&figures::events(&net, &best.1, n));
        eprintln!(
            "  {:24} heute {:3.0} % @:{:02}  weiß {:3.0} % @:{:02}",
            net.nodes[n].name,
            100.0 * a.1,
            a.0,
            100.0 * b.1,
            b.0
        );
        st += a.1;
        sb += b.1;
    }
    eprintln!(
        "  Mittel Knotenanteil: heute {:.0} %, weiß {:.0} %",
        100.0 * st / nodes.len() as f64,
        100.0 * sb / nodes.len() as f64
    );
    let title = arg(args, "--title").unwrap_or_else(|| "Knotenuhren: heute und weiß".into());
    std::fs::write(
        out.join("knotenuhren.svg"),
        figures::knot_clocks(&net, &nodes, &today, &best.1, "heute", "weiß", &title),
    )
    .unwrap();
}

fn median(v: &[f64]) -> f64 {
    let mut s = v.to_vec();
    s.sort_by(f64::total_cmp);
    s[s.len() / 2]
}

fn check_cmd(args: &[String]) {
    let net = model::load(&args[1]);
    let p = params(args);
    let out = PathBuf::from(arg(args, "--out").unwrap_or_else(|| "/tmp/weiss".into()));
    std::fs::create_dir_all(&out).unwrap();
    let prob = Problem::new(&net, p.clone());
    let today = prob.today();
    let edges = check::itf_edges(&net, p.mct);
    let base = basemap::load(&arg(args, "--root").unwrap_or_else(|| ".".into()));
    let svg = check::itf_map(
        &net,
        &base,
        &edges,
        "ITF-Kantencheck: Fernverkehr und REX/CJX, heute",
        &format!(
            "Schnellste haltende Fahrt je Knotenpaar (Netzgrafik {}). Eine Kante passt in den ITF, wenn Fahrzeit + 4′ Umsteigen ein Vielfaches von 30′ ist.",
            net.day
        ),
    );
    std::fs::write(out.join("itf-kanten.svg"), svg).unwrap();
    let mut md = String::from(
        "## ITF-Kantencheck\n\n| Kante | schnellste Fahrt | Gattung | Abweichung |\n| --- | --- | --- | --- |\n",
    );
    let mut sorted: Vec<_> = edges.iter().collect();
    sorted.sort_by_key(|e| -e.dev);
    for e in &sorted {
        md.push_str(&format!(
            "| {} – {} | {}′ | {} | {:+}′ |\n",
            net.nodes[e.a].name, net.nodes[e.b].name, e.t, e.cat, e.dev
        ));
    }
    let fit = edges.iter().filter(|e| e.dev.abs() <= 2).count();
    md.push_str(&format!(
        "\n{} Kanten, {} passen auf ±2′, {} sind 3–15′ zu lang, {} haben 3–14′ Luft.\n\n",
        edges.len(),
        fit,
        edges.iter().filter(|e| e.dev > 2).count(),
        edges.iter().filter(|e| e.dev < -2).count()
    ));
    md.push_str(&check::report(&net, &prob, &today));
    md.push_str("### Taktlücken (Fernverkehr + REX/CJX zusammen)\n\n");
    md.push_str(&check::uneven(&net, &today, &[0, 1]));
    std::fs::write(out.join("check.md"), &md).unwrap();
    println!("{md}");
}

/// path dependence: many blank-sheet starts and the incremental construction in different orders
fn explore(args: &[String]) {
    let net = model::load(&args[1]);
    let p = params(args);
    let out = PathBuf::from(arg(args, "--out").unwrap_or_else(|| "/tmp/weiss".into()));
    let name = arg(args, "--name").unwrap_or_else(|| "Österreich".into());
    std::fs::create_dir_all(&out).unwrap();
    let prob = Problem::new(&net, p.clone());
    let n: usize = arg(args, "--n").map(|v| v.parse().unwrap()).unwrap_or(48);
    let today = prob.today();
    let c_today = prob.cost(&today);
    let t = std::time::Instant::now();
    let from_today: Vec<f64> = (0..8)
        .into_par_iter()
        .map(|k| prob.anneal(&today, 100 + k as u64).1)
        .collect();
    let from_random: Vec<(f64, Vec<i32>)> = (0..n)
        .into_par_iter()
        .map(|k| {
            let (o, c) = prob.anneal(&prob.random(1000 + k as u64), 2000 + k as u64);
            (c, o)
        })
        .collect();
    let planner = grow::planner_order(&prob, false);
    let reverse = grow::planner_order(&prob, true);
    let (o_pl, steps_pl) = grow::grow(&prob, &planner);
    let (o_rv, steps_rv) = grow::grow(&prob, &reverse);
    let random_orders: Vec<(Vec<grow::Step>, f64, f64)> = (0..n)
        .into_par_iter()
        .map(|k| {
            let mut ord = planner.clone();
            let mut rng = opt::Rng(0xABCDEF + k as u64 * 7919);
            for i in (1..ord.len()).rev() {
                ord.swap(i, rng.below(i + 1));
            }
            let (o, steps) = grow::grow(&prob, &ord);
            let c = prob.cost(&o);
            let (_, c2) = prob.anneal(&o, 3000 + k as u64);
            (steps, c, c2)
        })
        .collect();
    let pl_sa = prob.anneal(&o_pl, 77).1;
    let rv_sa = prob.anneal(&o_rv, 78).1;
    eprintln!("explore {:.1} s", t.elapsed().as_secs_f64());
    let rows: Vec<(String, Vec<f64>, usize)> = vec![
        ("heute (Netzgrafik)".into(), vec![c_today], 1),
        ("Suche ab heute".into(), from_today.clone(), 0),
        (
            format!("Suche ab Zufall ({n})"),
            from_random.iter().map(|r| r.0).collect(),
            0,
        ),
        ("Aufbau: Fernverkehr zuerst".into(), vec![prob.cost(&o_pl)], 2),
        ("  … danach Suche".into(), vec![pl_sa], 0),
        ("Aufbau: Regionalverkehr zuerst".into(), vec![prob.cost(&o_rv)], 2),
        ("  … danach Suche".into(), vec![rv_sa], 0),
        (
            format!("Aufbau: Zufallsreihenfolge ({n})"),
            random_orders.iter().map(|r| r.1).collect(),
            2,
        ),
        (
            "  … danach Suche".into(),
            random_orders.iter().map(|r| r.2).collect(),
            0,
        ),
    ];
    let fmt = |v: f64| format!("{:.0}", v / 1000.0);
    std::fs::write(
        out.join("pfadabhaengigkeit.svg"),
        figures::strip(
            &format!("Wie stark hängt das Ergebnis vom Start ab? ({name})"),
            "Kosten = gewichtete Umsteigewartezeit + 60 je Fahrzeug + Konfliktstrafen; kleiner ist besser. Strich: bester Wert der Zeile.",
            "Kosten (Tausend)",
            &rows,
            &fmt,
        ),
    )
    .unwrap();
    // growth curves
    let curve = |st: &[grow::Step]| -> Vec<(f64, f64)> {
        st.iter()
            .enumerate()
            .map(|(i, s)| ((i + 1) as f64, 100.0 * s.good))
            .collect()
    };
    let len = steps_pl.len();
    let median: Vec<(f64, f64)> = (0..len)
        .map(|i| {
            let mut v: Vec<f64> = random_orders
                .iter()
                .filter_map(|r| r.0.get(i).map(|s| 100.0 * s.good))
                .collect();
            v.sort_by(f64::total_cmp);
            ((i + 1) as f64, v[v.len() / 2])
        })
        .collect();
    std::fs::write(
        out.join("aufbau.svg"),
        figures::lines(
            &format!("Weißes Blatt: Anschlussquote beim schrittweisen Aufbau ({name})"),
            "Linien einzeln eingefügt, jede zur besten Minute für die schon gelegten. Anteil der Umsteigegewichte mit ≤ 5′ Wartezeit über der Mindestumsteigezeit.",
            "gelegte Linien",
            "gute Anschlüsse (%)",
            &[
                ("Fernverkehr zuerst".into(), curve(&steps_pl), 0),
                ("Regionalverkehr zuerst".into(), curve(&steps_rv), 1),
                ("Zufallsreihenfolge (Median)".into(), median.clone(), 2),
            ],
            {
                let top = curve(&steps_pl)
                    .iter()
                    .chain(curve(&steps_rv).iter())
                    .chain(median.iter())
                    .map(|p| p.1)
                    .fold(0.0, f64::max);
                ((top / 10.0).ceil() * 10.0 + 10.0).min(100.0)
            },
            &|v| format!("{v:.0}"),
        ),
    )
    .unwrap();
    let med = |v: &mut Vec<f64>| {
        v.sort_by(f64::total_cmp);
        v[v.len() / 2]
    };
    let mut fr: Vec<f64> = from_random.iter().map(|r| r.0).collect();
    let mut ro: Vec<f64> = random_orders.iter().map(|r| r.1).collect();
    let mut ro2: Vec<f64> = random_orders.iter().map(|r| r.2).collect();
    println!("| {name} | Kosten |\n| --- | --- |");
    println!("| heute | {c_today:.0} |");
    println!(
        "| Suche ab heute (beste von 8) | {:.0} |",
        from_today.iter().cloned().fold(f64::INFINITY, f64::min)
    );
    println!(
        "| Suche ab Zufall, Median / beste von {n} | {:.0} / {:.0} |",
        med(&mut fr.clone()),
        fr.iter().cloned().fold(f64::INFINITY, f64::min)
    );
    println!(
        "| Aufbau Fernverkehr zuerst / danach Suche | {:.0} / {pl_sa:.0} |",
        prob.cost(&o_pl)
    );
    println!(
        "| Aufbau Regionalverkehr zuerst / danach Suche | {:.0} / {rv_sa:.0} |",
        prob.cost(&o_rv)
    );
    println!(
        "| Aufbau Zufallsreihenfolge, Median / danach Suche | {:.0} / {:.0} |",
        med(&mut ro),
        med(&mut ro2)
    );
    let _ = &mut fr;
}

fn minutes_cmd(args: &[String]) {
    let net = model::load(&args[1]);
    let p = params(args);
    let out = PathBuf::from(arg(args, "--out").unwrap_or_else(|| "/tmp/weiss".into()));
    std::fs::create_dir_all(&out).unwrap();
    let m: i32 = arg(args, "--minutes").map(|v| v.parse().unwrap()).unwrap_or(3);
    let seeds: u64 = arg(args, "--seeds").map(|v| v.parse().unwrap()).unwrap_or(8);
    if args.iter().any(|a| a == "--pax") {
        let prob = Problem::new(&net, p.clone());
        let tr = travel::Travel::new(&net, p.mct);
        let pax = travel::Pax::new(&prob, &tr);
        let start = pax.search(&prob.today(), 4, 1);
        let (_, j0, mut gains) = minutes::run_pax(&net, &p, m, &start);
        gains.sort_by(|a, b| b.total.total_cmp(&a.total));
        let mut md = format!(
            "Basis: Reisezeitoptimum, J = {j0:.2}.\n\n| Abschnitt | Fahrten | Reisezeitgewinn ohne neue Lage | mit neuer Lage | Anteil Netzgrafik |\n| --- | --- | --- | --- | --- |\n"
        );
        for g in &gains {
            md.push_str(&format!(
                "| {} – {} | {} | {:+.2}′ | {:+.2}′ | {:+.2}′ |\n",
                net.nodes[g.a].name,
                net.nodes[g.b].name,
                g.runs,
                g.direct,
                g.total,
                g.total - g.direct
            ));
        }
        std::fs::write(out.join("minuten-reisezeit.md"), &md).unwrap();
        println!("{md}");
        let base = basemap::load(&arg(args, "--root").unwrap_or_else(|| ".".into()));
        std::fs::write(
            out.join("minuten-reisezeit.svg"),
            minutes::pax_map(
                &net,
                &base,
                &gains,
                &format!("Wo ist eine Minute für die Fahrgäste am meisten wert? {m}′ schneller je Abschnitt"),
                "Mittlere Reisezeit zwischen allen Knoten (Gewicht Linienzahl × Linienzahl), Linien danach neu gelegt. Ausgangspunkt: Reisezeitoptimum (symmetrisch).",
            ),
        )
        .unwrap();
        return;
    }
    let t = std::time::Instant::now();
    let (c_base, v_base, mut gains) = minutes::run(&net, &p, m, seeds);
    eprintln!("minutes {:.1} s", t.elapsed().as_secs_f64());
    gains.sort_by(|a, b| b.gain.total_cmp(&a.gain));
    let mut md = format!(
        "Basis (optimiert): Kosten {c_base:.0}, {v_base:.0} Fahrzeuge.\n\n| Abschnitt | Fahrten | Kostengewinn | Fahrzeuge |\n| --- | --- | --- | --- |\n"
    );
    for g in &gains {
        md.push_str(&format!(
            "| {} – {} | {} | {:+.0} | {:+.0} |\n",
            net.nodes[g.a].name, net.nodes[g.b].name, g.runs, g.gain, -g.vehicles
        ));
    }
    std::fs::write(out.join("minuten.md"), &md).unwrap();
    println!("{md}");
    let base = basemap::load(&arg(args, "--root").unwrap_or_else(|| ".".into()));
    std::fs::write(
        out.join("minuten.svg"),
        minutes::map(
            &net,
            &base,
            &gains,
            &format!("Wo ist eine Minute am meisten wert? {m}′ schneller je Abschnitt"),
            "Je Abschnitt alle Fahrten 3′ schneller, Minuten aller Linien neu optimiert (symmetrisch, ohne Zugfolgeprüfung). Breite: Betrag der Kostenänderung gegenüber der optimierten Basis.",
        ),
    )
    .unwrap();
}

/// travel-time matrix today vs optimised, and passenger-oriented search
fn travel_cmd(args: &[String]) {
    let net = model::load(&args[1]);
    let p = params(args);
    let out = PathBuf::from(arg(args, "--out").unwrap_or_else(|| "/tmp/weiss".into()));
    let name = arg(args, "--name").unwrap_or_else(|| "Österreich".into());
    std::fs::create_dir_all(&out).unwrap();
    let prob = Problem::new(&net, p.clone());
    let tr = travel::Travel::new(&net, p.mct);
    let today = prob.today();
    let (opt, _) = (0..p.restarts as u64)
        .into_par_iter()
        .map(|s| prob.anneal(&today, 900 + s))
        .min_by(|a, b| a.1.total_cmp(&b.1))
        .unwrap();
    let pax = travel::Pax::new(&prob, &tr);
    let rounds: usize = arg(args, "--rounds").map(|v| v.parse().unwrap()).unwrap_or(12);
    let n_random: u64 = arg(args, "--random").map(|v| v.parse().unwrap()).unwrap_or(6);
    let t = std::time::Instant::now();
    let from_today = pax.search(&today, rounds, 1);
    eprintln!(
        "from today {:.0} s: J {:.2}",
        t.elapsed().as_secs_f64(),
        pax.j(&from_today)
    );
    // `--only-today`: one search from today's minutes (big nets)
    let only = args.iter().any(|a| a == "--only-today");
    let from_opt = if only {
        from_today.clone()
    } else {
        pax.search(&opt, rounds, 2)
    };
    let randoms: Vec<Vec<i32>> = if only {
        vec![from_today.clone()]
    } else {
        (0..n_random)
            .map(|k| pax.search(&prob.random(4000 + k), rounds, 10 + k))
            .collect()
    };
    eprintln!("travel search {:.0} s", t.elapsed().as_secs_f64());
    let best_random = randoms
        .iter()
        .min_by(|a, b| pax.j(a).total_cmp(&pax.j(b)))
        .unwrap()
        .clone();
    println!("| {name} | J | mittlere Reisezeit | Fahrzeuge | Konfliktminuten | Kosten Umsteigemodell |");
    println!("| --- | --- | --- | --- | --- | --- |");
    let row = |l: &str, o: &[i32]| {
        let m = prob.metrics(o);
        println!(
            "| {l} | {:.2} | {:.1}′ | {:.0} | {:.0} | {:.0} |",
            pax.j(o),
            tr.mean(&tr.matrix(&net, o)),
            m.vehicles,
            m.conflict_min,
            m.cost
        );
    };
    row("heute", &today);
    row("Umsteigeoptimum", &opt);
    row("Reisezeitsuche ab heute", &from_today);
    if !only {
        row("Reisezeitsuche ab Umsteigeoptimum", &from_opt);
        for (k, r) in randoms.iter().enumerate() {
            row(&format!("Reisezeitsuche ab Zufall {}", k + 1), r);
        }
    }
    let best = [from_today.clone(), from_opt.clone(), best_random.clone()]
        .into_iter()
        .min_by(|a, b| pax.j(a).total_cmp(&pax.j(b)))
        .unwrap();
    let m_today = tr.matrix(&net, &today);
    let m_best = tr.matrix(&net, &best);
    // largest changes between node pairs (both directions averaged)
    let mut pairs = Vec::new();
    for u in 0..net.nodes.len() {
        for v in u + 1..net.nodes.len() {
            let a = (m_today[u][v] + m_today[v][u]) / 2.0;
            let b = (m_best[u][v] + m_best[v][u]) / 2.0;
            let lim = (travel::WINDOW - 30) as f64;
            if a < lim && b < lim {
                pairs.push((b - a, a, u, v));
            }
        }
    }
    pairs.sort_by(|x, y| x.0.total_cmp(&y.0));
    let mut md =
        String::from("\n| Relation | heute | Reisezeitoptimum | Änderung |\n| --- | --- | --- | --- |\n");
    for (dlt, a, u, v) in pairs.iter().take(12).chain(pairs.iter().rev().take(8)) {
        md.push_str(&format!(
            "| {} – {} | {:.0}′ | {:.0}′ | {:+.0}′ |\n",
            net.nodes[*u].name,
            net.nodes[*v].name,
            a,
            a + dlt,
            dlt
        ));
    }
    md.push_str("\n| Linie | Richtung | Minute heute | Reisezeitoptimum | Verschiebung |\n| --- | --- | --- | --- | --- |\n");
    let mut shifts: Vec<(i32, usize)> = (0..net.dirs.len())
        .map(|d| {
            let per = net.dirs[d].period;
            let x = (best[d] - today[d]).rem_euclid(per);
            (if x > per / 2 { x - per } else { x }, d)
        })
        .collect();
    shifts.sort_by_key(|x| std::cmp::Reverse(x.0.abs()));
    for (x, d) in shifts.iter().filter(|x| x.0 != 0) {
        let dir = &net.dirs[*d];
        md.push_str(&format!(
            "| {} {} | → {} | {} | {} | {:+}′ |\n",
            dir.category,
            net.lines[dir.line].name,
            net.nodes[dir.last()].name,
            minute(today[*d], dir.period),
            minute(best[*d], dir.period),
            x
        ));
    }
    md.push_str(&format!(
        "\n{} von {} Richtungen verschoben.\n",
        shifts.iter().filter(|x| x.0 != 0).count(),
        net.dirs.len()
    ));
    std::fs::write(out.join("reisezeit.md"), &md).unwrap();
    println!("{md}");
    let base = basemap::load(&arg(args, "--root").unwrap_or_else(|| ".".into()));
    let sym = if p.sym { "symmetrisch" } else { "frei" };
    std::fs::write(
        out.join("reisezeit-umsteigeoptimum.svg"),
        travel::node_map(
            &net,
            &base,
            &tr.per_node(&m_today, &tr.matrix(&net, &opt)),
            &format!("Gewinner und Verlierer: Umsteigeoptimum gegen heute ({name})"),
            &format!("Reisezeiten zwischen allen Knoten (Takt-Linien, Start alle 5′, 4′ Umsteigen). Minuten der Linien optimiert auf gewichtete Umsteigewartezeit ({sym})."),
        ),
    )
    .unwrap();
    std::fs::write(
        out.join("reisezeit-reisezeitoptimum.svg"),
        travel::node_map(
            &net,
            &base,
            &tr.per_node(&m_today, &m_best),
            &format!("Gewinner und Verlierer: Reisezeitoptimum gegen heute ({name})"),
            &format!("Minuten der Linien so gelegt, dass die mittlere Reisezeit (Gewicht Linienzahl × Linienzahl) am kleinsten ist; Fahrzeuge und Konflikte kosten ({sym})."),
        ),
    )
    .unwrap();
    std::fs::write(
        out.join("model-reisezeit.json"),
        net.to_json(&best, "Reisezeitoptimum").to_string(),
    )
    .unwrap();
    std::fs::write(
        out.join("model-reisezeit-zufall.json"),
        net.to_json(&best_random, "Reisezeitoptimum ab Zufall")
            .to_string(),
    )
    .unwrap();
    // knot clocks today vs passenger optimum
    let mut nodes: Vec<usize> = (0..net.nodes.len()).filter(|&n| !net.nodes[n].border).collect();
    nodes.sort_by_key(|&n| std::cmp::Reverse(figures::events(&net, &today, n).len()));
    nodes.truncate(12);
    std::fs::write(
        out.join("knotenuhren-reisezeit.svg"),
        figures::knot_clocks(
            &net,
            &nodes,
            &today,
            &best,
            "heute",
            "Reisezeit",
            &format!("Knotenuhren: heute und Reisezeitoptimum ({name})"),
        ),
    )
    .unwrap();
    let mut st = 0.0;
    let mut sb = 0.0;
    for &n in &nodes {
        st += figures::knot_share(&figures::events(&net, &today, n)).1;
        sb += figures::knot_share(&figures::events(&net, &best, n)).1;
    }
    eprintln!(
        "Knotenanteil heute {:.0} %, Reisezeitoptimum {:.0} %",
        100.0 * st / 12.0,
        100.0 * sb / 12.0
    );
}

/// § 6.5: what does a forced knot at :00/:30 cost at each major node, in passenger travel time?
fn knots_cmd(args: &[String]) {
    let net = model::load(&args[1]);
    let p = params(args);
    let out = PathBuf::from(arg(args, "--out").unwrap_or_else(|| "/tmp/weiss".into()));
    let name = arg(args, "--name").unwrap_or_else(|| "Österreich".into());
    std::fs::create_dir_all(&out).unwrap();
    let prob = Problem::new(&net, p.clone());
    let tr = travel::Travel::new(&net, p.mct);
    let pax = travel::Pax::new(&prob, &tr);
    let rounds: usize = arg(args, "--rounds").map(|v| v.parse().unwrap()).unwrap_or(3);
    let base = pax.search(&prob.today(), rounds + 1, 1);
    let j0 = pax.j(&base);
    let codes: Vec<String> = arg(args, "--nodes")
        .unwrap_or_else(|| "WHB,WME,STP,LZ,WEL,SBG,IBK,WÖR,GRZ,BRM,KLU,VIL,BIS,ATT,WRN".into())
        .split(',')
        .map(String::from)
        .collect();
    let mut md = format!(
        "Basis: Reisezeitoptimum ohne Knotenvorgabe, J = {j0:.2}.\n\n| Knoten | Knotenanteil :00/:30 heute | Basis | erzwungen | Preis (Reisezeit im Netz) |\n| --- | --- | --- | --- | --- |\n"
    );
    let mut rows = Vec::new();
    for c in &codes {
        let Some(n) = net.node_by_code(c) else { continue };
        let mut pk = travel::Pax::new(&prob, &tr);
        pk.knot = Some((n, 30.0));
        let o = pk.search(&base, rounds, 7);
        let share = |o: &[i32]| figures::knot_share_at(&figures::events(&net, o, n), 0);
        let price = pax.j(&o) - j0;
        eprintln!(
            "{c}: {:.0} % → {:.0} %, Preis {price:+.2}",
            100.0 * share(&base),
            100.0 * share(&o)
        );
        md.push_str(&format!(
            "| {} | {:.0} % | {:.0} % | {:.0} % | {:+.2}′ |\n",
            net.nodes[n].name,
            100.0 * share(&prob.today()),
            100.0 * share(&base),
            100.0 * share(&o),
            price
        ));
        rows.push((
            format!(
                "{} ({:.0} → {:.0} %)",
                net.nodes[n].name,
                100.0 * share(&base),
                100.0 * share(&o)
            ),
            price,
        ));
    }
    rows.sort_by(|a, b| a.1.total_cmp(&b.1));
    std::fs::write(out.join("knoten.md"), &md).unwrap();
    println!("{md}");
    std::fs::write(
        out.join("knotenpreis.svg"),
        figures::bars(
            &format!("Was kostet ein Vollknoten :00/:30? ({name})"),
            "Mittlere Reisezeit im Netz, wenn an einem Knoten Ankünfte vor und Abfahrten nach :00/:30 erzwungen werden, gegenüber dem Reisezeitoptimum ohne Vorgabe. In Klammern: Knotenanteil vorher → nachher.",
            "zusätzliche mittlere Reisezeit im Netz (Minuten); negativ: der Knoten hilft",
            &rows,
            &|v| format!("{v:+.2}′"),
        ),
    )
    .unwrap();
}

fn scenarios_cmd(args: &[String]) {
    let net = model::load(&args[1]);
    let p = params(args);
    let out = PathBuf::from(arg(args, "--out").unwrap_or_else(|| "/tmp/weiss".into()));
    std::fs::create_dir_all(&out).unwrap();
    let rounds: usize = arg(args, "--rounds").map(|v| v.parse().unwrap()).unwrap_or(6);
    let prices = [0.0, 0.1, 0.2, 0.5, 1.0, 2.0, 4.0];
    let (today, pts) = scenario::pareto(&net, &p, &prices, rounds);
    let mut md = String::from(
        "| Preis je Fahrzeug | Symmetrie | mittlere Reisezeit | Fahrzeuge | Konfliktminuten |\n| --- | --- | --- | --- | --- |\n",
    );
    md.push_str(&format!(
        "| heute | – | {:.2}′ | {:.0} | {:.0} |\n",
        today.mean, today.vehicles, today.conflicts
    ));
    for q in &pts {
        md.push_str(&format!(
            "| {}′ | {} | {:.2}′ | {:.0} | {:.0} |\n",
            q.w_vehicle,
            if q.sym { "ja" } else { "nein" },
            q.mean,
            q.vehicles,
            q.conflicts
        ));
    }
    std::fs::write(out.join("fahrzeuge-reisezeit.md"), &md).unwrap();
    println!("{md}");
    std::fs::write(
        out.join("fahrzeuge-reisezeit.svg"),
        scenario::pareto_svg(
            &today,
            &pts,
            "Was kostet ein Fahrzeug an Reisezeit? Reisezeitsuche mit verschiedenen Fahrzeugpreisen",
            "Gleiche Linien, Fahr- und Haltezeiten wie heute; nur die Lage der Linien ist frei. Preis = Minuten mittlerer Reisezeit, die ein Fahrzeug wert ist.",
        ),
    )
    .unwrap();
    // knots for the system-time experiment: the 12 busiest nodes inside Austria
    let mut nodes: Vec<usize> = (0..net.nodes.len()).filter(|&n| !net.nodes[n].border).collect();
    let today_o = Problem::new(&net, p.clone()).today();
    nodes.sort_by_key(|&n| std::cmp::Reverse(figures::events(&net, &today_o, n).len()));
    nodes.truncate(12);
    let vs = scenario::system_variants(&net, &p, rounds, &nodes);
    let mut md = String::from(
        "| Fahrzeiten | Minuten mehr | Minuten weniger | mittlere Reisezeit | Fahrzeuge | Knotenanteil (12 größte) |\n| --- | --- | --- | --- | --- | --- |\n",
    );
    for v in &vs {
        md.push_str(&format!(
            "| {} | {} | {} | {:.2}′ | {:.0} | {:.0} % |\n",
            v.label,
            v.added,
            v.removed,
            v.mean,
            v.vehicles,
            100.0 * v.knot
        ));
    }
    std::fs::write(out.join("systemzeiten.md"), &md).unwrap();
    println!("{md}");
}

fn durch_cmd(args: &[String]) {
    let net = model::load(&args[1]);
    let p = params(args);
    let out = PathBuf::from(arg(args, "--out").unwrap_or_else(|| "/tmp/weiss".into()));
    std::fs::create_dir_all(&out).unwrap();
    let rounds: usize = arg(args, "--rounds").map(|v| v.parse().unwrap()).unwrap_or(4);
    let dwell: i32 = arg(args, "--dwell").map(|v| v.parse().unwrap()).unwrap_or(2);
    let cands = durch::candidates(&net);
    eprintln!("{} candidates", cands.len());
    let base = durch::base(&net, &p, rounds);
    // reference: the same extra search without a merge (so search luck is not counted as gain)
    let prob = Problem::new(&net, p.clone());
    let tr = travel::Travel::new(&net, p.mct);
    let pax = travel::Pax::new(&prob, &tr);
    let r = pax.search(&base.offsets, rounds, 52);
    let (ref_mean, ref_veh) = (tr.mean(&tr.matrix(&net, &r)), prob.metrics(&r).vehicles);
    eprintln!(
        "base {:.2}′ {} vehicles, reference {:.2}′ {}",
        base.mean, base.vehicles, ref_mean, ref_veh
    );
    let mut res: Vec<durch::Outcome> = cands
        .par_iter()
        .map(|c| durch::evaluate(&net, &p, &base, c, rounds, dwell))
        .collect();
    let score = |o: &durch::Outcome| (o.mean - ref_mean) + 0.2 * (o.vehicles - ref_veh) + o.conflicts;
    res.sort_by(|a, b| score(a).total_cmp(&score(b)));
    let mut md = format!(
        "Bezug: Reisezeitoptimum mit gleich langer Nachsuche ohne Durchbindung, {ref_mean:.2}′ und {ref_veh:.0} Fahrzeuge. Aufenthalt im Durchbindungsknoten {dwell}′.\n\n| Knoten | endet | beginnt | Δ Reisezeit | Δ Fahrzeuge | Δ J (0,2′ je Fahrzeug) |\n| --- | --- | --- | --- | --- | --- |\n"
    );
    let mut rows = Vec::new();
    for o in &res {
        let (a, b) = (&net.dirs[o.cand.a], &net.dirs[o.cand.b]);
        let la = &net.lines[a.line];
        let lb = &net.lines[b.line];
        md.push_str(&format!(
            "| {} | {} {} | {} {} | {:+.2}′ | {:+.0} | {:+.2}{} |\n",
            net.nodes[o.cand.node].name,
            la.category,
            la.name,
            lb.category,
            lb.name,
            o.mean - ref_mean,
            o.vehicles - ref_veh,
            score(o),
            if o.conflicts > 0.0 {
                format!(" ({:.0} Konfliktmin.)", o.conflicts)
            } else {
                String::new()
            }
        ));
        rows.push((
            format!(
                "{}: {} + {}",
                net.nodes[o.cand.node].code, la.category, lb.category
            ),
            score(o),
        ));
    }
    std::fs::write(out.join("durchbindung.md"), &md).unwrap();
    println!("{md}");
    rows.truncate(24);
    std::fs::write(
        out.join("durchbindung.svg"),
        figures::bars(
            "Was bringt eine Durchbindung? Je Paar durchgebunden, danach neu gelegt",
            "Änderung von J = mittlere Reisezeit + 0,2′ je Fahrzeug gegenüber ohne Durchbindung; negativ = besser.",
            "Δ J in Minuten",
            &rows,
            &|v| format!("{v:+.2}"),
        ),
    )
    .unwrap();
}

/// Mindestangebot: what raising every two-way Takt line to a target Takt costs, by the cycle
/// formula (vehicles = ⌈(run there + run back + 2 · minimum turnaround) / Takt⌉), with 18
/// operating hours a day for train-km
fn angebot_cmd(args: &[String]) {
    let net = model::load(&args[1]);
    let p = params(args);
    let km: std::collections::HashMap<(usize, usize), f64> = net
        .edges
        .iter()
        .filter_map(|e| e.km.map(|k| ((e.a.min(e.b), e.a.max(e.b)), k)))
        .collect();
    let line_km = |d: &model::Direction| -> Option<f64> {
        d.stops
            .windows(2)
            .map(|w| {
                km.get(&(w[0].node.min(w[1].node), w[0].node.max(w[1].node)))
                    .copied()
            })
            .sum()
    };
    let mut md = String::new();
    for (title, target, filter) in [
        (
            "Stundentakt überall: jede Taktlinie mit 120′ oder mehr auf 60′",
            60,
            &(|_: &str, t: i32| t > 60) as &dyn Fn(&str, i32) -> bool,
        ),
        (
            "Halbstundentakt auf allen S-Bahnen: jede S-Linie mit 60′ oder mehr auf 30′",
            30,
            &(|c: &str, t: i32| c == "S" && t > 30),
        ),
        (
            "Halbstundentakt auf allen REX/CJX-Linien",
            30,
            &(|c: &str, t: i32| model::category_group(c) == 1 && t > 30),
        ),
    ] {
        let mut rows = Vec::new();
        let (mut veh0, mut veh1, mut zkm, mut nokm) = (0, 0, 0.0, 0);
        // per category group: lines, extra vehicles, extra train-km
        let mut by_group = [(0, 0, 0.0); 3];
        for l in &net.lines {
            if l.dirs.len() != 2 {
                continue;
            }
            let (f, b) = (&net.dirs[l.dirs[0]], &net.dirs[l.dirs[1]]);
            if f.period != b.period || !filter(&l.category, f.period) {
                continue;
            }
            let m = p.turn[model::category_group(&l.category)];
            let cycle = f.run_time() + b.run_time() + 2 * m;
            let v0 = (cycle + f.period - 1) / f.period;
            let v1 = (cycle + target - 1) / target;
            let extra_trips = 2.0 * 18.0 * (60.0 / target as f64 - 60.0 / f.period as f64);
            let k = line_km(f);
            if let Some(k) = k {
                zkm += extra_trips * k;
            } else {
                nokm += 1;
            }
            veh0 += v0;
            veh1 += v1;
            let g = &mut by_group[model::category_group(&l.category)];
            g.0 += 1;
            g.1 += v1 - v0;
            g.2 += k.map(|k| extra_trips * k).unwrap_or(0.0);
            rows.push(format!(
                "| {} {} | {}′ | {}′ | {} | {} | {} |",
                l.category,
                l.name,
                f.period,
                cycle,
                v0,
                v1,
                k.map(|k| format!("{:.0}", extra_trips * k)).unwrap_or("–".into())
            ));
        }
        let groups: Vec<String> = by_group
            .iter()
            .enumerate()
            .filter(|(_, g)| g.0 > 0)
            .map(|(i, g)| {
                format!(
                    "{}: {} Linien, +{} Fahrzeuge, +{:.0} Zug-km",
                    model::GROUP_NAMES[i],
                    g.0,
                    g.1,
                    g.2
                )
            })
            .collect();
        md.push_str(&format!(
            "### {title}\n\n{} Linien: {veh0} → {veh1} Fahrzeuge im Grundtakt (+{}), ≈ {:.0} Zug-km mehr je Tag (18 Betriebsstunden{}).\n\nDavon {}.\n\n| Linie | Takt heute | Umlauf (Fahrzeit hin + zurück + 2 Wenden) | Fahrzeuge heute | Fahrzeuge danach | Zug-km/Tag mehr |\n| --- | --- | --- | --- | --- | --- |\n{}\n\n",
            rows.len(),
            veh1 - veh0,
            zkm,
            if nokm > 0 { format!(", {nokm} Linien ohne km") } else { String::new() },
            groups.join("; "),
            rows.join("\n")
        ));
    }
    println!("{md}");
}

fn speed_cmd(args: &[String]) {
    let net = model::load(&args[1]);
    let p = params(args);
    let out = PathBuf::from(arg(args, "--out").unwrap_or_else(|| "/tmp/weiss".into()));
    std::fs::create_dir_all(&out).unwrap();
    let name = arg(args, "--name").unwrap_or_else(|| "Österreich".into());
    let prob = Problem::new(&net, p.clone());
    let tr = travel::Travel::new(&net, p.mct);
    let m = tr.matrix(&net, &prob.today());
    let sp = speed::per_node(&net, &m, &tr.size);
    let base = basemap::load(&arg(args, "--root").unwrap_or_else(|| ".".into()));
    std::fs::write(
        out.join("tempo.svg"),
        speed::map(
            &net,
            &base,
            &sp,
            &format!("Wo ist die Bahn langsam? Luftlinien-Reisegeschwindigkeit heute ({name})"),
            "Luftlinie durch Reisezeit von Tür zu Tür zwischen Knoten, gemittelt über die Startminute (Wartezeit inklusive), gewichtet nach Größe des Zielknotens.",
        ),
    )
    .unwrap();
    // slowest relations between bigger nodes
    let mut rel = Vec::new();
    let big = |u: usize| net.nodes[u].trainruns >= 6 && !net.nodes[u].border;
    for u in 0..net.nodes.len() {
        for v in u + 1..net.nodes.len() {
            let k = speed::dist(&net, u, v);
            let t = (m[u][v] + m[v][u]) / 2.0;
            if big(u) && big(v) && k >= 40.0 && t < travel::WINDOW as f64 {
                rel.push((k / t * 60.0, k, t, u, v));
            }
        }
    }
    rel.sort_by(|a, b| a.0.total_cmp(&b.0));
    let mut md = format!(
        "| Relation | Luftlinie | Reisezeit heute (Mittel über die Startminute) | km/h |\n| --- | --- | --- | --- |\n"
    );
    for (s, k, t, u, v) in rel.iter().take(25) {
        md.push_str(&format!(
            "| {} – {} | {:.0} km | {:.0}′ | {:.0} |\n",
            net.nodes[*u].name, net.nodes[*v].name, k, t, s
        ));
    }
    let mut nodes: Vec<usize> = (0..net.nodes.len())
        .filter(|&u| sp[u] > 0.0 && !net.nodes[u].border)
        .collect();
    nodes.sort_by(|a, b| sp[*a].total_cmp(&sp[*b]));
    md.push_str("\n| langsamste Knoten | km/h | schnellste Knoten | km/h |\n| --- | --- | --- | --- |\n");
    for i in 0..12.min(nodes.len()) {
        let (a, b) = (nodes[i], nodes[nodes.len() - 1 - i]);
        md.push_str(&format!(
            "| {} | {:.0} | {} | {:.0} |\n",
            net.nodes[a].name, sp[a], net.nodes[b].name, sp[b]
        ));
    }
    std::fs::write(out.join("tempo.md"), &md).unwrap();
    println!("{md}");
}

/// departure minute within the Takt; for a 120′ Takt with the hour parity (`:51` or `1:51`)
fn minute(m: i32, period: i32) -> String {
    if period > 60 {
        format!("{}:{:02} (2h)", m / 60, m % 60)
    } else {
        format!(":{m:02}")
    }
}
