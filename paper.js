// Paper trading for RSI-monitor: fire simulerte boter (15m, 1h, 4h, 2+) som følger RSI-signalene. Ingen ekte ordre.
(()=>{
const R=window.RSI;if(!R)return;
const KEY="rsiPaper.v2",OLD="rsiPaper.v1",$=id=>document.getElementById(id);
const BOTS=[["r15","15m"],["r1","1h"],["r4","4h"],["multi","2+ tidsrammer"]];
const DEF={shorts:true,size:10,lev:2,sl:3,rr:3,exitRsi:0,fee:0.05,maxPos:5,start:10000};
const newBot=on=>({on,cash:DEF.start,pos:{},hist:[]});
let st;
try{st=JSON.parse(localStorage.getItem(KEY))}catch(e){}
if(!st||!st.bots){
  st={cfg:{...DEF},bots:{},sel:"r1"};
  BOTS.forEach(([k])=>st.bots[k]=newBot(false));
  try{ // flytt den gamle enkeltboten inn i sin plass
    const o=JSON.parse(localStorage.getItem(OLD));
    if(o&&o.cfg){const k=o.cfg.trig||"r1";st.bots[k]={on:!!o.cfg.on,cash:o.cash,pos:o.pos||{},hist:o.hist||[]};
      for(const f of["shorts","size","lev","sl","fee","maxPos"])if(o.cfg[f]!=null)st.cfg[f]=o.cfg[f];
      if(o.cfg.rr)st.cfg.rr=o.cfg.rr;st.sel=k}
  }catch(e){}
}
st.cfg={...DEF,...st.cfg};BOTS.forEach(([k])=>{st.bots[k]=st.bots[k]||newBot(false)});
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(st))}catch(e){}};
save();
const prev={};BOTS.forEach(([k])=>prev[k]={}); // forrige sone per bot/ticker (ikke lagret: ingen handel på gamle signaler etter omstart)
const NAME=Object.fromEntries(BOTS);

// ---------- logikk ----------
const px=t=>R.S[t]?.px;
function zoneOf(t,k){
  const s=R.S[t];
  if(k!=="multi")return R.zone(s[k]);
  const z=R.TFS.map(([x])=>R.zone(s[x]));
  if(z.includes(null))return null;
  return z.filter(x=>x==="ob").length>=2?"ob":z.filter(x=>x==="os").length>=2?"os":"n";
}
const tpPct=()=>st.cfg.sl*st.cfg.rr;
const exitKey=k=>k==="multi"?"r1":k;
const pnl=(p,price)=>(price-p.entry)*p.qty*p.side;
function equity(b){let e=b.cash;for(const t in b.pos){const p=b.pos[t];e+=p.margin+pnl(p,px(t)??p.entry)}return e}
const unr=b=>Object.keys(b.pos).reduce((a,t)=>a+pnl(b.pos[t],px(t)??b.pos[t].entry),0);
function open(k,t,side){
  const b=st.bots[k],c=st.cfg,price=px(t);if(!price||b.pos[t]||Object.keys(b.pos).length>=c.maxPos)return;
  if(side<0&&!c.shorts)return;
  const margin=equity(b)*c.size/100,notional=margin*c.lev,fee=notional*c.fee/100;
  if(margin+fee>b.cash||margin<1)return;
  b.cash-=margin+fee;
  b.pos[t]={side,entry:price,qty:notional/price,margin,lev:c.lev,fee,time:Date.now()};
  R.toast(`📄 ${NAME[k]}-bot: ${side>0?"LONG":"SHORT"} ${R.nm(t)} @ ${fmtP(price)}`,side>0?"os":"ob");R.beep(side>0?"os":"ob");save();
}
function close(k,t,why){
  const b=st.bots[k],p=b.pos[t];if(!p)return;
  const price=px(t)??p.entry,gross=Math.max(pnl(p,price),-p.margin),fee=price*p.qty*st.cfg.fee/100;
  b.cash+=p.margin+gross-fee;
  const net=gross-fee-p.fee;
  b.hist.unshift({t,side:p.side,entry:p.entry,exit:price,pnl:net,pct:net/p.margin*100,why,open:p.time,close:Date.now()});
  if(b.hist.length>300)b.hist.length=300;
  delete b.pos[t];
  R.toast(`📄 ${NAME[k]}-bot lukket ${R.nm(t)}: ${net>=0?"+":""}${fmtU(net)} (${why})`,net>=0?"os":"ob");save();
}
function step(){
  if(!R.loaded())return;
  for(const[k]of BOTS){
    const b=st.bots[k];
    for(const t of R.TICKERS){
      const s=R.S[t];if(!s||!s.c1.size||s.px==null)continue;
      const p=b.pos[t];
      if(p){
        const move=(s.px/p.entry-1)*100*p.side,r=s[exitKey(k)];
        if(pnl(p,s.px)<=-p.margin*0.9)close(k,t,"Likvidert");
        else if(move<=-st.cfg.sl)close(k,t,"Stop-loss");
        else if(move>=tpPct())close(k,t,"Take-profit");
        else if(st.cfg.exitRsi>0&&r!=null&&(p.side>0?r>=st.cfg.exitRsi:r<=st.cfg.exitRsi))close(k,t,"RSI normalisert");
      }
      const z=zoneOf(t,k);if(z==null)continue;
      const was=prev[k][t];prev[k][t]=z;
      if(!b.on||was===undefined||was===z)continue;
      if(z==="os")open(k,t,1);else if(z==="ob")open(k,t,-1);
    }
  }
  if(isOpen)draw();updPill();
}

