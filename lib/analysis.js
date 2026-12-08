export const lastDigit = (price, pip) => Number(Number(price).toFixed(pip).slice(-1));

export function digitStats(digits) {
  const n = digits.length || 1;
  const count = Array(10).fill(0);
  digits.forEach((d) => count[d]++);
  const pct = count.map((c) => (c * 100) / n);
  const even = pct.filter((_, i) => i % 2 === 0).reduce((a, b) => a + b, 0);
  return { count, pct, even, odd: 100 - even };
}

// Heuristic entry rules. These describe recent tick behaviour; they do not predict the next tick.
export function getSignal(strat, digits, cfg, prices) {
  const w = digits.slice(-cfg.window);
  if (strat !== "rise_fall" && w.length < cfg.window) return null;
  const share = (f) => (w.filter(f).length * 100) / w.length;
  if (strat === "even_odd") {
    const e = share((d) => d % 2 === 0), o = 100 - e;
    if (e >= cfg.threshold) return { type: "DIGITEVEN", label: `Even ${e.toFixed(0)}%` };
    if (o >= cfg.threshold) return { type: "DIGITODD", label: `Odd ${o.toFixed(0)}%` };
  }
  if (strat === "over_under") {
    const b = cfg.barrier;
    const over = share((d) => d > b), under = share((d) => d < b);
    if (cfg.side === "over" && over >= cfg.threshold) return { type: "DIGITOVER", barrier: b, label: `Over ${b}, ${over.toFixed(0)}%` };
    if (cfg.side === "under" && under >= cfg.threshold) return { type: "DIGITUNDER", barrier: b, label: `Under ${b}, ${under.toFixed(0)}%` };
  }
  if (strat === "differs") {
    const { pct } = digitStats(w);
    const last = w[w.length - 1];
    let pick = -1;
    pct.forEach((p, i) => { if (i !== last && (pick < 0 || p < pct[pick])) pick = i; });
    if (pick >= 0 && pct[pick] <= cfg.threshold) return { type: "DIGITDIFF", barrier: pick, label: `Differs ${pick}, seen ${pct[pick].toFixed(0)}%` };
  }
  if (strat === "rise_fall") {
    const k = Math.max(2, Math.round(cfg.threshold));
    const p = prices.slice(-(k + 1));
    if (p.length === k + 1) {
      if (p.every((v, i) => i === 0 || v > p[i - 1])) return { type: "CALL", label: `Rise after ${k} up ticks` };
      if (p.every((v, i) => i === 0 || v < p[i - 1])) return { type: "PUT", label: `Fall after ${k} down ticks` };
    }
  }
  return null;
}
