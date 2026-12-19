//! `weiss`: blank-sheet timetable experiments for docs/weisser-fahrplan.md.
//!
//! ```sh
//! cargo run --release -p zugx-weiss -- pesp packages/netz/data/netz.toml --out /tmp/weiss
//! ```

mod basemap;
mod check;
mod figures;
mod model;
mod opt;
mod svg;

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
    match args.first().map(String::as_str) {
        Some("pesp") => pesp(&args),
        Some("check") => check_cmd(&args),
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
        "Schnellste haltende Fahrt je Knotenpaar (Netzgrafik 2027-03-09). Eine Kante passt in den ITF, wenn Fahrzeit + 4′ Umsteigen ein Vielfaches von 30′ ist.",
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
