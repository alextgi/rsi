// Paper-trading-boter for RSI-monitor. Kjøres av GitHub Actions ca. hvert 5. minutt.
// Simulering – ingen ekte ordre. Leser config.json, lagrer tilstand i data/state.json (data-grenen).
import fs from "node:fs";

const API = "https://api.hyperliquid.xyz/info", DEX = "xyz";
const TICKERS = ["NVDA","ANT","SOXL","MU","SNDK","GOOGL","META","SPCX","AMZN","TSLA","AAPL","NBIS",
  "CRWV","IREN","AMD","MSTR","ORCL","MSFT","PLTR","HOOD","TQQQ","GME","ASML","ARM","SP500","BTC","ETH"];
const CRYPTO = new Set(["BTC", "ETH"]); // ligger på Hyperliquids hovedbørs, ikke xyz
const coinOf = t => CRYPTO.has(t) ? t : `${DEX}:${t}`;
const M = 60e3, M30 = 30 * M, H = 60 * M, H4 = 4 * H;
const TFS = [["r30", M30], ["r1", H], ["r4", H4]];
const BOTS = [["r30", "30m"], ["r1", "1h"], ["r4", "4h"], ["multi", "2+ tidsrammer"], ["claude", "Claude"]];
const RSI_BOTS = BOTS.filter(([k]) => k !== "claude");
const STATE = process.env.STATE_FILE || "data/state.json";
const CANDLES = 1800; // 30m-lys ≈ 37 dager historikk (nok til 4h-RSI og 200-snitt på 4h)

const DEF = { on: { r30: true, r1: true, r4: true, multi: true, claude: true }, shorts: true, size: 10, lev: 2, sl: 3, rr: 3,
  exitRsi: 0, fee: 0.05, maxPos: 5, start: 10000, period: 14, ob: 70, os: 30, reset: 0, resetRsi: 0, confirm: true, trend: true, trendLen: 200,
  // Claude-boten: øktmomentum rundt børsåpning i USA (se README / backtest.mjs)
  claude: { lookback: 96, hold: 5, k: 4, gross: 2, stop: 5, lev: 3, window: 75 } };
let user = {};
try { user = JSON.parse(fs.readFileSync(process.env.CONFIG_FILE || "config.json", "utf8")) } catch (e) { console.log("Ingen config.json – bruker standard") }
const cfg = { ...DEF, ...user, on: { ...DEF.on, ...(user.on || {}) }, claude: { ...DEF.claude, ...(user.claude || {}) } };

let st = null;
try { st = JSON.parse(fs.readFileSync(STATE, "utf8")) } catch (e) {}
if (!st || st.reset !== cfg.reset) {
  console.log(st ? "Nullstiller (reset endret)" : "Ny tilstand");
  st = { reset: cfg.reset, resetRsi: cfg.resetRsi, created: Date.now(), bots: {}, prev: {}, checked: {}, runs: 0 };
}
for (const [k] of BOTS) { st.bots[k] ??= { cash: cfg.start, pos: {}, hist: [] }; st.prev[k] ??= {}; } st.done ??= {}; for (const [k] of BOTS) st.done[k] ??= {};
st.checked ??= {};
// Nullstill bare RSI-botene (30m/1h/4h/2+) når "resetRsi" endres – Claude beholdes
let forceEq = false;
if ((st.resetRsi ?? 0) !== cfg.resetRsi) {
  console.log("Nullstiller RSI-botene (resetRsi endret) – Claude beholdes");
  for (const [k] of RSI_BOTS) { st.bots[k] = { cash: cfg.start, pos: {}, hist: [] }; st.prev[k] = {}; st.done[k] = {}; }
  const cols = RSI_BOTS.map(([k]) => BOTS.findIndex(([b]) => b === k) + 1);
  for (const r of st.eqHist || []) for (const i of cols) if (i < r.length) r[i] = null;
  st.resetRsi = cfg.resetRsi; forceEq = true;
}

