/* ============================================================
   主播周表现 Host Weekly Performance
   独立文件：打开这个页面时才加载（不影响其他页面速度）
   数据：tks_host_rooms（直播间）+ tks_host_weeks（每周汇总）
   排名规则：直播时长满 40 小时的在前，按 GMV/小时 从高到低；
            不满 40 小时的排在后面，同样按 GMV/小时 从高到低。
            小时数按显示的一位小数判断（显示 40.0 即算满）。
   ============================================================ */
(function(){
const HOST_MIN_HOURS=40;
let hostTab='overview',hostWeek='',hostDetailRoom='',hostTeamP='w1',hostSessCache={},hostRooms=[],hostWeeks=[],hostEditRoom=null,hostCharts=[];
const hostCanEdit=()=>U.role==='admin'||U.role==='S'||U.role==='secretary';
const fmtP=n=>(Number(n)||0).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g,',');
const hrs1=sec=>Math.round((Number(sec)||0)/360)/10; // 一位小数的小时数

function calc(w){
  const net=Math.max(0,(+w.gmv||0)-(+w.cancel||0));
  const hrs=hrs1(w.dur_sec);
  const gmvH=hrs>0?net/((+w.dur_sec||0)/3600):0;
  const cvr=w.views>0?(w.orders/w.views*100):0;
  const aov=w.orders>0?net/w.orders:0;
  const cancelRate=w.gmv>0?((+w.cancel||0)/w.gmv*100):0;
  return {net,hrs,gmvH,cvr,aov,cancelRate,full:hrs>=HOST_MIN_HOURS};
}
/* ---------- 漏斗：GMV/小时 = 每小时曝光 × 进房率 × 点商品率 × 下单率 × 客单价 ---------- */
// 输入：一周汇总（或几周相加、或一场直播）；没有数据的指标返回 null（显示 —）
function fm(w){
  const h=(+w.dur_sec||0)/3600,v=+w.views||0,im=+w.impressions||0,pc=+w.prod_clks||0,o=+w.orders||0;
  const vs=w.view_sec!=null?+w.view_sec:(+w.avg_view_sec||0)*v;
  return {gmvH:h?(+w.gmv||0)/h:null,impH:im&&h?im/h:null,tap:im?v/im*100:null,stay:v&&vs?vs/v:null,ctr:v&&pc?pc/v*100:null,ctor:pc?o/pc*100:null,aov:o?(+w.gmv||0)/o:null,fol:v?(+w.followers||0)/v*100:null};
}
const FM=[
  {k:'impH',zh:'每小时曝光',en:'Impressions/h',f:v=>Math.round(v).toLocaleString(),who:'流量（平台/时段/广告）',tip:'上午有广告预算，流量多是正常的'},
  {k:'tap',zh:'进房率',en:'Tap-through',f:v=>v.toFixed(1)+'%',who:'主播',tip:'开场、画面、状态，前 3 秒把人留住'},
  {k:'stay',zh:'平均停留',en:'Avg view',f:v=>v.toFixed(0)+' 秒',who:'主播',tip:'讲解节奏、互动提问，让人多看一会'},
  {k:'ctr',zh:'点商品率',en:'Product click',f:v=>v.toFixed(1)+'%',who:'主播',tip:'多挂品、多引导"点黄色购物车"'},
  {k:'ctor',zh:'下单率',en:'Click→order',f:v=>v.toFixed(2)+'%',who:'主播 + 价格',tip:'催单、讲优惠、帮客户算料下决定'},
  {k:'aov',zh:'客单价',en:'AOV',f:v=>'₱'+fmtP(v),who:'主播',tip:'用算料工具帮客户算够量，推大单'},
  {k:'fol',zh:'关注率',en:'Follow rate',f:v=>v.toFixed(2)+'%',who:'主播',tip:'多引导关注、回答评论'}];
const median=a=>{a=a.filter(x=>x!=null).sort((x,y)=>x-y);if(!a.length)return null;const m=Math.floor(a.length/2);return a.length%2?a[m]:(a[m-1]+a[m])/2};
const relCls=(v,m)=>v==null||m==null||!m?'':v>=m*1.15?'host-good':v<=m*0.85?'host-bad':'';
const SUMF=['gmv','cancel','dur_sec','orders','followers','views','items','custs','prod_imps','prod_clks','likes','comments','shares','sessions','impressions','view_sec'];
function sumWeeks(list){const a={};SUMF.forEach(f=>a[f]=0);list.forEach(w=>SUMF.forEach(f=>a[f]+=+w[f]||0));return a}

function rankRows(rows){
  return rows.sort((a,b)=>(a.c.full===b.c.full?0:a.c.full?-1:1)||(b.c.gmvH-a.c.gmvH));
}
async function load(){
  const [r,w]=await Promise.all([
    sb.get('tks_host_rooms','order=created_at.asc').catch(()=>null),
    sb.get('tks_host_weeks','order=week_key.desc').catch(()=>null)
  ]);
  if(!Array.isArray(r)||!Array.isArray(w))return false;
  hostRooms=r;hostWeeks=w;return true;
}
const roomName=r=>r?(r.host_name||r.account||'-'):'-';

window.rHost=async function(el){
  if(!(await load())){el.innerHTML='<div class="main-header"><h1>🎥 主播周表现 Host Weekly</h1></div><div class="card" style="color:var(--bad)">⚠️ 数据表还没建好，请管理员先在 Supabase 运行建表 SQL。<br>Tables not found — admin needs to run the setup SQL.</div>';return}
  const tabs=[['overview','🏆 总览排名 Ranking'],['detail','👤 主播详情 Host detail']];
  if(U.role==='admin')tabs.push(['team','📊 全员对比 Team <span class="badge" style="margin-left:4px">仅你可见 Only you</span>']);
  if(hostCanEdit())tabs.push(['import','📥 导入数据 Import'],['rooms','🎙️ 直播间 Rooms']);
  if(!tabs.some(t=>t[0]===hostTab))hostTab='overview';
  el.innerHTML=`<div class="main-header"><h1>🎥 主播周表现 Host Weekly Performance</h1><p>每周导入 TikTok 直播数据，自动排名 · Import TikTok LIVE data weekly, ranked automatically</p></div>
    <div style="display:flex;gap:8px;margin-bottom:14px;flex-wrap:wrap">${tabs.map(([v,l])=>`<button class="btn ${hostTab===v?'btn-pri':'btn-ghost'} btn-sm" style="width:auto" onclick="hostGo('${v}')">${l}</button>`).join('')}</div>
    <div id="hostBody"></div>`;
  ({overview:renderOverview,detail:renderDetail,team:renderTeam,import:renderImport,rooms:renderRooms})[hostTab]();
};
window.hostGo=function(t){hostTab=t;rHost(document.getElementById('mainBody'))};
// 页面上的按钮/下拉框要改这个文件里的变量，必须通过这个函数（直接写 hostDetailRoom=... 改的是全局变量，不生效）
window.hostSet=function(k,v,tab){if(k==='week')hostWeek=v;else if(k==='detail')hostDetailRoom=v;else if(k==='edit')hostEditRoom=v;else if(k==='team')hostTeamP=v;hostGo(tab)};

/* ---------- 总览排名 ---------- */
function weekList(){return [...new Set(hostWeeks.map(w=>w.week_key))].sort().reverse()}
function renderOverview(){
  const box=document.getElementById('hostBody');const weeks=weekList();
  if(!weeks.length){box.innerHTML='<div class="card" style="text-align:center;color:var(--text3)">暂无数据，请先导入 · No data yet, please import first</div>';return}
  if(!weeks.includes(hostWeek))hostWeek=weeks[0];
  const rows=rankRows(hostWeeks.filter(w=>w.week_key===hostWeek).map(w=>({w,room:hostRooms.find(r=>r.id===w.room_id),c:calc(w)})).filter(x=>x.room));
  let h=`<div class="card" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
    <label style="font-size:.85rem;font-weight:600">周 Week</label>
    <select onchange="hostSet('week',this.value,'overview')" style="padding:8px 10px;border:1.5px solid var(--border);border-radius:8px;font-family:inherit">${weeks.map(w=>`<option value="${w}"${w===hostWeek?' selected':''}>${w}${w===weeks[0]?'（最新 latest）':''}</option>`).join('')}</select>
    <button class="btn btn-pri btn-sm" style="width:auto;margin-left:auto" onclick="hostPrint()">🖨️ 打印 Print</button></div>
  <div id="hostPrint" class="card host-print">
    <div class="host-print-title">🎥 主播周表现 Host Weekly Performance <span>${esc(hostWeek)}</span></div>
    <div class="host-rule">排名：直播满 ${HOST_MIN_HOURS} 小时的按 GMV/小时排名；不满 ${HOST_MIN_HOURS} 小时的排在后面 · Ranking: hosts with ≥${HOST_MIN_HOURS}h ranked by GMV/hour first; under ${HOST_MIN_HOURS}h listed after</div>
    <table class="host-tbl"><thead><tr><th>#</th><th>主播<br><small>HOST</small></th><th>房间号<br><small>ROOM#</small></th><th>店铺账号<br><small>ACCOUNT</small></th>
      <th class="num">净GMV<br><small>NET GMV</small></th><th class="num">时长(H)<br><small>HOURS</small></th><th class="num">GMV/H</th><th class="num">新粉<br><small>FOLLOWERS</small></th>
      <th class="num">转化率<br><small>CVR</small></th><th class="num">客单价<br><small>AOV</small></th><th class="num">退单₱<br><small>CANCEL</small></th><th class="num">退单率<br><small>RATE</small></th></tr></thead><tbody>`;
  let sepDone=false;
  rows.forEach((x,i)=>{
    if(!x.c.full&&!sepDone){sepDone=true;h+=`<tr class="host-sep"><td colspan="12">⏱️ 以下直播不满 ${HOST_MIN_HOURS} 小时 · Below: under ${HOST_MIN_HOURS} hours</td></tr>`}
    h+=`<tr${x.c.full?'':' class="host-under"'}><td>${i+1}</td>
      <td><a class="host-link" onclick="hostSet('detail','${x.room.id}','detail')">${esc(roomName(x.room))}</a></td>
      <td>${esc(x.room.room_num||'')}</td><td>${esc(x.room.account||'')}</td>
      <td class="num">₱${fmtP(x.c.net)}</td><td class="num${x.c.full?'':' host-bad'}">${x.c.hrs.toFixed(1)}</td>
      <td class="num"><b>₱${fmtP(x.c.gmvH)}</b></td><td class="num">${x.w.followers}</td>
      <td class="num">${x.c.cvr.toFixed(2)}%</td><td class="num">₱${fmtP(x.c.aov)}</td>
      <td class="num">₱${fmtP(x.w.cancel)}</td><td class="num${x.c.cancelRate>10?' host-bad':''}">${x.c.cancelRate.toFixed(1)}%</td></tr>`;
  });
  h+='</tbody></table></div>';
  const missing=hostRooms.filter(r=>r.is_active&&!rows.some(x=>x.room.id===r.id));
  if(missing.length&&hostCanEdit())h+=`<div class="card" style="font-size:.85rem;color:#b45309">⚠️ 这周还没导入 Not imported this week: ${missing.map(r=>esc(roomName(r))).join('、')}</div>`;
  box.innerHTML=h;
}
window.hostPrint=function(){
  document.body.classList.add('printing-host');
  setTimeout(()=>{window.print();setTimeout(()=>document.body.classList.remove('printing-host'),300)},50);
};

/* ---------- 主播详情 ---------- */
function destroyCharts(){hostCharts.forEach(c=>{try{c.destroy()}catch(e){}});hostCharts=[]}
function renderDetail(){
  destroyCharts();
  const box=document.getElementById('hostBody');
  const opts=hostRooms.filter(r=>r.is_active||hostWeeks.some(w=>w.room_id===r.id));
  if(!opts.length){box.innerHTML='<div class="card" style="text-align:center;color:var(--text3)">还没有直播间 · No rooms yet</div>';return}
  if(!opts.some(r=>r.id===hostDetailRoom))hostDetailRoom=opts[0].id;
  const room=hostRooms.find(r=>r.id===hostDetailRoom);
  const hist=hostWeeks.filter(w=>w.room_id===hostDetailRoom).sort((a,b)=>a.week_key<b.week_key?-1:1);
  let h=`<div class="card"><select onchange="hostSet('detail',this.value,'detail')" style="padding:8px 10px;border:1.5px solid var(--border);border-radius:8px;font-family:inherit;min-width:260px">${opts.map(r=>`<option value="${r.id}"${r.id===hostDetailRoom?' selected':''}>${esc(roomName(r))} ${r.room_num?'('+esc(r.room_num)+')':''}</option>`).join('')}</select></div>`;
  if(!hist.length){box.innerHTML=h+'<div class="card" style="text-align:center;color:var(--text3)">暂无数据 · No data yet</div>';return}
  const cur=hist[hist.length-1],prev=hist.length>1?hist[hist.length-2]:null,c=calc(cur);
  const kpi=(v,l,bad)=>`<div class="host-kpi"><div class="v${bad?' host-bad':''}">${v}</div><div class="l">${l}</div></div>`;
  h+=`<div class="card"><h3>${esc(roomName(room))} <small style="color:var(--text3);font-weight:400">${esc(room.account||'')} ${esc(room.room_num||'')}</small></h3>
    <div class="hm-sub" style="margin-bottom:10px">${esc(cur.week_key)} · ${cur.sessions} 场直播 sessions</div>
    <div class="host-kpis">${kpi('₱'+fmtP(c.net),'净GMV Net GMV')}${kpi('₱'+fmtP(c.gmvH),'GMV/小时 GMV/Hour')}${kpi(cur.followers,'新粉 Followers')}${kpi(c.hrs.toFixed(1)+'h','时长 Hours',!c.full)}
      ${kpi(c.cvr.toFixed(2)+'%','转化率 CVR')}${kpi('₱'+fmtP(c.aov),'客单价 AOV')}${kpi('₱'+fmtP(cur.cancel),'退单 Cancel')}${kpi(c.cancelRate.toFixed(1)+'%','退单率 Cancel rate',c.cancelRate>10)}</div></div>`;
  if(hist.length>1)h+=`<div class="card"><h3>净GMV 与 GMV/小时趋势 · Net GMV & GMV/Hour</h3><div class="host-chart"><canvas id="hostC1"></canvas></div></div>
    <div class="card"><h3>新粉趋势 · Followers</h3><div class="host-chart"><canvas id="hostC2"></canvas></div></div>`;
  h+=`<div class="card"><h3>🔻 漏斗：钱是怎么来的 · Sales Funnel <small style="color:var(--text3);font-weight:400">${esc(cur.week_key)}</small></h3>${funnelHtml(cur,prev)}</div>
    <div class="card" id="hostSessBox"><h3>🎬 每场直播 · Each Session</h3><div class="hm-sub">加载中 Loading...</div></div>`;
  h+=`<div class="card"><h3>📝 分析评价 · Insights</h3><div style="line-height:1.9;font-size:.88rem">${insight(cur,prev)}</div></div>
    <div class="card"><h3>历史数据 · History</h3><table class="host-tbl"><thead><tr><th>周 Week</th><th class="num">净GMV</th><th class="num">GMV/H</th><th class="num">新粉</th><th class="num">时长(H)</th><th class="num">退单₱</th>${hostCanEdit()?'<th></th>':''}</tr></thead><tbody>
    ${hist.slice().reverse().map(w=>{const x=calc(w);return `<tr><td>${esc(w.week_key)}</td><td class="num">₱${fmtP(x.net)}</td><td class="num">₱${fmtP(x.gmvH)}</td><td class="num">${w.followers}</td><td class="num${x.full?'':' host-bad'}">${x.hrs.toFixed(1)}</td><td class="num">₱${fmtP(w.cancel)}</td>${hostCanEdit()?`<td><button class="btn btn-ghost btn-sm" style="width:auto" onclick="hostDelWeek('${w.id}')">🗑️</button></td>`:''}</tr>`}).join('')}
    </tbody></table></div>`;
  box.innerHTML=h;
  if(hist.length>1)drawCharts(hist);
  loadSessions(room.id,cur.week_key);
}
// 漏斗：每个环节和团队中位数（同一周）、和自己上周比
function funnelHtml(cur,prev){
  const me=fm(cur);
  if(me.impH==null&&me.stay==null)return '<div class="hm-sub">这一周的导入文件没有曝光/停留数据，从新导入的周开始才有漏斗 · No funnel data for this week (available for weeks imported from now on)</div>';
  const team=hostWeeks.filter(w=>w.week_key===cur.week_key).map(fm);
  const pv=prev?fm(prev):null;
  let h=`<div class="hm-sub" style="margin-bottom:8px">GMV/小时 = 每小时曝光 × 进房率 × 点商品率 × 下单率 × 客单价。绿色 = 比团队中位数好 15% 以上，红色 = 差 15% 以上。<br>GMV/hour = impressions/h × tap-through × product click × click→order × AOV. Green/red = 15% better/worse than the team median.</div>
    <table class="host-tbl"><thead><tr><th>环节 Step</th><th class="num">本周 This week</th><th class="num">团队中位数 Team median</th><th class="num">上周 Last week</th><th>主要看谁 Who drives it</th><th>怎么提高 How to improve</th></tr></thead><tbody>`;
  for(const m of FM){const v=me[m.k],md=median(team.map(t=>t[m.k])),p=pv?pv[m.k]:null;
    h+=`<tr><td><b>${m.zh}</b><br><small class="hm-sub">${m.en}</small></td><td class="num ${relCls(v,md)}">${v!=null?m.f(v):'—'}</td><td class="num">${md!=null?m.f(md):'—'}</td>
      <td class="num">${p!=null?m.f(p)+(v!=null&&p?` <small class="${v>=p?'host-good':'host-bad'}">${v>=p?'▲':'▼'}${Math.abs((v-p)/p*100).toFixed(0)}%</small>`:''):'—'}</td><td style="font-size:.8rem">${m.who}</td><td style="font-size:.8rem;color:var(--text2)">${m.tip}</td></tr>`}
  return h+'</tbody></table>';
}
async function loadSessions(roomId,wk){
  const key=roomId+'|'+wk;
  if(!hostSessCache[key]){const r=await sb.get('tks_host_sessions','room_id=eq.'+roomId+'&week_key=eq.'+encodeURIComponent(wk)+'&order=start_time.asc').catch(()=>null);hostSessCache[key]=Array.isArray(r)?r:[]}
  const box=document.getElementById('hostSessBox');if(!box||hostDetailRoom!==roomId)return;
  const ss=hostSessCache[key];
  if(!ss.length){box.innerHTML='<h3>🎬 每场直播 · Each Session</h3><div class="hm-sub">这一周没有场次明细，从新导入的周开始才有 · No session details for this week (available for weeks imported from now on)</div>';return}
  const ms=ss.map(x=>({x,m:fm(x)}));
  const mImp=median(ms.map(o=>o.m.impH)),mG=median(ms.map(o=>o.m.gmvH));
  const best=ms.reduce((a,b)=>(b.m.gmvH||0)>(a.m.gmvH||0)?b:a);
  const col=(o,k)=>relCls(o.m[k],median(ms.map(z=>z.m[k])));
  let h=`<h3>🎬 每场直播 · Each Session</h3><div class="hm-sub" style="margin-bottom:8px">颜色和这一周自己的中位数比较 · Colors compare with this week's own median. 🕳️ = 流量多但没接住 high traffic, low sales · ⭐ = 这周最好的一场 best session<br>上午有广告预算，流量多是正常的；看主播能力主要看比率 · Mornings have ad budget, so judge the host by the rates</div>
    <div style="overflow-x:auto"><table class="host-tbl"><thead><tr><th>日期 Date</th><th>时间 Time</th><th class="num">时长</th><th class="num">GMV/H</th><th class="num">曝光/H</th><th class="num">进房率</th><th class="num">停留</th><th class="num">点商品率</th><th class="num">下单率</th><th class="num">客单价</th><th class="num">订单</th><th class="num">新粉</th><th></th></tr></thead><tbody>`;
  for(const o of ms){const x=o.x,m=o.m;const hole=m.impH!=null&&mImp&&m.impH>=mImp*1.2&&m.gmvH<mG;
    h+=`<tr><td>${esc(x.start_time.slice(5,10))}</td><td>${esc(x.start_time.slice(11,16))}–${esc(x.end_time.slice(11,16))}</td><td class="num">${(x.dur_sec/3600).toFixed(1)}h</td>
      <td class="num ${col(o,'gmvH')}"><b>₱${fmtP(m.gmvH||0)}</b></td><td class="num">${m.impH!=null?Math.round(m.impH).toLocaleString():'—'}</td>
      ${['tap','stay','ctr','ctor','aov'].map(k=>{const d=FM.find(f=>f.k===k);return `<td class="num ${col(o,k)}">${m[k]!=null?d.f(m[k]):'—'}</td>`}).join('')}
      <td class="num">${x.orders}</td><td class="num">${x.followers}</td><td>${o===best?'⭐':''}${hole?' 🕳️':''}</td></tr>`}
  box.innerHTML=h+'</tbody></table></div>';
}
async function drawCharts(hist){
  try{await loadScriptOnce('https://cdnjs.cloudflare.com/ajax/libs/Chart.js/3.9.1/chart.min.js')}catch(e){return}
  const labels=hist.map(w=>{const p=w.week_key.split('~');return p.length===2?p[0].slice(5):w.week_key});
  const mk=(id,sets)=>{const cv=document.getElementById(id);if(!cv)return;
    hostCharts.push(new Chart(cv.getContext('2d'),{type:'line',data:{labels,datasets:sets.map(s=>({label:s.l,data:hist.map(s.f),borderColor:s.c,backgroundColor:'transparent',tension:.3,pointRadius:4}))},
      options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{labels:{usePointStyle:true,boxWidth:8}}},scales:{x:{grid:{display:false}},y:{beginAtZero:false}}}}))};
  mk('hostC1',[{l:'净GMV Net GMV (₱)',c:'#0071e3',f:w=>calc(w).net},{l:'GMV/小时 GMV/Hour (₱)',c:'#34c759',f:w=>calc(w).gmvH}]);
  mk('hostC2',[{l:'新粉 Followers',c:'#ff9500',f:w=>w.followers}]);
}
function insight(cur,prev){
  const c=calc(cur);const L=[];
  L.push(`本周净GMV ₱${fmtP(c.net)}，GMV/小时 ₱${fmtP(c.gmvH)}，共 ${cur.sessions} 场、${c.hrs.toFixed(1)} 小时。<br><span class="hm-sub">Net GMV ₱${fmtP(c.net)}, GMV/hour ₱${fmtP(c.gmvH)}, ${cur.sessions} sessions, ${c.hrs.toFixed(1)}h.</span>`);
  if(!c.full)L.push(`⏱️ 直播时长不满 ${HOST_MIN_HOURS} 小时。<span class="hm-sub">Under ${HOST_MIN_HOURS} hours this week.</span>`);
  if(!prev){L.push('暂无上周数据，下周导入后可以看到对比。<span class="hm-sub">No previous week yet.</span>');return L.join('<br>')}
  const p=calc(prev);
  const chg=(a,b)=>b?((a-b)/b*100):0;
  const g=chg(c.gmvH,p.gmvH),f=chg(cur.followers,prev.followers);
  if(g>15)L.push(`📈 GMV/小时较上周提升 ${g.toFixed(1)}%。<span class="hm-sub">GMV/hour up ${g.toFixed(1)}%.</span>`);
  else if(g<-15)L.push(`📉 GMV/小时较上周下降 ${Math.abs(g).toFixed(1)}%，需关注直播内容与时段。<span class="hm-sub">GMV/hour down ${Math.abs(g).toFixed(1)}%, review content & schedule.</span>`);
  else L.push(`➡️ GMV/小时与上周基本持平（${g>=0?'+':''}${g.toFixed(1)}%）。<span class="hm-sub">GMV/hour stable.</span>`);
  if(f>20)L.push(`👥 新粉增长 ${f.toFixed(1)}%。<span class="hm-sub">Followers up ${f.toFixed(1)}%.</span>`);
  else if(f<-20)L.push(`🔻 新粉减少 ${Math.abs(f).toFixed(1)}%，建议加强关注引导与互动。<span class="hm-sub">Followers down ${Math.abs(f).toFixed(1)}%, improve CTA.</span>`);
  else L.push(`👤 新粉变化不大（${f>=0?'+':''}${f.toFixed(1)}%）。<span class="hm-sub">Followers stable.</span>`);
  L.push(`🛒 转化率 ${c.cvr.toFixed(2)}%。<span class="hm-sub">CVR ${c.cvr.toFixed(2)}%.</span>`);
  if(c.cancelRate>10)L.push(`⚠️ 退单率 ${c.cancelRate.toFixed(1)}% 偏高，请检查产品描述或物流。<span class="hm-sub">Cancel rate high, check product description/logistics.</span>`);
  else if(c.cancelRate>5)L.push(`📋 退单率 ${c.cancelRate.toFixed(1)}%，持续关注。<span class="hm-sub">Cancel rate OK, keep watching.</span>`);
  else L.push(`✅ 退单率 ${c.cancelRate.toFixed(1)}%，正常。<span class="hm-sub">Cancel rate healthy.</span>`);
  return L.join('<br>');
}
window.hostDelWeek=async function(id){
  if(!confirm('删除这一周的数据？\nDelete this week\'s data?'))return;
  const r=await sb.del('tks_host_weeks',{id}).catch(()=>null);
  if(!r||!r.ok){toast('❌ 删除失败 Delete failed');return}
  toast('🗑️ 已删除 Deleted');rHost(document.getElementById('mainBody'));
};

