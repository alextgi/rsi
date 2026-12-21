// Paper trading for RSI-monitor: viser simulerte boter som kjører på GitHub (Actions) døgnet rundt. Ingen ekte ordre.
(()=>{
const R=window.RSI;if(!R)return;
const $=id=>document.getElementById(id);
const SRC="https://raw.githubusercontent.com/alextgi/rsi/data/state.json";
const CFG_EDIT="https://github.com/alextgi/rsi/edit/main/config.json";
const RUNS="https://github.com/alextgi/rsi/actions/workflows/bot.yml";
const ALL=[["r30","30m"],["r1","1h"],["r4","4h"],["multi","2+ tidsrammer"],["claude","Claude"]];
let BOTS=ALL.slice(0,4);
const NAME=Object.fromEntries(ALL);
const COL={r30:"#7aa2ff",r1:"#3ddc97",r4:"#ffb648",multi:"#c792ea",claude:"#e8875f"};
const TZ=-new Date().getTimezoneOffset()*60;
let st=null,err=null,sel="r1",isOpen=false;
try{sel=localStorage.getItem("rsiPaper.sel")||"r1"}catch(e){}

async function load(){
 try{const r=await fetch(SRC+"?t="+Date.now(),{cache:"no-store"});
  if(r.status===404){err="Botene har ikke kjørt ennå – første kjøring kommer innen noen minutter.";st=null}
  else if(!r.ok)throw new Error("HTTP "+r.status);
  else{st=await r.json();err=null;BOTS=ALL.filter(([k])=>st.bots?.[k]);if(!st.bots?.[sel])sel="r1";R.paper=st;dispatchEvent(new Event("rsi-paper"))}}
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
.bots{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:1px;background:var(--line);border-bottom:1px solid var(--line)}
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
.bot .bn i{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px;vertical-align:1px}
#pEq{height:190px;margin:0 8px}
.pstats{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:1px;background:var(--line);border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
.pstats div{background:var(--bg);padding:9px 14px}.pstats b{display:block;font-size:16px;font-weight:700}.pstats span{color:var(--mute);font-size:11.5px}
@media(max-width:700px){.pstats{grid-template-columns:repeat(2,minmax(0,1fr))}#pEq{height:170px}}
.pnote{color:var(--mute);font-size:12px;padding:10px 16px 0}
.pk{display:grid;grid-template-columns:1fr 1fr;gap:1px;background:var(--line);border-bottom:1px solid var(--line)}
.pk>div{background:var(--bg);padding:10px 14px}.pk h5{margin:0 0 6px;font-size:12px;font-weight:700}.pk h5.l{color:var(--os)}.pk h5.s{color:var(--ob)}
.pk .r{display:flex;justify-content:space-between;gap:8px;font-size:13px;padding:2px 0}.pk .r b{font-weight:600}
.pkh{display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px;padding:10px 16px 6px;font-size:12.5px;color:var(--mute)}.pkh b{color:var(--ink)}
.pkp{padding:4px 16px 10px;font-size:12px;color:var(--mute);border-bottom:1px solid var(--line)}.pkp div{padding:2px 0}.pkp .up{color:var(--os)}.pkp .dn{color:var(--ob)}
.pempty{color:var(--mute);font-size:12.5px;padding:6px 16px}
.perr{color:var(--warn);font-size:12.5px;padding:10px 16px}
@media(max-width:700px){
#pBox{padding:0}.pw{width:100%;height:100dvh;max-height:none;border-radius:0;border:0;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)}
.ph h3{font-size:17px;white-space:nowrap}
.bots{grid-template-columns:repeat(2,minmax(0,1fr))}.bot .eq{font-size:18px}.bot[data-bot=claude]{grid-column:1/-1}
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
<div id="pPick"></div>
<h4>Utvikling <small style="font-weight:400">(alle botene, valgt bot uthevet)</small></h4><div id="pEq"></div>
<h4 id="pStatH">Statistikk</h4><div class="pstats" id="pStats"></div>
<p class="pnote">Botene kjører på GitHub døgnet rundt, også når appen er lukket. De sjekker markedet ca. hvert 5.–20. minutt og handler med bekreftet inngang: short når RSI har vært overkjøpt og faller under 70 igjen, long når RSI har vært oversolgt og stiger over 30 igjen (sett "confirm": false i config.json for å gå inn med en gang RSI går inn i sonen). «2+» handler når minst to av 30m/1h/4h har vært i samme sone og går ut av den. Trendfilteret gjør at boten bare shorter når prisen er under 200-snittet på 4h, og bare går long når den er over ("trend": false i config.json slår det av). Aksjer og BTC/ETH er med. Stop-loss og take-profit sjekkes mot høy/lav siden forrige sjekk. Start/pause, risiko og nullstilling endrer du i config.json (⚙︎ Innstillinger). Simulert – ingen ekte ordre.<br><br><b style="color:#e8875f">Claude</b> bruker en egen strategi (øktmomentum): hver hverdag rett før børsen i USA åpner (kl. 15:00 norsk tid) rangeres aksjene etter avkastningen de siste 4 dagene. Den går long de 4 sterkeste og short de 4 svakeste, like store posisjoner (2x brutto), og lukker alt 5 timer senere, eller tidligere ved 5 % stopp. Ingen handler i helger og på amerikanske helligdager. BTC/ETH er ikke med i rangeringen. Strategien ble valgt etter backtest på 1h-lys fra mai til desember 2026: lønnsom i både trenings- og testperioden, også med doble kostnader. Tidligere resultater er ingen garanti.</p>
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
  return `<div class="bot ${sel===k?"sel":""}" data-bot="${k}" role="button"><div class="bh"><span class="bn"><i style="background:${COL[k]}"></i>${n}</span><span class="tg ${on?"on":""}">${on?"● På":"○ Av"}</span></div>
<span class="eq mono">${fmtU(eq)}</span><span class="pl mono ${sg(pl)}">${sgn(pl)} <small>(${(pl/start()*100).toFixed(1)}%)</small></span>
<div class="bs"><span>Treff ${b.hist.length?Math.round(w/b.hist.length*100)+"%":"–"}</span><span>${b.hist.length} lukket</span><span>${no} åpne</span></div></div>`}).join("");
 const cc=c.claude||{},ci=st.claudeInfo||{};
 $("pSet").innerHTML=sel==="claude"?`<span>Strategi <b>øktmomentum</b></span><span>Rangering <b>siste ${cc.lookback??96} t</b></span><span>Long/short <b>${cc.k??4} + ${cc.k??4}</b></span><span>Brutto <b>${cc.gross??2}x</b></span><span>Holdetid <b>${cc.hold??5} t</b></span><span>Stopp <b>${cc.stop??5}%</b></span><span>Neste inngang <b>${ci.next?tm(ci.next):"–"}</b></span><a class="btn" href="${CFG_EDIT}" target="_blank" rel="noopener">Endre i config.json</a>`:`<span>Stop-loss <b>${c.sl}%</b></span><span>Take-profit <b>${+(c.sl*c.rr).toFixed(2)}%</b> (R:R 1:${c.rr})</span><span>Størrelse <b>${c.size}%</b></span><span>Gearing <b>${c.lev}x</b></span><span>Maks åpne <b>${c.maxPos}</b></span><span>Inngang <b>${c.confirm?"bekreftet (RSI ut av sonen igjen)":"rask (RSI inn i sonen)"}</b></span><span>Trendfilter <b>${c.trend?"på (200-snitt 4h)":"av"}</b></span><span>Short <b>${c.shorts?"på":"av"}</b></span>${c.exitRsi?`<span>Lukk ved RSI <b>${c.exitRsi}</b></span>`:""}<a class="btn" href="${CFG_EDIT}" target="_blank" rel="noopener">Endre i config.json</a>`;
 renderPick();drawEq();renderStats();
 const b=st.bots[sel];
 $("pOpenH").textContent=`Åpne posisjoner · ${NAME[sel]}-bot`;$("pHistH").textContent=`Historikk · ${NAME[sel]}-bot`;
 $("pOpen").innerHTML=Object.keys(b.pos).map(t=>{const p=b.pos[t],cur=px(t),v=pnl(p,cur??p.entry),pc=v/p.margin*100;
  return `<tr><td class="tk">${R.nm(t)}<span class="ts">Åpnet ${tm(p.time)}</span></td><td><span class="side ${p.side>0?"l":"s"}">${p.side>0?"LONG":"SHORT"} ${p.lev}x</span></td><td class="mono">${fmtP(p.entry)}</td><td class="mono">${fmtP(cur)}</td><td class="mono hm">${fmtP(p.sl)} / ${p.exitAt?"ut "+tm(p.exitAt).slice(6):fmtP(p.tp)}</td><td class="mono ${sg(v)}">${sgn(v)} <small>(${pc.toFixed(1)}%)</small></td></tr>`}).join("")
  ||`<tr><td colspan="6" class="pempty">${c.on?.[sel]?(sel==="claude"?"Ingen åpne posisjoner. Neste inngang: "+(st.claudeInfo?.next?tm(st.claudeInfo.next):"–"):"Venter på neste signal …"):"Boten er av. Slå den på i config.json (⚙︎ Innstillinger)."}</td></tr>`;
 $("pHist").innerHTML=b.hist.slice(0,100).map(h=>`<tr><td class="tk">${R.nm(h.t)}<span class="ts">${tm(h.open)} → ${tm(h.close)}</span></td><td><span class="side ${h.side>0?"l":"s"}">${h.side>0?"LONG":"SHORT"}</span></td><td class="mono hm">${fmtP(h.entry)} → ${fmtP(h.exit)}</td><td class="mono ${sg(h.pnl)}">${sgn(h.pnl)} <small>(${h.pct.toFixed(1)}%)</small></td><td>${h.why}</td></tr>`).join("")
  ||`<tr><td colspan="5" class="pempty">Ingen lukkede handler ennå.</td></tr>`;
}
// ---------- Claude: dagens utvalg ----------
const pct=v=>(v>=0?"+":"")+(v*100).toFixed(1)+"%";
const dd=ms=>tm(ms).slice(0,5);
function renderPick(){
 const el=$("pPick");if(sel!=="claude"){el.innerHTML="";return}
 const ci=st.claudeInfo||{},last=ci.last,rk=ci.rank?.list||[],K=st.cfg?.claude?.k||4;
 const today=last&&new Date(last.time).toDateString()===new Date().toDateString();
 const col=(arr,side)=>arr.map(([t,s])=>`<div class="r"><b>${R.nm(t)}</b><span class="mono ${s>=0?"up":"dn"}">${pct(s)}</span></div>`).join("")||`<div class="r">–</div>`;
 const box=(L,S)=>`<div class="pk"><div><h5 class="l">▲ Sterkest – long</h5>${col(L)}</div><div><h5 class="s">▼ Svakest – short</h5>${col(S)}</div></div>`;
 let h="";
 if(last)h+=`<div class="pkh"><span><b>${today?"Dagens utvalg":"Siste utvalg"}</b> · ${tm(last.time)}</span><span>Avkastning siste ${st.cfg?.claude?.lookback??96} t før inngang</span></div>`+box(last.longs,last.shorts);
 else h+=`<div class="pkh"><span><b>Dagens utvalg</b> · kommer ${ci.next?tm(ci.next):"ved neste børsåpning i USA"}</span></div>`;
 if(rk.length&&!today)h+=`<div class="pkh"><span><b>Hvis den valgte nå</b> · rangering ${tm(ci.rank.time)}</span><span>Neste inngang ${ci.next?tm(ci.next):"–"}</span></div>`+box(rk.slice(0,K),rk.slice(-K));
 const prev=(ci.picks||[]).slice(last?1:0,8);
 if(prev.length)h+=`<div class="pkh"><b>Tidligere utvalg</b></div><div class="pkp">`+prev.map(p=>`<div>${dd(p.time)}: <span class="up">▲ ${p.longs.map(x=>R.nm(x[0])).join(", ")}</span> · <span class="dn">▼ ${p.shorts.map(x=>R.nm(x[0])).join(", ")}</span></div>`).join("")+`</div>`;
 el.innerHTML=h;
}
// ---------- bot-handler i aksjegrafene ----------
const BNM={r30:"30m",r1:"1h",r4:"4h",multi:"2+",claude:"Claude"};
let showBt=true,redraw=null;try{showBt=localStorage.getItem("rsiBt")!=="0"}catch(e){}
document.head.insertAdjacentHTML("beforeend",`<style>#cBt{margin-right:2px}#cBtS b{font-weight:600;margin-right:6px}</style>`);
R.onChart=(cs,c,ctf,cur,rd)=>{
 redraw=rd;
 if(!$("cBt")){const tfb=document.querySelector('#chartBox [data-tf="30"]');if(tfb){tfb.insertAdjacentHTML("beforebegin",`<button class="btn" id="cBt" title="Vis når botene har handlet aksjen">Bot-handler</button>`);$("cBt").onclick=()=>{showBt=!showBt;try{localStorage.setItem("rsiBt",showBt?"1":"0")}catch(e){}redraw&&redraw()}}
  const m=document.querySelector("#chartBox .meta");if(m)m.insertAdjacentHTML("beforeend",`<span id="cBtS"></span>`)}
 const btn=$("cBt"),el=$("cBtS");if(btn)btn.classList.toggle("on",showBt);
 if(!showBt||!st?.bots||!c?.length){cs.setMarkers([]);if(el)el.innerHTML="";return}
 const tf=ctf*60e3,t0=c[0].t,bt=ms=>Math.floor(ms/tf)*tf/1000+TZ,mk=[],cnt={};
 for(const k in st.bots){const b=st.bots[k],col=COL[k]||"#aaa",n=BNM[k]||k;
  const ent=(side,ms)=>{if(ms<t0)return;cnt[k]=(cnt[k]||0)+1;mk.push({time:bt(ms),position:side>0?"belowBar":"aboveBar",color:col,shape:side>0?"arrowUp":"arrowDown",text:n+(side>0?" L":" S")})};
  const p=b.pos?.[cur];if(p)ent(p.side,p.time);
  for(const h of b.hist||[]){if(h.t!==cur)continue;ent(h.side,h.open);
   if(h.close>=t0)mk.push({time:bt(h.close),position:h.side>0?"aboveBar":"belowBar",color:col,shape:"circle",text:n+" ut "+(h.pnl>=0?"+":"−")+"$"+Math.abs(h.pnl).toFixed(0)})}}
 mk.sort((a,b)=>a.time-b.time);cs.setMarkers(mk);
 if(el)el.innerHTML=Object.keys(cnt).length?"Handler: "+Object.entries(cnt).map(([k,v])=>`<b style="color:${COL[k]}">${BNM[k]} ${v}</b>`).join(""):"Ingen bot-handler her";
};
addEventListener("rsi-paper",()=>redraw&&redraw());
// ---------- utviklingsgraf ----------
let eqChart,eqSeries={},eqKey="";
function drawEq(){
 if(!window.LightweightCharts||!st?.eqHist?.length)return;
 if(!eqChart){
  eqChart=LightweightCharts.createChart($("pEq"),{layout:{background:{color:"transparent"},textColor:"#8a919c",fontFamily:"Inter"},grid:{vertLines:{visible:false},horzLines:{color:"#1a1f26"}},
   rightPriceScale:{borderColor:"#1f242c"},timeScale:{borderColor:"#1f242c",timeVisible:true,secondsVisible:false},crosshair:{mode:0},autoSize:true,handleScroll:false,handleScale:false});
  try{new ResizeObserver(()=>eqChart.timeScale().fitContent()).observe($("pEq"))}catch(e){}
  ALL.forEach(([k])=>eqSeries[k]=eqChart.addLineSeries({color:COL[k],lineWidth:2,priceLineVisible:false,lastValueVisible:false,priceFormat:{type:"price",precision:0,minMove:1}}));
 }
 const key=st.eqHist.length+":"+st.lastRun+":"+sel;if(key===eqKey)return;eqKey=key;
 const pts=[...st.eqHist];const last=pts.at(-1);
 ALL.forEach(([k],i)=>{
  const seen=new Set(),data=[];
  for(const r of pts){const t=Math.floor(r[0]/1000)+TZ;if(seen.has(t)||r[i+1]==null)continue;seen.add(t);data.push({time:t,value:r[i+1]})}
  const nowT=Math.floor(st.lastRun/1000)+TZ;data.sort((a,b)=>a.time-b.time);if(st.equity?.[k]!=null&&(!data.length||nowT>data.at(-1).time))data.push({time:nowT,value:st.equity[k]});
  eqSeries[k].setData(data);eqSeries[k].applyOptions({lineWidth:k===sel?3:1,color:k===sel?COL[k]:COL[k]+"66",lastValueVisible:k===sel});
 });
 requestAnimationFrame(()=>setTimeout(()=>eqChart.timeScale().fitContent(),60));
}
// ---------- statistikk ----------
const dur=ms=>{const m=Math.round(ms/6e4);return m<60?m+"m":m<1440?Math.floor(m/60)+"t "+(m%60)+"m":Math.floor(m/1440)+"d "+Math.floor(m%1440/60)+"t"};
function maxDD(i){if(!st.eqHist)return 0;let pk=-Infinity,dd=0;for(const r of st.eqHist){const v=r[i+1];if(v==null)continue;pk=Math.max(pk,v);dd=Math.min(dd,v/pk-1)}return dd*100}
function renderStats(){
 const h=st.bots[sel].hist,n=h.length;$("pStatH").textContent=`Statistikk · ${NAME[sel]}-bot`;
 if(!n){$("pStats").innerHTML=`<div style="grid-column:1/-1"><span>Statistikken fylles ut når boten har lukket handler.</span></div>`;return}
 const w=h.filter(x=>x.pnl>0),l=h.filter(x=>x.pnl<=0),gw=w.reduce((a,x)=>a+x.pnl,0),gl=-l.reduce((a,x)=>a+x.pnl,0);
 let run=0,maxL=0;for(const x of [...h].reverse()){if(x.pnl<=0){run++;maxL=Math.max(maxL,run)}else run=0}
 const pf=gl?gw/gl:Infinity,avgT=h.reduce((a,x)=>a+(x.close-x.open),0)/n,best=Math.max(...h.map(x=>x.pnl)),worst=Math.min(...h.map(x=>x.pnl));
 const i=ALL.findIndex(([k])=>k===sel),dd=maxDD(i);
 const cell=(v,lbl,cls="")=>`<div><b class="mono ${cls}">${v}</b><span>${lbl}</span></div>`;
 $("pStats").innerHTML=[
  cell(Math.round(w.length/n*100)+"%",`Treff (${w.length}/${n})`),
  cell(pf===Infinity?"∞":pf.toFixed(2),"Profit factor",pf>=1?"up":"dn"),
  cell(sgn(gw-gl),"Netto lukket",sg(gw-gl)),
  cell(dd.toFixed(1)+"%","Maks drawdown",dd<0?"dn":""),
  cell(w.length?sgn(gw/w.length):"–","Snitt gevinst","up"),
  cell(l.length?sgn(-gl/l.length):"–","Snitt tap","dn"),
  cell(maxL,"Flest tap på rad"),
  cell(dur(avgT),"Snittid i handel"),
  cell(sgn(best),"Beste handel",sg(best)),
  cell(sgn(worst),"Verste handel",sg(worst))
 ].join("");
}
$("pBots").addEventListener("click",e=>{const c=e.target.closest("[data-bot]");if(c){sel=c.dataset.bot;try{localStorage.setItem("rsiPaper.sel",sel)}catch(e){}render()}});
$("ppill").onclick=()=>{isOpen=true;eqKey="";$("pBox").classList.add("open");render();load()};
$("pClose").onclick=()=>{isOpen=false;$("pBox").classList.remove("open")};
$("pBox").addEventListener("click",e=>{if(e.target.id==="pBox")$("pClose").click()});
addEventListener("keydown",e=>{if(isOpen&&e.key==="Escape")$("pClose").click()});
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")load()});
load();setInterval(load,60e3);setInterval(()=>{if(isOpen)render();else if(st){const tot=BOTS.reduce((a,[k])=>a+equity(st.bots[k])-start(),0);$("pPl").textContent=sgn(tot);$("pPl").className="mono "+sg(tot)}},2000);
})();
