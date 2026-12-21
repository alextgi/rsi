// Backtest av strategikandidater for "claude"-boten. Kjøres manuelt i GitHub Actions.
// Porteføljesimulering på 1h-lys: felles saldo, maks antall posisjoner, risikobasert størrelse, gebyr + slippage.
import fs from "node:fs";
const API = "https://api.hyperliquid.xyz/info";
const TICKERS = ["NVDA","ANT","SOXL","MU","SNDK","GOOGL","META","SPCX","AMZN","TSLA","AAPL","NBIS",
  "CRWV","IREN","AMD","MSTR","ORCL","MSFT","PLTR","HOOD","TQQQ","GME","ASML","ARM","SP500","BTC","ETH"];
const coinOf = t => ["BTC","ETH"].includes(t) ? t : "xyz:" + t;
const H = 3600e3, FEE = 0.0005, SLIP = 0.0003;
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function post(body) {
  for (let i = 0; i < 6; i++) {
    try { const r = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (r.status === 429) { await sleep(5000 * (i + 1)); continue } if (!r.ok) throw new Error("HTTP " + r.status); return await r.json() }
    catch (e) { if (i === 5) throw e; await sleep(3000) }
  }
}
// ---------- indikatorer ----------
const ema = (a, n) => { const k = 2 / (n + 1), o = []; let e = null; a.forEach((v, i) => { e = e == null ? v : v * k + e * (1 - k); o[i] = i >= n - 1 ? e : null }); return o };
const smaA = (a, n) => { const o = []; let s = 0; a.forEach((v, i) => { s += v; if (i >= n) s -= a[i - n]; o[i] = i >= n - 1 ? s / n : null }); return o };
function rsiA(a, p) { const o = Array(a.length).fill(null); let g = 0, l = 0;
  for (let i = 1; i < a.length; i++) { const d = a[i] - a[i - 1], up = Math.max(d, 0), dn = Math.max(-d, 0);
    if (i <= p) { g += up / p; l += dn / p; if (i === p) o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l) }
    else { g = (g * (p - 1) + up) / p; l = (l * (p - 1) + dn) / p; o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l) } } return o }
function atrA(c, n) { const o = []; let a = null; c.forEach((x, i) => { const tr = i ? Math.max(x.h - x.l, Math.abs(x.h - c[i - 1].c), Math.abs(x.l - c[i - 1].c)) : x.h - x.l;
  a = a == null ? tr : (a * (n - 1) + tr) / n; o[i] = i >= n ? a : null }); return o }
const hiA = (c, n) => c.map((_, i) => i < n ? null : Math.max(...c.slice(i - n, i).map(x => x.h)));
const loA = (c, n) => c.map((_, i) => i < n ? null : Math.min(...c.slice(i - n, i).map(x => x.l)));
function prep(c) { const cl = c.map(x => x.c);
  return { cl, e20: ema(cl, 20), e50: ema(cl, 50), e100: ema(cl, 100), e200: ema(cl, 200), s200: smaA(cl, 200), s800: smaA(cl, 800), s5: smaA(cl, 5),
    r14: rsiA(cl, 14), r2: rsiA(cl, 2), atr: atrA(c, 14), hi24: hiA(c, 24), lo24: loA(c, 24), hi72: hiA(c, 72), lo72: loA(c, 72), hi120: hiA(c, 120), lo120: loA(c, 120) } }
// ---------- strategier ----------
// entry(d,i) -> {side, stop, score} | null ; manage(p,d,i) -> "exit" | undefined (kan flytte p.stop)
const trail = m => (p, d, i) => { const a = d.atr[i]; if (a == null) return; const s = d.cl[i] - p.side * m * a; if (p.side > 0 ? s > p.stop : s < p.stop) p.stop = s };
const S = {};
S.rsiBase = (sl = 0.03, rr = 3) => ({ entry(d, i) { const r = d.r14[i], q = d.r14[i - 1]; if (r == null || q == null) return null;
  const tr = d.s800[i]; // ~200 x 4h
  if (q >= 70 && r < 70 && (tr == null || d.cl[i] < tr)) return { side: -1, stopPct: sl, tpPct: sl * rr };
  if (q <= 30 && r > 30 && (tr == null || d.cl[i] > tr)) return { side: 1, stopPct: sl, tpPct: sl * rr }; return null } });