/* ---------- 全员对比（只有 admin） ---------- */
function renderTeam(){
  const box=document.getElementById('hostBody');
  if(U.role!=='admin'){box.innerHTML='<div class="card">🚫 无权限 No access</div>';return}
  const weeks=weekList();
  if(!weeks.length){box.innerHTML='<div class="card" style="text-align:center;color:var(--text3)">暂无数据 No data yet</div>';return}
  const n=hostTeamP==='w4'?4:1,sel=weeks.slice(0,n),prv=weeks.slice(n,2*n);
  const inSel=hostWeeks.filter(w=>sel.includes(w.week_key)),inPrv=hostWeeks.filter(w=>prv.includes(w.week_key));
  const T=sumWeeks(inSel),P=sumWeeks(inPrv);
  const net=x=>Math.max(0,x.gmv-x.cancel),gh=x=>x.dur_sec?net(x)/(x.dur_sec/3600):0;
  const chg=(a,b)=>inPrv.length&&b?`<div class="hm-sub ${a>=b?'host-good':'host-bad'}">${a>=b?'▲':'▼'} ${Math.abs((a-b)/b*100).toFixed(0)}% 对比前${n===1?'一周':' 4 周'} vs previous</div>`:'';
  const kpi=(v,l,a,b)=>`<div class="host-kpi"><div class="v">${v}</div><div class="l">${l}</div>${chg(a,b)}</div>`;
  let h=`<div class="card" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
    <div class="lino-seg"><button class="${n===1?'on':''}" onclick="hostSet('team','w1','team')">最近一周 Last week</button><button class="${n===4?'on':''}" onclick="hostSet('team','w4','team')">最近 4 周合计 Last 4 weeks</button></div>
    <span class="hm-sub">${sel[sel.length-1].split('~')[0]} ~ ${(sel[0].split('~')[1]||sel[0])}</span></div>
  <div class="card"><h3>📦 团队汇总 Team Totals</h3><div class="host-kpis">
    ${kpi('₱'+fmtP(net(T)),'总净GMV Total net GMV',net(T),net(P))}${kpi((T.dur_sec/3600).toFixed(1)+'h','总直播时长 Total hours',T.dur_sec,P.dur_sec)}
    ${kpi(T.followers.toLocaleString(),'总新粉 Total new followers',T.followers,P.followers)}${kpi('₱'+fmtP(gh(T)),'平均 GMV/小时 Avg GMV/hour',gh(T),gh(P))}
    ${kpi(T.sessions,'总场次 Sessions',T.sessions,P.sessions)}${kpi(T.orders.toLocaleString(),'总订单 Orders',T.orders,P.orders)}
    ${kpi('₱'+fmtP(T.cancel),'总退单 Cancelled',0,0)}${kpi(new Set(inSel.map(w=>w.room_id)).size,'主播数 Hosts',0,0)}</div></div>`;
  // 每个主播
  const rows=[...new Set(inSel.map(w=>w.room_id))].map(id=>{const room=hostRooms.find(r=>r.id===id);const ws=inSel.filter(w=>w.room_id===id);const a=sumWeeks(ws);
    // 漏斗比率只用有曝光数据的周（旧周没有曝光/停留，混进去会算错）
    return {room,a,mRaw:fm(sumWeeks(ws.filter(w=>+w.impressions>0))),c:calc(a)}}).filter(x=>x.room);
  rows.sort((x,y)=>y.c.gmvH-x.c.gmvH);
  const md={};['gmvH',...FM.map(f=>f.k)].forEach(k=>md[k]=median(rows.map(r=>k==='gmvH'?r.c.gmvH:r.mRaw[k])));
  h+=`<div class="card"><h3>👥 主播对比 Host Comparison</h3>
    <div class="hm-sub" style="margin-bottom:8px">绿色 = 比团队中位数好 15% 以上，红色 = 差 15% 以上。上午有广告，流量多少不全是主播的功劳；比主播能力主要看 进房率、停留、点商品率、下单率、客单价。<br>Green/red = 15% better/worse than team median. Judge hosts mainly by the rates, not traffic (mornings have ads).</div>
    <div style="overflow-x:auto"><table class="host-tbl"><thead><tr><th>主播 Host</th><th class="num">时长 H</th><th class="num">净GMV</th><th class="num">GMV/H</th>${FM.map(f=>`<th class="num">${f.zh}<br><small>${f.en}</small></th>`).join('')}<th class="num">新粉</th>${n===4?'<th>GMV/H 每周 Weekly</th>':''}</tr></thead><tbody>
    ${rows.map(r=>`<tr><td><a class="host-link" onclick="hostSet('detail','${r.room.id}','detail')">${esc(roomName(r.room))}</a></td><td class="num${r.c.full||n===4?'':' host-bad'}">${(r.a.dur_sec/3600).toFixed(1)}</td><td class="num">₱${fmtP(net(r.a))}</td>
      <td class="num ${relCls(r.c.gmvH,md.gmvH)}"><b>₱${fmtP(r.c.gmvH)}</b></td>${FM.map(f=>`<td class="num ${relCls(r.mRaw[f.k],md[f.k])}">${r.mRaw[f.k]!=null?f.f(r.mRaw[f.k]):'—'}</td>`).join('')}
      <td class="num">${r.a.followers}</td>${n===4?`<td style="font-size:.78rem;white-space:nowrap">${trendTxt(r.room.id,sel)}</td>`:''}</tr>`).join('')}
    <tr style="background:#f8fafc"><td><b>中位数 Median</b></td><td></td><td></td><td class="num">₱${fmtP(md.gmvH||0)}</td>${FM.map(f=>`<td class="num">${md[f.k]!=null?f.f(md[f.k]):'—'}</td>`).join('')}<td></td>${n===4?'<td></td>':''}</tr>
    </tbody></table></div></div>`;
  // 诊断
  h+=`<div class="card"><h3>🩺 每个主播的问题在哪 · Diagnosis</h3>${rows.map(r=>diagHtml(r,md)).join('')}</div>`;
  // 每周汇总
  const wk8=weeks.slice(0,8);
  h+=`<div class="card"><h3>📅 每周汇总 Weekly Totals</h3><table class="host-tbl"><thead><tr><th>周 Week</th><th class="num">总净GMV</th><th class="num">总时长 H</th><th class="num">GMV/H</th><th class="num">总新粉</th><th class="num">场次</th><th class="num">订单</th><th class="num">主播数</th></tr></thead><tbody>
    ${wk8.map(k=>{const ws=hostWeeks.filter(w=>w.week_key===k);const a=sumWeeks(ws);return `<tr><td>${esc(k)}</td><td class="num">₱${fmtP(net(a))}</td><td class="num">${(a.dur_sec/3600).toFixed(1)}</td><td class="num">₱${fmtP(gh(a))}</td><td class="num">${a.followers.toLocaleString()}</td><td class="num">${a.sessions}</td><td class="num">${a.orders.toLocaleString()}</td><td class="num">${new Set(ws.map(w=>w.room_id)).size}</td></tr>`}).join('')}
    </tbody></table></div>`;
  box.innerHTML=h;
}
function trendTxt(roomId,sel){
  const vals=sel.slice().reverse().map(k=>{const w=hostWeeks.find(x=>x.room_id===roomId&&x.week_key===k);return w?calc(w).gmvH:null});
  const s=vals.map(v=>v==null?'—':(v>=1000?(v/1000).toFixed(1)+'k':Math.round(v))).join(' → ');
  const ok=vals.filter(v=>v!=null);const arr=ok.length>1?(ok[ok.length-1]>=ok[0]*1.1?' 📈':ok[ok.length-1]<=ok[0]*0.9?' 📉':' ➡️'):'';
  return s+arr;
}
function diagHtml(r,md){
  const ks=['tap','stay','ctr','ctor','aov'];
  const rel=ks.map(k=>({k,v:r.mRaw[k],m:md[k]})).filter(x=>x.v!=null&&x.m).map(x=>({...x,d:x.v/x.m-1}));
  const name=`<b>${esc(roomName(r.room))}</b>`;
  if(!rel.length)return `<div class="host-diag">${name}：这段时间没有完整的漏斗数据（从新导入的周开始才有）· No funnel data yet</div>`;
  rel.sort((a,b)=>a.d-b.d);const w=rel[0],b=rel[rel.length-1];const F=k=>FM.find(f=>f.k===k);
  let t=name+'：';
  if(w.d<=-0.1)t+=`<span class="host-bad">最弱是${F(w.k).zh}（${F(w.k).f(w.v)}，比团队低 ${Math.abs(w.d*100).toFixed(0)}%）</span> → ${F(w.k).tip}`;
  else t+='各环节都不低于团队 10% 以上 · No weak step';
  if(b.d>=0.1)t+=`；<span class="host-good">最强是${F(b.k).zh}（比团队高 ${(b.d*100).toFixed(0)}%）</span>`;
  const im=r.mRaw.impH,mi=md.impH;if(im!=null&&mi&&im<mi*0.8)t+=`；流量比团队少 ${Math.abs((im/mi-1)*100).toFixed(0)}%（可能是时段/广告的原因）`;
  return `<div class="host-diag">${t}<div class="hm-sub">${esc(F(w.k).en)}: ${w.d<=-0.1?Math.abs(w.d*100).toFixed(0)+'% below team':'ok'}${b.d>=0.1?' · best: '+esc(F(b.k).en)+' +'+(b.d*100).toFixed(0)+'%':''}</div></div>`;
}