// ---------- data ----------
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function post(body) {
  for (let i = 0; i < 5; i++) {
    try {
      const r = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (r.status === 429) { await sleep(4000 * (i + 1)); continue }
      if (!r.ok) throw new Error("HTTP " + r.status);
      return await r.json();
    } catch (e) { if (i === 4) throw e; await sleep(2000 * (i + 1)) }
  }
  throw new Error("Rate limit");
}
async function candles(t, now) {
  const a = await post({ type: "candleSnapshot", req: { coin: coinOf(t), interval: "30m", startTime: now - CANDLES * M30, endTime: now } });
  if (!Array.isArray(a) || !a.length) throw new Error("Ingen data");
  return a.map(k => ({ t: k.t, o: +k.o, h: +k.h, l: +k.l, c: +k.c })).sort((x, y) => x.t - y.t);
}
function agg(c, size) {
  if (size === M30) return c;
  const m = new Map();
  for (const k of c) {
    const b = Math.floor(k.t / size) * size, x = m.get(b);
    if (!x) m.set(b, { t: b, o: k.o, h: k.h, l: k.l, c: k.c });
    else { x.h = Math.max(x.h, k.h); x.l = Math.min(x.l, k.l); x.c = k.c }
  }
  return [...m.values()];
}
function rsi(cl, p) {
  if (cl.length < p + 1) return null;
  let g = 0, l = 0;
  for (let i = 1; i <= p; i++) { const d = cl[i] - cl[i - 1]; d > 0 ? g += d : l -= d }
  g /= p; l /= p;
  for (let i = p + 1; i < cl.length; i++) { const d = cl[i] - cl[i - 1]; g = (g * (p - 1) + Math.max(d, 0)) / p; l = (l * (p - 1) + Math.max(-d, 0)) / p }
  return l === 0 ? 100 : 100 - 100 / (1 + g / l);
}
const sma = (cl, n) => cl.length < n ? null : cl.slice(-n).reduce((a, b) => a + b, 0) / n;
const zone = r => r == null ? null : r >= cfg.ob ? "ob" : r <= cfg.os ? "os" : "n";

// ---------- handel ----------
const pnl = (p, price) => (price - p.entry) * p.qty * p.side;
function equity(b, px) { let e = b.cash; for (const t in b.pos) { const p = b.pos[t]; e += p.margin + pnl(p, px[t] ?? p.entry) } return e }
function open(k, t, side, price, px, now) {
  const b = st.bots[k];
  if (b.pos[t] || Object.keys(b.pos).length >= cfg.maxPos || (side < 0 && !cfg.shorts)) return false;
  const margin = equity(b, px) * cfg.size / 100, notional = margin * cfg.lev, fee = notional * cfg.fee / 100;
  if (margin + fee > b.cash || margin < 1) return false;
  b.cash -= margin + fee;
  const sl = price * (1 - side * cfg.sl / 100), tp = price * (1 + side * cfg.sl * cfg.rr / 100), liq = price * (1 - side * 0.9 / cfg.lev);
  b.pos[t] = { side, entry: price, qty: notional / price, margin, lev: cfg.lev, fee, time: now, sl, tp, liq };
  console.log(`${k}: ${side > 0 ? "LONG" : "SHORT"} ${t} @ ${price}`);
  return true;
}
function close(k, t, price, why, now) {
  const b = st.bots[k], p = b.pos[t];
  const gross = Math.max(pnl(p, price), -p.margin), fee = price * p.qty * cfg.fee / 100;
  b.cash += p.margin + gross - fee;
  const net = gross - fee - p.fee;
  b.hist.unshift({ t, side: p.side, entry: p.entry, exit: price, pnl: net, pct: net / p.margin * 100, why, open: p.time, close: now });
  if (b.hist.length > 300) b.hist.length = 300;
  delete b.pos[t];
  console.log(`${k}: lukket ${t} @ ${price} (${why}) ${net.toFixed(2)}`);
}
// Sjekk stop-loss / take-profit mot høy/lav i 30m-lysene siden forrige kjøring (SL antas først hvis begge treffes i samme lys)
function checkExits(k, t, c, since, now) {
  const p = st.bots[k].pos[t]; if (!p) return;
  const stop = p.side > 0 ? Math.max(p.sl, p.liq) : Math.min(p.sl, p.liq);
  const stopWhy = (p.side > 0 ? p.liq >= p.sl : p.liq <= p.sl) ? "Likvidert" : "Stop-loss";
  for (const x of c) {
    if (x.t + M30 <= Math.max(since, p.time)) continue;
    const entryBar = x.t <= p.time; // lyset der handelen ble åpnet: bruk kun sluttkurs
    const lo = entryBar ? x.c : x.l, hi = entryBar ? x.c : x.h;
    if (p.side > 0) {
      if (lo <= stop) return close(k, t, stop, stopWhy, now);
      if (p.tp != null && hi >= p.tp) return close(k, t, p.tp, "Take-profit", now);
    } else {
      if (hi >= stop) return close(k, t, stop, stopWhy, now);
      if (p.tp != null && lo <= p.tp) return close(k, t, p.tp, "Take-profit", now);
    }
  }
}

