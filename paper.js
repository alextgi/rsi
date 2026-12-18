// Paper trading for RSI-monitor: simulert konto som følger RSI-signalene. Ingen ekte ordre.
(()=>{
const R=window.RSI;if(!R)return;
const KEY="rsiPaper.v1",$=id=>document.getElementById(id);
const DEF={on:false,trig:"r1",shorts:true,size:10,lev:2,sl:3,rr:3,exitRsi:0,fee:0.05,maxPos:5,start:10000};
let st;
try{st=JSON.parse(localStorage.getItem(KEY))}catch(e){}
if(!st||!st.cfg)st={cfg:{...DEF},cash:DEF.start,pos:{},hist:[]};
st.cfg={...DEF,...st.cfg};
if("tp"in st.cfg){delete st.cfg.tp;st.cfg.exitRsi=0} // gammel versjon: gå over til fast R:R
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(st))}catch(e){}};
const prev={}; // forrige sone per ticker (ikke lagret: ingen handel på gamle signaler etter omstart)
const TF={r15:"15m",r1:"1h",r4:"4h",multi:"2+ tidsrammer"};

// ---------- logikk ----------
const px=t=>R.S[t]?.px;
function zoneOf(t){
  const s=R.S[t],c=st.cfg;
  if(c.trig!=="multi")return R.zone(s[c.trig]);
  const z=R.TFS.map(([k])=>R.zone(s[k]));
  if(z.includes(null))return null;
  return z.filter(x=>x==="ob").length>=2?"ob":z.filter(x=>x==="os").length>=2?"os":"n";
}
const tpPct=()=>st.cfg.sl*st.cfg.rr;
const exitKey=()=>st.cfg.trig==="multi"?"r1":st.cfg.trig;
function pnl(p,price){return (price-p.entry)*p.qty*p.side}
function equity(){let e=st.cash;for(const t in st.pos){const p=st.pos[t],c=px(t)??p.entry;e+=p.margin+pnl(p,c)}return e}
function open(t,side){
  const c=st.cfg,price=px(t);if(!price||st.pos[t]||Object.keys(st.pos).length>=c.maxPos)return;
  if(side<0&&!c.shorts)return;
  const margin=equity()*c.size/100,notional=margin*c.lev,fee=notional*c.fee/100;
  if(margin+fee>st.cash||margin<1)return;
  st.cash-=margin+fee;
  st.pos[t]={side,entry:price,qty:notional/price,margin,lev:c.lev,fee,time:Date.now(),tf:TF[c.trig],rsi:R.S[t][exitKey()]};
  const msg=`📄 ${side>0?"LONG":"SHORT"} ${R.nm(t)} @ ${fmtP(price)} (${TF[c.trig]} ${side>0?"oversolgt":"overkjøpt"})`;
  R.toast(msg,side>0?"os":"ob");R.beep(side>0?"os":"ob");save();
}
function close(t,why){
  const p=st.pos[t];if(!p)return;
  const price=px(t)??p.entry,gross=Math.max(pnl(p,price),-p.margin),fee=price*p.qty*st.cfg.fee/100;
  st.cash+=p.margin+gross-fee;
  const net=gross-fee-p.fee;
  st.hist.unshift({t,side:p.side,entry:p.entry,exit:price,pnl:net,pct:net/p.margin*100,why,open:p.time,close:Date.now(),tf:p.tf});
  if(st.hist.length>300)st.hist.length=300;
  delete st.pos[t];
  R.toast(`📄 Lukket ${R.nm(t)}: ${net>=0?"+":""}${fmtU(net)} (${why})`,net>=0?"os":"ob");save();
}
function step(){
  if(!R.loaded())return;
  for(const t of R.TICKERS){
    const s=R.S[t];if(!s||!s.c1.size||s.px==null)continue;
    // exits
    const p=st.pos[t];
    if(p){
      const move=(s.px/p.entry-1)*100*p.side,r=s[exitKey()];
      if(pnl(p,s.px)<=-p.margin*0.9)close(t,"Likvidert");
      else if(move<=-st.cfg.sl)close(t,"Stop-loss");
      else if(move>=tpPct())close(t,"Take-profit");
      else if(st.cfg.exitRsi>0&&r!=null&&(p.side>0?r>=st.cfg.exitRsi:r<=st.cfg.exitRsi))close(t,"RSI normalisert");
    }
    // entries: bare når sonen akkurat skifter
    const z=zoneOf(t);if(z==null)continue;
    const was=prev[t];prev[t]=z;
    if(!st.cfg.on||was===undefined||was===z)continue;
    if(z==="os")open(t,1);else if(z==="ob")open(t,-1);
  }
  if(isOpen)draw();updPill();
}