/* ---------- 导入 ---------- */
function renderImport(){
  const box=document.getElementById('hostBody');
  const rooms=hostRooms.filter(r=>r.is_active);
  box.innerHTML=`<div class="card">
    <div class="sec-title" style="margin-top:0">📥 导入一个直播间的一周数据 · Import one room's weekly data</div>
    ${rooms.length?'':'<div style="color:var(--bad);margin-bottom:8px">请先在"直播间"里添加直播间 · Add rooms first</div>'}
    <div class="fg"><label>直播间 Room *</label><select id="hiRoom" style="padding:9px 10px;border:1.5px solid var(--border);border-radius:8px;font-family:inherit;min-width:280px"><option value="">-- 选择直播间 Select room --</option>${rooms.map(r=>`<option value="${r.id}">${esc(roomName(r))} ${r.room_num?'('+esc(r.room_num)+')':''}</option>`).join('')}</select></div>
    <div class="fg"><label>① 直播数据 Excel（TikTok LIVE 导出）* · LIVE data Excel</label><input type="file" id="hiLive" accept=".xlsx,.xls"></div>
    <div class="fg"><label>② 取消订单 CSV（可选）· Cancelled orders CSV (optional)</label><input type="file" id="hiCancel" accept=".csv"></div>
    <button class="btn btn-pri" style="width:auto" onclick="hostImport()">导入 Import</button>
    <div id="hiMsg" style="margin-top:10px;font-size:.88rem"></div></div>
    <div class="card hm-sub">周期以 Excel 第一行的日期范围为准；同一直播间同一周重复导入会提示覆盖。<br>The week comes from the date range in the Excel's first row; re-importing the same week asks to overwrite.</div>`;
}
function parsePeso(v){if(v==null)return 0;if(typeof v==='number')return v;const s=String(v).replace(/[₱,\s\t]/g,'');const k=s.match(/^([\d.]+)[Kk]$/);if(k)return parseFloat(k[1])*1000;const n=parseFloat(s);return isNaN(n)?0:n}
function parseIntK(v){if(v==null)return 0;if(typeof v==='number')return Math.round(v);const s=String(v).trim().replace(/,/g,'');const k=s.match(/^([\d.]+)[Kk]$/);if(k)return Math.round(parseFloat(k[1])*1000);const n=parseInt(s);return isNaN(n)?0:n}
function parseLiveExcel(buf){
  const CN2EN={'直播间信息':'Livestream','直播开始时间':'Start time','直播时长':'Duration','总成交额':'Gross revenue','直接 GMV':'Direct GMV','成交件数':'Items sold','客户数量':'Customers','平均价格':'Avg. price','支付订单次数':'Orders paid for','GMV/每千次曝光':'GMV/1K shows','GMV/每千次观看':'GMV/1K views','直播间观看次数':'Views','累计在线人数':'Viewers','最高在线观看人数':'Peak viewers','新增粉丝数':'New followers','平均观看时长':'Avg. view duration','点赞数':'Likes','评论数':'Comments','分享次数':'Shares','商品曝光次数':'Product impressions','商品点击次数':'Product clicks','看播-点击转化率':'CTR','点击成交转化率（SKU 订单）':'CTOR (SKU orders)'};
  const EN_ALIAS={'Attributed GMV':'Direct GMV','Attributed items sold':'Items sold','Attributed orders':'Orders paid for','Attributed SKU orders':'SKU orders','AOV':'Avg. price','Avg. viewing duration':'Avg. view duration','LIVE impressions':'Impressions','GMV Per Hour':'GMV/Hour','Show GPM':'GMV/1K shows','Watch GPM':'GMV/1K views','Room Title':'Livestream','Product Impressions':'Product impressions'};
  const MARK=['Livestream','直播间信息','Room ID'];
  const wb=XLSX.read(buf,{type:'array'});const ws=wb.Sheets[wb.SheetNames[0]];
  const data=XLSX.utils.sheet_to_json(ws,{header:1,defval:'',blankrows:false});
  const dateRange=data[0]&&data[0][0]?String(data[0][0]).trim():'';
  let hIdx=-1;for(let i=0;i<Math.min(data.length,10);i++){if(MARK.includes(String(data[i]&&data[i][0]||'').trim())){hIdx=i;break}}
  if(hIdx<0)throw new Error('未找到表头行（Livestream / 直播间信息）Header row not found');
  const headers=data[hIdx].map(h=>{h=String(h).trim();const m=CN2EN[h]||h;return EN_ALIAS[m]||m});
  const rows=[];for(let i=hIdx+1;i<data.length;i++){const r=data[i];if(!r||r.every(c=>c===''||c==null))continue;const o={};headers.forEach((h,j)=>o[h]=r[j]!==undefined?r[j]:'');rows.push(o)}
  return {dateRange,rows};
}
function rowDurSec(r){
  const dv=r['Duration'];
  if(dv!==''&&dv!=null){if(typeof dv==='number')return dv;const ds=String(dv).trim();let m;
    if((m=ds.match(/(\d+)h\s*(\d+)m/)))return parseInt(m[1])*3600+parseInt(m[2])*60;
    if((m=ds.match(/^(\d+)h$/)))return parseInt(m[1])*3600;
    if((m=ds.match(/^(\d+)m$/)))return parseInt(m[1])*60;
    return parseFloat(ds)||0}
  if(r['Start Time']&&r['End Time']){const d=(new Date(String(r['End Time']).replace(' ','T'))-new Date(String(r['Start Time']).replace(' ','T')))/1000;if(d>0)return d}
  return 0;
}
// 每一场直播的明细（新版 TikTok 导出有 Room ID / 曝光 / 平均停留）
function sessionsOf(rows){
  return rows.filter(r=>r['Room ID']).map(r=>({live_id:String(r['Room ID']).trim(),start_time:String(r['Start Time']||''),end_time:String(r['End Time']||''),dur_sec:rowDurSec(r),
    gmv:parsePeso(r['Direct GMV']),orders:parseIntK(r['Orders paid for']),items:parseIntK(r['Items sold']),custs:parseIntK(r['Customers']),views:parseIntK(r['Views']),
    impressions:parseIntK(r['Impressions']),avg_view_sec:parseFloat(String(r['Avg. view duration']||'0').replace(/[^\d.]/g,''))||0,
    prod_imps:parseIntK(r['Product impressions']),prod_clks:parseIntK(r['Product clicks']),followers:parseIntK(r['New followers']),
    comments:parseIntK(r['Comments']),shares:parseIntK(r['Shares']),likes:parseIntK(r['Likes'])}));
}
function aggregate(rows){
  const a={gmv:0,gross:0,dur_sec:0,orders:0,followers:0,views:0,items:0,custs:0,prod_imps:0,prod_clks:0,likes:0,comments:0,shares:0,sessions:rows.length,impressions:0,view_sec:0};
  rows.forEach(r=>{
    a.impressions+=parseIntK(r['Impressions']);a.view_sec+=(parseFloat(String(r['Avg. view duration']||'0').replace(/[^\d.]/g,''))||0)*parseIntK(r['Views']);
    a.gmv+=parsePeso(r['Direct GMV']);a.gross+=parsePeso(r['Gross revenue']||r['Direct GMV']);
    if(r['Duration']){const dv=r['Duration'];
      if(typeof dv==='number')a.dur_sec+=dv;
      else{const ds=String(dv).trim();let m;
        if((m=ds.match(/(\d+)h\s*(\d+)m/)))a.dur_sec+=parseInt(m[1])*3600+parseInt(m[2])*60;
        else if((m=ds.match(/^(\d+)h$/)))a.dur_sec+=parseInt(m[1])*3600;
        else if((m=ds.match(/^(\d+)m$/)))a.dur_sec+=parseInt(m[1])*60;
        else a.dur_sec+=parseFloat(ds)||0;}
    }else if(r['Start Time']&&r['End Time']){const d=(new Date(r['End Time'])-new Date(r['Start Time']))/1000;if(d>0)a.dur_sec+=d}
    a.orders+=parseIntK(r['Orders paid for']);a.followers+=parseIntK(r['New followers']);a.views+=parseIntK(r['Views']);a.items+=parseIntK(r['Items sold']);a.custs+=parseIntK(r['Customers']);
    a.prod_imps+=parseIntK(r['Product impressions']);a.prod_clks+=parseIntK(r['Product clicks']);a.likes+=parseIntK(r['Likes']);a.comments+=parseIntK(r['Comments']);a.shares+=parseIntK(r['Shares']);
  });
  return a;
}
function parseCSVLine(line){const cols=[];let cur='',q=false;for(const ch of line){if(ch==='"')q=!q;else if(ch===','&&!q){cols.push(cur.replace(/\t/g,'').trim());cur=''}else cur+=ch}cols.push(cur.replace(/\t/g,'').trim());return cols}
function parseCancelCSV(text){
  if(text.charCodeAt(0)===0xFEFF)text=text.slice(1);
  const lines=text.split(/\r?\n/).filter(l=>l.trim());if(lines.length<2)return 0;
  const hdr=parseCSVLine(lines[0]);const i=hdr.findIndex(h=>h.replace(/[\t\s]/g,'').toLowerCase()==='orderamount');if(i<0)return 0;
  let t=0;for(let k=1;k<lines.length;k++)t+=parsePeso(parseCSVLine(lines[k])[i]);return t;
}
window.hostImport=async function(){
  const msg=document.getElementById('hiMsg');const say=t=>{msg.innerHTML=t};
  const roomId=document.getElementById('hiRoom').value,live=document.getElementById('hiLive').files[0],cf=document.getElementById('hiCancel').files[0];
  if(!roomId){toast('请先选择直播间 Select a room first');return}
  if(!live){toast('请上传直播数据 Excel · Upload the LIVE Excel');return}
  try{
    say('⏳ 读取中 Reading...');
    await linoLoadXlsx();
    const {dateRange,rows}=parseLiveExcel(await live.arrayBuffer());
    if(!rows.length){say('❌ Excel 里没有数据 No data in Excel');return}
    const parts=dateRange.split('~').map(s=>s.trim());
    const week_key=parts.length===2?parts[0]+'~'+parts[1]:dateRange.replace(/\s/g,'');
    if(!week_key){say('❌ 无法识别日期范围（Excel 第一行）Cannot read the date range');return}
    const a=aggregate(rows);
    const exists=hostWeeks.find(w=>w.room_id===roomId&&w.week_key===week_key);
    // 重新导入时没附取消订单 CSV：保留原来的退单金额，不清零
    a.cancel=cf?parseCancelCSV(await cf.text()):(exists?(+exists.cancel||0):0);
    if(exists&&!confirm(`${week_key} 这一周已经有数据，覆盖吗？${!cf&&+exists.cancel?`\n（没有上传取消订单 CSV，保留原来的退单 ₱${fmtP(exists.cancel)}）`:''}\nThis week already exists. Overwrite?`)){say('');return}
    const rec={room_id:roomId,week_key,date_range:dateRange,...a,imported_by:U.id,imported_at:new Date().toISOString()};
    const r=await sb.upsertOn('tks_host_weeks','room_id,week_key',rec);
    if(!Array.isArray(r))throw new Error(r&&r.message||'save failed');
    // 每场明细：先删掉这个直播间这一周的旧明细，再全部写入
    const ss=sessionsOf(rows).map(x=>({...x,room_id:roomId,week_key}));
    if(ss.length){
      await fetch(SB_URL+'/rest/v1/tks_host_sessions?room_id=eq.'+roomId+'&week_key=eq.'+encodeURIComponent(week_key),{method:'DELETE',headers:sb.h});
      const sr=await sb.post('tks_host_sessions',ss);
      if(!Array.isArray(sr))throw new Error('场次明细保存失败 Sessions save failed: '+(sr&&sr.message||''));
      delete hostSessCache[roomId+'|'+week_key];
    }
    const c=calc(rec);
    say(`✅ 导入成功 Imported：<b>${esc(week_key)}</b> · ${a.sessions} 场 sessions${a.impressions?'':' · <span style="color:#b45309">这个文件没有曝光数据，漏斗分析会不完整 No impressions in this file</span>'} · ${c.hrs.toFixed(1)} 小时 h · 净GMV ₱${fmtP(c.net)} · GMV/H ₱${fmtP(c.gmvH)}${cf?' · 退单 ₱'+fmtP(a.cancel):''}`);
    if(window.FEST)FEST.celebrate(); // 节日季：导入成功放一次彩带/烟花
    document.getElementById('hiLive').value='';document.getElementById('hiCancel').value='';
    hostWeek=week_key;await load();
  }catch(e){say('❌ 导入失败 Import failed: '+esc(e.message||String(e)))}
};