// ---------- kjøring ----------
const now = Date.now(), px = {}, rs = {}, ma = {}, errs = [], C = {};
for (const t of TICKERS) {
  try {
    const c = await candles(t, now);
    px[t] = c.at(-1).c; C[t] = c;
    rs[t] = Object.fromEntries(TFS.map(([k, size]) => [k, rsi(agg(c, size).map(x => x.c), cfg.period)]));
    ma[t] = sma(agg(c, H4).map(x => x.c), cfg.trendLen);
    const since = st.checked[t] || now;
    for (const [k] of BOTS) checkExits(k, t, c, since, now);
    st.checked[t] = now;
  } catch (e) { errs.push(`${t}: ${e.message}`) }
  await sleep(+(process.env.GAP ?? 1200));
}
// Trendfilter: short kun under 200-snittet på 4h, long kun over (mangler data -> ingen filter)
const withTrend = (t, side) => !cfg.trend || ma[t] == null || (side > 0 ? px[t] > ma[t] : px[t] < ma[t]);
function tryOpen(k, t, side) {
  if (!withTrend(t, side)) { console.log(`${k}: hoppet over ${side > 0 ? "LONG" : "SHORT"} ${t} (mot trenden, 200-snitt ${ma[t].toFixed(2)})`); return false; }
  return open(k, t, side, px[t], px, now);
}
st.trend = {};
for (const t of TICKERS) {
  if (px[t] == null) continue;
  if (ma[t] != null) st.trend[t] = px[t] > ma[t] ? "up" : "down";
  const z = Object.fromEntries(TFS.map(([k]) => [k, zone(rs[t][k])]));
  const zl = Object.values(z);
  const multi = zl.includes(null) ? null : zl.filter(x => x === "ob").length >= 2 ? "ob" : zl.filter(x => x === "os").length >= 2 ? "os" : "n";
  for (const [k] of RSI_BOTS) {
    const b = st.bots[k], p = b.pos[t];
    const r = rs[t][k === "multi" ? "r1" : k];
    if (p && cfg.exitRsi > 0 && r != null && (p.side > 0 ? r >= cfg.exitRsi : r <= cfg.exitRsi)) close(k, t, px[t], "RSI normalisert", now);
    const cur = k === "multi" ? multi : z[k];
    if (cur == null) continue;
    const was = st.prev[k][t]; st.prev[k][t] = cur;
    if (cur === "n") delete st.done[k][t];
    if (!cfg.on[k]) continue;
    if (cfg.confirm) {
      // Bekreftet inngang: vent til RSI har vært i sonen og så går tilbake ut
      // (short når den faller under 70 igjen, long når den stiger over 30 igjen).
      if (cur === "n" && (was === "ob" || was === "os")) tryOpen(k, t, was === "os" ? 1 : -1);
    } else {
      // Rask inngang: går inn så lenge aksjen står i sonen, én handel per sone-episode.
      if (cur !== "n" && st.done[k][t] !== cur && tryOpen(k, t, cur === "os" ? 1 : -1)) st.done[k][t] = cur;
    }
  }
}