S.pullback = (lvl = 40, m = 2.5, tmult = 3) => ({ entry(d, i) { const r = d.r14[i], q = d.r14[i - 1], a = d.atr[i]; if (r == null || q == null || a == null || d.e200[i] == null) return null;
  const up = d.e50[i] > d.e200[i] && d.cl[i] > d.e200[i], dn = d.e50[i] < d.e200[i] && d.cl[i] < d.e200[i];
  if (up && q < lvl && r >= lvl) return { side: 1, stop: d.cl[i] - m * a, score: (d.e50[i] / d.e200[i] - 1) / (a / d.cl[i]) };
  if (dn && q > 100 - lvl && r <= 100 - lvl) return { side: -1, stop: d.cl[i] + m * a, score: (1 - d.e50[i] / d.e200[i]) / (a / d.cl[i]) }; return null },
  manage: trail(tmult) });
S.breakout = (n = 72, m = 3, filt = true) => ({ entry(d, i) { const hi = d["hi" + n][i], lo = d["lo" + n][i], a = d.atr[i]; if (hi == null || a == null || d.e200[i] == null) return null;
  if (d.cl[i] > hi && (!filt || d.cl[i] > d.e200[i])) return { side: 1, stop: d.cl[i] - m * a, score: (d.cl[i] - hi) / a };
  if (d.cl[i] < lo && (!filt || d.cl[i] < d.e200[i])) return { side: -1, stop: d.cl[i] + m * a, score: (lo - d.cl[i]) / a }; return null },
  manage: trail(m) });
S.connors = (m = 3) => ({ entry(d, i) { const r = d.r2[i], a = d.atr[i]; if (r == null || a == null || d.e200[i] == null) return null;
  if (r < 5 && d.cl[i] > d.e200[i]) return { side: 1, stop: d.cl[i] - m * a, score: 5 - r };
  if (r > 95 && d.cl[i] < d.e200[i]) return { side: -1, stop: d.cl[i] + m * a, score: r - 95 }; return null },
  manage(p, d, i) { if (p.side > 0 ? d.cl[i] > d.s5[i] : d.cl[i] < d.s5[i]) return "exit"; if (i - p.i > 48) return "exit" } });
S.emaTrend = (m = 3) => ({ entry(d, i) { const a = d.atr[i]; if (a == null || d.e100[i - 1] == null) return null;
  if (d.e20[i - 1] <= d.e100[i - 1] && d.e20[i] > d.e100[i] && d.cl[i] > d.e200[i]) return { side: 1, stop: d.cl[i] - m * a, score: 1 };
  if (d.e20[i - 1] >= d.e100[i - 1] && d.e20[i] < d.e100[i] && d.cl[i] < d.e200[i]) return { side: -1, stop: d.cl[i] + m * a, score: 1 }; return null },
  manage(p, d, i) { trail(m)(p, d, i); if (p.side > 0 ? d.e20[i] < d.e100[i] : d.e20[i] > d.e100[i]) return "exit" } });
// Tverrsnitts-momentum: hver 24. time, long de K sterkeste (risikojustert avkastning siste L timer), short de K svakeste
S.xmom = (L = 120, K = 3, m = 4, longOnly = false) => ({ xs: true, L, K, m, longOnly });