/* ---------- 直播间 ---------- */
function renderRooms(){
  const box=document.getElementById('hostBody');
  const e=hostEditRoom?hostRooms.find(r=>r.id===hostEditRoom):null;
  box.innerHTML=`<div class="card"><div class="sec-title" style="margin-top:0">${e?'✏️ 编辑直播间 Edit room':'➕ 添加直播间 Add room'}</div>
    <div class="form-row"><div class="fg"><label>主播 Host *</label><input id="hrHost" value="${esc(e?.host_name||'')}" placeholder="RYAN"></div>
      <div class="fg"><label>房间号 Room#</label><input id="hrNum" value="${esc(e?.room_num||'')}" placeholder="tkshop#4"></div>
      <div class="fg"><label>店铺账号 Account</label><input id="hrAcct" value="${esc(e?.account||'')}" placeholder="smarttools831"></div></div>
    <div style="display:flex;gap:8px"><button class="btn btn-pri" style="width:auto" onclick="hostSaveRoom()">💾 ${e?'保存 Save':'添加 Add'}</button>${e?`<button class="btn btn-ghost" style="width:auto" onclick="hostSet('edit',null,'rooms')">取消 Cancel</button>`:''}</div></div>
  <div class="card"><table class="host-tbl"><thead><tr><th>#</th><th>主播 Host</th><th>房间号 Room#</th><th>店铺账号 Account</th><th>已导入周数 Weeks</th><th></th></tr></thead><tbody>
    ${hostRooms.filter(r=>r.is_active).map((r,i)=>`<tr><td>${i+1}</td><td><b>${esc(r.host_name||'')}</b></td><td>${esc(r.room_num||'')}</td><td>${esc(r.account||'')}</td><td>${hostWeeks.filter(w=>w.room_id===r.id).length}</td>
      <td style="white-space:nowrap"><button class="btn btn-ghost btn-sm" style="width:auto" onclick="hostSet('edit','${r.id}','rooms')">✏️</button> <button class="btn btn-ghost btn-sm" style="width:auto" onclick="hostDelRoom('${r.id}')">🗑️</button></td></tr>`).join('')||'<tr><td colspan="6" style="text-align:center;color:var(--text3)">还没有直播间 · No rooms yet</td></tr>'}
  </tbody></table><div class="hm-sub" style="margin-top:8px">主播换人时，直接编辑主播名即可，历史数据保留在这个直播间下 · When the host changes, just edit the name; history stays with the room</div></div>`;
}
window.hostSaveRoom=async function(){
  const d={host_name:document.getElementById('hrHost').value.trim(),room_num:document.getElementById('hrNum').value.trim(),account:document.getElementById('hrAcct').value.trim()};
  if(!d.host_name){toast('请填主播名 Enter host name');return}
  const r=hostEditRoom?await sb.patch('tks_host_rooms',{id:hostEditRoom},d).catch(()=>null):await sb.post('tks_host_rooms',d).catch(()=>null);
  if(!Array.isArray(r)||!r.length){toast('❌ 保存失败 Save failed');return}
  hostEditRoom=null;toast('✅ 已保存 Saved');rHost(document.getElementById('mainBody'));
};
window.hostDelRoom=async function(id){
  const r=hostRooms.find(x=>x.id===id);const n=hostWeeks.filter(w=>w.room_id===id).length;
  if(!confirm(`删除直播间「${roomName(r)}」？${n?`\n它的 ${n} 周数据会保留在历史里，但不再出现在列表中。`:''}\nDelete this room?`))return;
  const x=await sb.patch('tks_host_rooms',{id},{is_active:false}).catch(()=>null);
  if(!Array.isArray(x)||!x.length){toast('❌ 失败 Failed');return}
  toast('🗑️ 已删除 Deleted');rHost(document.getElementById('mainBody'));
};
})();