// ---------- Claude-boten: øktmomentum ----------
// Hver hverdag rett før børsåpning i USA: ranger aksjene etter avkastning siste 96 timer,
// long de 4 sterkeste og short de 4 svakeste (like store posisjoner, 2x brutto), lukk alt 5 timer senere.
// Backtest (mai–des 2026, 1h-lys, gebyr+slippage 0,08 % per side): se bot/backtest.mjs og sess-analysen.
const CC = cfg.claude, DAY = 864e5;
const US_HOLIDAYS = new Set(["2026-12-25", "2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31", "2027-06-18", "2027-07-05", "2027-09-06", "2027-11-25", "2027-12-24"]);
function usOpenUTC(day) { // 13 UTC i amerikansk sommertid (2. søndag i mars – 1. søndag i nov), ellers 14 UTC
  const d = new Date(day * DAY), y = d.getUTCFullYear();
  const nth = (m, n) => { const f = new Date(Date.UTC(y, m, 1)); return Date.UTC(y, m, 1 + (7 - f.getUTCDay()) % 7 + 7 * (n - 1)) };
  return d >= nth(2, 2) && d < nth(10, 1) ? 13 : 14;
}
function priceAt(c, t) { let v = null; for (const x of c) { if (x.t + M30 <= t) v = x.c; else break } return v }
function claudeOpen(t, side, notional) {
  const b = st.bots.claude, price = px[t], margin = notional / CC.lev, fee = notional * cfg.fee / 100;
  if (margin + fee > b.cash + 1e-6 || margin < 1) return;
  b.cash -= margin + fee;
  b.pos[t] = { side, entry: price, qty: notional / price, margin, lev: CC.lev, fee, time: now, sl: price * (1 - side * CC.stop / 100), tp: null,
    liq: price * (1 - side * 0.9 / CC.lev), exitAt: now + CC.hold * H };
  console.log(`claude: ${side > 0 ? "LONG" : "SHORT"} ${t} @ ${price} ($${notional.toFixed(0)})`);
}
{
  const b = st.bots.claude;
  // tidsstopp
  for (const t in b.pos) if (b.pos[t].exitAt && now >= b.pos[t].exitAt && px[t] != null) close("claude", t, px[t], "Tidsstopp", now);
  const day = Math.floor(now / DAY), wd = new Date(now).getUTCDay(), iso = new Date(now).toISOString().slice(0, 10);
  const entryT = day * DAY + usOpenUTC(day) * H;
  st.claudeInfo = { next: null, last: st.claudeInfo?.last ?? null, day: st.claudeInfo?.day ?? null, picks: st.claudeInfo?.picks ?? [], rank: null };
  const tradeDay = wd >= 1 && wd <= 5 && !US_HOLIDAYS.has(iso);
  // Rangering (avkastning siste lookback-timer) – lagres hver kjøring så appen kan vise den
  const sc = [];
  for (const t of TICKERS) {
    if (CRYPTO.has(t) || !C[t] || px[t] == null) continue;
    const p0 = priceAt(C[t], now - CC.lookback * H);
    if (p0) sc.push({ t, s: Math.log(px[t] / p0) });
  }
  sc.sort((a, b) => b.s - a.s);
  st.claudeInfo.rank = { time: now, list: sc.map(x => [x.t, Math.round(x.s * 1e4) / 1e4]) };
  if (cfg.on.claude && tradeDay && now >= entryT && now < entryT + CC.window * M && st.claudeInfo.day !== iso && !Object.keys(b.pos).length) {
    if (sc.length >= 10) {
      const E = equity(b, px), each = E * CC.gross / (2 * CC.k);
      const longs = sc.slice(0, CC.k), shorts = sc.slice(-CC.k);
      console.log("claude: rangering " + sc.map(x => `${x.t} ${(x.s * 100).toFixed(1)}%`).join(", "));
      for (const x of longs) claudeOpen(x.t, 1, each);
      for (const x of shorts) claudeOpen(x.t, -1, each);
      st.claudeInfo.day = iso; st.claudeInfo.last = { time: now, longs: longs.map(x => [x.t, x.s, px[x.t]]), shorts: shorts.map(x => [x.t, x.s, px[x.t]]) };
      st.claudeInfo.picks.unshift(st.claudeInfo.last); if (st.claudeInfo.picks.length > 30) st.claudeInfo.picks.length = 30;
    } else console.log(`claude: for få tickere med data (${sc.length}) – står over i dag`);
  }
  // neste planlagte inngang (for visning i appen)
  for (let d = day; d < day + 10; d++) {
    const w = new Date(d * DAY).getUTCDay(), s = new Date(d * DAY).toISOString().slice(0, 10), e = d * DAY + usOpenUTC(d) * H;
    if (w >= 1 && w <= 5 && !US_HOLIDAYS.has(s) && st.claudeInfo.day !== s && e + CC.window * M > now) { st.claudeInfo.next = e; break }
  }
}
st.lastRun = now; st.runs = (st.runs || 0) + 1; st.errors = errs;
st.cfg = { on: cfg.on, shorts: cfg.shorts, size: cfg.size, lev: cfg.lev, sl: cfg.sl, rr: cfg.rr, exitRsi: cfg.exitRsi, fee: cfg.fee, maxPos: cfg.maxPos, start: cfg.start, confirm: cfg.confirm, trend: cfg.trend, trendLen: cfg.trendLen, claude: CC };
st.equity = Object.fromEntries(BOTS.map(([k]) => [k, equity(st.bots[k], px)]));
// Utvikling over tid: ett punkt per 15 min, maks ca. 2 måneder
st.eqHist ??= [[st.created, ...BOTS.map(() => cfg.start)]];
if (forceEq || now - st.eqHist.at(-1)[0] >= 15 * M || st.eqHist.at(-1).length < BOTS.length + 1) st.eqHist.push([now, ...BOTS.map(([k]) => Math.round(st.equity[k] * 100) / 100)]);
if (st.eqHist.length > 6000) st.eqHist.splice(1, st.eqHist.length - 6000);
fs.mkdirSync(STATE.replace(/\/[^/]*$/, "") || ".", { recursive: true });
fs.writeFileSync(STATE, JSON.stringify(st));
console.log(`Ferdig: ${Object.keys(px).length}/${TICKERS.length} tickere, ${errs.length} feil`, errs.join("; "));
for (const [k, n] of BOTS) console.log(`${n}: $${st.equity[k].toFixed(2)}, ${Object.keys(st.bots[k].pos).length} åpne, ${st.bots[k].hist.length} lukket`);
if (errs.length === TICKERS.length) process.exit(1);
