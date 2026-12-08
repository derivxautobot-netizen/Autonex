"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { DerivSocket, loginUrl } from "../../lib/deriv";
import { digitStats, getSignal, lastDigit } from "../../lib/analysis";

const MARKETS = [["R_10","Volatility 10"],["R_25","Volatility 25"],["R_50","Volatility 50"],["R_75","Volatility 75"],["R_100","Volatility 100"],["1HZ10V","Volatility 10 (1s)"],["1HZ25V","Volatility 25 (1s)"],["1HZ50V","Volatility 50 (1s)"],["1HZ75V","Volatility 75 (1s)"],["1HZ100V","Volatility 100 (1s)"]];
const STRATS = { even_odd: "Even / Odd", over_under: "Over / Under", differs: "Differs", rise_fall: "Rise / Fall" };
const DEFAULT_T = { even_odd: 58, over_under: 60, differs: 6, rise_fall: 3 };
const T_LABEL = { even_odd: "Min share of one side (%)", over_under: "Min share on chosen side (%)", differs: "Digit share at or below (%)", rise_fall: "Ticks in a row" };

export default function Dashboard() {
  const [accounts, setAccounts] = useState(null);
  const [acct, setAcct] = useState(null);
  const [ready, setReady] = useState(false);
  const [market, setMarket] = useState("R_100");
  const [strat, setStrat] = useState("even_odd");
  const [cfg, setCfg] = useState({ stake: 1, tp: 5, sl: 5, max: 20, window: 50, threshold: 58, barrier: 4, side: "over", mult: 1 });
  const [digits, setDigits] = useState([]);
  const [price, setPrice] = useState(null);
  const [balance, setBalance] = useState(null);
  const [auth, setAuth] = useState(null);
  const [running, setRunning] = useState(false);
  const [stats, setStats] = useState({ pnl: 0, trades: 0, wins: 0 });
  const [log, setLog] = useState([]);

  const sock = useRef(null), handler = useRef(null), subId = useRef(null);
  const d = useRef([]), p = useRef([]), pip = useRef(2);
  const bot = useRef({ running: false, open: false, cid: null, pnl: 0, trades: 0, wins: 0, loss: 0 });
  const live = useRef({});
  live.current = { market, strat, cfg, auth, acct };
  const note = (t) => setLog((l) => [{ t: new Date().toLocaleTimeString(), m: t }, ...l].slice(0, 60));

  useEffect(() => {
    const raw = sessionStorage.getItem("autonex_accounts");
    if (raw) { const a = JSON.parse(raw); setAccounts(a); setAcct(a.find((x) => x.id.startsWith("VR")) || a[0]); } else setAccounts([]);
  }, []);

  function stop(why) { bot.current.running = false; setRunning(false); if (why) note(why); }

  handler.current = (m) => {
    if (m.msg_type === "tick" && m.tick && m.tick.symbol === live.current.market) {
      pip.current = m.tick.pip_size;
      d.current = [...d.current, lastDigit(m.tick.quote, m.tick.pip_size)].slice(-500);
      p.current = [...p.current, m.tick.quote].slice(-500);
      setDigits(d.current); setPrice(m.tick.quote);
      trade();
    }
    if (m.msg_type === "balance") setBalance(m.balance);
    if (m.msg_type === "closed") { setReady(false); stop("Connection lost. Refresh to reconnect."); }
    if (m.msg_type === "proposal_open_contract") {
      const c = m.proposal_open_contract, b = bot.current;
      if (!c || c.contract_id !== b.cid || !c.is_sold) return;
      b.cid = null; b.open = false; b.trades++; b.pnl += c.profit; if (c.profit > 0) { b.wins++; b.loss = 0; } else b.loss++;
      setStats({ pnl: b.pnl, trades: b.trades, wins: b.wins });
      note(`${c.profit > 0 ? "Won" : "Lost"} ${Math.abs(c.profit).toFixed(2)} on ${c.contract_type}`);
      if (m.subscription) sock.current.send({ forget: m.subscription.id }).catch(() => {});
    }
  };

  async function trade() {
    const b = bot.current, { strat, cfg, market, acct, auth } = live.current;
    if (!b.running || b.open || !auth) return;
    if (b.trades >= cfg.max) return stop("Stopped: max trades reached.");
    if (b.pnl >= cfg.tp) return stop("Stopped: take profit reached.");
    if (b.pnl <= -cfg.sl) return stop("Stopped: stop loss reached.");
    const sig = getSignal(strat, d.current, cfg, p.current);
    if (!sig) return;
    b.open = true;
    const stake = Math.round(cfg.stake * Math.pow(cfg.mult, b.loss) * 100) / 100;
    try {
      const r = await sock.current.send({ buy: 1, price: stake, parameters: { amount: stake, basis: "stake", contract_type: sig.type, currency: acct.cur, duration: 1, duration_unit: "t", symbol: market, ...(sig.barrier !== undefined ? { barrier: String(sig.barrier) } : {}) } });
      b.cid = r.buy.contract_id;
      note(`Bought ${sig.label}, stake ${stake}`);
      sock.current.send({ proposal_open_contract: 1, contract_id: b.cid, subscribe: 1 }).catch(() => {});
    } catch (e) { b.open = false; stop("Trade failed: " + e.message); }
  }

  useEffect(() => {
    const s = new DerivSocket((m) => handler.current(m));
    sock.current = s;
    let ping;
    s.connect().then(() => { setReady(true); ping = setInterval(() => s.send({ ping: 1 }).catch(() => {}), 30000); }).catch((e) => note(e.message));
    return () => { clearInterval(ping); s.close(); };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const s = sock.current; let dead = false;
    (async () => {
      try {
        if (subId.current) s.send({ forget: subId.current }).catch(() => {});
        d.current = []; p.current = []; setDigits([]);
        const h = await s.send({ ticks_history: market, count: 500, end: "latest", style: "ticks" });
        if (dead) return;
        pip.current = h.pip_size ?? 2;
        p.current = h.history.prices; d.current = p.current.map((x) => lastDigit(x, pip.current));
        setDigits(d.current); setPrice(p.current[p.current.length - 1]);
        const t = await s.send({ ticks: market, subscribe: 1 });
        subId.current = t.subscription && t.subscription.id;
      } catch (e) { note(e.message); }
    })();
    return () => { dead = true; };
  }, [ready, market]);

  useEffect(() => {
    if (!ready || !acct) return;
    (async () => {
      try {
        stop(); setAuth(null); setBalance(null);
        const r = await sock.current.send({ authorize: acct.token });
        setAuth(r.authorize);
        await sock.current.send({ balance: 1, subscribe: 1 });
      } catch (e) { note("Login failed: " + e.message); }
    })();
  }, [ready, acct]);

  function start() {
    if (!auth) return note("Log in first.");
    if (!auth.is_virtual && !confirm("This is a REAL account. The bot will trade real money. Continue?")) return;
    Object.assign(bot.current, { running: true, open: false, cid: null, pnl: 0, trades: 0, wins: 0, loss: 0 });
    setStats({ pnl: 0, trades: 0, wins: 0 }); setRunning(true); note("Bot started on " + market);
  }

  const w = digits.slice(-cfg.window), st = digitStats(w), mx = Math.max(...st.pct, 1);
  const lo = st.pct.indexOf(Math.min(...st.pct)), hi = st.pct.indexOf(Math.max(...st.pct));
  const last = digits[digits.length - 1];
  const sig = getSignal(strat, digits, cfg, p.current);
  const setC = (k) => (e) => setCfg({ ...cfg, [k]: e.target.type === "number" ? Number(e.target.value) : e.target.value });

  if (accounts && !accounts.length) return (<main className="wrap"><header className="top"><b className="logo">Autonex</b></header><section className="hero"><h1>Log in to start</h1><a className="btn primary" href={loginUrl()}>Log in with Deriv</a></section></main>);

  return (
    <main className="wrap wide">
      <header className="top">
        <Link href="/" className="logo">Autonex</Link>
        <div className="row">
          {accounts && accounts.length > 1 && (<select value={acct ? acct.id : ""} onChange={(e) => setAcct(accounts.find((a) => a.id === e.target.value))}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.id}</option>)}</select>)}
          {auth && <span className={"tag " + (auth.is_virtual ? "demo" : "real")}>{auth.is_virtual ? "Demo" : "Real"}</span>}
          <b className="num">{balance ? `${Number(balance.balance).toFixed(2)} ${balance.currency}` : "…"}</b>
        </div>
      </header>
      <div className="grid">
        <section className="panel">
          <h2>Bot</h2>
          <label>Market<select value={market} onChange={(e) => setMarket(e.target.value)}>{MARKETS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
          <label>Strategy<select value={strat} onChange={(e) => { setStrat(e.target.value); setCfg({ ...cfg, threshold: DEFAULT_T[e.target.value] }); }}>{Object.entries(STRATS).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
          <label>{T_LABEL[strat]}<input type="number" value={cfg.threshold} onChange={setC("threshold")} /></label>
          {strat === "over_under" && (<><label>Side<select value={cfg.side} onChange={setC("side")}><option value="over">Over</option><option value="under">Under</option></select></label><label>Barrier digit (0-9)<input type="number" min="0" max="9" value={cfg.barrier} onChange={setC("barrier")} /></label></>)}
          {strat !== "rise_fall" && <label>Ticks analysed<input type="number" min="20" max="500" value={cfg.window} onChange={setC("window")} /></label>}
          <label>Stake<input type="number" min="0.35" step="0.01" value={cfg.stake} onChange={setC("stake")} /></label>
          <label>Take profit<input type="number" value={cfg.tp} onChange={setC("tp")} /></label>
          <label>Stop loss<input type="number" value={cfg.sl} onChange={setC("sl")} /></label>
          <label>Max trades<input type="number" value={cfg.max} onChange={setC("max")} /></label>
          <label>Stake multiplier after a loss (1 = off)<input type="number" min="1" step="0.1" value={cfg.mult} onChange={setC("mult")} /></label>
          {cfg.mult > 1 && <p className="warn">Raising stakes after losses can empty your account quickly.</p>}
          <button className={"btn " + (running ? "stop" : "primary")} onClick={() => (running ? stop("Bot stopped.") : start())} disabled={!auth}>{running ? "Stop bot" : "Start bot"}</button>
        </section>
        <section className="panel">
          <div className="between"><h2>{MARKETS.find((x) => x[0] === market)[1]}</h2><span className="price num">{price ?? "…"}</span></div>
          <div className="bars">{st.pct.map((v, i) => (<div key={i} className={"bar" + (i === last ? " cur" : "")}><span className="num small">{v.toFixed(1)}%</span><i className={i === hi ? "hi" : i === lo ? "lo" : ""} style={{ height: Math.max(4, (v / mx) * 100) + "%" }} /><b className="num">{i}</b></div>))}</div>
          <div className="facts">
            <div><span className="muted small">Even</span><b className="num">{st.even.toFixed(1)}%</b></div>
            <div><span className="muted small">Odd</span><b className="num">{st.odd.toFixed(1)}%</b></div>
            <div><span className="muted small">Last digits</span><b className="num">{digits.slice(-8).join(" ")}</b></div>
          </div>
          <p className={"signal" + (sig ? " on" : "")}>{sig ? `Signal: ${sig.label}` : "No signal for this strategy right now"}</p>
          <p className="muted small">Bars show the last {Math.min(cfg.window, digits.length)} ticks. Signals describe recent behaviour; they do not predict the next tick.</p>
        </section>
        <section className="panel">
          <h2>Session</h2>
          <div className="facts"><div><span className="muted small">Profit</span><b className={"num " + (stats.pnl >= 0 ? "up" : "down")}>{stats.pnl.toFixed(2)}</b></div><div><span className="muted small">Trades</span><b className="num">{stats.trades}</b></div><div><span className="muted small">Wins</span><b className="num">{stats.wins}</b></div></div>
          <ul className="log">{log.length === 0 && <li className="muted">Bot activity appears here.</li>}{log.map((l, i) => <li key={i}><span className="muted num">{l.t}</span> {l.m}</li>)}</ul>
        </section>
      </div>
      <p className="risk">Trading derivatives is risky and you can lose your whole stake. Test on a demo account first.</p>
    </main>
  );
}
