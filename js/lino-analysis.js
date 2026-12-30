/* ============================================================
   地板皮革 · 分析页（只有 admin 能看）
   独立文件：打开分析页时才加载
   数据：tks_lino_daily（按天×店×SKU 汇总的销量）
        tks_lino_price_log（改价记录）+ tks_lino_prices（当前价）
        tks_lino_settings（基准日、成本、佣金等参数）
   打开先看「本周决策单」（补货 / 断货 / 清货 / 调价试验），下面折起来的是详细分析
   规则：
   - 初始价格日（之前叫基准日）之前的改价 = 初始录入，不算调价；这天之前的订单按这天的价格算
   - 每天的价格 = 当天最后一次改价后的价格
   - 利润 = 销售额 ×(1 − 佣金%) − 每单固定费 − 成本×码数（Ken 的公式：销售额×0.8 − ₱5/单）
   - 断货/清货按 SKU 整体（所有店合计）判断，因为库存是共用的
   ============================================================ */
(function(){
if(!document.getElementById('laCss')){const st=document.createElement('style');st.id='laCss';st.textContent=`.la-head{display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;align-items:flex-start}.la-ctrl{display:flex;flex-wrap:wrap;gap:8px}.la-ctrl .lino-seg button{padding:6px 10px;font-size:.78rem}
.la-b{display:inline-block;font-size:.68rem;font-weight:700;border-radius:6px;padding:1px 6px;margin:2px 4px 0 0;white-space:nowrap}.la-b.star{background:#fef3c7;color:#92400e}.la-b.dead{background:#f1f5f9;color:#475569}.la-b.out{background:#fee2e2;color:#b91c1c}.la-b.slow{background:#ffedd5;color:#9a3412}.la-b.new{background:#dcfce7;color:#166534}
.la-ins{display:grid;gap:8px;margin-bottom:10px}.la-in{border-radius:10px;padding:10px 14px;border:1px solid var(--border);background:#fff;font-size:.85rem;line-height:1.7}.la-in summary{cursor:pointer;font-weight:700}.la-in>div{margin-top:6px}.la-in.bad{border-left:4px solid #ef4444}.la-in.warn{border-left:4px solid #f97316}.la-in.good{border-left:4px solid #10b981}.la-in.info{border-left:4px solid #0ea5e9}
.la-table td{min-width:70px}.la-main{font-weight:700}.la-price{font-size:.7rem;color:var(--text3)}.la-tot{background:#f8fafc}.la-detail{margin-top:14px}.la-set{margin-top:14px}.la-set summary{cursor:pointer;font-weight:700}
.la-qgrid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px;font-size:.82rem}.la-qgrid>div{background:#f8fafc;border-radius:8px;padding:8px 12px;align-self:start}.la-qlist{margin-top:6px}.la-qlist summary{cursor:pointer;color:var(--pri);font-weight:700}.la-qlist table{margin-top:6px;background:#fff;border-radius:8px}.la-qlist td,.la-qlist th{padding:5px 8px}.la-copyall{width:auto!important;padding:2px 8px!important;font-size:.72rem!important;margin-left:6px}
.la-kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}.la-kpis>div{background:#f8fafc;border-radius:10px;padding:12px}.la-kpis .v{font-size:1.3rem;font-weight:800}.la-kpis .l{font-size:.75rem;color:var(--text3)}
.la-bar{height:10px;background:#f1f5f9;border-radius:5px;overflow:hidden}.la-bar span{display:block;height:100%;background:linear-gradient(90deg,#10b981,#0ea5e9)}
.la-sim td,.la-sim th{padding:6px 8px}
.la-more>summary{cursor:pointer;font-weight:700}.la-dk{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:12px}.la-dk>div{background:#f8fafc;border-radius:10px;padding:10px 14px}.la-dk .v{font-size:1.25rem;font-weight:800}.la-dk .l{font-size:.75rem;color:var(--text3)}
.la-fresh{display:flex;gap:14px;flex-wrap:wrap;font-size:.85rem;margin-bottom:8px}.la-fresh .ok{color:var(--ok)}.la-fresh .old{color:#b45309;font-weight:700}
.la-dsec h3{margin:0 0 2px}.la-rule{font-size:.78rem;color:var(--text3);margin-bottom:8px}.la-dt td,.la-dt th{padding:6px 8px;vertical-align:middle}.la-dt .sku{display:flex;gap:8px;align-items:center}.la-dt .sku img{width:34px;height:34px;border-radius:6px;object-fit:cover;cursor:zoom-in}
.la-go{font-weight:800}.la-go.buy{color:#b91c1c}.la-go.cut{color:#9a3412}.la-go.up{color:#047857}.la-note{font-size:.72rem;color:var(--text3)}.la-warn{color:#b45309;font-size:.72rem;font-weight:700}
.la-sbtn{border:1.5px solid var(--border);background:#fff;border-radius:7px;padding:3px 9px;font-size:.78rem;cursor:pointer;font-family:inherit;white-space:nowrap}.la-sbtn:hover{border-color:var(--pri);color:var(--pri)}.la-sbtn.pri{background:var(--pri);border-color:var(--pri);color:#fff}
.la-empty{color:var(--text3);font-size:.85rem;padding:4px 0}.la-muted{font-size:.8rem;color:var(--text2);line-height:1.9}.la-sim .now{background:#fef9c3}
@media(max-width:760px){.la-qgrid,.la-kpis{grid-template-columns:1fr 1fr}}`;document.head.appendChild(st)}
const LA={open:false,win:'all',view:'quad',metric:'yards',sort:'yards',tier:'all',detail:null,data:null,charts:[],qchart:null,simP:''};
const DAILY_DAYS=90;   // 按天的数据只用最近 90 天；更长的看 tks_lino_weekly（按周汇总）
const winLabel=w=>w==='all'?'90 天 days':w+' 天 days';
const DAY=86400000;
const addD=(d,n)=>{const x=new Date(d+'T00:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)};
const fmt0=n=>Math.round(n).toLocaleString();
const fmt1=n=>(Math.round(n*10)/10).toLocaleString(undefined,{minimumFractionDigits:1,maximumFractionDigits:1});
const peso=n=>(n<0?'-₱':'₱')+Math.abs(Math.round(n)).toLocaleString();
const pct=n=>(n*100).toFixed(1)+'%';
const peso1=n=>(n<0?'-₱':'₱')+Math.abs(n).toFixed(1);

async function getAll(table,query){
  const out=[];
  for(let off=0;off<200000;off+=1000){
    const r=await sb.get(table,query+'&limit=1000&offset='+off);
    if(!Array.isArray(r))throw new Error(table+' 读取失败 load failed');
    out.push(...r);if(r.length<1000)break;
  }
  return out;
}

async function loadAll(){
  const [last,settingsR]=await Promise.all([
    sb.get('tks_lino_daily','select=sale_date&order=sale_date.desc&limit=1'),
    sb.get('tks_lino_settings','id=eq.1')
  ]);
  if(!Array.isArray(settingsR))throw new Error('参数表不存在，请先运行 SQL · Settings table missing, run the SQL first');
  const S=settingsR[0]||{baseline_date:'2026-11-18',cost_per_yard:45,commission_pct:20,per_order_fee:5};
  if(!Array.isArray(last)||!last.length)return {empty:true,S};
  const E=last[0].sale_date;
  const [daily,log,stock]=await Promise.all([
    getAll('tks_lino_daily','select=sale_date,store,sku,qty,orders&sale_date=gte.'+addD(E,-(DAILY_DAYS-1))+'&order=sale_date.asc'),  // 只拉最近 90 天：历史导多少都不会变慢
    getAll('tks_lino_price_log','select=sku,store,old_price,new_price,effective_date,changed_at&order=changed_at.asc'),
    getAll('tks_lino_stock','select=snap_date,sku,avail,transit&snap_date=gte.'+addD(E,-75)+'&order=snap_date.asc').catch(()=>null)
  ]);
  return {E,S,daily,log,stock};
}

/* ---------- 计算 ---------- */
function compute(raw){
  const {E,S,daily,log}=raw;
  const base=String(S.baseline_date).slice(0,10);
  const k=(sku,st)=>sku+'||'+st;
  // 价格历史：每个 SKU×店 的改价记录（按时间）
  const hist={};
  for(const r of log){(hist[k(r.sku,r.store)]=hist[k(r.sku,r.store)]||[]).push(r)}
  const priceOn=(key,d)=>{
    const dd=d<base?base:d;                            // 初始价格日之前：按初始价格日当天的价格算
    const h=hist[key];
    if(!h){const p=lino.prices[key];return p==null?undefined:p}  // 没有任何记录：用当前价
    let p;let found=false;
    for(const e of h){if(e.effective_date<=dd){p=e.new_price==null?null:Number(e.new_price);found=true}else break}
    if(!found)p=h[0].old_price==null?null:Number(h[0].old_price); // 后来才第一次填：之前用改前价
    if(d<base&&p==null){const f=h.find(e=>e.new_price!=null);if(f)p=Number(f.new_price)} // 早期有卖、后来才填价：用第一次填的价
    return p;                                          // null = 没上架
  };
  // 每个 SKU×店×日 的销量
  const q={},o={};const skuDay={},qm={},sd={};
  for(const r of daily){const key=k(r.sku,r.store);const qt=Number(r.qty)||0,od=Number(r.orders)||0;
    (q[key]=q[key]||{})[r.sale_date]=qt;(o[key]=o[key]||{})[r.sale_date]=od;
    (skuDay[r.sku]=skuDay[r.sku]||{})[r.sale_date]=(skuDay[r.sku][r.sale_date]||0)+qt;
    qm[key+'||'+r.sale_date]=(qm[key+'||'+r.sale_date]||0)+qt;sd[r.store+'||'+r.sale_date]=(sd[r.store+'||'+r.sale_date]||0)+qt;
  }
  const keepFactor=1-S.commission_pct/100;
  const stores=lino.stores.filter(s=>s.is_active);
  const skus=lino.skus.filter(s=>s.is_active);
  const res={E,base,S,keepFactor,stores,skus,qm,sd,win:{},skuDay,q,o,priceOn,stock:raw.stock};
  const first=daily.length?daily[0].sale_date:E;res.first=first;
  const allN=Math.round((new Date(E)-new Date(first))/DAY)+1;
  for(const W of [7,14,30,'all']){
    const N=W==='all'?allN:W;
    const days=[];for(let i=N-1;i>=0;i--)days.push(addD(E,-i));
    const storeTot={};const cell={};const skuTot={};
    for(const st of stores){storeTot[st.store]=0}
    for(const sk of skus){
      const T={qty:0,profit:0,rev:0,pq:0,po:0,unpricedQty:0};
      for(const st of stores){
        const key=k(sk.sku,st.store);let qty=0,profit=0,rev=0,pq=0,po=0,unpricedQty=0;
        if(q[key])for(const d of days){
          const qt=q[key][d]||0;if(!qt)continue;const od=(o[key]&&o[key][d])||0;qty+=qt;
          const p=priceOn(key,d);
          if(p!=null&&p>0){rev+=qt*p;pq+=qt;po+=od;profit+=qt*(p*keepFactor-S.cost_per_yard)-od*S.per_order_fee}
          else unpricedQty+=qt;
        }
        storeTot[st.store]+=qty;
        cell[key]={qty,perDay:qty/N,profit,profitPerDay:pq?profit/N:null,unpricedQty};
        T.qty+=qty;T.profit+=profit;T.rev+=rev;T.pq+=pq;T.po+=po;T.unpricedQty+=unpricedQty;
      }
      T.perDay=T.qty/N;T.profitPerDay=T.profit/N;
      T.avgPrice=T.pq?T.rev/T.pq:null;T.margin=T.pq?T.profit/T.pq:null;T.feePerYard=T.pq?T.po*S.per_order_fee/T.pq:0;
      skuTot[sk.sku]=T;
    }
    for(const key in cell){const st=key.split('||')[1];cell[key].share=storeTot[st]?cell[key].qty/storeTot[st]:0}
    res.win[W]={N,days,storeTot,cell,skuTot};
  }
  // SKU 整体标记（所有店合计，含不在列表里的店）
  const d30=res.win[30].days;
  res.flag={};
  for(const sk of skus){
    const sd=skuDay[sk.sku]||{};
    const shipped30=d30.filter(d=>(sd[d]||0)>0).length;
    const firstSale=Object.keys(sd).filter(d=>sd[d]>0).sort()[0];
    let streak=0;for(let i=0;i<30;i++){if((sd[addD(E,-i)]||0)>0)break;streak++}
    let before=0;for(let i=streak;i<streak+14;i++){if((sd[addD(E,-i)]||0)>0)before++}
    let f=null;
    if(!firstSale)f={t:'zero',zh:'60 天无销量',en:'No sales in 60 days'};
    else if(firstSale>addD(E,-14))f={t:'new',zh:'新品（14 天内才开始出货）',en:'New (first sale within 14 days)'};
    else if(streak>=2&&before>=12)f={t:'out',zh:`可能断货：已连续 ${streak} 天没出货（之前 14 天有 ${before} 天出货）`,en:`Possible stockout: no shipments for ${streak} days`};
    else if(shipped30===0)f={t:'zero',zh:'30 天无销量，考虑清货',en:'No sales in 30 days, consider clearing'};
    else if(shipped30<15)f={t:'slow',zh:`断断续续：30 天里只有 ${shipped30} 天出货，考虑清货`,en:`Intermittent: shipped on ${shipped30}/30 days, consider clearing`};
    res.flag[sk.sku]={...(f||{}),shipped30,streak};
  }
  // 分级：明星 = 30 天日均利润前 20%（无标记）；滞销 = 断断续续/无销量；其余普通
  const ranked=skus.filter(s=>!['slow','zero'].includes(res.flag[s.sku].t)).sort((a,b)=>res.win[30].skuTot[b.sku].profitPerDay-res.win[30].skuTot[a.sku].profitPerDay);
  const starN=Math.max(1,Math.round(skus.length*0.2));
  res.tier={};
  for(const s of skus)res.tier[s.sku]=['slow','zero'].includes(res.flag[s.sku].t)?'dead':'normal';
  ranked.slice(0,starN).forEach(s=>{if(res.win[30].skuTot[s.sku].qty>0)res.tier[s.sku]='star'});
  // 真正的调价（基准日之后，且当天最终价与前一天不同）
  res.changes=[];
  for(const key in hist){
    const h=hist[key].filter(e=>e.effective_date>base);if(!h.length)continue;
    const dates=[...new Set(h.map(e=>e.effective_date))].sort();
    for(const d of dates){const before=priceOn(key,addD(d,-1)),after=priceOn(key,d);
      if((before??null)!==(after??null)){const [sku,store]=key.split('||');res.changes.push({sku,store,date:d,from:before??null,to:after??null})}}
  }
  res.changes.sort((a,b)=>a.date<b.date?1:-1);
  // 四象限：用有销量 SKU 的中位数分界
  for(const W of [7,30,'all']){const w=res.win[W];
    const sold=skus.filter(s=>w.skuTot[s.sku].pq>0);
    const med=a=>{a=[...a].sort((x,y)=>x-y);return a.length?a[Math.floor(a.length/2)]:0};
    w.mx=med(sold.map(s=>w.skuTot[s.sku].perDay));w.my=med(sold.map(s=>w.skuTot[s.sku].margin));
    w.quad={};for(const s of sold){const t=w.skuTot[s.sku];w.quad[s.sku]=t.perDay>=w.mx?(t.margin>=w.my?'A':'B'):(t.margin>=w.my?'C':'D')}
  }
  return res;
}

/* ---------- 页面 ---------- */
window.rLinoAnalysis=async function(box){
  box.innerHTML='<div class="page-loading"><span></span>正在计算 Calculating...</div>';
  try{
    await linoLoad();
    const raw=await loadAll();
    if(raw.empty){box.innerHTML=`<div class="card">${linoImportBox()}</div>`+settingsHtml(raw.S)+'<div class="card" style="text-align:center;color:var(--text3)">还没有导入销量 · No sales imported yet</div>';return}
    LA.data=compute(raw);render(box);
  }catch(e){box.innerHTML=`<div class="card" style="color:var(--bad)">❌ ${esc(e.message||String(e))}</div>`}
};
function tierBadge(t){return t==='star'?'<span class="la-b star">⭐ 明星 Star</span>':t==='dead'?'<span class="la-b dead">滞销 Slow</span>':''}
function flagBadge(f){if(!f||!f.t)return '';const m={out:['⚠️','out'],slow:['🧹','slow'],zero:['🧹','slow'],new:['🆕','new']}[f.t];return `<span class="la-b ${m[1]}" title="${esc(f.zh+' · '+f.en)}">${m[0]} ${esc(f.zh.split('：')[0].split('（')[0])}</span>`}
function heat(share){const a=Math.min(1,share/0.12);return `background:rgba(14,165,233,${(a*0.55).toFixed(2)})`}

const QUAD={A:{zh:'主力款：量大利厚 → 优先保证订货，别断货',en:'Core: high volume, high margin → keep in stock',short:'🟢 主力',c:'#10b981'},
  B:{zh:'走量款：量大利薄 → 可以试着涨价',en:'Volume: high volume, thin margin → try a higher price',short:'🔵 可涨价',c:'#0ea5e9'},
  C:{zh:'潜力款：量小利厚 → 可以试着降价冲量',en:'Potential: low volume, high margin → try a lower price',short:'🟠 可降价冲量',c:'#f59e0b'},
  D:{zh:'弱势款：量小利薄 → 少订或清货',en:'Weak: low volume, thin margin → order less / clear',short:'⚪ 少订/清货',c:'#94a3b8'}};
function quadBadge(W,sku){const q=W.quad[sku];return q?`<span class="la-b" style="background:${QUAD[q].c}22;color:${QUAD[q].c}" title="${esc(QUAD[q].zh+' · '+QUAD[q].en)}">${QUAD[q].short}</span>`:''}
function skuCell(D,W,sk){const img=sk.image_thumb||sk.image_src;
  return `<div class="lino-skucell">${img?`<span class="lino-imgwrap" onclick="linoZoom('${esc(sk.sku)}')"><img src="${esc(img)}" loading="lazy" class="lino-img"></span>`:''}
      <div><a class="host-link" onclick="laDetail('${esc(sk.sku)}')">${esc(sk.sku)}</a><div>${tierBadge(D.tier[sk.sku])}${flagBadge(D.flag[sk.sku])}</div></div></div>`}

function render(box){
  const D=LA.data,W=D.win[LA.win];
  if(LA.qchart){try{LA.qchart.destroy()}catch(e){}LA.qchart=null}
  const nStar=D.skus.filter(s=>D.tier[s.sku]==='star').length,nFlag=D.skus.filter(s=>['out','slow','zero'].includes(D.flag[s.sku].t)).length;
  let h=decideHtml(D)+`<details class="card la-more" id="laMore"${LA.open?' open':''} ontoggle="laToggle(this)"><summary>🔍 详细分析 Detailed analysis（四象限 / 利润排行 / 店铺矩阵 · Quadrant / Ranking / Store matrix）</summary>
  <div class="la-head" style="margin-top:12px">
    <div><b>数据截至 Data up to ${D.E}</b> · ${winLabel(LA.win)}（${W.days[0]} ~ ${D.E}，${W.N} 天）
      <div class="hm-sub">利润 = 销售额 × ${(D.keepFactor*100).toFixed(0)}% − 每单 ₱${D.S.per_order_fee} − 成本 ₱${D.S.cost_per_yard}/码 · Profit = sales × ${(D.keepFactor*100).toFixed(0)}% − ₱${D.S.per_order_fee}/order − ₱${D.S.cost_per_yard}/yard<br>
      ${D.first<D.base?`${D.base} 之前的订单按 ${D.base} 当天的价格算 · Orders before ${D.base} use that day's price`:''}</div></div>
    <div class="la-ctrl">
      ${seg('win',[[7,'7 天 days'],[30,'30 天 days'],['all','90 天 days']])}
      ${seg('view',[['quad','🎯 四象限 Quadrant'],['rank','🏆 利润排行 Profit ranking'],['matrix','🔢 店铺矩阵 Store matrix']])}
    </div></div>`;
  h+=insightsHtml(D);
  if(LA.view==='quad')h+=quadHtml(D,W);
  else if(LA.view==='rank')h+=rankHtml(D,W);
  else h+=matrixHtml(D,W,nStar,nFlag);
  h+='<div id="laDetail"></div></details>'+boxCard()+settingsHtml(D.S);
  box.innerHTML=h;
  if(LA.view==='quad'&&LA.open)drawQuad(D,W);
  if(LA.detail)laDetail(LA.detail,true);
}

/* ---------- 🎯 四象限 ---------- */
function quadHtml(D,W){
  const cnt={A:0,B:0,C:0,D:0};for(const k in W.quad)cnt[W.quad[k]]++;
  return `<div class="card"><h3 style="margin-bottom:4px">🎯 每个 SKU 在哪个位置 · Where each SKU stands</h3>
    <div class="hm-sub">横轴 = 每天卖几码（所有店合计）· 竖轴 = 每卖 1 码赚多少 · 圆越大 = 每天赚得越多 · 虚线 = 每天赚同样多的线 · 点圆圈看详情<br>
    X = yards per day · Y = profit per yard · bigger bubble = more profit per day · dashed = same daily profit · click a bubble for details</div>
    <div style="height:560px;margin-top:10px"><canvas id="laQuad"></canvas></div>
    <div class="la-qgrid">${['C','A','D','B'].map(q=>{
      const list=D.skus.filter(s=>W.quad[s.sku]===q).sort((a,b)=>W.skuTot[b.sku].profitPerDay-W.skuTot[a.sku].profitPerDay);
      return `<div style="border-left:4px solid ${QUAD[q].c}"><b>${QUAD[q].short}（${cnt[q]}）</b><br>${QUAD[q].zh}<br><span class="hm-sub">${QUAD[q].en}</span>
      ${list.length?`<details class="la-qlist"><summary>展开看 SKU 明细 Show SKUs（${list.length}）</summary>
        <table class="host-tbl"><thead><tr><th>SKU <button class="btn btn-ghost btn-sm la-copyall" onclick="laCopyQuad('${q}',this)">📋 一键复制全部 Copy all</button></th><th class="num">码/天<br><small>Yards/day</small></th><th class="num">均价<br><small>Avg price</small></th><th class="num">每码赚<br><small>Profit/yard</small></th><th class="num">每天赚<br><small>Profit/day</small></th></tr></thead><tbody>
        ${list.map(s=>{const t=W.skuTot[s.sku];return `<tr><td><a class="host-link" onclick="laDetail('${esc(s.sku)}')">${esc(s.sku)}</a> <button class="lino-del" title="复制 Copy" onclick="linoCopySku('${esc(s.sku)}',this)">✂️</button>${flagBadge(D.flag[s.sku])}</td><td class="num">${fmt1(t.perDay)}</td><td class="num">₱${t.avgPrice.toFixed(2)}</td><td class="num" style="${t.margin<0?'color:var(--bad)':''}">${peso1(t.margin)}</td><td class="num"><b>${peso(t.profitPerDay)}</b></td></tr>`}).join('')}
        </tbody></table></details>`:''}</div>`}).join('')}</div>
    <div class="hm-sub" style="margin-top:6px">分界线 = 中位数：每天 ${fmt1(W.mx)} 码、每码 ${peso1(W.my)} · Split lines = medians</div></div>`;
}
async function drawQuad(D,W){
  try{await loadScriptOnce('https://cdnjs.cloudflare.com/ajax/libs/Chart.js/3.9.1/chart.min.js')}catch(e){return}
  const cv=document.getElementById('laQuad');if(!cv)return;
  const pts=D.skus.filter(s=>W.skuTot[s.sku].pq>0).map(s=>{const t=W.skuTot[s.sku];return {x:Math.max(t.perDay,0.05),y:t.margin,p:t.profitPerDay,sku:s.sku,t}});
  const maxP=Math.max(1,...pts.map(p=>p.p));
  pts.forEach(p=>p.r=Math.max(3,Math.sqrt(Math.max(p.p,0)/maxP)*26));
  const lab=new Set([...pts].sort((a,b)=>b.p-a.p).slice(0,12).map(p=>p.sku));
  [...pts].sort((a,b)=>b.x-a.x).slice(0,6).forEach(p=>lab.add(p.sku));
  const xmin=Math.max(0.05,Math.min(...pts.map(p=>p.x))*0.8),xmax=Math.max(...pts.map(p=>p.x))*1.3;
  const ymin=Math.min(0,...pts.map(p=>p.y))-2,ymax=Math.max(...pts.map(p=>p.y))+4;
  // 等利润线：每天赚 ₱P 的曲线 y = P / x
  const levels=[100,250,500,1000,2000,4000].filter(v=>v<maxP*1.6);
  const xs=[];for(let i=0;i<=60;i++)xs.push(xmin*Math.pow(xmax/xmin,i/60));
  const iso=levels.map(v=>({type:'line',label:'₱'+v+'/天',data:xs.map(x=>({x,y:v/x})).filter(p=>p.y<=ymax&&p.y>=0),borderColor:'#cbd5e1',borderDash:[5,5],borderWidth:1,pointRadius:0,fill:false,_iso:v}));
  const plugin={id:'laQ',afterDatasetsDraw(c){const {ctx,scales:{x,y},chartArea:a}=c;ctx.save();
    // 中位数分界线
    ctx.strokeStyle='#94a3b8';ctx.setLineDash([2,3]);ctx.beginPath();const mx=x.getPixelForValue(W.mx),my=y.getPixelForValue(W.my);
    ctx.moveTo(mx,a.top);ctx.lineTo(mx,a.bottom);ctx.moveTo(a.left,my);ctx.lineTo(a.right,my);ctx.stroke();ctx.setLineDash([]);
    ctx.font='bold 12px sans-serif';
    [['C',a.left+8,a.top+16,'left'],['A',a.right-8,a.top+16,'right'],['D',a.left+8,a.bottom-8,'left'],['B',a.right-8,a.bottom-8,'right']].forEach(([q,px,py,al])=>{ctx.fillStyle=QUAD[q].c;ctx.textAlign=al;ctx.fillText(QUAD[q].short,px,py)});
    // 等利润线标签
    ctx.font='11px sans-serif';ctx.fillStyle='#94a3b8';ctx.textAlign='right';
    c.data.datasets.forEach(ds=>{if(!ds._iso||!ds.data.length)return;const l=ds.data[ds.data.length-1];ctx.fillText(ds.label,x.getPixelForValue(l.x)-2,y.getPixelForValue(l.y)-4)});
    // SKU 名
    ctx.font='bold 11px sans-serif';ctx.fillStyle='#0f172a';ctx.textAlign='left';
    pts.forEach(p=>{if(lab.has(p.sku))ctx.fillText(p.sku.replace(/^Li-/,''),x.getPixelForValue(p.x)+p.r+2,y.getPixelForValue(p.y)+4)});
    ctx.restore()}};
  LA.qchart=new Chart(cv.getContext('2d'),{type:'bubble',data:{datasets:[
    {label:'SKU',data:pts,backgroundColor:pts.map(p=>(QUAD[W.quad[p.sku]]||QUAD.D).c+'99'),borderColor:pts.map(p=>(QUAD[W.quad[p.sku]]||QUAD.D).c),borderWidth:1},...iso]},
    options:{responsive:true,maintainAspectRatio:false,animation:false,
      onClick:(e,els)=>{const el=els.find(x=>x.datasetIndex===0);if(el)laDetail(pts[el.index].sku)},
      onHover:(e,els)=>{e.native.target.style.cursor=els.some(x=>x.datasetIndex===0)?'pointer':'default'},
      plugins:{legend:{display:false},tooltip:{filter:i=>i.datasetIndex===0,callbacks:{label:i=>{const p=pts[i.dataIndex],t=p.t;return [p.sku,`每天 ${fmt1(t.perDay)} 码 · 均价 ₱${t.avgPrice.toFixed(2)}`,`每码赚 ${peso1(t.margin)} · 每天赚 ${peso(t.profitPerDay)}`]}}}},
      scales:{x:{type:'logarithmic',min:xmin,max:xmax,title:{display:true,text:'每天卖几码 Yards per day（对数刻度 log scale）'},ticks:{callback:v=>[0.1,0.2,0.5,1,2,5,10,20,50,100,200,500].includes(+v)?v:''}},
        y:{min:ymin,max:ymax,title:{display:true,text:'每码赚多少 ₱ Profit per yard'}}}},plugins:[plugin]});
}

/* ---------- 🏆 利润排行 ---------- */
function rankHtml(D,W){
  let skus=D.skus.filter(s=>W.skuTot[s.sku].qty>0).sort((a,b)=>W.skuTot[b.sku].profitPerDay-W.skuTot[a.sku].profitPerDay);
  const tot=skus.reduce((a,s)=>a+Math.max(0,W.skuTot[s.sku].profitPerDay),0);
  const neg=skus.filter(s=>W.skuTot[s.sku].profitPerDay<0);
  let cum=0,n50=0,n80=0;skus.forEach((s,i)=>{cum+=Math.max(0,W.skuTot[s.sku].profitPerDay);if(!n50&&cum>=tot*.5)n50=i+1;if(!n80&&cum>=tot*.8)n80=i+1});
  const maxP=Math.max(1,...skus.map(s=>W.skuTot[s.sku].profitPerDay));
  let h=`<div class="card"><h3 style="margin-bottom:6px">🏆 谁贡献的利润最多 · Who makes the most profit</h3>
    <div class="la-kpis"><div><div class="v">${peso(tot)}</div><div class="l">所有 SKU 每天合计利润<br>Total profit per day</div></div>
      <div><div class="v">${n50} 个</div><div class="l">前 ${n50} 个 SKU 贡献一半利润<br>Top ${n50} SKUs = 50% of profit</div></div>
      <div><div class="v">${n80} 个</div><div class="l">前 ${n80} 个 SKU 贡献 80% 利润<br>Top ${n80} SKUs = 80% of profit</div></div>
      <div><div class="v" style="${neg.length?'color:var(--bad)':''}">${neg.length} 个</div><div class="l">卖一单亏一单的 SKU<br>SKUs losing money</div></div></div>
    <div class="hm-sub" style="margin:8px 0">订货时优先照顾前 ${n80} 个 · Prioritize the top ${n80} when ordering · 点 SKU 看详情和调价模拟 Click a SKU for details & price simulator</div>
    <div class="lino-wrap" style="max-height:calc(100vh - 200px)"><table class="host-tbl la-rank"><thead><tr><th>#</th><th>SKU</th><th class="num">码/天<br><small>Yards/day</small></th><th class="num">平均售价<br><small>Avg price</small></th><th class="num">每码赚<br><small>Profit/yard</small></th><th class="num">每天赚<br><small>Profit/day</small></th><th style="min-width:220px">占总利润<br><small>Share of profit</small></th><th class="num">累计<br><small>Cumulative</small></th><th>建议<br><small>Suggestion</small></th></tr></thead><tbody>`;
  cum=0;
  skus.forEach((sk,i)=>{const t=W.skuTot[sk.sku];cum+=Math.max(0,t.profitPerDay);const sh=tot?Math.max(0,t.profitPerDay)/tot:0;
    if(i===n80)h+=`<tr class="host-sep"><td colspan="9">↑ 以上贡献 80% 利润 · Above = 80% of profit</td></tr>`;
    h+=`<tr><td>${i+1}</td><td>${skuCell(D,W,sk)}</td><td class="num">${fmt1(t.perDay)}</td><td class="num">${t.avgPrice!=null?'₱'+t.avgPrice.toFixed(2):'—'}</td>
      <td class="num" style="${t.margin<0?'color:var(--bad);font-weight:700':''}">${t.margin!=null?peso1(t.margin):'—'}</td><td class="num"><b style="${t.profitPerDay<0?'color:var(--bad)':''}">${peso(t.profitPerDay)}</b></td>
      <td><div class="la-bar"><span style="width:${Math.max(0,t.profitPerDay)/maxP*100}%"></span></div><small>${pct(sh)}</small></td><td class="num">${pct(tot?cum/tot:0)}</td><td>${quadBadge(W,sk.sku)}</td></tr>`});
  return h+'</tbody></table></div></div>';
}

/* ---------- 🔢 店铺矩阵 ---------- */
function matrixHtml(D,W,nStar,nFlag){
  let skus=[...D.skus];
  if(LA.tier!=='all')skus=skus.filter(s=>LA.tier==='flag'?['out','slow','zero'].includes(D.flag[s.sku].t):D.tier[s.sku]===LA.tier);
  if(LA.sort==='yards')skus.sort((a,b)=>W.skuTot[b.sku].qty-W.skuTot[a.sku].qty);
  else if(LA.sort==='profit')skus.sort((a,b)=>W.skuTot[b.sku].profitPerDay-W.skuTot[a.sku].profitPerDay);
  else skus.sort(linoSkuCmp);
  let h=`<div class="la-ctrl" style="margin:4px 0 8px">
      ${seg('metric',[['yards','日均码数 Yards/day'],['share','占本店 % Share'],['profit','日均利润 Profit/day']])}
      ${seg('sort',[['yards','按销量 By sales'],['profit','按利润 By profit'],['sku','按 SKU']])}
      ${seg('tier',[['all','全部 All'],['star',`⭐ 明星 (${nStar})`],['flag',`⚠️🧹 需处理 Flagged (${nFlag})`]])}</div>
  <div class="hm-sub" style="margin:6px 2px">格子颜色 = 占本店销量比例（越深越高，抵消店铺流量差异）· 小字 = 当前价 · 点 SKU 看详情<br>Cell color = share of the store's sales · small text = current price · click a SKU for details</div>
  <div class="lino-wrap" style="max-height:calc(100vh - 220px)"><table class="lino-table la-table"><thead><tr><th class="lino-sticky">SKU</th><th>合计 Total<br><small>码/天 · ₱/天</small></th>`;
  for(const st of D.stores)h+=`<th>${esc(st.label)}<br><small>${fmt1(W.storeTot[st.store]/W.N)} 码/天</small></th>`;
  h+='</tr></thead><tbody>';
  for(const sk of skus){
    const T=W.skuTot[sk.sku];
    h+=`<tr><td class="lino-sticky">${skuCell(D,W,sk)}</td>
      <td class="la-tot"><b>${fmt1(T.perDay)}</b><br><small>${peso(T.profitPerDay)}</small></td>`;
    for(const st of D.stores){
      const key=sk.sku+'||'+st.store,c=W.cell[key],p=lino.prices[key];
      let main='';
      if(LA.metric==='yards')main=c.qty?fmt1(c.perDay):'';
      else if(LA.metric==='share')main=c.qty?pct(c.share):'';
      else main=c.profitPerDay!=null&&c.qty?peso(c.profitPerDay):'';
      h+=`<td style="${c.qty?heat(c.share):''}" title="${esc(sk.sku)} @ ${esc(st.label)} · ${fmt0(c.qty)} 码 yards · 占本店 ${pct(c.share)}${c.profitPerDay!=null?' · 日均利润 '+peso(c.profitPerDay):''}${c.unpricedQty?' · 其中 '+fmt0(c.unpricedQty)+' 码价格未知':''}">
        <div class="la-main">${main||'<span class="lino-empty">·</span>'}</div><div class="la-price">${p!=null?'₱'+linoFmt(p):'<span style="color:#cbd5e1">未上架</span>'}</div></td>`;
    }
    h+='</tr>';
  }
  return h+'</tbody></table></div>';
}
function seg(name,opts){return `<div class="lino-seg">${opts.map(([v,l])=>`<button class="${String(LA[name])===String(v)?'on':''}" onclick="laSet('${name}','${v}')">${l}</button>`).join('')}</div>`}
window.laCopyQuad=async function(q,btn){
  const W=LA.data.win[LA.win];const txt=LA.data.skus.filter(s=>W.quad[s.sku]===q).sort((a,b)=>W.skuTot[b.sku].profitPerDay-W.skuTot[a.sku].profitPerDay).map(s=>s.sku).join('\n');
  let ok=false;try{await navigator.clipboard.writeText(txt);ok=true}catch(e){try{const t=document.createElement('textarea');t.value=txt;document.body.appendChild(t);t.select();ok=document.execCommand('copy');t.remove()}catch(e2){}}
  const n=txt?txt.split('\n').length:0;
  if(ok){toast(`📋 已复制 ${n} 个 SKU（一行一个）· Copied ${n} SKUs`);const o=btn.textContent;btn.textContent='✅ 已复制 Copied';setTimeout(()=>{btn.textContent=o},1500)}else toast('❌ 复制失败 Copy failed');
};
window.laSet=function(n,v){LA[n]=n==='win'&&v!=='all'?Number(v):v;render(document.getElementById('linoBody'))};

/* ---------- 自动发现 ---------- */
function insightsHtml(D){
  const W7=D.win[7],W30=D.win[30];const items=[];
  // 2) 好卖但有店没上架
  const top=[...D.skus].filter(s=>D.flag[s.sku].t!=='out').sort((a,b)=>W30.skuTot[b.sku].qty-W30.skuTot[a.sku].qty).slice(0,15);
  const miss=[];
  for(const s of top){const no=D.stores.filter(st=>lino.prices[s.sku+'||'+st.store]==null);if(no.length&&no.length<D.stores.length)miss.push(`<b>${esc(s.sku)}</b>（日均 ${fmt1(W30.skuTot[s.sku].perDay)} 码）没上架：${no.map(x=>esc(x.label)).join('、')}`)}
  if(miss.length)items.push({c:'info',t:`🏪 卖得好但有的店没上架 Top sellers not listed in some stores（${miss.length}）`,b:miss.join('<br>')});
  // 3) 同一个 SKU：贵 ₱5 以上的店，占本店比例反而更高（看最近 7 天，价格是基准日后的）
  const pairs=[];
  for(const s of D.skus){
    const rows=D.stores.map(st=>({st,p:lino.prices[s.sku+'||'+st.store],c:W7.cell[s.sku+'||'+st.store]})).filter(x=>x.p!=null&&x.c.qty>=5);
    for(const a of rows)for(const b of rows){if(a.p>=b.p+5&&a.c.share>b.c.share)pairs.push({s,a,b,r:a.c.share/b.c.share})}
  }
  pairs.sort((x,y)=>y.r-x.r);
  if(pairs.length)items.push({c:'good',t:`💡 贵 ₱5 以上，占比反而更高（最近 7 天）Higher price, higher share（${pairs.length}）`,b:pairs.slice(0,12).map(x=>`<b>${esc(x.s.sku)}</b>：${esc(x.a.st.label)} ₱${linoFmt(x.a.p)} 占 ${pct(x.a.c.share)} &gt; ${esc(x.b.st.label)} ₱${linoFmt(x.b.p)} 占 ${pct(x.b.c.share)} → 便宜的店可以考虑涨价 · cheaper store may raise price`).join('<br>')+(pairs.length>12?`<br><span class="hm-sub">…还有 ${pairs.length-12} 条 more</span>`:'')});
  // 4) 有销量没价格
  let np=0;for(const s of D.skus)for(const st of D.stores){const key=s.sku+'||'+st.store;if(lino.prices[key]==null&&W7.cell[key].qty>0)np++}
  if(np)items.push({c:'bad',t:`🔴 最近 7 天有销量但没填价格 Selling but no price（${np} 格）`,b:'请秘书在价格表里补上，否则这些销量算不了利润 · Ask the secretary to fill these in the price table'});
  // 5) 调价记录
  items.push({c:'info',t:`📝 ${D.base} 之后的调价 Price changes after ${D.base}（${D.changes.length}）`,b:D.changes.length?D.changes.slice(0,15).map(c=>`${c.date} · <b>${esc(c.sku)}</b> @ ${esc((D.stores.find(s=>s.store===c.store)||{label:c.store}).label)}：${c.from==null?'未上架':'₱'+linoFmt(c.from)} → ${c.to==null?'下架':'₱'+linoFmt(c.to)}`).join('<br>')+(D.changes.length>15?`<br><span class="hm-sub">…还有 ${D.changes.length-15} 条</span>`:''):'还没有调价。调价后 7 天，就能在 SKU 详情里看到前后对比 · No changes yet; before/after comparison appears 7 days after a change'});
  return `<div class="la-ins">${items.map(i=>`<details class="la-in ${i.c}"${i.c==='bad'?' open':''}><summary>${i.t}</summary><div>${i.b}</div></details>`).join('')}</div>`;
}

/* ---------- 单个 SKU 详情 ---------- */
window.laDetail=async function(sku,noScroll){
  LA.detail=sku;const D=LA.data;const box=document.getElementById('laDetail');if(!box)return;
  LA.charts.forEach(c=>{try{c.destroy()}catch(e){}});LA.charts=[];
  const s=D.skus.find(x=>x.sku===sku);if(!s){box.innerHTML='';return}
  const W7=D.win[7],W30=D.win[30],WW=D.win[LA.win],TT=WW.skuTot[sku],img=s.image_thumb||s.image_src;
  const rows=D.stores.map(st=>{const key=sku+'||'+st.store;return {st,p:lino.prices[key],c7:W7.cell[key],c30:W30.cell[key]}}).sort((a,b)=>b.c30.qty-a.c30.qty);
  const ch=D.changes.filter(c=>c.sku===sku);
  let h=`<div class="card la-detail"><div style="display:flex;gap:14px;align-items:center;justify-content:space-between">
    <div style="display:flex;gap:12px;align-items:center">${img?`<img src="${esc(img)}" class="lino-img lino-img-big" onclick="linoZoom('${esc(sku)}')" style="cursor:zoom-in">`:''}
      <div><div style="font-size:1.2rem;font-weight:800">${esc(sku)} ${tierBadge(D.tier[sku])}${flagBadge(D.flag[sku])}</div>
      <div class="hm-sub">全部店合计 All stores（${winLabel(LA.win)}，${WW.N} 天）：${fmt0(TT.qty)} 码 · 日均 ${fmt1(TT.perDay)} 码 · 均价 ${TT.avgPrice!=null?'₱'+TT.avgPrice.toFixed(2):'—'} · 每码赚 ${TT.margin!=null?peso1(TT.margin):'—'} · 每天赚 ${peso(TT.profitPerDay)} · 30 天出货 ${D.flag[sku].shipped30} 天 ${quadBadge(WW,sku)}</div></div></div>
    <button class="btn btn-ghost btn-sm" style="width:auto" onclick="LA_close()">✕ 关闭 Close</button></div>
    <div class="host-chart" style="margin-top:12px"><canvas id="laChart"></canvas></div>
    <table class="host-tbl" style="margin-top:10px"><thead><tr><th>店铺 Store</th><th class="num">当前价 Price</th><th class="num">7 天 码/天</th><th class="num">30 天 码/天</th><th class="num">占本店 7天 Share</th><th class="num">占本店 30天</th><th class="num">每天赚 ${winLabel(LA.win)}<br><small>Profit/day</small></th></tr></thead><tbody>
    ${rows.map(r=>{const cw=WW.cell[sku+'||'+r.st.store];return `<tr><td><b>${esc(r.st.label)}</b></td><td class="num">${r.p!=null?'₱'+linoFmt(r.p):'<span class="hm-sub">未上架</span>'}</td><td class="num">${fmt1(r.c7.perDay)}</td><td class="num">${fmt1(r.c30.perDay)}</td><td class="num">${pct(r.c7.share)}</td><td class="num">${pct(r.c30.share)}</td><td class="num">${cw.profitPerDay!=null&&cw.qty?peso(cw.profitPerDay):'—'}</td></tr>`}).join('')}
    </tbody></table>`+simHtml(D,TT);
  if(ch.length){
    h+=`<div class="sec-title">📝 调价前后对比 Before / after price change（各 7 天 · 7 days each）</div><table class="host-tbl"><thead><tr><th>日期 Date</th><th>店铺 Store</th><th>调价 Change</th><th class="num">之前 码/天</th><th class="num">之后 码/天</th><th class="num">之前 占本店</th><th class="num">之后 占本店</th></tr></thead><tbody>`;
    for(const c of ch){const r=beforeAfter(D,c);const st=D.stores.find(x=>x.store===c.store);
      h+=`<tr><td>${c.date}</td><td>${esc(st?st.label:c.store)}</td><td>${c.from==null?'未上架':'₱'+linoFmt(c.from)} → ${c.to==null?'下架':'₱'+linoFmt(c.to)}</td>
        <td class="num">${fmt1(r.bq/r.bn)}</td><td class="num">${r.an?fmt1(r.aq/r.an):'—'}${r.an<7?` <span class="hm-sub">(${r.an}天)</span>`:''}</td><td class="num">${pct(r.bs)}</td><td class="num">${r.an?pct(r.as):'—'}</td></tr>`}
    h+='</tbody></table><div class="hm-sub">调价后不足 7 天的，括号里是已有天数，结论仅供参考 · Fewer than 7 days after = preliminary</div>';
  }
  box.innerHTML=h+'</div>';
  if(!noScroll)box.scrollIntoView({behavior:'smooth',block:'start'});
  try{await loadScriptOnce('https://cdnjs.cloudflare.com/ajax/libs/Chart.js/3.9.1/chart.min.js')}catch(e){return}
  const cv=document.getElementById('laChart');if(!cv)return;
  const days=(WW.N>30?WW:W30).days,colors=['#0ea5e9','#10b981','#f59e0b','#ef4444','#8b5cf6','#ec4899'];
  const top=rows.filter(r=>r.c30.qty>0).slice(0,6);
  const ds=top.map((r,i)=>({label:r.st.label,data:days.map(d=>dayQty(D,sku,r.st.store,d)),borderColor:colors[i],backgroundColor:'transparent',tension:.25,pointRadius:2}));
  LA.charts.push(new Chart(cv.getContext('2d'),{type:'line',data:{labels:days.map(d=>d.slice(5)),datasets:ds},
    options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{labels:{usePointStyle:true,boxWidth:8}},title:{display:true,text:`每天销量（码）· Daily yards（${days[0]} ~ ${D.E}）`}},scales:{x:{grid:{display:false}},y:{beginAtZero:true}}}}));
};
window.LA_close=function(){LA.detail=null;const b=document.getElementById('laDetail');if(b)b.innerHTML=''};
function dayQty(D,sku,store,d){return D.qm[sku+'||'+store+'||'+d]||0}
function beforeAfter(D,c){
  const key=c.sku+'||'+c.store;let bq=0,aq=0,bn=7,an=0,bst=0,ast=0;
  for(let i=1;i<=7;i++){const d=addD(c.date,-i);bq+=dayQty(D,c.sku,c.store,d);bst+=D.sd[c.store+'||'+d]||0}
  for(let i=0;i<7;i++){const d=addD(c.date,i);if(d>D.E)break;an++;aq+=dayQty(D,c.sku,c.store,d);ast+=D.sd[c.store+'||'+d]||0}
  return {bq,aq,bn,an,bs:bst?bq/bst:0,as:ast?aq/ast:0};
}

/* ---------- 🧮 调价模拟 ---------- */
// 假设所有店统一改成某个价：要卖多少码，才能和现在每天赚得一样多
function simRow(D,T,price,isNow){
  const m=price*D.keepFactor-D.S.cost_per_yard-T.feePerYard;
  const nowY=T.pq/LA.data.win[LA.win].N,need=isNow?nowY:(m>0?T.profitPerDay/m:null),ratio=need!=null&&nowY?need/nowY-1:null;
  let say;
  if(m<=0)say='<span style="color:var(--bad);font-weight:700">每卖 1 码都亏钱 · Loses money on every yard</span>';
  else if(isNow)say='现在 Now';
  else if(ratio>0)say=`销量要 <b style="color:var(--bad)">多卖 ${(ratio*100).toFixed(0)}%</b> 以上才划算 · Need +${(ratio*100).toFixed(0)}% volume`;
  else say=`销量 <b style="color:#059669">少卖 ${(-ratio*100).toFixed(0)}%</b> 以内都不亏 · Can lose up to ${(-ratio*100).toFixed(0)}% volume`;
  return `<tr class="${isNow?'now':''}"><td><b>₱${price.toFixed(2)}</b></td><td class="num">${peso1(m)}</td><td class="num">${need!=null?fmt1(need):'—'}</td><td>${say}</td></tr>`;
}
function simHtml(D,T){
  if(!T.pq||T.profitPerDay<=0||!T.perDay)return `<div class="sec-title">🧮 调价模拟 Price simulator</div><div class="hm-sub">这个 SKU 目前没有利润数据，算不了 · Not enough data</div>`;
  const now=Math.round(T.avgPrice*100)/100;
  const prices=[...new Set([69.9,74.9,79.9,85.9,89.9,now])].sort((a,b)=>a-b);
  return `<div class="sec-title">🧮 调价模拟：所有店统一改成这个价，要卖多少码才能赚得和现在一样多 · Price simulator</div>
    <div class="hm-sub">现在 Now：平均售价 ₱${now.toFixed(2)} · 每天 ${fmt1(T.pq/LA.data.win[LA.win].N)} 码 · 每天赚 ${peso(T.profitPerDay)}（每码已摊每单费 ₱${T.feePerYard.toFixed(2)}）</div>
    <table class="host-tbl la-sim" style="margin-top:6px"><thead><tr><th>售价 Price</th><th class="num">每码赚 Profit/yard</th><th class="num">保本要卖 码/天<br><small>Yards/day to match</small></th><th>结论 Verdict</th></tr></thead>
    <tbody id="laSimBody">${prices.map(p=>simRow(D,T,p,p===now)).join('')}</tbody></table>
    <div style="display:flex;gap:8px;align-items:center;margin-top:8px;flex-wrap:wrap"><span>自己输入一个价 Try a price：₱</span><input type="number" step="0.1" id="laSimIn" style="width:100px;padding:6px 8px;border:1.5px solid var(--border);border-radius:8px" oninput="laSim()" placeholder="例如 72.9">
    <table class="host-tbl la-sim" style="width:auto;flex:1"><tbody id="laSimOne"></tbody></table></div>
    <div class="hm-sub" style="margin-top:4px">这只是算账，不是预测：真实销量要改价后看「调价前后对比」· This is math, not a forecast — check the before/after table after changing</div>`;
}
window.laSim=function(){const v=parseFloat(document.getElementById('laSimIn').value);const D=LA.data,T=D.win[LA.win].skuTot[LA.detail];
  document.getElementById('laSimOne').innerHTML=v>0?simRow(D,T,v,false):''};

/* ---------- 参数设置 ---------- */
function settingsHtml(S){
  const f=(id,l,v,step)=>`<div class="fg"><label>${l}</label><input type="${id==='baseline_date'?'date':'number'}" id="la_${id}" value="${esc(String(v??''))}" ${step?`step="${step}"`:''}></div>`;
  return `<details class="card la-set"><summary>⚙️ 参数设置 Settings（不够卖 ${S.low_days??7} 天提醒、补到 ${S.target_days??20} 天、压货 ${S.clear_days??60} 天、滞销 ${S.dead_days??30} 天 · 利润 = 销售额 × ${100-S.commission_pct}% − 每单 ₱${S.per_order_fee} − 成本 ₱${S.cost_per_yard}/码 · 初始价格日 ${esc(String(S.baseline_date).slice(0,10))}）</summary>
    <div class="form-row" style="margin-top:10px">${f('commission_pct','平台扣点 % Platform cut（销售额×80% 就填 20）',S.commission_pct,'0.1')}${f('per_order_fee','每单固定费 ₱ Per-order fee',S.per_order_fee,'0.01')}${f('cost_per_yard','每码成本 ₱ Cost/yard',S.cost_per_yard,'0.01')}</div>
    <div class="form-row">${f('low_days','够卖不到几天提醒补货 Remind when stock lasts &lt; days',S.low_days??7,'1')}${f('target_days','补到够卖几天 Order up to days',S.target_days??20,'1')}</div>
    <div class="form-row">${f('clear_days','够卖超过几天算压货 Overstock when lasts &gt; days',S.clear_days??60,'1')}${f('dead_days','几天一码没卖算滞销 No sales for days',S.dead_days??30,'1')}</div>
    <div class="form-row">${f('baseline_date','初始价格日 Initial price date（这天之前的订单按这天的价格算 · orders before use this day\'s price）',String(S.baseline_date).slice(0,10))}</div>
    <button class="btn btn-pri btn-sm" style="width:auto" onclick="laSaveSettings()">💾 保存 Save</button></details>`;
}
window.laSaveSettings=async function(){
  const v=id=>document.getElementById('la_'+id).value;
  const d={id:1,baseline_date:v('baseline_date'),cost_per_yard:+v('cost_per_yard'),commission_pct:+v('commission_pct'),per_order_fee:+v('per_order_fee'),low_days:+v('low_days'),target_days:+v('target_days'),clear_days:+v('clear_days'),dead_days:+v('dead_days'),updated_by:U.id,updated_at:new Date().toISOString()};
  if(!d.baseline_date||[d.cost_per_yard,d.commission_pct,d.per_order_fee].some(x=>isNaN(x)||x<0)||d.commission_pct>=100){toast('参数不对 Invalid settings');return}
  if([d.low_days,d.target_days,d.clear_days,d.dead_days].some(x=>!(x>=1)||x!==Math.round(x))||d.target_days<=d.low_days){toast('天数要是整数，补到的天数要大于提醒天数 · Days must be whole numbers, order-up-to > remind');return}
  const r=await sb.upsertOn('tks_lino_settings','id',d).catch(()=>null);
  if(!Array.isArray(r)){toast('❌ 保存失败 Save failed');return}
  toast('✅ 已保存，重新计算 Saved, recalculating');rLinoAnalysis(document.getElementById('linoBody'));
};

/* ============================================================
   📋 本周决策单：补货 / 断货 / 清货 / 调价试验
   日均 = 近 14 天销量 ÷ 有货天数（断货的天不算）
   断货的天怎么认：
     ① 两次库存表之间没进货：从上一次库存一天天减掉销量，减到 0 以后就是断货
     ② 上一次库存是 0、中间进了货：到货后第一次出单之前都算断货
     ③ 最新库存是 0：最后一次出单以后都算断货
     ④ 平时 30 天里 24 天以上都出单的花色：连续 2 天以上没出单也算断货
   ============================================================ */
const MUTE_DAYS=5;                         // 点「已订」后几天内不再提醒（3 天到货 + 2 天余量）
const LADDER=[69.9,74.9,79.9,85.9,89.9];   // 调价的档位（和调价模拟一样）
const ddiff=(a,b)=>Math.round((new Date(a)-new Date(b))/DAY);
const manilaToday=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,10);
const md=d=>d?d.slice(5).replace('-','/'):'—';

function outDaysOf(D,sku,snaps,from){
  const E=D.E,sd=D.skuDay[sku]||{},sale=d=>sd[d]||0,st={};   // st[d]='out' | 'in'
  const mark=(d,v)=>{if(d>=from&&d<=E&&!st[d])st[d]=v};
  for(let i=0;i+1<snaps.length;i++){
    const a=snaps[i],b=snaps[i+1];let Q=0;
    for(let d=addD(a.d,1);d<=b.d;d=addD(d,1))Q+=sale(d);
    const inbound=b.avail-a.avail+Q,tol=Math.max(5,Q*0.1);
    if(inbound<=tol){let run=a.avail;for(let d=addD(a.d,1);d<=b.d;d=addD(d,1)){mark(d,run<=0?'out':'in');run-=sale(d)}}
    else if(a.avail<=0){for(let d=addD(a.d,1);d<=b.d;d=addD(d,1)){if(sale(d)>0)break;mark(d,'out')}}
  }
  const L=snaps[snaps.length-1];
  if(L){
    if(L.d<E){let run=L.avail;for(let d=addD(L.d,1);d<=E;d=addD(d,1)){mark(d,run<=0?'out':'in');run-=sale(d)}}
    if(L.avail<=0){for(let d=L.d>E?E:L.d;d>=from;d=addD(d,-1)){if(sale(d)>0)break;mark(d,'out')}}
  }
  // ④ 卖得稳的花色：连续 2 天以上没出单 = 断货
  let busy=0;for(let i=0;i<30;i++){const d=addD(E,-i);if(sale(d)>0||st[d]==='out')busy++}
  if(busy>=24){let run=[];
    const flush=()=>{if(run.length>=2)run.forEach(d=>mark(d,'out'));run=[]};
    for(let d=from;d<=E;d=addD(d,1)){if(sale(d)===0&&st[d]!=='in')run.push(d);else flush()}flush()}
  return st;
}
function rateOf(D,sku,st,n){
  const sd=D.skuDay[sku]||{};let q=0,inD=0,out=0;
  for(let i=0;i<n;i++){const d=addD(D.E,-i);q+=sd[d]||0;if(st[d]==='out')out++;else inD++}
  return {q,inD,out,avg:inD?q/inD:0};
}

function decide(D){
  const S=D.S,low=+S.low_days||7,tgt=+S.target_days||20,clr=+S.clear_days||60,dead=+S.dead_days||30,cost=+S.cost_per_yard||45;
  const stock=Array.isArray(D.stock)?D.stock:[];
  const by={};for(const r of stock)(by[r.sku]=by[r.sku]||[]).push({d:String(r.snap_date).slice(0,10),avail:+r.avail||0,transit:+r.transit||0});
  const Sd=stock.length?String(stock[stock.length-1].snap_date).slice(0,10):null;
  const R={Sd,low,tgt,clr,dead,buy:[],out:[],clear:[],raise:[],muted:[],stopped:[],tests:[],stockVal:0,noStock:!stock.length};
  const nowMs=Date.now();
  const stores=lino.stores.filter(s=>s.is_active);
  // 同色组：两家供应商能互相替换的花色，销量和库存加在一起算（组名一样 = 同一组；只有 1 个的不算组）
  const gm={},units=[];
  for(const sk of lino.skus){const g=String(sk.grp||'').trim();if(g)(gm[g]=gm[g]||[]).push(sk);else units.push(sk)}
  for(const g in gm){const m=gm[g];if(m.length<2){units.push(m[0]);continue}
    const key='G:'+g,sd={},snapsBy={};
    for(const x of m){for(const [d,v] of Object.entries(D.skuDay[x.sku]||{}))sd[d]=(sd[d]||0)+v;
      for(const r of by[x.sku]||[]){const t=snapsBy[r.d]||(snapsBy[r.d]={d:r.d,avail:0,transit:0});t.avail+=r.avail;t.transit+=r.transit}}
    D.skuDay[key]=sd;by[key]=Object.values(snapsBy).sort((a,b)=>a.d<b.d?-1:1);
    const img=m.find(x=>x.image_thumb||x.image_src)||{},ord=m.map(x=>x.ordered_at).filter(Boolean).sort().pop()||null;
    units.push({sku:key,grp:g,members:m,image_src:img.image_src,image_thumb:img.image_thumb,ordered_at:ord,no_restock:m.every(x=>x.no_restock)});
  }
  for(const sk of units){
    const mem=sk.members||[sk],memSkus=mem.map(x=>x.sku);
    const snaps=by[sk.sku];if(!snaps||snaps[snaps.length-1].d!==Sd)continue;   // 最新库存表里没有的花色不判断
    const L=snaps[snaps.length-1],st=outDaysOf(D,sk.sku,snaps,addD(D.E,-44));
    const r14=rateOf(D,sk.sku,st,14),r30=rateOf(D,sk.sku,st,30);
    const avg=r14.inD>=3?r14.avg:r30.avg;
    const sd=D.skuDay[sk.sku]||{};const lastSale=Object.keys(sd).filter(d=>sd[d]>0).sort().pop()||null;
    let soldDead=0;for(let i=0;i<dead;i++)soldDead+=sd[addD(D.E,-i)]||0;
    const have=L.avail+L.transit,cover=avg>0?have/avg:Infinity;
    const muted=sk.ordered_at&&nowMs-new Date(sk.ordered_at).getTime()<MUTE_DAYS*DAY;
    // 组：每家店取组里最低的挂价
    const prices=stores.map(s=>{const ps=memSkus.map(k=>lino.prices[k+'||'+s.store]).filter(p=>p!=null);return {s,p:ps.length?Math.min(...ps):null}}).filter(x=>x.p!=null);
    const parts=sk.members?mem.map(x=>{const r=(by[x.sku]||[]).find(y=>y.d===Sd);return {sku:x.sku,avail:r?r.avail:0}}):null;
    const it={sk,memSkus,parts,avail:L.avail,transit:L.transit,avg,out14:r14.out,cover,lastSale,soldDead,prices,val:L.avail*cost,avg30:r30.avg};
    R.stockVal+=it.val;
    if(sk.no_restock)R.stopped.push(it);
    if(L.avail<=0){
      if(!sk.no_restock&&lastSale&&ddiff(D.E,lastSale)<=45){it.need=Math.ceil(it.avg30*tgt);(muted?R.muted:R.out).push(it)}
      continue;
    }
    if(!sk.no_restock&&avg>0&&cover<low){it.need=Math.max(1,Math.ceil(avg*tgt-have));(muted?R.muted:R.buy).push(it);continue}
    if(cover>clr||soldDead===0){clearInfo(D,it);R.clear.push(it);continue}
    const recent=D.changes.some(c=>memSkus.includes(c.sku)&&ddiff(D.E,c.date)<14);
    if(avg>=3&&cover>=tgt&&!recent&&prices.length>=2)R.raise.push(it);
  }
  R.buy.sort((a,b)=>a.cover-b.cover);R.out.sort((a,b)=>b.avg30-a.avg30);R.clear.sort((a,b)=>b.val-a.val);
  R.raise.sort((a,b)=>b.avg-a.avg);R.raise=R.raise.slice(0,5);
  R.tests=tests(D);
  // 近 14 天：日均码数（所有店）、每天毛利
  let y14=0;for(const sku in D.skuDay)if(!sku.startsWith('G:'))for(let i=0;i<14;i++)y14+=D.skuDay[sku][addD(D.E,-i)]||0;
  R.y14=y14/14;R.p14=Object.values(D.win[14].skuTot).reduce((a,t)=>a+t.profit,0)/14;
  return R;
}
// 清货：现在的价、建议降到哪一档、最近降过价没有
function clearInfo(D,it){
  const ps=it.prices.map(x=>x.p);it.pmin=ps.length?Math.min(...ps):null;it.pmax=ps.length?Math.max(...ps):null;
  it.next=it.pmax!=null?[...LADDER].reverse().find(x=>x<it.pmax-0.01)??null:null;
  const cut=D.changes.filter(c=>it.memSkus.includes(c.sku)&&c.from!=null&&c.to!=null&&c.to<c.from).sort((a,b)=>a.date<b.date?1:-1)[0];
  if(cut){it.cut=cut;const days=ddiff(D.E,cut.date)+1;it.cutDays=days;
    if(days>=7){const sd=D.skuDay[it.sk.sku]||{};let b=0,a=0;for(let i=1;i<=7;i++)b+=sd[addD(cut.date,-i)]||0;for(let i=0;i<7;i++)a+=sd[addD(cut.date,i)]||0;it.cutB=b/7;it.cutA=a/7}}
}
// 调价试验：改了价的店 vs 没改价的店，各看改价前后 7 天
function tests(D){
  const out=[],grp={};
  for(const c of D.changes){if(c.from==null||c.to==null||c.from===c.to||ddiff(D.E,c.date)>20)continue;
    const k=c.sku+'|'+c.date+'|'+(c.to>c.from?'up':'down');(grp[k]=grp[k]||{sku:c.sku,date:c.date,up:c.to>c.from,list:[]}).list.push(c)}
  const keep=D.keepFactor,S=D.S,ST=storeTotals(D);
  const stSum=(stores,d0,n)=>{let q=0,p=0;for(const st of stores)for(let i=0;i<n;i++){const x=ST[st]&&ST[st][addD(d0,i)];if(x){q+=x.q;p+=x.p}}return {q,p}};
  for(const k in grp){const g=grp[k];
    const C=new Set(g.list.map(c=>c.store));
    const touched=new Set(D.changes.filter(c=>c.sku===g.sku&&Math.abs(ddiff(c.date,g.date))<=7).map(c=>c.store));
    const O=D.stores.filter(s=>!C.has(s.store)&&!touched.has(s.store)&&lino.prices[g.sku+'||'+s.store]!=null).map(s=>s.store);
    let an=0;for(let i=0;i<7;i++){if(addD(g.date,i)>D.E)break;an++}
    const sum=(stores,d0,n)=>{let q=0,p=0;for(const st of stores){const key=g.sku+'||'+st;for(let i=0;i<n;i++){const d=addD(d0,i),qt=(D.q[key]&&D.q[key][d])||0;if(!qt)continue;q+=qt;
      const pr=D.priceOn(key,d),od=(D.o[key]&&D.o[key][d])||0;if(pr>0)p+=qt*(pr*keep-S.cost_per_yard)-od*S.per_order_fee}}return {q,p}};
    const cb=sum([...C],addD(g.date,-7),7),ca=sum([...C],g.date,an),ob=sum(O,addD(g.date,-7),7),oa=sum(O,g.date,an);
    const t={...g,stores:[...C],an,cbq:cb.q/7,caq:an?ca.q/an:0,cbp:cb.p/7,cap:an?ca.p/an:0,obq:ob.q/7,oaq:an?oa.q/an:0,nO:O.length};
    t.cChg=t.cbq?t.caq/t.cbq-1:null;t.oChg=t.obq?t.oaq/t.obq-1:null;
    // 整店：改价的店 vs 其他所有店（引流款看这个：整家店是不是多赚了）
    const OS=D.stores.map(s=>s.store).filter(s=>!C.has(s)),sb=stSum([...C],addD(g.date,-7),7),sa=stSum([...C],g.date,an),xb=stSum(OS,addD(g.date,-7),7),xa=stSum(OS,g.date,an);
    t.sbq=sb.q/7;t.saq=an?sa.q/an:0;t.sbp=sb.p/7;t.sap=an?sa.p/an:0;t.sChg=t.sbq?t.saq/t.sbq-1:null;t.xChg=xb.q?(xa.q/an)/(xb.q/7)-1:null;
    t.lead=!g.up&&g.list[0].to<=LEAD_MAX&&g.sku.startsWith('Li-K');
    if(an<7)t.v='wait';else if(cb.q<7)t.v='small';
    else if(t.lead){const exp=t.sbp*(t.xChg!=null?1+t.xChg:1);t.v=t.sap>=exp*1.03?'lgood':t.sap<=exp*0.97?'lbad':'same'}
    else{const exp=t.cbp*(t.oChg!=null?1+t.oChg:1);t.v=t.cap>=exp*1.05+0.5?'good':t.cap<=exp*0.95-0.5?'bad':'same'}
    out.push(t);
  }
  return out.sort((a,b)=>a.date<b.date?1:-1).slice(0,10);
}

/* ============ 🎯 引流款 ============
   引流款 = Li-K 花色在某家店挂 ₱74.9 或更低（少赚，不亏，用来带流量）
   候选：在 79 以上跑得出量（近 14 天日均 ≥ 30 码）、近 8 周每周都在卖、最近 4 周没掉太多（≥ 前 4 周的 60%）
   降价敏感 = 挂 79 档时卖几倍 ÷ 挂 85 档时卖几倍（都和同店同天上架花色的平均比）；越大 = 降价越能放大量 */
const LEAD_MAX=74.9,CONTAINER_COST=41;   // 装柜后每码成本 ₱41（Ken 2026-12-30）
function storeTotals(D){   // 每家店每天：总码数、总利润
  if(D._st)return D._st;const ST={},keep=D.keepFactor,S=D.S;
  for(const key in D.q){const st=key.split('||')[1];const m=ST[st]||(ST[st]={});
    for(const d in D.q[key]){const qt=D.q[key][d];if(!qt)continue;const x=m[d]||(m[d]={q:0,p:0});x.q+=qt;
      const pr=D.priceOn(key,d),od=(D.o[key]&&D.o[key][d])||0;if(pr>0)x.p+=qt*(pr*keep-S.cost_per_yard)-od*S.per_order_fee}}
  return D._st=ST;
}
function leadInfo(D){
  const S=D.S,keep=D.keepFactor,stores=D.stores.map(s=>s.store),days=[];for(let i=41;i>=0;i--)days.push(addD(D.E,-i));
  const skus=lino.skus.map(k=>k.sku),band={};   // band[sku]={b79:[n,q,mean],b85:[...]}
  for(const st of stores)for(const d of days){
    const lst=[];for(const k of skus){const p=D.priceOn(k+'||'+st,d);if(p>0)lst.push([k,p])}
    if(lst.length<5)continue;let tot=0;for(const [k] of lst)tot+=(D.q[k+'||'+st]&&D.q[k+'||'+st][d])||0;const mean=tot/lst.length;if(mean<=0)continue;
    for(const [k,p] of lst){const b=p>=85?'b85':p>=79?'b79':null;if(!b)continue;const x=(band[k]=band[k]||{b79:[0,0,0],b85:[0,0,0]})[b];x[0]++;x[1]+=(D.q[k+'||'+st]&&D.q[k+'||'+st][d])||0;x[2]+=mean}}
  // 每码运费分摊：Li-K 平均一单几码
  let lq=0,lo=0;for(const key in D.q)if(key.startsWith('Li-K'))for(const d in D.q[key]){lq+=D.q[key][d];lo+=(D.o[key]&&D.o[key][d])||0}
  const fee=lo?S.per_order_fee*lo/lq:S.per_order_fee/6;
  const prof=(p,c)=>p*keep-c-fee;
  // 每家店现在的引流款
  const now={};for(const s of D.stores){now[s.store]=lino.skus.filter(k=>k.sku.startsWith('Li-K')&&(lino.prices[k.sku+'||'+s.store]??99)<=LEAD_MAX).map(k=>k.sku)}
  // 数据够几周就看几周（最多 8 周，最少 4 周）
  let first=D.E;for(const k in D.skuDay)for(const d in D.skuDay[k])if(d<first)first=d;
  const NW=Math.max(4,Math.min(8,Math.floor((ddiff(D.E,first)+1)/7))),half=Math.floor(NW/2);
  const cand=[];
  for(const k of lino.skus){if(!k.sku.startsWith('Li-K'))continue;const sd=D.skuDay[k.sku]||{};
    let q14=0;for(let i=0;i<14;i++)q14+=sd[addD(D.E,-i)]||0;const avg=q14/14;if(avg<30)continue;
    const wk=[];for(let w=0;w<NW;w++){let t=0;for(let i=0;i<7;i++)t+=sd[addD(D.E,-(w*7+i))]||0;wk.push(t)}
    const weeks=wk.filter(x=>x>0).length,l4=wk.slice(0,half).reduce((a,b)=>a+b,0)/half,p4=wk.slice(half).reduce((a,b)=>a+b,0)/(NW-half);
    if(weeks<NW||(p4&&l4<p4*0.6))continue;
    const b=band[k.sku],i79=b&&b.b79[0]>=20&&b.b79[2]?b.b79[1]/b.b79[2]:null,i85=b&&b.b85[0]>=20&&b.b85[2]?b.b85[1]/b.b85[2]:null;
    const sens=i79!=null&&i85?i79/i85:null;
    cand.push({sk:k,avg,sens,in:D.stores.filter(s=>now[s.store].includes(k.sku)).map(s=>s.label)});
  }
  cand.sort((a,b)=>((b.sens??0)>=1.3)-((a.sens??0)>=1.3)||b.avg-a.avg);
  // 每家店近 14 天每天卖多少码
  const ST=storeTotals(D),size={};for(const s of D.stores){let t=0;for(let i=0;i<14;i++){const x=ST[s.store]&&ST[s.store][addD(D.E,-i)];if(x)t+=x.q}size[s.store]=t/14}
  return {now,cand,size,line:[85.9,79.9,74.9,69.9].map(p=>({p,cur:prof(p,S.cost_per_yard),box:prof(p,CONTAINER_COST)}))};
}
function leadHtml(D){
  const L=leadInfo(D),st=[...D.stores].sort((a,b)=>L.size[b.store]-L.size[a.store]);
  const skuChip=k=>{const sk=lino.skus.find(x=>x.sku===k)||{sku:k},img=sk.image_thumb||sk.image_src;return `<span style="display:inline-flex;align-items:center;gap:4px;margin-right:8px">${img?`<img src="${esc(img)}" style="width:26px;height:26px;border-radius:5px;object-fit:cover;cursor:zoom-in" onclick="linoZoom('${esc(k)}')">`:''}<b>${esc(k)}</b> ₱${linoFmt(lino.prices[k+'||'+cur])}</span>`};
  let cur='';
  const nBig=st.filter(s=>L.size[s.store]>=10).length;   // 每天不到 10 码的小店折起来
  const storesRow=st.map(s=>{cur=s.store;const n=L.now[s.store];return `<tr><td><b>${esc(s.label)}</b><div class="la-note">${fmt0(L.size[s.store])} 码/天</div></td><td>${n.length?n.map(skuChip).join(''):'<span class="la-note">还没有 · none</span>'}</td></tr>`});
  const line=L.line.map(x=>`<td class="num${x.p===LEAD_MAX?' la-go up':''}">₱${linoFmt(x.p)}<div class="la-note">现在 ₱${fmt1(x.cur)} · 装柜 ₱${fmt1(x.box)}</div></td>`).join('');
  const crow=L.cand.map(c=>`<tr><td>${dImg(c.sk)}</td><td class="num">${fmt1(c.avg)} 码</td><td class="num">${c.sens==null?'<span class="la-note">没在两个价位都挂过</span>':`<b>×${fmt1(c.sens)}</b>`}<div class="la-note">${c.sens==null?'':c.sens>=1.3?'降价能放大量 → 适合引流':c.sens>=0.8?'贵一点也照样卖 → 留着当利润款':'挂 85 反而卖得好，多半是店铺不同造成的 → 看不准'}</div></td><td>${c.in.length?'已在 '+c.in.map(esc).join('、')+' 当引流':''}</td></tr>`);
  return `<div class="sec-title" style="margin-top:14px">🎯 引流款 Traffic SKUs</div>
    <div class="la-rule">Li-K 花色在一家店挂 ₱${linoFmt(LEAD_MAX)} 或更低 = 这家店的引流款。少赚、不亏，用来带流量。每家店一个、颜色要明显不同（看图挑）。效果看上面「调价试验」里的<b>整店</b>：整家店多赚了才算有效 · One per store, distinct colours; judged by whole-store profit</div>
    <table class="host-tbl la-dt" style="margin-bottom:10px"><thead><tr><th>每码赚多少 Profit/yd</th>${L.line.map(()=>'<th></th>').join('')}</tr></thead><tbody><tr><td class="la-note">扣佣金和每单 ₱${D.S.per_order_fee}；成本现在 ₱${D.S.cost_per_yard}、装柜 ₱${CONTAINER_COST}</td>${line}</tr></tbody></table>
    <table class="host-tbl la-dt" style="margin-bottom:10px"><thead><tr><th>店铺 Store（按销量）</th><th>现在的引流款 Current traffic SKU（≤ ₱${linoFmt(LEAD_MAX)}）</th></tr></thead><tbody>${storesRow.slice(0,nBig).join('')}</tbody></table>${nBig<st.length?`<details style="margin:-4px 0 10px"><summary class="la-note">每天不到 10 码的小店 ${st.length-nBig} 家 · small stores</summary><table class="host-tbl la-dt"><tbody>${storesRow.slice(nBig).join('')}</tbody></table></details>`:''}
    <div class="la-rule">候选：Li-K、近 14 天每天 ≥ 30 码（都在 ₱79 以上卖出来的）、近 8 周每周都在卖、最近一半的周没比前一半掉太多（≥60%）。「降价敏感」= 挂 79 档时的表现 ÷ 挂 85 档时（都和同店同天平均比），×1.3 以上算敏感 · Candidates</div>
    ${crow.length?`<table class="host-tbl la-dt"><thead><tr><th>花色 SKU</th><th class="num">日均 Yards/day</th><th class="num">降价敏感 Price-sensitive</th><th></th></tr></thead><tbody>${crow.join('')}</tbody></table>`:'<div class="la-empty">暂时没有符合的候选</div>'}`;
}
function dImg(sk){
  if(sk.members){const img=sk.image_thumb||sk.image_src;return `<div class="sku">${img?`<img src="${esc(img)}" loading="lazy">`:''}<div><b>🔗 ${esc(sk.grp)}</b> <span class="la-note">同色组 Same-color group</span><div class="la-note">${sk.members.map(x=>`<a class="host-link" onclick="laOpenDetail('${esc(x.sku)}')">${esc(x.sku)}</a>`).join(' + ')}</div></div></div>`}
  const img=sk.image_thumb||sk.image_src;return `<div class="sku">${img?`<img src="${esc(img)}" loading="lazy" onclick="linoZoom('${esc(sk.sku)}')">`:''}<div><a class="host-link" onclick="laOpenDetail('${esc(sk.sku)}')">${esc(sk.sku)}</a> <button class="lino-del" title="复制 Copy" onclick="linoCopySku('${esc(sk.sku)}',this)">✂️</button></div></div>`}
const yd=n=>fmt0(n)+' 码';
const dayTxt=c=>c===Infinity?'—':c<1?'不到 1 天':c<10?(Math.floor(c*10)/10).toFixed(1)+' 天':fmt0(Math.floor(c))+' 天';  // 往下取，不四舍五入（6.95 天显示 6.9，不显示 7）
const priceTxt=it=>it.pmin==null?'没上架':it.pmin===it.pmax?'₱'+linoFmt(it.pmin):'₱'+linoFmt(it.pmin)+'–'+linoFmt(it.pmax);
const lbl=st=>(lino.stores.find(s=>s.store===st)||{label:st}).label;
const partsNote=it=>it.parts?`<div class="la-note">${it.parts.map(p=>esc(p.sku)+' '+fmt0(p.avail)).join(' / ')}</div>`:'';
const outNote=it=>it.out14?`<div class="la-warn">⚠ 近 14 天断货 ${it.out14} 天，已扣除</div>`:'';

function decideHtml(D){
  const R=decide(D);LA.R=R;const today=manilaToday();
  const oAge=ddiff(today,D.E),sAge=R.Sd?ddiff(today,R.Sd):null;
  const fresh=`<div class="la-fresh"><span class="${oAge>3?'old':'ok'}">订单到 Orders up to <b>${md(D.E)}</b> ${oAge>3?`⚠ ${oAge} 天没更新`:'✓'}</span>
    <span class="${!R.Sd||sAge>7||ddiff(D.E,R.Sd)>3?'old':'ok'}">库存 Stock <b>${R.Sd?md(R.Sd):'还没导入 not imported'}</b> ${!R.Sd?'⚠ 补货 / 断货 / 清货要等导入库存表':sAge>7?`⚠ ${sAge} 天没更新`:'✓'}</span></div>`;
  let h=`<div class="card">${linoImportBox(fresh)}
    <div class="la-dk"><div><div class="v">${R.noStock?'—':peso(R.stockVal)}</div><div class="l">压在仓库的货（库存 × ₱${D.S.cost_per_yard}）<br>Money in stock</div></div>
      <div><div class="v">${fmt1(R.y14)} 码</div><div class="l">近 14 天每天卖（所有店）<br>Yards / day, last 14 days</div></div>
      <div><div class="v">${peso(R.p14)}</div><div class="l">近 14 天每天毛利<br>Profit / day, last 14 days</div></div></div></div>`;
  const sec=(title,rule,body,empty)=>`<div class="card la-dsec"><h3>${title}</h3><div class="la-rule">${rule}</div>${body||`<div class="la-empty">${empty}</div>`}</div>`;
  const tbl=(head,rows)=>rows.length?`<table class="host-tbl la-dt"><thead><tr>${head.map(x=>`<th${x[1]?' class="num"':''}>${x[0]}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`:'';
  if(!R.noStock){
    // ① 补货
    h+=sec(`① 要补货 Reorder（${R.buy.length}）`,`够卖不到 ${R.low} 天就提醒，建议补到够卖 ${R.tgt} 天（已扣掉在途）· Lasts < ${R.low} days → order up to ${R.tgt} days`,
      tbl([['花色 SKU'],['日均 Yards/day',1],['库存 Stock',1],['还够卖 Lasts',1],['建议补 Order',1],['']],R.buy.map(it=>`<tr><td>${dImg(it.sk)}</td><td class="num">${fmt1(it.avg)} 码${outNote(it)}</td><td class="num">${yd(it.avail)}${partsNote(it)}${it.transit?`<div class="la-note">在途 ${yd(it.transit)}</div>`:''}</td><td class="num"><b>${dayTxt(it.cover)}</b></td><td class="num"><span class="la-go buy">补 ${yd(it.need)}</span></td><td><button class="la-sbtn pri" onclick="laMark('${esc(it.sk.sku)}','ordered')" title="订了货就点，${MUTE_DAYS} 天内不再提醒">✓ 已订 Ordered</button></td></tr>`)),
      '✅ 没有要补的 · Nothing to reorder');
    // ② 断货
    h+=sec(`② 断货了，补不补？Out of stock（${R.out.length}）`,`库存是 0，最近 45 天还有销量。补就点「已订」，以后都不进了就点「不再进」· Stock is 0 but sold recently`,
      tbl([['花色 SKU'],['断货前日均 Yards/day before',1],['最后出单 Last sale',1],['补的话 If reorder',1],['']],R.out.map(it=>`<tr><td>${dImg(it.sk)}</td><td class="num">${fmt1(it.avg30)} 码</td><td class="num">${md(it.lastSale)}</td><td class="num">补 ${yd(it.need)}<div class="la-note">够卖 ${R.tgt} 天</div></td><td><button class="la-sbtn pri" onclick="laMark('${esc(it.sk.sku)}','ordered')">✓ 已订 Ordered</button> <button class="la-sbtn" onclick="laMark('${esc(it.sk.sku)}','stop')">🚫 不再进 Stop</button></td></tr>`)),
      '✅ 没有断货的 · Nothing out of stock');
    // ③ 清货
    const big=R.clear.filter(x=>x.val>=1000),small=R.clear.filter(x=>x.val<1000);
    const crow=it=>{let act;
      if(it.cut&&it.cutDays<7)act=`<span class="la-note">${md(it.cut.date)} 已降价，${md(addD(it.cut.date,7))} 再看 · wait</span>`;
      else{const res=it.cut?`<div class="la-note">${md(it.cut.date)} 降价后：日均 ${fmt1(it.cutB)} → ${fmt1(it.cutA)} 码</div>`:'';
        act=(!it.prices.length?`<span class="la-go cut">先上架</span><div class="la-note">价格表里没有一家店上架 · Not listed in any store</div>`:it.next!=null?`<span class="la-go cut">降到 ₱${linoFmt(it.next)}</span><div class="la-note">降一档，7 天后看效果</div>`:`<span class="la-note">已经是最低档 Lowest tier</span>`)+res}
      return `<tr><td>${dImg(it.sk)}</td><td class="num">${fmt1(it.avg)} 码${it.soldDead===0?`<div class="la-warn">${R.dead} 天一码没卖</div>`:''}</td><td class="num">${yd(it.avail)}${partsNote(it)}</td><td class="num">${dayTxt(it.cover)}</td><td class="num"><b>${peso(it.val)}</b></td><td class="num">${priceTxt(it)}</td><td>${act}</td></tr>`};
    const chead=[['花色 SKU'],['日均 Yards/day',1],['库存 Stock',1],['还够卖 Lasts',1],['压了 Money',1],['现价 Price',1],['建议 Do']];
    h+=sec(`③ 要清货 Clear stock（${R.clear.length}）`,`够卖超过 ${R.clr} 天，或 ${R.dead} 天一码没卖。按压的钱从多到少排，在这里的不会提醒补货 · Lasts > ${R.clr} days or no sales in ${R.dead} days`,
      big.length||small.length?tbl(chead,big.map(crow))+(small.length?`<details class="la-qlist"><summary>压货不到 ₱1,000 的还有 ${small.length} 个 · ${small.length} more under ₱1,000</summary>${tbl(chead,small.map(crow))}</details>`:''):'',
      '✅ 没有压货 · No overstock');
  }
  // ④ 调价试验
  const vtx={wait:t=>`⏳ 进行中，${md(addD(t.date,7))} 出结果 · running`,small:()=>'量太小，看不出来 · too few sales to tell',
    good:t=>`<span class="la-go up">✅ 有效</span>，可以推广到其他店 · worked`,bad:t=>`<span class="la-go buy">❌ 没用</span>，建议改回 ₱${linoFmt(t.list[0].from)} · revert`,same:()=>'➖ 差不多 · no clear change',
    lgood:()=>`<span class="la-go up">✅ 引流有效</span>：整家店赚得更多 · store profit up`,lbad:t=>`<span class="la-go buy">❌ 引流没用</span>：整家店少赚了，建议改回 ₱${linoFmt(t.list[0].from)}`};
  const pc=x=>x==null?'—':(x>=0?'+':'')+(x*100).toFixed(0)+'%';
  const trows=R.tests.map(t=>`<tr><td>${dImg(lino.skus.find(s=>s.sku===t.sku)||{sku:t.sku})}</td><td>${md(t.date)} ${t.up?'涨价 up':'降价 down'}<div class="la-note">${t.stores.map(lbl).map(esc).join('、')}：₱${linoFmt(t.list[0].from)} → ₱${linoFmt(t.list[0].to)}</div></td>
    <td class="num">${pc(t.cChg)}<div class="la-note">${fmt1(t.cbq)} → ${fmt1(t.caq)} 码/天</div></td><td class="num">${t.nO?pc(t.oChg):'—'}<div class="la-note">${t.nO?t.nO+' 家店':'没有可比的店'}</div></td>
    <td class="num">${pc(t.sChg)}<div class="la-note">其他店 ${pc(t.xChg)} · 每天赚 ${peso(t.sbp)} → ${peso(t.sap)}</div></td>
    <td class="num">${peso(t.cbp)} → ${peso(t.cap)}</td><td>${t.lead?'<span class="la-note">🎯 引流 · </span>':''}${vtx[t.v](t)}</td></tr>`);
  const rrows=R.raise.map(it=>{const two=[...it.prices].sort((a,b)=>a.p-b.p).slice(0,2).map(x=>{const up=LADDER.find(v=>v>x.p+1);return up?`${esc(x.s.label)} ₱${linoFmt(x.p)} → <b>₱${linoFmt(up)}</b>`:null}).filter(Boolean);
    return two.length?`<tr><td>${dImg(it.sk)}</td><td class="num">${fmt1(it.avg)} 码</td><td class="num">${dayTxt(it.cover)}</td><td><span class="la-go up">试涨 Try up</span>：${two.join('、')}</td></tr>`:''}).filter(Boolean);
  h+=sec(`④ 调价试验 Price tests`,`价格表一改价就自动对比：改了价的店 vs 没改的店，各看前后 7 天。值不值看「改价店每天赚多少」，已经扣掉了整体变化；🎯 引流（Li-K 降到 ₱74.9 或更低）看「整店」每天赚多少 · Changed stores vs unchanged, 7 days before / after; traffic SKUs judged by whole-store profit`,
    (trows.length?tbl([['花色 SKU'],['改价 Change'],['改价店销量 Changed',1],['其他店销量 Others',1],['整店 Whole store',1],['改价店这个花色每天赚 Profit/day',1],['结果 Result']],trows):'<div class="la-empty">最近 20 天没有改价 · No price changes in 20 days</div>')
    +(rrows.length?`<div class="sec-title" style="margin-top:14px">可以试涨价 Worth trying a higher price</div><div class="la-rule">每天卖 3 码以上、库存够卖 ${R.tgt} 天以上、14 天内没调过价。先在最便宜的 1～2 家店涨一档，7 天后这里会出结果 · Raise 1–2 cheapest stores one tier first</div>${tbl([['花色 SKU'],['日均 Yards/day',1],['还够卖 Lasts',1],['建议 Do']],rrows)}`:'')+leadHtml(D),'');
  // 已订 / 不再进
  const ex=[];
  if(R.muted.length)ex.push(`✓ 已订货，${MUTE_DAYS} 天内不提醒 Ordered：`+R.muted.map(it=>`<b>${esc(it.sk.grp?'🔗 '+it.sk.grp:it.sk.sku)}</b>（${md(new Date(new Date(it.sk.ordered_at).getTime()+8*3600000).toISOString().slice(0,10))} 订）<button class="la-sbtn" onclick="laMark('${esc(it.sk.sku)}','unorder')">撤销 Undo</button>`).join('　'));
  if(R.stopped.length)ex.push(`<details><summary>🚫 不再进货的花色 Not restocking（${R.stopped.length}）</summary>`+R.stopped.map(it=>`<b>${esc(it.sk.grp?'🔗 '+it.sk.grp:it.sk.sku)}</b>（库存 ${yd(it.avail)}）<button class="la-sbtn" onclick="laMark('${esc(it.sk.sku)}','resume')">恢复 Resume</button>`).join('　')+'</details>');
  if(ex.length)h+=`<div class="card la-muted">${ex.join('<br>')}</div>`;
  return h;
}
window.laMark=async function(sku,act){
  const body={ordered:{ordered_at:new Date().toISOString()},unorder:{ordered_at:null},stop:{no_restock:true},resume:{no_restock:false}}[act];
  const g=sku.startsWith('G:')?sku.slice(2):null;
  const r=await sb.patch('tks_lino_skus',g?{grp:encodeURIComponent(g)}:{sku:encodeURIComponent(sku)},body).catch(()=>null);
  if(!Array.isArray(r)||!r.length){toast('❌ 失败 Failed');return}
  for(const k of lino.skus)if(g?k.grp===g:k.sku===sku)Object.assign(k,body);
  if(g)sku='🔗 '+g;
  toast({ordered:`✓ ${sku} 已订，${MUTE_DAYS} 天内不再提醒`,unorder:'已撤销 Undone',stop:`🚫 ${sku} 不再进货`,resume:'已恢复 Resumed'}[act]);
  render(document.getElementById('linoBody'));
};
window.laOpenDetail=function(sku){LA.open=true;const m=document.getElementById('laMore');if(m&&!m.open)m.open=true;laDetail(sku)};

window.laToggle=function(el){LA.open=el.open;if(el.open&&LA.view==='quad'&&!LA.qchart)drawQuad(LA.data,LA.data.win[LA.win])};
window.laState=()=>LA; // 测试 / 排查用
/* ============================================================
   🚢 装柜参考（只装 Li-K）
   主力 = 真正能打：近 4 周每天 ≥ 50 码（都在 ₱79 以上卖出来）、近 8 周每周都在卖、
          近 4 个月每个月都有份额且没有哪个月掉到 4 个月平均的一半以下、最近 2 个月没比前 3 个月掉超过 30%
   替补 = 稳定选手：同样的稳定条件，每天 ≥ 30 码
   装法：花色越少越好 → 主力按卖得多到少，一个一个装满它的缺口，装满一柜就停；主力装不满才用替补
   缺口 = 日均 × (路上天数 + 到下一柜天数 + 安全天数) − 库存 − 在途（马帮采购单的在途会自动算进去）
   ============================================================ */
const BOX={rolls:1290,yPerRoll:28,transit:30,next:30,safe:7,weekly:null};
window.laBoxOpen=async function(el){
  if(!el.open)return;const box=document.getElementById('laBoxBody');
  if(!BOX.weekly){box.innerHTML='<div class="la-empty">⏳ 读取 6 个月数据… Loading</div>';
    try{BOX.weekly=await getAll('tks_lino_weekly','select=week_start,sku,qty&week_start=gte.'+addD(LA.data.E,-200)+'&order=week_start.asc')}
    catch(e){box.innerHTML='<div class="la-empty">❌ 读不到按周数据，请先运行 sql/2026-12-30_lino_weekly.sql</div>';return}}
  box.innerHTML=boxHtml(LA.data);
};
window.laBoxSet=function(k,v){v=+v;if(!(v>0))return;BOX[k]=v;document.getElementById('laBoxBody').innerHTML=boxHtml(LA.data)};
function boxPlan(D){
  const E=D.E,cur=E.slice(0,7);
  // 月份额（本月和前 5 个月），按周汇总分到周一所在的月
  const mons=[];for(let i=5;i>=0;i--){const d=new Date(cur+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()-i);mons.push(d.toISOString().slice(0,7))}
  const mq={},mt={};for(const r of BOX.weekly){const m=String(r.week_start).slice(0,7);if(!mons.includes(m))continue;const q=+r.qty||0;(mq[r.sku]=mq[r.sku]||{})[m]=(mq[r.sku]&&mq[r.sku][m]||0)+q;mt[m]=(mt[m]||0)+q}
  // 最新库存
  const stock=Array.isArray(D.stock)?D.stock:[],Sd=stock.length?String(stock[stock.length-1].snap_date).slice(0,10):null,st={};
  for(const r of stock)if(String(r.snap_date).slice(0,10)===Sd)st[r.sku]={a:+r.avail||0,t:+r.transit||0};
  // 同色组：整组算，装在组里卖得最多的 Li-K 花色名下
  const gm={};for(const k of lino.skus){const g=String(k.grp||'').trim();if(g)(gm[g]=gm[g]||[]).push(k.sku)}
  const units=[],used=new Set();
  for(const g in gm){const m=gm[g];if(m.length<2)continue;const lk=m.filter(s=>s.startsWith('Li-K'));if(!lk.length){m.forEach(s=>used.add(s));continue}
    units.push({name:'🔗 '+g,members:m});m.forEach(s=>used.add(s))}
  for(const k of lino.skus)if(k.sku.startsWith('Li-K')&&!used.has(k.sku))units.push({name:null,members:[k.sku]});
  const sum=(f,u)=>u.members.reduce((a,s)=>a+f(s),0);
  const out=[];
  for(const u of units){
    const sd=s=>D.skuDay[s]||{};
    let q28=0,k28=0;for(let i=0;i<28;i++){q28+=sum(s=>sd(s)[addD(E,-i)]||0,u);k28+=sum(s=>s.startsWith('Li-K')?sd(s)[addD(E,-i)]||0:0,u)}const avg=q28/28,kShare=q28?k28/q28:1;
    if(avg<30)continue;
    let wk=0;for(let w=0;w<8;w++){let t=0;for(let i=0;i<7;i++)t+=sum(s=>sd(s)[addD(E,-(w*7+i))]||0,u);if(t>0)wk++}
    const share=mons.map(m=>mt[m]?sum(s=>(mq[s]&&mq[s][m])||0,u)/mt[m]:0);   // 6 个月份额
    const l4=share.slice(2),avg4=l4.reduce((a,b)=>a+b,0)/4,last2=(share[4]+share[5])/2,prev3=(share[1]+share[2]+share[3])/3;
    let why=null;
    if(wk<8)why='近 8 周有几周没卖';
    else if(l4.some(x=>x<=0))why='卖了不到 4 个月（太新）';
    else if(l4.some(x=>x<avg4*0.5))why='有个月份额掉得很厉害';
    else if(prev3&&last2<prev3*0.7)why='最近 2 个月在往下掉';
    const role=why?null:avg>=50?'main':'bench';
    const main=u.members.filter(s=>s.startsWith('Li-K')).sort((a,b)=>{let x=0,y=0;for(let i=0;i<28;i++){x+=sd(a)[addD(E,-i)]||0;y+=sd(b)[addD(E,-i)]||0}return y-x})[0];
    const have=sum(s=>(st[s]?st[s].a+st[s].t:0),u),tr=sum(s=>(st[s]?st[s].t:0),u);
    const gap=Math.max(0,avg*(BOX.transit+BOX.next+BOX.safe)-have);
    out.push({u,main,avg,kShare,share,why,role,have,tr,gap,gapR:Math.ceil(gap/BOX.yPerRoll)});
  }
  out.sort((a,b)=>b.avg-a.avg);
  // 装柜：主力从卖得多的开始装满缺口，满一柜就停；不够再用替补
  let left=BOX.rolls;const pick=[];
  for(const role of ['main','bench'])for(const x of out.filter(x=>x.role===role)){if(left<=0)break;if(!x.gapR)continue;x.load=Math.min(x.gapR,left);left-=x.load;pick.push(x)}
  return {mons,out,pick,left,Sd};
}
function boxHtml(D){
  const P=boxPlan(D),Y=BOX.yPerRoll,loadY=(BOX.rolls-P.left)*Y,daily=P.pick.reduce((a,x)=>a+x.avg,0);
  const inp=(k,lbl,w)=>`<label style="font-size:.8rem;color:var(--text2)">${lbl} <input type="number" value="${BOX[k]}" onchange="laBoxSet('${k}',this.value)" style="width:${w||60}px;padding:4px 6px;border:1.5px solid var(--border);border-radius:6px;font-family:inherit"></label>`;
  const sh=x=>`<span style="font-size:.75rem;color:var(--text2)">${x.share.map(v=>(v*100).toFixed(1)).join(' → ')}%</span>`;
  const img=s=>{const k=lino.skus.find(y=>y.sku===s)||{};const i=k.image_thumb||k.image_src;return i?`<img src="${esc(i)}" style="width:34px;height:34px;border-radius:6px;object-fit:cover;cursor:zoom-in" onclick="linoZoom('${esc(s)}')">`:''};
  const name=x=>`<div class="sku" style="display:flex;gap:8px;align-items:center">${img(x.main)}<div><b>${esc(x.main)}</b>${x.u.name?`<div class="la-note">${esc(x.u.name)}：${x.u.members.map(esc).join(' + ')}</div>${x.kShare<0.5?`<div class="la-warn">⚠ 组里 Li-K 自己只卖了 ${fmt0(x.kShare*100)}%，大部分是另一家的花色卖出来的，确认能替换再装</div>`:''}`:''}</div></div>`;
  const left=P.left>0,need=P.out.filter(x=>x.role).reduce((a,x)=>a+x.gapR,0);
  let h=`<div style="display:flex;gap:12px;flex-wrap:wrap;margin:6px 0 10px">${inp('rolls','一柜几卷 Rolls',70)}${inp('yPerRoll','每卷几码 Yd/roll')}${inp('transit','路上几天 Transit')}${inp('next','到下一柜几天 Until next')}${inp('safe','安全天数 Safety')}</div>
    <div style="background:#f0f9ff;border-radius:10px;padding:10px 14px;margin-bottom:10px;font-size:.92rem">
      这柜装 <b>${P.pick.length} 个花色</b>，${fmt0(BOX.rolls-P.left)} 卷 = ${fmt0(loadY)} 码；这些花色每天一共卖 ${fmt0(daily)} 码 → 到货后大约够卖 <b>${daily?fmt0(loadY/daily):'—'} 天</b>
      ${left?`<div class="la-warn" style="font-size:.85rem">⚠ 主力和替补的缺口加起来只有 ${fmt0(BOX.rolls-P.left)} 卷，装不满（还空 ${fmt0(P.left)} 卷）→ 建议晚一点再装，或者把「到下一柜几天」调长</div>`:''}
      ${!P.Sd?'<div class="la-warn">⚠ 还没导入库存表，缺口没扣库存</div>':''}
      <div class="la-note">缺口 = 日均 × (${BOX.transit}+${BOX.next}+${BOX.safe} 天) − 库存 − 在途（库存 ${P.Sd?md(P.Sd):'—'}）· 6 个月份额：${P.mons.map(m=>m.slice(5)+'月').join(' → ')}</div></div>`;
  const rows=P.pick.map(x=>`<tr><td>${x.role==='main'?'<b style="color:#047857">主力</b>':'<span style="color:#b45309">替补</span>'}</td><td>${name(x)}</td><td class="num">${fmt0(x.avg)} 码</td><td>${sh(x)}</td><td class="num">${fmt0(x.have)} 码${x.tr?`<div class="la-note">含在途 ${fmt0(x.tr)}</div>`:''}</td><td class="num">${fmt0(x.gapR)} 卷</td><td class="num"><b>${fmt0(x.load)} 卷</b><div class="la-note">${fmt0(x.load*Y)} 码</div></td></tr>`);
  h+=`<style>#laBoxBody td.num,#laBoxBody td:first-child,#laBoxBody th{white-space:nowrap}</style><table class="host-tbl la-dt"><thead><tr><th></th><th>花色 SKU</th><th class="num">近 4 周日均</th><th>6 个月份额</th><th class="num">库存+在途</th><th class="num">缺口</th><th class="num">建议装 Load</th></tr></thead><tbody>${rows.join('')||'<tr><td colspan="7" class="la-empty">没有可以装的</td></tr>'}</tbody></table>
    <button class="la-sbtn" style="margin-top:8px" onclick="laBoxCopy()">📋 复制装柜清单 Copy list</button>`;
  const rest=P.out.filter(x=>!P.pick.includes(x));
  if(rest.length)h+=`<details style="margin-top:12px"><summary style="cursor:pointer;font-weight:700">这柜没装的 Not loaded（${rest.length}）</summary><table class="host-tbl la-dt"><tbody>${rest.map(x=>`<tr><td>${x.role==='main'?'主力':x.role==='bench'?'替补':'<span class="la-note">不装</span>'}</td><td>${name(x)}</td><td class="num">${fmt0(x.avg)} 码</td><td>${sh(x)}</td><td class="la-note">${x.why?esc(x.why):x.gapR?'这柜装满了，下一柜':'库存够了，不缺'}</td></tr>`).join('')}</tbody></table></details>`;
  BOX.last=P;return h;
}
window.laBoxCopy=function(){const P=BOX.last;if(!P)return;
  const t=P.pick.map(x=>`${x.main}\t${x.load} 卷\t${x.load*BOX.yPerRoll} 码`).join('\n')+`\n合计\t${BOX.rolls-P.left} 卷`;
  navigator.clipboard.writeText(t).then(()=>toast('已复制 Copied'),()=>toast('复制失败'))};
function boxCard(){return `<details class="card la-more" id="laBox" ontoggle="laBoxOpen(this)"><summary>🚢 装柜参考 Container plan（只装 Li-K · 花色越少越好：主力装满，不够才用替补）</summary><div id="laBoxBody" style="margin-top:10px"></div></details>`}
})();