// ---------- UI ----------
const fmtP=v=>v==null?"–":v.toLocaleString("en-US",{minimumFractionDigits:R.dec(v),maximumFractionDigits:R.dec(v)});
const fmtU=v=>(v<0?"-$":"$")+Math.abs(v).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
const sg=v=>v>0?"up":v<0?"dn":"";
const ago=ms=>{const m=Math.round((Date.now()-ms)/6e4);return m<60?m+"m":m<1440?Math.floor(m/60)+"t "+(m%60)+"m":Math.floor(m/1440)+"d"};
const tm=ms=>new Date(ms).toLocaleString("no-NO",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});

document.head.insertAdjacentHTML("beforeend",`<style>
#ppill{position:fixed;left:16px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:15;display:flex;align-items:center;gap:8px;background:#1a1f26;border:1px solid var(--line);border-radius:999px;padding:10px 16px;font-weight:600;box-shadow:0 8px 24px #0008;cursor:pointer}
#ppill .d{width:8px;height:8px;border-radius:50%;background:var(--mute)}#ppill .d.on{background:var(--os)}
#pBox{position:fixed;inset:0;background:#000a;display:none;align-items:center;justify-content:center;z-index:25;padding:16px}
#pBox.open{display:flex}
.pw{width:min(1100px,100%);max-height:min(860px,100%);background:var(--panel);border:1px solid var(--line);border-radius:12px;display:flex;flex-direction:column;overflow:hidden}
.ph{display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding:12px 16px;border-bottom:1px solid var(--line)}
.ph h3{margin:0;font-size:20px;flex:1}
.pbody{overflow:auto;padding:0 0 16px}
.pk{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:1px;background:var(--line);border-bottom:1px solid var(--line)}
.pk div{background:var(--bg);padding:12px 16px}.pk b{display:block;font-size:24px;line-height:1.1}.pk span{color:var(--mute);font-size:12px}
.pset{display:flex;flex-wrap:wrap;gap:8px 14px;padding:12px 16px;border-bottom:1px solid var(--line);align-items:center}
.pset label{display:flex;align-items:center;gap:6px;color:var(--mute);font-size:12.5px}
.pset input[type=number],.pset select{width:64px;background:#0b0d10;border:1px solid var(--line);border-radius:6px;padding:5px 6px;text-align:center;color:var(--ink)}
.pset select{width:auto}
.pbody h4{margin:14px 16px 6px;font-size:13px;color:var(--mute);font-weight:600}
.pt{width:100%;border-collapse:collapse}.pt td,.pt th{padding:7px 12px;border-bottom:1px solid #161a20;white-space:nowrap;text-align:left;font-size:13px}
.pt th{color:var(--mute);font-size:11.5px;font-weight:600;position:static;cursor:default}
.side{font-weight:700;font-size:11.5px;padding:2px 6px;border-radius:4px}.side.l{background:#3ddc9722;color:var(--os)}.side.s{background:#ff5d5d22;color:var(--ob)}
.pnote{color:var(--mute);font-size:12px;padding:10px 16px 0}
.pempty{color:var(--mute);font-size:12.5px;padding:6px 16px}
@media(max-width:700px){
  #pBox{padding:0}.pw{width:100%;height:100dvh;max-height:none;border-radius:0;border:0;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)}
  .pk{grid-template-columns:repeat(2,minmax(0,1fr))}.pk div:first-child{grid-column:1/-1}.pk b{font-size:20px}
  .pset input[type=number],.pset select{font-size:16px}
  .pt tbody tr{display:table-row;padding:0}.pt tbody td{display:table-cell;white-space:nowrap}
  .pt td,.pt th{padding:7px 8px!important;font-size:12.5px;border-bottom:1px solid #161a20!important}.pt .hm{display:none!important}
  #ppill{left:12px}
}
</style>`);
document.body.insertAdjacentHTML("beforeend",`
<div id="ppill" role="button" aria-label="Åpne paper trading"><span class="d" id="pDot"></span><span>Paper</span><span class="mono" id="pPl">$0.00</span></div>
<div id="pBox" role="dialog" aria-modal="true"><div class="pw">
 <div class="ph"><h3>📄 Paper trading</h3>
  <button class="btn" id="pRun">▶ Start</button><button class="btn" id="pReset">Nullstill</button><button class="btn" id="pClose">Lukk ✕</button></div>
 <div class="pbody">
  <div class="pk">
   <div><b class="mono" id="pEq">–</b><span>Kontoverdi (start <span id="pStart"></span>)</span></div>
   <div><b class="mono" id="pTot">–</b><span>Total P&amp;L</span></div>
   <div><b class="mono" id="pUnr">–</b><span>Urealisert</span></div>
   <div><b class="mono" id="pWin">–</b><span>Treffrate</span></div>
   <div><b class="mono" id="pN">–</b><span>Lukkede handler</span></div>
  </div>
  <div class="pset">
   <label>Signal <select id="ps_trig"><option value="r15">15m</option><option value="r1">1h</option><option value="r4">4h</option><option value="multi">2+ tidsrammer</option></select></label>
   <label><input type="checkbox" id="ps_shorts"> Short på overkjøpt</label>
   <label>Størrelse % <input type="number" id="ps_size" min="1" max="100"></label>
   <label>Gearing x <input type="number" id="ps_lev" min="1" max="20"></label>
   <label>Stop-loss % <input type="number" id="ps_sl" min="0.1" step="0.1"></label>
   <label>R:R 1: <input type="number" id="ps_rr" min="0.5" step="0.5"></label><span class="mono" style="color:var(--os);font-size:12.5px" id="pTp"></span>
   <label>Lukk ved RSI <input type="number" id="ps_exitRsi" min="0" max="99"></label><span style="color:var(--mute);font-size:11.5px">(0 = av)</span>
   <label>Maks åpne <input type="number" id="ps_maxPos" min="1" max="25"></label>
   <label>Gebyr % <input type="number" id="ps_fee" min="0" step="0.005"></label>
  </div>
  <p class="pnote">Simulert konto, ingen ekte ordre. Long når RSI går inn i oversolgt, short når den går inn i overkjøpt. Lukkes ved stop-loss eller take-profit (= stop-loss × R:R). Valgfritt: lukk også når RSI er tilbake til et nivå. Handler bare mens appen er åpen.</p>
  <h4>Åpne posisjoner</h4><div class="scroll"><table class="pt"><thead><tr><th>Ticker</th><th>Side</th><th>Inngang</th><th>Nå</th><th class="hm">RSI</th><th>P&amp;L</th><th class="hm">Tid</th><th></th></tr></thead><tbody id="pOpen"></tbody></table></div>
  <h4>Historikk</h4><div class="scroll"><table class="pt"><thead><tr><th>Ticker</th><th>Side</th><th class="hm">Inn → ut</th><th>P&amp;L</th><th>Grunn</th><th class="hm">Lukket</th></tr></thead><tbody id="pHist"></tbody></table></div>
 </div></div></div>`);