// ---------- UI ----------
const fmtP=v=>v==null?"–":v.toLocaleString("en-US",{minimumFractionDigits:R.dec(v),maximumFractionDigits:R.dec(v)});
const fmtU=v=>(v<0?"-$":"$")+Math.abs(v).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
const sgn=v=>(v>=0?"+":"")+fmtU(v);
const sg=v=>v>0?"up":v<0?"dn":"";
const ago=ms=>{const m=Math.round((Date.now()-ms)/6e4);return m<60?m+"m":m<1440?Math.floor(m/60)+"t "+(m%60)+"m":Math.floor(m/1440)+"d"};
const tm=ms=>new Date(ms).toLocaleString("no-NO",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});

document.head.insertAdjacentHTML("beforeend",`<style>
#ppill{position:fixed;left:16px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:15;display:flex;align-items:center;gap:8px;background:#1a1f26;border:1px solid var(--line);border-radius:999px;padding:10px 16px;font-weight:600;box-shadow:0 8px 24px #0008;cursor:pointer}
#ppill .d{width:8px;height:8px;border-radius:50%;background:var(--mute)}#ppill .d.on{background:var(--os)}
#pBox{position:fixed;inset:0;background:#000a;display:none;align-items:center;justify-content:center;z-index:25;padding:16px}
#pBox.open{display:flex}
.pw{width:min(1100px,100%);max-height:min(880px,100%);background:var(--panel);border:1px solid var(--line);border-radius:12px;display:flex;flex-direction:column;overflow:hidden}
.ph{display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding:12px 16px;border-bottom:1px solid var(--line)}
.ph h3{margin:0;font-size:20px;flex:1}
.pbody{overflow:auto;padding:0 0 16px}
.bots{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1px;background:var(--line);border-bottom:1px solid var(--line)}
.bot{background:var(--bg);padding:12px 14px;cursor:pointer;position:relative;border:0;text-align:left;color:var(--ink);font:inherit}
.bot.sel{background:#151b24;box-shadow:inset 0 -3px 0 var(--acc)}
.bot .bh{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px}
.bot .bn{font-weight:700;font-size:14px}
.bot .eq{display:block;font-size:20px;font-weight:700;line-height:1.1}
.bot .pl{font-size:13px;font-weight:600}
.bot .bs{display:flex;gap:10px;color:var(--mute);font-size:11.5px;margin-top:4px;flex-wrap:wrap}
.tg{font-size:11px;font-weight:700;padding:3px 8px;border-radius:999px;border:1px solid var(--line);background:#1a1f26;color:var(--mute);cursor:pointer}
.tg.on{color:var(--os);border-color:#3ddc9766;background:#3ddc9718}
.pset{display:flex;flex-wrap:wrap;gap:8px 14px;padding:12px 16px;border-bottom:1px solid var(--line);align-items:center}
.pset label{display:flex;align-items:center;gap:6px;color:var(--mute);font-size:12.5px}
.pset input[type=number]{width:64px;background:#0b0d10;border:1px solid var(--line);border-radius:6px;padding:5px 6px;text-align:center;color:var(--ink)}
.pbody h4{margin:14px 16px 6px;font-size:13px;color:var(--mute);font-weight:600}
.pt{width:100%;border-collapse:collapse}.pt td,.pt th{padding:7px 12px;border-bottom:1px solid #161a20;white-space:nowrap;text-align:left;font-size:13px}
.pt th{color:var(--mute);font-size:11.5px;font-weight:600;position:static;cursor:default}
.side{font-weight:700;font-size:11.5px;padding:2px 6px;border-radius:4px}.side.l{background:#3ddc9722;color:var(--os)}.side.s{background:#ff5d5d22;color:var(--ob)}
.pnote{color:var(--mute);font-size:12px;padding:10px 16px 0}
.pempty{color:var(--mute);font-size:12.5px;padding:6px 16px}
@media(max-width:700px){
  #pBox{padding:0}.pw{width:100%;height:100dvh;max-height:none;border-radius:0;border:0;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)}
  .ph h3{font-size:17px;white-space:nowrap}
  .bots{grid-template-columns:repeat(2,minmax(0,1fr))}.bot .eq{font-size:18px}
  .pset input[type=number]{font-size:16px}
  .pt tbody tr{display:table-row;padding:0}.pt tbody td{display:table-cell;white-space:nowrap}
  .pt td,.pt th{padding:7px 8px!important;font-size:12.5px;border-bottom:1px solid #161a20!important}.pt .hm{display:none!important}
  #ppill{left:12px}
}
</style>`);
document.body.insertAdjacentHTML("beforeend",`
<div id="ppill" role="button" aria-label="Åpne paper trading"><span class="d" id="pDot"></span><span>Paper</span><span class="mono" id="pPl">$0.00</span></div>
<div id="pBox" role="dialog" aria-modal="true"><div class="pw">
 <div class="ph"><h3>📄 Paper trading</h3>
  <button class="btn" id="pRun">▶ Start alle</button><button class="btn" id="pReset">Nullstill</button><button class="btn" id="pClose">Lukk ✕</button></div>
 <div class="pbody">
  <div class="bots" id="pBots"></div>
  <div class="pset">
   <label><input type="checkbox" id="ps_shorts"> Short på overkjøpt</label>
   <label>Størrelse % <input type="number" id="ps_size" min="1" max="100"></label>
   <label>Gearing x <input type="number" id="ps_lev" min="1" max="20"></label>
   <label>Stop-loss % <input type="number" id="ps_sl" min="0.1" step="0.1"></label>
   <label>R:R 1: <input type="number" id="ps_rr" min="0.5" step="0.5"></label><span class="mono" style="color:var(--os);font-size:12.5px" id="pTp"></span>
   <label>Lukk ved RSI <input type="number" id="ps_exitRsi" min="0" max="99"></label><span style="color:var(--mute);font-size:11.5px">(0 = av)</span>
   <label>Maks åpne <input type="number" id="ps_maxPos" min="1" max="25"></label>
   <label>Gebyr % <input type="number" id="ps_fee" min="0" step="0.005"></label>
  </div>
  <p class="pnote">Fire simulerte kontoer på ${fmtU(DEF.start)} hver, ingen ekte ordre. Hver bot handler på sin egen tidsramme: long når RSI går inn i oversolgt, short når den går inn i overkjøpt. «2+» handler når minst to tidsrammer er i samme sone. Felles risiko: stop-loss, take-profit = stop-loss × R:R. Trykk på en bot for å se posisjonene. Handler bare mens appen er åpen.</p>
  <h4 id="pOpenH">Åpne posisjoner</h4><div class="scroll"><table class="pt"><thead><tr><th>Ticker</th><th>Side</th><th>Inngang</th><th>Nå</th><th class="hm">RSI</th><th>P&amp;L</th><th class="hm">Tid</th><th></th></tr></thead><tbody id="pOpen"></tbody></table></div>
  <h4 id="pHistH">Historikk</h4><div class="scroll"><table class="pt"><thead><tr><th>Ticker</th><th>Side</th><th class="hm">Inn → ut</th><th>P&amp;L</th><th>Grunn</th><th class="hm">Lukket</th></tr></thead><tbody id="pHist"></tbody></table></div>
 </div></div></div>`);