// ---------- porteføljemotor ----------
function run(data, strat, o = {}) {
  const risk = o.risk ?? 0.01, maxPos = o.maxPos ?? 6, capN = o.capN ?? 0.5, levCap = o.levCap ?? 3, t0 = o.t0 ?? 0, t1 = o.t1 ?? Infinity;
  let cash = 10000; const pos = {}, trades = [], curve = [];
  const times = [...new Set(Object.values(data).flatMap(x => x.c.map(k => k.t)))].sort((a, b) => a - b).filter(t => t >= t0 && t < t1);
  const idx = Object.fromEntries(Object.keys(data).map(t => [t, new Map(data[t].c.map((k, i) => [k.t, i]))]));
  const last = {};
  const eq = () => cash + Object.entries(pos).reduce((s, [t, p]) => s + p.qty * (last[t] - p.entry) * p.side, 0);
  const gross = () => Object.entries(pos).reduce((s, [t, p]) => s + p.qty * last[t], 0);
  const close = (t, price, T, why) => { const p = pos[t]; const px = price * (1 - p.side * SLIP), g = p.qty * (px - p.entry) * p.side - p.qty * px * FEE;
    cash += g; trades.push({ t, side: p.side, pnl: g, r: g / p.risk, T, why, hold: (T - p.T) / H }); delete pos[t] };
  for (const T of times) {
    const cand = [];
    for (const t in data) { const i = idx[t].get(T); if (i == null) continue; const c = data[t].c[i], d = data[t].d; last[t] = c.c;
      const p = pos[t];
      if (p) { // stopp/mål innenfor lyset
        if (p.side > 0 && c.l <= p.stop) close(t, Math.min(c.o, p.stop), T, "stop");
        else if (p.side < 0 && c.h >= p.stop) close(t, Math.max(c.o, p.stop), T, "stop");
        else if (p.tp && (p.side > 0 ? c.h >= p.tp : c.l <= p.tp)) close(t, p.tp, T, "tp");
        else if (strat.manage && strat.manage(p, d, i) === "exit") close(t, c.c, T, "signal");
      }
      if (!pos[t] && !strat.xs && i > 0) { const e = strat.entry(d, i); if (e) cand.push({ t, i, ...e }) }
    }
    if (strat.xs && Math.floor(T / H) % 24 === 14) { // rebalanser daglig 14:00 UTC (rundt åpning i USA)
      const sc = []; for (const t in data) { const i = idx[t].get(T), d = data[t].d; if (i == null || i < strat.L || d.atr[i] == null || d.e200[i] == null) continue;
        const ret = d.cl[i] / d.cl[i - strat.L] - 1, vol = d.atr[i] / d.cl[i] * Math.sqrt(strat.L); sc.push({ t, i, s: ret / vol, up: d.cl[i] > d.e200[i] }) }
      sc.sort((a, b) => b.s - a.s);
      const longs = sc.slice(0, strat.K).filter(x => x.s > 0 && x.up), shorts = strat.longOnly ? [] : sc.slice(-strat.K).filter(x => x.s < 0 && !x.up);
      const want = new Map([...longs.map(x => [x.t, 1]), ...shorts.map(x => [x.t, -1])]);
      for (const t in pos) if (want.get(t) !== pos[t].side) close(t, last[t], T, "rebal");
      for (const x of [...longs, ...shorts]) if (!pos[x.t]) { const d = data[x.t].d, side = want.get(x.t); cand.push({ t: x.t, i: x.i, side, stop: d.cl[x.i] - side * strat.m * d.atr[x.i], score: Math.abs(x.s) }) }
    }
    cand.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
    for (const e of cand) { if (Object.keys(pos).length >= maxPos) break; const d = data[e.t].d, price = d.cl[e.i] * (1 + e.side * SLIP), E = eq();
      const stop = e.stop ?? price * (1 - e.side * e.stopPct), dist = Math.abs(price - stop); if (!(dist > 0)) continue;
      let qty = risk * E / dist; qty = Math.min(qty, capN * E / price, Math.max(0, levCap * E - gross()) / price); if (qty * price < 50) continue;
      cash -= qty * price * FEE; pos[e.t] = { side: e.side, entry: price, qty, stop, tp: e.tpPct ? price * (1 + e.side * e.tpPct) : null, risk: qty * dist, T, i: e.i } }
    curve.push(eq());
  }
  for (const t in pos) close(t, last[t], times.at(-1), "slutt");
  let pk = 0, dd = 0; for (const v of curve) { pk = Math.max(pk, v); dd = Math.min(dd, v / pk - 1) }
  const rets = curve.map((v, i) => i ? v / curve[i - 1] - 1 : 0), mu = rets.reduce((a, b) => a + b, 0) / rets.length, sd = Math.sqrt(rets.reduce((a, b) => a + (b - mu) ** 2, 0) / rets.length);
  const w = trades.filter(x => x.pnl > 0), gp = w.reduce((a, b) => a + b.pnl, 0), gl = -trades.filter(x => x.pnl <= 0).reduce((a, b) => a + b.pnl, 0);
  return { ret: (cash / 10000 - 1) * 100, dd: dd * 100, n: trades.length, win: trades.length ? w.length / trades.length * 100 : 0, pf: gl ? gp / gl : 0,
    sharpe: sd ? mu / sd * Math.sqrt(24 * 365) : 0, hold: trades.length ? trades.reduce((a, b) => a + b.hold, 0) / trades.length : 0 };
}