let isOpen=false;
const unr=()=>Object.keys(st.pos).reduce((a,t)=>a+pnl(st.pos[t],px(t)??st.pos[t].entry),0);
function updPill(){
  const tot=equity()-st.cfg.start;
  $("pPl").textContent=(tot>=0?"+":"")+fmtU(tot);$("pPl").className="mono "+sg(tot);
  $("pDot").className="d"+(st.cfg.on?" on":"");
}
function draw(){
  const c=st.cfg,eq=equity(),tot=eq-c.start,u=unr(),wins=st.hist.filter(h=>h.pnl>0).length;
  $("pEq").textContent=fmtU(eq);$("pStart").textContent=fmtU(c.start);
  $("pTot").textContent=(tot>=0?"+":"")+fmtU(tot);$("pTot").className="mono "+sg(tot);
  $("pUnr").textContent=(u>=0?"+":"")+fmtU(u);$("pUnr").className="mono "+sg(u);
  $("pWin").textContent=st.hist.length?Math.round(wins/st.hist.length*100)+"%":"–";
  $("pN").textContent=st.hist.length;$("pTp").textContent=`→ TP ${+tpPct().toFixed(2)}%`;
  $("pRun").textContent=c.on?"⏸ Pause":"▶ Start";$("pRun").classList.toggle("on",c.on);
  const k=exitKey();
  $("pOpen").innerHTML=Object.keys(st.pos).map(t=>{const p=st.pos[t],cur=px(t),v=pnl(p,cur??p.entry),pc=v/p.margin*100,r=R.S[t][k];
    return `<tr><td class="tk">${R.nm(t)}</td><td><span class="side ${p.side>0?"l":"s"}">${p.side>0?"LONG":"SHORT"} ${p.lev}x</span></td><td class="mono">${fmtP(p.entry)}</td><td class="mono">${fmtP(cur)}</td><td class="mono hm">${r==null?"–":r.toFixed(1)}</td><td class="mono ${sg(v)}">${v>=0?"+":""}${fmtU(v)} <small>(${pc.toFixed(1)}%)</small></td><td class="hm">${ago(p.time)}</td><td><button class="btn" data-close="${t}">Lukk</button></td></tr>`}).join("")
    ||`<tr><td colspan="8" class="pempty">${c.on?"Venter på neste signal …":"Trykk ▶ Start for å la boten handle på signalene."}</td></tr>`;
  $("pHist").innerHTML=st.hist.slice(0,100).map(h=>`<tr><td class="tk">${R.nm(h.t)}</td><td><span class="side ${h.side>0?"l":"s"}">${h.side>0?"LONG":"SHORT"}</span></td><td class="mono hm">${fmtP(h.entry)} → ${fmtP(h.exit)}</td><td class="mono ${sg(h.pnl)}">${h.pnl>=0?"+":""}${fmtU(h.pnl)} <small>(${h.pct.toFixed(1)}%)</small></td><td>${h.why}</td><td class="hm">${tm(h.close)}</td></tr>`).join("")
    ||`<tr><td colspan="6" class="pempty">Ingen lukkede handler ennå.</td></tr>`;
}
function syncInputs(){for(const k of["trig","size","lev","sl","rr","exitRsi","maxPos","fee"])$("ps_"+k).value=st.cfg[k];$("ps_shorts").checked=st.cfg.shorts}
for(const k of["trig","size","lev","sl","rr","exitRsi","maxPos","fee"])$("ps_"+k).addEventListener("change",e=>{
  const v=k==="trig"?e.target.value:+e.target.value;if(k!=="trig"&&!(v>=0))return syncInputs();
  st.cfg[k]=v;if(k==="trig")for(const t in prev)delete prev[t];save();draw()});