let isOpen=false;
const anyOn=()=>BOTS.some(([k])=>st.bots[k].on);
const totPL=()=>BOTS.reduce((a,[k])=>a+equity(st.bots[k])-st.cfg.start,0);
function updPill(){
  const t=totPL();$("pPl").textContent=sgn(t);$("pPl").className="mono "+sg(t);
  $("pDot").className="d"+(anyOn()?" on":"");
}
function draw(){
  const c=st.cfg;
  $("pBots").innerHTML=BOTS.map(([k,n])=>{const b=st.bots[k],eq=equity(b),pl=eq-c.start,w=b.hist.filter(h=>h.pnl>0).length,no=Object.keys(b.pos).length;
    return `<div class="bot ${st.sel===k?"sel":""}" data-bot="${k}" role="button"><div class="bh"><span class="bn">${n}</span><span class="tg ${b.on?"on":""}" data-tg="${k}">${b.on?"● På":"○ Av"}</span></div>
    <span class="eq mono">${fmtU(eq)}</span><span class="pl mono ${sg(pl)}">${sgn(pl)} <small>(${(pl/c.start*100).toFixed(1)}%)</small></span>
    <div class="bs"><span>Treff ${b.hist.length?Math.round(w/b.hist.length*100)+"%":"–"}</span><span>${b.hist.length} lukket</span><span>${no} åpne</span></div></div>`}).join("");
  $("pTp").textContent=`→ TP ${+tpPct().toFixed(2)}%`;
  $("pRun").textContent=anyOn()?"⏸ Pause alle":"▶ Start alle";$("pRun").classList.toggle("on",anyOn());
  const k=st.sel,b=st.bots[k],ek=exitKey(k);
  $("pOpenH").textContent=`Åpne posisjoner · ${NAME[k]}-bot`;$("pHistH").textContent=`Historikk · ${NAME[k]}-bot`;
  $("pOpen").innerHTML=Object.keys(b.pos).map(t=>{const p=b.pos[t],cur=px(t),v=pnl(p,cur??p.entry),pc=v/p.margin*100,r=R.S[t][ek];
    return `<tr><td class="tk">${R.nm(t)}</td><td><span class="side ${p.side>0?"l":"s"}">${p.side>0?"LONG":"SHORT"} ${p.lev}x</span></td><td class="mono">${fmtP(p.entry)}</td><td class="mono">${fmtP(cur)}</td><td class="mono hm">${r==null?"–":r.toFixed(1)}</td><td class="mono ${sg(v)}">${sgn(v)} <small>(${pc.toFixed(1)}%)</small></td><td class="hm">${ago(p.time)}</td><td><button class="btn" data-close="${t}">Lukk</button></td></tr>`}).join("")
    ||`<tr><td colspan="8" class="pempty">${b.on?"Venter på neste signal …":"Boten er av. Trykk «○ Av» på kortet, eller ▶ Start alle."}</td></tr>`;
  $("pHist").innerHTML=b.hist.slice(0,100).map(h=>`<tr><td class="tk">${R.nm(h.t)}</td><td><span class="side ${h.side>0?"l":"s"}">${h.side>0?"LONG":"SHORT"}</span></td><td class="mono hm">${fmtP(h.entry)} → ${fmtP(h.exit)}</td><td class="mono ${sg(h.pnl)}">${sgn(h.pnl)} <small>(${h.pct.toFixed(1)}%)</small></td><td>${h.why}</td><td class="hm">${tm(h.close)}</td></tr>`).join("")
    ||`<tr><td colspan="6" class="pempty">Ingen lukkede handler ennå.</td></tr>`;
}
const FIELDS=["size","lev","sl","rr","exitRsi","maxPos","fee"];
function syncInputs(){for(const f of FIELDS)$("ps_"+f).value=st.cfg[f];$("ps_shorts").checked=st.cfg.shorts}
for(const f of FIELDS)$("ps_"+f).addEventListener("change",e=>{const v=+e.target.value;if(!(v>=0))return syncInputs();st.cfg[f]=v;save();draw()});
$("ps_shorts").addEventListener("change",e=>{st.cfg.shorts=e.target.checked;save()});
$("pBots").addEventListener("click",e=>{
  const tg=e.target.closest("[data-tg]");
  if(tg){const k=tg.dataset.tg,b=st.bots[k];b.on=!b.on;for(const t in prev[k])delete prev[k][t];save();draw();updPill();
    R.toast(`📄 ${NAME[k]}-bot ${b.on?"startet – venter på nye signaler":"satt på pause"}`,b.on?"os":"x");return}
  const c=e.target.closest("[data-bot]");if(c){st.sel=c.dataset.bot;save();draw()}
});
$("ppill").onclick=()=>{isOpen=true;syncInputs();draw();$("pBox").classList.add("open")};
$("pClose").onclick=()=>{isOpen=false;$("pBox").classList.remove("open")};
$("pBox").addEventListener("click",e=>{if(e.target.id==="pBox")$("pClose").click()});
$("pRun").onclick=()=>{const on=!anyOn();BOTS.forEach(([k])=>{st.bots[k].on=on});save();draw();updPill();
  R.toast(on?"📄 Alle fire boter startet – venter på nye signaler":"📄 Alle boter satt på pause",on?"os":"x")};
$("pReset").onclick=e=>{
  if(e.target.dataset.sure!=="1"){e.target.dataset.sure="1";e.target.textContent="Sikker? Nullstiller alle";setTimeout(()=>{e.target.dataset.sure="";e.target.textContent="Nullstill"},4000);return}
  BOTS.forEach(([k])=>{st.bots[k]=newBot(false);st.bots[k].cash=st.cfg.start});save();e.target.dataset.sure="";e.target.textContent="Nullstill";draw();updPill()};
$("pOpen").addEventListener("click",e=>{const b=e.target.closest("[data-close]");if(b){close(st.sel,b.dataset.close,"Manuelt");draw()}});
addEventListener("keydown",e=>{if(isOpen&&e.key==="Escape")$("pClose").click()});
updPill();setInterval(step,1000);
})();
