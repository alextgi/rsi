// Paper trading for RSI-monitor: viser fire simulerte boter som kjører på GitHub (Actions) døgnet rundt. Ingen ekte ordre.
(()=>{
const R=window.RSI;if(!R)return;
const $=id=>document.getElementById(id);
const SRC="https://raw.githubusercontent.com/alextgi/rsi/data/state.json";
const CFG_EDIT="https://github.com/alextgi/rsi/edit/main/config.json";
const RUNS="https://github.com/alextgi/rsi/actions/workflows/bot.yml";
const BOTS=[["r30","30m"],["r1","1h"],["r4","4h"],["multi","2+ tidsrammer"]];
const NAME=Object.fromEntries(BOTS);
let st=null,err=null,sel="r1",isOpen=false;
try{sel=localStorage.getItem("rsiPaper.sel")||"r1"}catch(e){}

async function load(){
 try{const r=await fetch(SRC+"?t="+Date.now(),{cache:"no-store"});
  if(r.status===404){err="Botene har ikke kjørt ennå – første kjøring kommer innen noen minutter.";st=null}
  else if(!r.ok)throw new Error("HTTP "+r.status);
  else{st=await r.json();err=null}}
 catch(e){err="Får ikke hentet bot-data ("+e.message+")"}
 render();
}

// ---------- tall ----------
const px=t=>R.S[t]?.px;
const pnl=(p,price)=>(price-p.entry)*p.qty*p.side;
function equity(b){let e=b.cash;for(const t in b.pos){const p=b.pos[t];e+=p.margin+pnl(p,px(t)??p.entry)}return e}
const start=()=>st?.cfg?.start||10000;
const fmtP=v=>v==null?"–":v.toLocaleString("en-US",{minimumFractionDigits:R.dec(v),maximumFractionDigits:R.dec(v)});
const fmtU=v=>(v<0?"-$":"$")+Math.abs(v).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
const sgn=v=>(v>=0?"+":"")+fmtU(v);
const sg=v=>v>0?"up":v<0?"dn":"";
const ago=ms=>{const m=Math.round((Date.now()-ms)/6e4);return m<1?"nå":m<60?m+" min":m<1440?Math.floor(m/60)+"t "+(m%60)+"m":Math.floor(m/1440)+"d"};
const tm=ms=>{const d=new Date(ms),z=n=>String(n).padStart(2,"0");return `${z(d.getDate())}.${z(d.getMonth()+1)} ${z(d.getHours())}:${z(d.getMinutes())}`};

document.head.insertAdjacentHTML("beforeend",`<style>
#ppill{position:fixed;left:16px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:15;display:flex;align-items:center;gap:8px;background:#1a1f26;border:1px solid var(--line);border-radius:999px;padding:10px 16px;font-weight:600;box-shadow:0 8px 24px #0008;cursor:pointer}
#ppill .d{width:8px;height:8px;border-radius:50%;background:var(--mute)}#ppill .d.on{background:var(--os)}#ppill .d.warn{background:var(--warn)}
#pBox{position:fixed;inset:0;background:#000a;display:none;align-items:center;justify-content:center;z-index:25;padding:16px}
#pBox.open{display:flex}
.pw{width:min(1100px,100%);max-height:min(880px,100%);background:var(--panel);border:1px solid var(--line);border-radius:12px;display:flex;flex-direction:column;overflow:hidden}
.ph{display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding:12px 16px;border-bottom:1px solid var(--line)}
.ph h3{margin:0;font-size:20px;flex:1}
.pstat{width:100%;color:var(--mute);font-size:12px;display:flex;gap:6px;align-items:center}
.pstat .d{width:8px;height:8px;border-radius:50%;background:var(--mute)}.pstat .d.on{background:var(--os)}.pstat .d.warn{background:var(--warn)}
.pbody{overflow:auto;padding:0 0 16px}
.bots{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1px;background:var(--line);border-bottom:1px solid var(--line)}
.bot{background:var(--bg);padding:12px 14px;cursor:pointer;text-align:left;color:var(--ink)}
.bot.sel{background:#151b24;box-shadow:inset 0 -3px 0 var(--acc)}
.bot .bh{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px}
.bot .bn{font-weight:700;font-size:14px}
.bot .eq{display:block;font-size:20px;font-weight:700;line-height:1.1}
.bot .pl{font-size:13px;font-weight:600}
.bot .bs{display:flex;gap:10px;color:var(--mute);font-size:11.5px;margin-top:4px;flex-wrap:wrap}
.tg{font-size:11px;font-weight:700;padding:3px 8px;border-radius:999px;border:1px solid var(--line);background:#1a1f26;color:var(--mute)}
.tg.on{color:var(--os);border-color:#3ddc9766;background:#3ddc9718}
.pset{display:flex;flex-wrap:wrap;gap:6px 16px;padding:12px 16px;border-bottom:1px solid var(--line);align-items:center;font-size:12.5px;color:var(--mute)}
.pset b{color:var(--ink);font-weight:600}
.pset a{margin-left:auto}
a.btn{text-decoration:none;color:var(--ink);display:inline-block}
.pbody h4{margin:14px 16px 6px;font-size:13px;color:var(--mute);font-weight:600}
.pt{width:100%;border-collapse:collapse}.pt td,.pt th{padding:7px 12px;border-bottom:1px solid #161a20;white-space:nowrap;text-align:left;font-size:13px}
.pt th{color:var(--mute);font-size:11.5px;font-weight:600;position:static;cursor:default}
.side{font-weight:700;font-size:11.5px;padding:2px 6px;border-radius:4px}.side.l{background:#3ddc9722;color:var(--os)}.side.s{background:#ff5d5d22;color:var(--ob)}
.pt .ts{display:block;font-size:11px;font-weight:500;color:var(--mute);font-family:"JetBrains Mono",ui-monospace,monospace;margin-top:2px}
.pnote{color:var(--mute);font-size:12px;padding:10px 16px 0}
.pempty{color:var(--mute);font-size:12.5px;padding:6px 16px}
.perr{color:var(--warn);font-size:12.5px;padding:10px 16px}
@media(max-width:700px){
#pBox{padding:0}.pw{width:100%;height:100dvh;max-height:none;border-radius:0;border:0;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)}
.ph h3{font-size:17px;white-space:nowrap}
.bots{grid-template-columns:repeat(2,minmax(0,1fr))}.bot .eq{font-size:18px}
.pset a{margin-left:0}
.pt tbody tr{display:table-row;padding:0}.pt tbody td{display:table-cell;white-space:nowrap}
.pt td,.pt th{padding:7px 8px!important;font-size:12.5px;border-bottom:1px solid #161a20!important}.pt .hm{display:none!important}
#ppill{left:12px}
}
</style>`);
document.body.insertAdjacentHTML("beforeend",`
<div id="ppill" role="button" aria-label="Åpne paper trading"><span class="d" id="pDot"></span><span>Paper</span><span class="mono" id="pPl">–</span></div>
<div id="pBox" role="dialog" aria-modal="true"><div class="pw">
<div class="ph"><h3>📄 Paper trading</h3>
<a class="btn" href="${CFG_EDIT}" target="_blank" rel="noopener">⚙︎ Innstillinger</a><button class="btn" id="pClose">Lukk ✕</button>
<div class="pstat"><span class="d" id="pSDot"></span><span id="pStat">Henter …</span></div></div>
<div class="pbody">
<div id="pErr"></div>
<div class="bots" id="pBots"></div>
<div class="pset" id="pSet"></div>
<p class="pnote">Botene kjører på GitHub døgnet rundt, også når appen er lukket. De sjekker markedet ca. hvert 5.–20. minutt og handler med bekreftet inngang: short når RSI har vært overkjøpt og faller under 70 igjen, long når RSI har vært oversolgt og stiger over 30 igjen (sett "confirm": false i config.json for å gå inn med en gang RSI går inn i sonen). «2+» handler når minst to av 30m/1h/4h har vært i samme sone og går ut av den. Aksjer og BTC/ETH er med. Stop-loss og take-profit sjekkes mot høy/lav siden forrige sjekk. Start/pause, risiko og nullstilling endrer du i config.json (⚙︎ Innstillinger). Simulert – ingen ekte ordre.</p>
<h4 id="pOpenH">Åpne posisjoner</h4><div class="scroll"><table class="pt"><thead><tr><th>Ticker</th><th>Side</th><th>Inngang</th><th>Nå</th><th class="hm">SL / TP</th><th>P&amp;L</th></tr></thead><tbody id="pOpen"></tbody></table></div>
<h4 id="pHistH">Historikk</h4><div class="scroll"><table class="pt"><thead><tr><th>Ticker</th><th>Side</th><th class="hm">Inn → ut</th><th>P&amp;L</th><th>Grunn</th></tr></thead><tbody id="pHist"></tbody></table></div>
</div></div></div>`);

const fresh=()=>st&&Date.now()-st.lastRun<45*6e4;
function render(){
 const any=st&&BOTS.some(([k])=>st.cfg?.on?.[k]);
 const dot="d"+(st?(fresh()&&any?" on":" warn"):"");
 $("pDot").className=dot;$("pSDot").className=dot;
 if(!st){$("pPl").textContent="–";$("pStat").textContent=err||"Henter …";$("pErr").innerHTML=err?`<div class="perr">${err}</div>`:"";$("pBots").innerHTML="";$("pSet").innerHTML="";$("pOpen").innerHTML="";$("pHist").innerHTML="";return}
 const tot=BOTS.reduce((a,[k])=>a+equity(st.bots[k])-start(),0);
 $("pPl").textContent=sgn(tot);$("pPl").className="mono "+sg(tot);
 $("pStat").innerHTML=`Sist kjørt for ${ago(st.lastRun)} siden${fresh()?"":" – <a href='"+RUNS+"' target='_blank' rel='noopener' style='color:var(--warn)'>sjekk GitHub</a>"} · ${st.runs} kjøringer${st.errors?.length?` · ${st.errors.length} tickere feilet sist`:""}`;
 $("pErr").innerHTML=err?`<div class="perr">${err} – viser siste kjente data.</div>`:"";
 if(!isOpen)return;
 const c=st.cfg||{};
 $("pBots").innerHTML=BOTS.map(([k,n])=>{const b=st.bots[k],eq=equity(b),pl=eq-start(),w=b.hist.filter(h=>h.pnl>0).length,no=Object.keys(b.pos).length,on=c.on?.[k];
  return `<div class="bot ${sel===k?"sel":""}" data-bot="${k}" role="button"><div class="bh"><span class="bn">${n}</span><span class="tg ${on?"on":""}">${on?"● På":"○ Av"}</span></div>
<span class="eq mono">${fmtU(eq)}</span><span class="pl mono ${sg(pl)}">${sgn(pl)} <small>(${(pl/start()*100).toFixed(1)}%)</small></span>
<div class="bs"><span>Treff ${b.hist.length?Math.round(w/b.hist.length*100)+"%":"–"}</span><span>${b.hist.length} lukket</span><span>${no} åpne</span></div></div>`}).join("");
 $("pSet").innerHTML=`<span>Stop-loss <b>${c.sl}%</b></span><span>Take-profit <b>${+(c.sl*c.rr).toFixed(2)}%</b> (R:R 1:${c.rr})</span><span>Størrelse <b>${c.size}%</b></span><span>Gearing <b>${c.lev}x</b></span><span>Maks åpne <b>${c.maxPos}</b></span><span>Inngang <b>${c.confirm?"bekreftet (RSI ut av sonen igjen)":"rask (RSI inn i sonen)"}</b></span><span>Short <b>${c.shorts?"på":"av"}</b></span>${c.exitRsi?`<span>Lukk ved RSI <b>${c.exitRsi}</b></span>`:""}<a class="btn" href="${CFG_EDIT}" target="_blank" rel="noopener">Endre i config.json</a>`;
 const b=st.bots[sel];
 $("pOpenH").textContent=`Åpne posisjoner · ${NAME[sel]}-bot`;$("pHistH").textContent=`Historikk · ${NAME[sel]}-bot`;
 $("pOpen").innerHTML=Object.keys(b.pos).map(t=>{const p=b.pos[t],cur=px(t),v=pnl(p,cur??p.entry),pc=v/p.margin*100;
  return `<tr><td class="tk">${R.nm(t)}<span class="ts">Åpnet ${tm(p.time)}</span></td><td><span class="side ${p.side>0?"l":"s"}">${p.side>0?"LONG":"SHORT"} ${p.lev}x</span></td><td class="mono">${fmtP(p.entry)}</td><td class="mono">${fmtP(cur)}</td><td class="mono hm">${fmtP(p.sl)} / ${fmtP(p.tp)}</td><td class="mono ${sg(v)}">${sgn(v)} <small>(${pc.toFixed(1)}%)</small></td></tr>`}).join("")
  ||`<tr><td colspan="6" class="pempty">${c.on?.[sel]?"Venter på neste signal …":"Boten er av. Slå den på i config.json (⚙︎ Innstillinger)."}</td></tr>`;
 $("pHist").innerHTML=b.hist.slice(0,100).map(h=>`<tr><td class="tk">${R.nm(h.t)}<span class="ts">${tm(h.open)} → ${tm(h.close)}</span></td><td><span class="side ${h.side>0?"l":"s"}">${h.side>0?"LONG":"SHORT"}</span></td><td class="mono hm">${fmtP(h.entry)} → ${fmtP(h.exit)}</td><td class="mono ${sg(h.pnl)}">${sgn(h.pnl)} <small>(${h.pct.toFixed(1)}%)</small></td><td>${h.why}</td></tr>`).join("")
  ||`<tr><td colspan="5" class="pempty">Ingen lukkede handler ennå.</td></tr>`;
}
$("pBots").addEventListener("click",e=>{const c=e.target.closest("[data-bot]");if(c){sel=c.dataset.bot;try{localStorage.setItem("rsiPaper.sel",sel)}catch(e){}render()}});
$("ppill").onclick=()=>{isOpen=true;$("pBox").classList.add("open");render();load()};
$("pClose").onclick=()=>{isOpen=false;$("pBox").classList.remove("open")};
$("pBox").addEventListener("click",e=>{if(e.target.id==="pBox")$("pClose").click()});
addEventListener("keydown",e=>{if(isOpen&&e.key==="Escape")$("pClose").click()});
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")load()});
load();setInterval(load,60e3);setInterval(()=>{if(isOpen)render();else if(st){const tot=BOTS.reduce((a,[k])=>a+equity(st.bots[k])-start(),0);$("pPl").textContent=sgn(tot);$("pPl").className="mono "+sg(tot)}},2000);
})();