$("ps_shorts").addEventListener("change",e=>{st.cfg.shorts=e.target.checked;save()});
$("ppill").onclick=()=>{isOpen=true;syncInputs();draw();$("pBox").classList.add("open")};
$("pClose").onclick=()=>{isOpen=false;$("pBox").classList.remove("open")};
$("pBox").addEventListener("click",e=>{if(e.target.id==="pBox")$("pClose").click()});
$("pRun").onclick=()=>{st.cfg.on=!st.cfg.on;save();draw();updPill();R.toast(st.cfg.on?"📄 Paper trading startet – venter på nye signaler":"📄 Paper trading satt på pause",st.cfg.on?"os":"x")};
$("pReset").onclick=e=>{
  if(e.target.dataset.sure!=="1"){e.target.dataset.sure="1";e.target.textContent="Sikker? Trykk igjen";setTimeout(()=>{e.target.dataset.sure="";e.target.textContent="Nullstill"},4000);return}
  st={cfg:{...st.cfg,on:false},cash:st.cfg.start,pos:{},hist:[]};save();e.target.dataset.sure="";e.target.textContent="Nullstill";draw();updPill()};
$("pOpen").addEventListener("click",e=>{const b=e.target.closest("[data-close]");if(b){close(b.dataset.close,"Manuelt");draw()}});
addEventListener("keydown",e=>{if(isOpen&&e.key==="Escape")$("pClose").click()});
updPill();setInterval(step,1000);
})();