// ---------- hovedprogram ----------
const now = Date.now(), data = {};
let file = process.env.DATA; if (file && fs.existsSync(file)) Object.assign(data, JSON.parse(fs.readFileSync(file)));
else { for (const t of TICKERS) { try { const a = await post({ type: "candleSnapshot", req: { coin: coinOf(t), interval: "1h", startTime: now - 5000 * H, endTime: now } });
  data[t] = { c: a.map(k => ({ t: k.t, o: +k.o, h: +k.h, l: +k.l, c: +k.c })).sort((x, y) => x.t - y.t) }; console.log(t, data[t].c.length, "lys fra", new Date(data[t].c[0].t).toISOString().slice(0, 10)) }
  catch (e) { console.log(t, "feil", e.message) } await sleep(800) } }
for (const t in data) data[t].d = prep(data[t].c);
const all = Object.values(data).flatMap(x => x.c.map(k => k.t)), tA = all.reduce((a, b) => Math.min(a, b)), tB = all.reduce((a, b) => Math.max(a, b)), tS = tA + (tB - tA) * 0.6;
console.log(`Periode ${new Date(tA).toISOString().slice(0, 10)} – ${new Date(tB).toISOString().slice(0, 10)}, test fra ${new Date(tS).toISOString().slice(0, 10)}`);
const grid = [
  ["rsiBase 3%/3R", S.rsiBase()],
  ...[35, 40, 45].flatMap(l => [2, 3].flatMap(m => [3, 4].map(tm => [`pullback rsi${l} stop${m} trail${tm}`, S.pullback(l, m, tm)]))),
  ...[24, 72, 120].flatMap(n => [2, 3, 4].map(m => [`breakout ${n}h trail${m}`, S.breakout(n, m)])),
  ["breakout 72h trail3 ufilt", S.breakout(72, 3, false)],
  ...[2, 3].map(m => [`connors stop${m}`, S.connors(m)]),
  ...[3, 4].map(m => [`emaTrend trail${m}`, S.emaTrend(m)]),
  ...[72, 120, 240].flatMap(L => [2, 3, 4].flatMap(K => [false, true].map(lo => [`xmom L${L} K${K}${lo ? " long" : ""}`, S.xmom(L, K, 4, lo)])))
];
const f = (x, d = 1) => x.toFixed(d).padStart(7);
console.log("strategi".padEnd(34), "  HELE: avk    dd  hndl  vinn%    pf sharpe |  TRENING avk  sharpe |  TEST avk   sharpe    dd");
const rows = [];
for (const [name, s] of grid) { const a = run(data, s), b = run(data, s, { t1: tS }), c = run(data, s, { t0: tS }); rows.push({ name, a, b, c });
  console.log(name.padEnd(34), f(a.ret), f(a.dd), String(a.n).padStart(5), f(a.win), f(a.pf, 2), f(a.sharpe, 2), "|", f(b.ret), f(b.sharpe, 2), "|", f(c.ret), f(c.sharpe, 2), f(c.dd)) }
console.log("\nTOPP (minste sharpe av trening/test):");
rows.sort((x, y) => Math.min(y.b.sharpe, y.c.sharpe) - Math.min(x.b.sharpe, x.c.sharpe)).slice(0, 8).forEach(r => console.log(r.name.padEnd(34), "min sharpe", f(Math.min(r.b.sharpe, r.c.sharpe), 2), "hele avk", f(r.a.ret), "dd", f(r.a.dd)));
// risikovarianter for de 3 beste
for (const r of rows.slice(0, 3)) { const s = grid.find(g => g[0] === r.name)[1];
  for (const [risk, maxPos, lev] of [[0.005, 6, 2], [0.01, 6, 3], [0.015, 8, 4], [0.02, 8, 5]]) { const a = run(data, s, { risk, maxPos, levCap: lev });
    console.log(`  ${r.name} risiko ${risk * 100}% maks ${maxPos} giring ${lev}x: avk ${a.ret.toFixed(1)}% dd ${a.dd.toFixed(1)}% sharpe ${a.sharpe.toFixed(2)}`) } }
if (process.env.SAVE) fs.writeFileSync(process.env.SAVE, JSON.stringify(Object.fromEntries(Object.entries(data).map(([t, x]) => [t, { c: x.c }]))));
