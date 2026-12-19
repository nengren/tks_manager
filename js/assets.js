/* ============================================================
   物料 Equipment（电脑 / 打印机 / PDA / 直播手机 / 工作机 …）
   独立文件：打开这个页面时才加载（不影响其他页面速度）
   数据：tks_asset_categories（分类）+ tks_assets（物品现状）+ tks_asset_log（记录，只增不改）
   所有变动走数据库函数 tks_asset_create / tks_asset_act：写记录 + 改现状 一起完成
   规则：
   - 秘书 / admin / S 可以新增和登记；其他人只能看
   - 每周盘点：周一开始新的一周；“在用 / 闲置 / 坏了” 的要盘点，“维修中 / 丢失 / 报废” 不用
     这周有“盘点对 / 盘点更正 / 新增”记录 = 这周看到了
   - 贴纸 30×40mm（横版 40 宽 30 高），二维码 = 工具网址?a=编号，手机扫码直接打开这件
   ============================================================ */
(function(){
const ASSET_BASE='https://nengren.github.io/tks_manager/';
const QR_LIB='https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js';
const SCAN_LIB='https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js';
const ST={
  in_use:  {zh:'在用',en:'In use',  cls:'as-ok',  check:true},
  idle:    {zh:'闲置',en:'Idle',    cls:'as-gr',  check:true},
  broken:  {zh:'坏了',en:'Broken',  cls:'as-bad', check:true},
  repair:  {zh:'维修中',en:'In repair',cls:'as-warn',check:false},
  lost:    {zh:'丢失',en:'Lost',    cls:'as-bad', check:false},
  scrapped:{zh:'报废',en:'Scrapped',cls:'as-gr',  check:false}
};
const KIND={create:'新增 Added',handover:'转交 Handed over',stores:'换店铺 Stores changed',status:'改状态 Status',info:'改资料 Info edited',check:'盘点 ✓ Checked',check_fix:'盘点更正 Check corrected'};
let cats=[],assets=[],seenWeek=new Set(),flt={q:'',cat:'',status:'active',holder:''},sel=new Set();

const canEdit=()=>U&&(U.role==='admin'||U.role==='S'||U.role==='secretary');
const catOf=id=>cats.find(c=>c.id===id)||{id,name_zh:id,name_en:id,need_store:false};
const stPill=s=>{const x=ST[s]||{zh:s,en:'',cls:'as-gr'};return `<span class="as-pill ${x.cls}">${x.zh} <span class="as-en">${x.en}</span></span>`};
const storeNames=ids=>(ids||[]).map(id=>{const s=stores.find(x=>x.id===id);return s?s.store_name:'(已删 deleted)'});
const needCheck=a=>!!(ST[a.status]&&ST[a.status].check);
const fmtDT=iso=>{const d=new Date(iso);return fmtDate(d)+' '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')};
// 本周一（菲律宾时间）00:00
function weekMon(){const t=today(),dow=new Date(t+'T12:00:00Z').getUTCDay();return addDays(t,-((dow+6)%7))}
const monIso=()=>weekMon()+'T00:00:00+08:00';

async function loadAll(){
  const [c,a,l]=await Promise.all([
    sb.get('tks_asset_categories','order=sort,id'),
    sb.get('tks_assets','order=code'),
    sb.get('tks_asset_log','select=asset_id&kind=in.(create,check,check_fix)&created_at=gte.'+encodeURIComponent(monIso()))
  ]);
  if(!Array.isArray(c)||!Array.isArray(a))throw new Error((c&&c.message)||(a&&a.message)||'load failed');
  cats=c;assets=a;seenWeek=new Set((Array.isArray(l)?l:[]).map(x=>x.asset_id));
}
const checkStat=()=>{const need=assets.filter(needCheck);return {need,seen:need.filter(a=>seenWeek.has(a.id)),miss:need.filter(a=>!seenWeek.has(a.id))}};

/* ---------------- 主页面 ---------------- */
window.rAssets=async function(el){
  try{await loadAll()}catch(e){
    el.innerHTML=`<div class="card" style="color:var(--bad)">❌ 读取失败 Failed to load：${esc(e.message)}<div class="hm-sub" style="margin-top:6px">如果是第一次用，请先在 Supabase 运行 sql/assets.sql · First time? Run sql/assets.sql in Supabase first</div></div>`;return}
  if(currentTab!=='assets')return;
  draw(el);
  if(window._assetOpenScan){window._assetOpenScan=false;if(canEdit())assetScan()}
  const code=window._assetOpenCode;if(code){window._assetOpenCode=null;const a=assets.find(x=>x.code===code);
    if(a){canEdit()?assetScan(code):assetDetail(a.id)}else toast('找不到编号 Not found: '+code)}
};
function draw(el){
  el=el||document.getElementById('mainBody');
  const ed=canEdit(),cs=checkStat();
  const q=flt.q.trim().toLowerCase();
  const list=assets.filter(a=>{
    if(flt.cat&&a.category_id!==flt.cat)return false;
    if(flt.status==='active'&&(a.status==='scrapped'))return false;
    if(flt.status&&flt.status!=='active'&&a.status!==flt.status)return false;
    if(flt.holder&&(a.holder||'')!==flt.holder)return false;
    if(q){const hay=[a.code,a.brand_model,a.serial_no,a.holder,a.location,a.note,catOf(a.category_id).name_zh,catOf(a.category_id).name_en,...storeNames(a.store_ids)].join(' ').toLowerCase();if(!hay.includes(q))return false}
    return true});
  const holders=[...new Set(assets.map(a=>a.holder).filter(Boolean))].sort();
  const cnt=id=>assets.filter(a=>a.category_id===id&&a.status!=='scrapped').length;
  let h=`<div class="main-header"><h1>🖥️ 物料 Equipment</h1><p>电脑、打印机、PDA、手机… 在谁手上、登着哪家店、每次变动都有记录 · Who has what, which store it is logged into, full history</p></div>`;
  if(ed)h+=`<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
    <button class="btn btn-pri btn-sm" style="width:auto" onclick="assetForm()">➕ 新增 Add</button>
    <button class="btn btn-ghost btn-sm" style="width:auto" onclick="assetScan()">📷 盘点 / 扫码 Check / Scan</button>
    <button class="btn btn-ghost btn-sm" style="width:auto" onclick="assetPrint()">🏷️ 打印贴纸 Print labels${sel.size?` (${sel.size})`:''}</button>
    <button class="btn btn-ghost btn-sm" style="width:auto" onclick="assetPrintTest()">🧪 打印测试页 Test print</button>
    ${U.role==='admin'||U.role==='S'?`<button class="btn btn-ghost btn-sm" style="width:auto" onclick="assetCats()">🗂️ 分类 Categories</button>`:''}</div>`;
  // 本周盘点
  if(cs.need.length){const done=cs.miss.length===0;
    h+=`<div class="card" style="background:${done?'var(--ok-bg)':'var(--warn-bg)'};border-color:${done?'#a7f3d0':'#fde68a'};padding:12px 18px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
      <div><b>📋 本周盘点 Weekly check（${weekMon().slice(5)} 周一起 from Mon）</b>：已看到 Seen <b>${cs.seen.length}/${cs.need.length}</b>${done?' · ✅ 全部完成 All done':` · 还差 Left <b style="color:var(--bad)">${cs.miss.length}</b> 件`}</div>
      ${ed&&!done?`<button class="btn btn-pri btn-sm" style="width:auto" onclick="assetScan()">📷 开始盘点 Start</button>`:''}</div>
      ${!done?`<div class="hm-sub" style="margin-top:6px">这周还没看到 Not seen this week：${cs.miss.map(a=>`<a href="#" onclick="assetDetail('${a.id}');return false">${esc(a.code)}</a>`).join('、')}</div>`:''}</div>`}
  h+=`<div class="card" style="padding:14px 18px">
    <input type="text" id="asQ" placeholder="🔍 搜索 编号 / 人名 / 型号 / 店铺 / IMEI · Search code, person, model, store" value="${esc(flt.q)}" oninput="assetFlt('q',this.value)" style="width:100%;margin-bottom:10px;padding:9px 12px;border:1px solid var(--border);border-radius:8px;font-size:.88rem">
    <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
      <button class="as-chip ${!flt.cat?'on':''}" onclick="assetFlt('cat','')">全部 All ${assets.filter(a=>a.status!=='scrapped').length}</button>
      ${cats.map(c=>`<button class="as-chip ${flt.cat===c.id?'on':''}" onclick="assetFlt('cat','${c.id}')">${esc(c.name_zh)} ${esc(c.name_en)} ${cnt(c.id)}</button>`).join('')}
      <span style="flex:1"></span>
      <select onchange="assetFlt('status',this.value)" class="as-sel"><option value="active" ${flt.status==='active'?'selected':''}>状态：不含报废 Status: not scrapped</option><option value="" ${flt.status===''?'selected':''}>全部状态 All statuses</option>${Object.entries(ST).map(([k,v])=>`<option value="${k}" ${flt.status===k?'selected':''}>${v.zh} ${v.en}</option>`).join('')}</select>
      <select onchange="assetFlt('holder',this.value)" class="as-sel"><option value="">在谁手上：全部 Holder: all</option>${holders.map(x=>`<option ${flt.holder===x?'selected':''}>${esc(x)}</option>`).join('')}</select>
    </div></div>`;
  h+=`<div class="card" style="padding:6px 10px"><table class="score-table as-table"><thead><tr>
    ${ed?`<th style="width:28px"><input type="checkbox" title="全选 Select all" ${list.length&&list.every(a=>sel.has(a.id))?'checked':''} onclick="assetSelAll(this.checked)"></th>`:''}
    <th>编号 Code</th><th>类别 / 型号 Type / Model</th><th>在谁手上 · 位置 Holder · Place</th><th>登着哪家店 Stores</th><th>状态 Status</th><th>本周盘点 This week</th>${ed?'<th></th>':''}</tr></thead><tbody>
    ${list.map(a=>{const c=catOf(a.category_id),sn=storeNames(a.store_ids);
      const wk=!needCheck(a)?'<span class="as-pill as-gr">不用盘 N/A</span>':seenWeek.has(a.id)?'<span class="as-pill as-ok">✓ 看到了 Seen</span>':'<span class="as-pill as-bad">没看到 Not seen</span>';
      return `<tr class="as-row" onclick="assetDetail('${a.id}')">
      ${ed?`<td onclick="event.stopPropagation()"><input type="checkbox" ${sel.has(a.id)?'checked':''} onclick="assetSel('${a.id}',this.checked)"></td>`:''}
      <td><b>${esc(a.code)}</b></td>
      <td>${esc(c.name_zh)} <span class="hm-sub">${esc(c.name_en)}</span><div class="hm-sub">${esc(a.brand_model||'')}</div></td>
      <td>${a.holder?esc(a.holder):'<span class="hm-sub">—</span>'}<div class="hm-sub">${esc(a.location||'')}</div></td>
      <td>${sn.length?sn.map(esc).join('、'):'<span class="hm-sub">—</span>'}</td>
      <td>${stPill(a.status)}</td><td>${wk}</td>
      ${ed?`<td onclick="event.stopPropagation()"><button class="btn btn-ghost btn-sm" style="width:auto;white-space:nowrap" onclick="assetAct('${a.id}','handover')">转交 Hand over</button></td>`:''}</tr>`}).join('')||`<tr><td colspan="8" class="hm-sub" style="padding:20px;text-align:center">${assets.length?'没有符合的 No match':'还没有物品，点「➕ 新增」开始 No items yet — click Add'}</td></tr>`}
    </tbody></table></div>`;
  el.innerHTML=h;
}
window.assetFlt=(k,v)=>{flt[k]=v;draw();if(k==='q'){const i=document.getElementById('asQ');if(i){i.focus();i.setSelectionRange(v.length,v.length)}}};
window.assetSel=(id,on)=>{on?sel.add(id):sel.delete(id);draw()};
window.assetSelAll=on=>{const rows=[...document.querySelectorAll('.as-row')].map(r=>r.getAttribute('onclick').match(/'([^']+)'/)[1]);rows.forEach(id=>on?sel.add(id):sel.delete(id));draw()};
async function refresh(){try{await loadAll()}catch(e){}if(currentTab==='assets')draw()}

/* ---------------- 弹窗工具 ---------------- */
function modal(html,wide){closeModal();const d=document.createElement('div');d.className='modal-overlay as-modal';d.onclick=e=>{if(e.target===d)closeModal()};
  d.innerHTML=`<div class="modal-box" style="width:${wide?720:520}px;max-height:88vh;overflow:auto">${html}</div>`;document.body.appendChild(d);return d}
function closeModal(){document.querySelectorAll('.as-modal').forEach(x=>x.remove())}
window.assetCloseModal=closeModal;
const who=()=>({p_by_user:U.id,p_by_name:U.display_name});
function holderList(){return [...new Set([...staffList.map(s=>s.display_name),...assets.map(a=>a.holder)].filter(Boolean))].sort()}
function placeList(){return [...new Set(assets.map(a=>a.location).filter(Boolean))].sort()}
const dl=(id,arr)=>`<datalist id="${id}">${arr.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>`;
function storeBoxes(checked){return `<div class="as-stores">${stores.map(s=>`<label><input type="checkbox" class="asStoreCb" value="${s.id}" ${checked.includes(s.id)?'checked':''}> ${esc(s.store_name)}</label>`).join('')}</div>`}
const pickedStores=()=>[...document.querySelectorAll('.asStoreCb:checked')].map(x=>x.value);
async function photoOf(inputId){const f=document.getElementById(inputId);if(!f||!f.files||!f.files[0])return null;return uploadImage(f.files[0],'assets')}
const rpcErr=r=>r&&typeof r==='object'&&!Array.isArray(r)&&r.message&&r.code;

/* ---------------- 新增 ---------------- */
window.assetForm=function(){
  if(!canEdit())return;
  modal(`<h2>➕ 新增物品 Add item</h2><div class="modal-sub">编号自动生成（比如 LP-001），保存后可以马上打印贴纸 · Code is generated automatically</div>
  <div class="form-row"><div class="fg"><label>类别 Type *</label><select id="afCat" onchange="assetFormCat()">${cats.map(c=>`<option value="${c.id}">${esc(c.name_zh)} ${esc(c.name_en)}（${c.id}-xxx）</option>`).join('')}</select></div>
    <div class="fg"><label>品牌型号 Brand / model</label><input type="text" id="afModel" placeholder="Redmi Note 13"></div></div>
  <div class="form-row"><div class="fg"><label>序列号 / IMEI Serial / IMEI</label><input type="text" id="afSerial"></div>
    <div class="fg"><label>买入日期 Bought on</label><input type="date" id="afBought"></div></div>
  <div class="form-row"><div class="fg"><label>在谁手上 Holder</label><input type="text" id="afHolder" list="asHolders" placeholder="选或输入名字 Pick or type">${dl('asHolders',holderList())}</div>
    <div class="fg"><label>放在哪 Place</label><input type="text" id="afPlace" list="asPlaces" placeholder="直播间 1 / 办公室">${dl('asPlaces',placeList())}</div></div>
  <div class="fg"><label>状态 Status</label><select id="afStatus">${Object.entries(ST).filter(([k])=>k!=='scrapped').map(([k,v])=>`<option value="${k}">${v.zh} ${v.en}</option>`).join('')}</select></div>
  <div class="fg" id="afStoresWrap"><label>登着哪家店 Logged into which stores</label>${storeBoxes([])}</div>
  <div class="form-row"><div class="fg"><label>照片 Photo</label><input type="file" id="afPhoto" accept="image/*"></div>
    <div class="fg"><label>备注 Note</label><input type="text" id="afNote"></div></div>
  <div class="modal-actions"><button class="btn btn-ghost" style="width:auto" onclick="assetCloseModal()">取消 Cancel</button><button class="btn btn-pri" style="width:auto" id="afSave" onclick="assetCreate()">💾 保存 Save</button></div>`);
  assetFormCat();
};
window.assetFormCat=()=>{const c=catOf(document.getElementById('afCat').value);document.getElementById('afStoresWrap').style.display=c.need_store?'':'none'};
window.assetCreate=async function(){
  const b=document.getElementById('afSave');b.disabled=true;b.textContent='保存中 Saving…';
  try{
    const cat=document.getElementById('afCat').value,c=catOf(cat);
    const photo=await photoOf('afPhoto');
    const r=await sb.rpc('tks_asset_create',{p_category:cat,p_brand_model:document.getElementById('afModel').value,p_serial_no:document.getElementById('afSerial').value,
      p_bought_on:document.getElementById('afBought').value||null,p_holder:document.getElementById('afHolder').value,p_location:document.getElementById('afPlace').value,
      p_status:document.getElementById('afStatus').value,p_store_ids:c.need_store?pickedStores():[],p_photo_url:photo,p_note:document.getElementById('afNote').value,...who()});
    if(rpcErr(r)||!r||!r.code)throw new Error((r&&r.message)||'save failed');
    closeModal();toast('✅ 已新增 Added '+r.code);await refresh();
    modal(`<h2>✅ ${esc(r.code)} 已新增 Added</h2><div class="modal-sub">现在打印贴纸，贴到设备上 · Print the label now and stick it on the device</div>
      <div class="modal-actions"><button class="btn btn-ghost" style="width:auto" onclick="assetCloseModal()">稍后 Later</button><button class="btn btn-pri" style="width:auto" onclick="assetCloseModal();assetPrint(['${r.id}'])">🏷️ 打印贴纸 Print label</button></div>`);
  }catch(e){toast('❌ '+e.message);b.disabled=false;b.textContent='💾 保存 Save'}
};

/* ---------------- 详情 + 记录 ---------------- */
window.assetDetail=async function(id){
  const a=assets.find(x=>x.id===id);if(!a)return;const c=catOf(a.category_id),ed=canEdit();
  const d=modal(`<div class="hm-sub">加载中 Loading…</div>`,true);
  const logs=await sb.get('tks_asset_log','asset_id=eq.'+id+'&order=created_at.desc,id.desc&limit=300',true);
  const L=Array.isArray(logs)?logs:[];
  const line=l=>{const ch=[];
    if(l.kind==='create'){ch.push(`在 ${esc(l.to_holder||'—')} 手上 · ${esc(l.to_location||'—')} · ${ST[l.to_status]?ST[l.to_status].zh:''}`);if((l.to_stores||[]).length)ch.push('登着 '+storeNames(l.to_stores).map(esc).join('、'))}
    else{
      if((l.from_holder||'')!==(l.to_holder||''))ch.push(`${esc(l.from_holder||'—')} → <b>${esc(l.to_holder||'—')}</b>`);
      if((l.from_location||'')!==(l.to_location||''))ch.push(`位置 Place：${esc(l.from_location||'—')} → <b>${esc(l.to_location||'—')}</b>`);
      if(l.from_status!==l.to_status)ch.push(`状态 Status：${ST[l.from_status]?ST[l.from_status].zh:l.from_status} → <b>${ST[l.to_status]?ST[l.to_status].zh:l.to_status}</b>`);
      if(JSON.stringify(l.from_stores||[])!==JSON.stringify(l.to_stores||[]))ch.push(`店铺 Stores：${storeNames(l.from_stores).map(esc).join('、')||'—'} → <b>${storeNames(l.to_stores).map(esc).join('、')||'—'}</b>`);
      if(l.kind==='check')ch.push(`在 ${esc(l.to_holder||'—')} 手上 · ${esc(l.to_location||'—')}`);
    }
    if(l.kind==='check_fix')ch.unshift('记录写的不对，已改正 Record was wrong, corrected：');
    return `<div class="as-log"><div class="as-log-t">${fmtDT(l.created_at)}</div><div><span class="as-pill ${l.kind==='check'?'as-ok':l.kind==='check_fix'?'as-warn':'as-gr'}">${KIND[l.kind]||l.kind}</span> ${ch.join(' · ')}
      ${l.note?`<div class="hm-sub">📝 ${esc(l.note)}</div>`:''}${l.photo_url?`<div><a href="${esc(l.photo_url)}" target="_blank">📷 照片 Photo</a></div>`:''}
      <div class="hm-sub">经手 By：${esc(l.by_name||'—')}</div></div></div>`};
  d.querySelector('.modal-box').innerHTML=`<div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap">
    <div><h2 style="margin:0">${esc(a.code)} · ${esc(c.name_zh)} <span class="hm-sub">${esc(c.name_en)}</span></h2>
      <div class="hm-sub">${esc(a.brand_model||'')}${a.serial_no?' · SN/IMEI '+esc(a.serial_no):''}${a.bought_on?' · 买入 Bought '+a.bought_on:''}</div></div>
    <button class="btn btn-ghost btn-sm" style="width:auto" onclick="assetCloseModal()">✕</button></div>
  <div class="as-now">
    <div><div class="hm-sub">在谁手上 Holder</div><b>${esc(a.holder||'—')}</b></div>
    <div><div class="hm-sub">放在哪 Place</div><b>${esc(a.location||'—')}</b></div>
    <div><div class="hm-sub">状态 Status</div>${stPill(a.status)}</div>
    <div><div class="hm-sub">登着哪家店 Stores</div><b>${storeNames(a.store_ids).map(esc).join('、')||'—'}</b></div></div>
  ${a.photo_url?`<img src="${esc(a.photo_url)}" style="max-height:140px;border-radius:8px;margin-bottom:10px">`:''}
  ${a.note?`<div class="hm-sub" style="margin-bottom:10px">📝 ${esc(a.note)}</div>`:''}
  ${ed?`<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px">
    <button class="btn btn-pri btn-sm" style="width:auto" onclick="assetAct('${a.id}','handover')">🔁 转交 Hand over</button>
    <button class="btn btn-ghost btn-sm" style="width:auto" onclick="assetAct('${a.id}','stores')">🏪 换店铺 Change stores</button>
    <button class="btn btn-ghost btn-sm" style="width:auto" onclick="assetAct('${a.id}','status')">🛠️ 改状态 Status（送修/修好/坏了/丢失/报废）</button>
    <button class="btn btn-ghost btn-sm" style="width:auto" onclick="assetAct('${a.id}','info')">✏️ 改资料 Edit info</button>
    <button class="btn btn-ghost btn-sm" style="width:auto" onclick="assetPrint(['${a.id}'])">🏷️ 打印贴纸 Print</button></div>`:''}
  <div class="sec-title">🕘 全部记录 Full history（${L.length}）· 只能新增，不能改 Add-only</div>
  ${L.map(line).join('')||'<div class="hm-sub">没有记录 No history</div>'}`;
};

/* ---------------- 变动：转交 / 换店铺 / 改状态 / 改资料 ---------------- */
window.assetAct=function(id,kind){
  const a=assets.find(x=>x.id===id);if(!a||!canEdit())return;
  const head=`<h2>${{handover:'🔁 转交 Hand over',stores:'🏪 换店铺 Change stores',status:'🛠️ 改状态 Change status',info:'✏️ 改资料 Edit info'}[kind]} · ${esc(a.code)}</h2>
    <div class="modal-sub">现在 Now：${esc(a.holder||'—')} · ${esc(a.location||'—')} · ${ST[a.status]?ST[a.status].zh+' '+ST[a.status].en:a.status}</div>`;
  let body='';
  if(kind==='handover')body=`<div class="form-row"><div class="fg"><label>交给谁 To whom *</label><input type="text" id="aaHolder" list="asHolders" value="">${dl('asHolders',holderList())}</div>
      <div class="fg"><label>放在哪 Place</label><input type="text" id="aaPlace" list="asPlaces" value="${esc(a.location||'')}">${dl('asPlaces',placeList())}</div></div>
      ${a.status==='idle'?`<label style="font-size:.85rem;display:block;margin-bottom:12px"><input type="checkbox" id="aaInUse" checked> 状态改成「在用」Set status to In use</label>`:''}`;
  if(kind==='stores')body=`<div class="fg"><label>登着哪家店（可多选）Logged into which stores (multi)</label>${storeBoxes(a.store_ids||[])}</div>`;
  if(kind==='status')body=`<div class="fg"><label>新状态 New status *</label><select id="aaStatus">${Object.entries(ST).map(([k,v])=>`<option value="${k}" ${k===a.status?'selected':''}>${v.zh} ${v.en}</option>`).join('')}</select></div>
      <div class="form-row"><div class="fg"><label>在谁手上（不变就不用改）Holder</label><input type="text" id="aaHolder" list="asHolders" value="${esc(a.holder||'')}" placeholder="比如 维修店 Repair shop">${dl('asHolders',holderList())}</div>
      <div class="fg"><label>放在哪 Place</label><input type="text" id="aaPlace" list="asPlaces" value="${esc(a.location||'')}">${dl('asPlaces',placeList())}</div></div>`;
  if(kind==='info')body=`<div class="form-row"><div class="fg"><label>品牌型号 Brand / model</label><input type="text" id="aaModel" value="${esc(a.brand_model||'')}"></div>
      <div class="fg"><label>序列号 / IMEI</label><input type="text" id="aaSerial" value="${esc(a.serial_no||'')}"></div></div>
      <div class="fg"><label>买入日期 Bought on</label><input type="date" id="aaBought" value="${a.bought_on||''}"></div>`;
  const photoLbl=kind==='info'?'设备照片（换一张）Device photo (replace)':'照片（可选）Photo (optional)';
  modal(head+body+`<div class="form-row"><div class="fg"><label>${photoLbl}</label><input type="file" id="aaPhoto" accept="image/*"></div>
    <div class="fg"><label>备注${kind==='status'?'（为什么）':''} Note</label><input type="text" id="aaNote" placeholder="${kind==='status'?'比如：屏幕摔坏 / 送到 XX 维修店':''}"></div></div>
    <div class="modal-actions"><button class="btn btn-ghost" style="width:auto" onclick="assetCloseModal()">取消 Cancel</button><button class="btn btn-pri" style="width:auto" id="aaSave" onclick="assetActSave('${id}','${kind}')">💾 保存 Save</button></div>`);
};
window.assetActSave=async function(id,kind){
  const v=x=>{const e=document.getElementById(x);return e?e.value:null};
  const p={p_asset:id,p_kind:kind,p_holder:null,p_location:null,p_status:null,p_store_ids:null,p_brand_model:null,p_serial_no:null,p_bought_on:null,p_note:v('aaNote'),p_photo_url:null,...who()};
  if(kind==='handover'){if(!v('aaHolder').trim()){toast('请填交给谁 Please fill in the person');return}p.p_holder=v('aaHolder');p.p_location=v('aaPlace');const iu=document.getElementById('aaInUse');if(iu&&iu.checked)p.p_status='in_use'}
  if(kind==='stores')p.p_store_ids=pickedStores();
  if(kind==='status'){p.p_status=v('aaStatus');p.p_holder=v('aaHolder');p.p_location=v('aaPlace')}
  if(kind==='info'){p.p_brand_model=v('aaModel');p.p_serial_no=v('aaSerial');p.p_bought_on=v('aaBought')||null}
  const b=document.getElementById('aaSave');b.disabled=true;b.textContent='保存中 Saving…';
  try{p.p_photo_url=await photoOf('aaPhoto');
    const r=await sb.rpc('tks_asset_act',p);if(rpcErr(r)||!r||!r.id)throw new Error((r&&r.message)||'save failed');
    closeModal();toast('✅ 已保存 Saved');await refresh();assetDetail(id);
  }catch(e){toast('❌ '+e.message);b.disabled=false;b.textContent='💾 保存 Save'}
};

/* ---------------- 分类（admin/S） ---------------- */
window.assetCats=function(){
  modal(`<h2>🗂️ 分类 Categories</h2><div class="modal-sub">编号前缀用大写字母，比如 TB = 平板。已有的分类不能删（有物品在用）· Prefix in capital letters</div>
  <table class="score-table"><thead><tr><th>前缀 Prefix</th><th>中文</th><th>English</th><th>要登记店铺 Stores</th></tr></thead><tbody>
  ${cats.map(c=>`<tr><td><b>${esc(c.id)}</b></td><td>${esc(c.name_zh)}</td><td>${esc(c.name_en)}</td><td>${c.need_store?'✅':''}</td></tr>`).join('')}</tbody></table>
  <div class="sec-title" style="margin-top:14px">➕ 加一个分类 Add a category</div>
  <div class="form-row"><div class="fg"><label>前缀 Prefix *</label><input type="text" id="acId" maxlength="4" placeholder="TB" style="text-transform:uppercase"></div>
    <div class="fg"><label>中文名 *</label><input type="text" id="acZh" placeholder="平板"></div></div>
  <div class="form-row"><div class="fg"><label>English *</label><input type="text" id="acEn" placeholder="Tablet"></div>
    <div class="fg"><label>&nbsp;</label><label style="font-size:.85rem;text-transform:none"><input type="checkbox" id="acStore"> 要登记登着哪家店 Needs stores</label></div></div>
  <div class="modal-actions"><button class="btn btn-ghost" style="width:auto" onclick="assetCloseModal()">关闭 Close</button><button class="btn btn-pri" style="width:auto" onclick="assetCatAdd()">➕ 添加 Add</button></div>`);
};
window.assetCatAdd=async function(){
  const id=document.getElementById('acId').value.trim().toUpperCase(),zh=document.getElementById('acZh').value.trim(),en=document.getElementById('acEn').value.trim();
  if(!/^[A-Z]{2,4}$/.test(id)){toast('前缀要 2–4 个大写字母 Prefix must be 2–4 letters');return}
  if(!zh||!en){toast('请填中英文名 Please fill both names');return}
  if(cats.some(c=>c.id===id)){toast('这个前缀已经有了 Prefix exists');return}
  const r=await sb.post('tks_asset_categories',{id,name_zh:zh,name_en:en,need_store:document.getElementById('acStore').checked,sort:50});
  if(rpcErr(r)){toast('❌ '+r.message);return}
  toast('✅ 已添加 Added');await refresh();assetCats();
};

/* ---------------- 贴纸 30×40mm（横版：40 宽 × 30 高）---------------- */
async function qrSvg(text){await loadScriptOnce(QR_LIB);const q=qrcode(0,'M');q.addData(text);q.make();return q.createSvgTag({cellSize:4,margin:0,scalable:true})}
function printHtml(inner){
  const f=document.createElement('iframe');f.style.cssText='position:fixed;right:0;bottom:0;width:0;height:0;border:0';document.body.appendChild(f);
  const doc=f.contentDocument;doc.open();doc.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    @page{size:40mm 30mm;margin:0}*{box-sizing:border-box;margin:0;padding:0}html,body{width:40mm}
    body{font-family:-apple-system,"PingFang SC","Microsoft YaHei",Arial,sans-serif;color:#000}
    .lb{width:40mm;height:30mm;padding:1.5mm;display:flex;align-items:center;gap:1.5mm;page-break-after:always;overflow:hidden}
    .lb:last-child{page-break-after:auto}
    .qr{width:19mm;height:19mm;flex:none}.qr svg{width:19mm;height:19mm;display:block}
    .tx{flex:1;min-width:0;line-height:1.15}.cd{font-weight:800;letter-spacing:-.1mm;white-space:nowrap}
    .zh{font-size:2.8mm;font-weight:700;margin-top:.8mm}.en{font-size:2.3mm}.ft{font-size:1.9mm;margin-top:1mm;color:#333}
    .test{border:.3mm solid #000}
  </style></head><body>${inner}</body></html>`);doc.close();
  setTimeout(()=>{f.contentWindow.focus();f.contentWindow.print();setTimeout(()=>f.remove(),60000)},300);
}
// 编号越长字越小，保证一行放得下（文字区约 16mm 宽）
const cdSize=code=>Math.min(4.4,15.5/(String(code).length*0.62)).toFixed(2)+'mm';
window.assetPrint=async function(ids){
  ids=ids||[...sel];
  if(!ids.length){toast('先勾选要打印的物品 Tick the items to print first');return}
  const list=ids.map(id=>assets.find(a=>a.id===id)).filter(Boolean);
  try{let inner='';for(const a of list){const c=catOf(a.category_id);
      inner+=`<div class="lb"><div class="qr">${await qrSvg(ASSET_BASE+'?a='+encodeURIComponent(a.code))}</div><div class="tx"><div class="cd" style="font-size:${cdSize(a.code)}">${esc(a.code)}</div><div class="zh">${esc(c.name_zh)}</div><div class="en">${esc(c.name_en)}</div><div class="ft">TK Store</div></div></div>`}
    printHtml(inner);
  }catch(e){toast('❌ 二维码组件加载失败，请检查网络 QR library failed to load')}
};
window.assetPrintTest=async function(){
  try{printHtml(`<div class="lb test"><div class="qr">${await qrSvg(ASSET_BASE+'?a=TEST-000')}</div><div class="tx"><div class="cd" style="font-size:${cdSize('TEST-000')}">TEST-000</div><div class="zh">测试 40×30</div><div class="en">Test label</div><div class="ft">黑框应刚好在边上</div></div></div>`)}
  catch(e){toast('❌ 二维码组件加载失败，请检查网络 QR library failed to load')}
};

/* ---------------- 手机扫码盘点页（单独做成手机能用的样子）---------------- */
let scanStream=null,scanTimer=null,scanCur=null;
function scanStop(){if(scanTimer){cancelAnimationFrame(scanTimer);scanTimer=null}if(scanStream){scanStream.getTracks().forEach(t=>t.stop());scanStream=null}}
window.assetScanClose=()=>{scanStop();const o=document.getElementById('asScan');if(o)o.remove();if(currentTab==='assets')refresh()};
window.assetScan=function(code){
  if(!canEdit())return;
  let o=document.getElementById('asScan');if(!o){o=document.createElement('div');o.id='asScan';o.className='as-scan';document.body.appendChild(o)}
  if(code)scanShow(code);else scanHome();
};
function scanHead(){const cs=checkStat();return `<div class="as-scan-top"><div><b>📋 本周盘点 Weekly check</b><div class="as-scan-sub">已看到 Seen ${cs.seen.length}/${cs.need.length}</div></div><button class="as-scan-x" onclick="assetScanClose()">✕ 关闭 Close</button></div>`}
function scanHome(msg){
  scanStop();scanCur=null;const o=document.getElementById('asScan');if(!o)return;const cs=checkStat();
  o.innerHTML=scanHead()+`<div class="as-scan-body">
    ${msg?`<div class="as-scan-msg">${msg}</div>`:''}
    <div class="as-cam"><video id="asVideo" playsinline muted></video><div class="as-cam-hint" id="asCamHint">📷 正在打开相机… Opening camera…</div></div>
    <div class="as-scan-sub" style="margin:8px 0 4px">对准贴纸上的二维码 · Point at the QR on the label</div>
    <div style="display:flex;gap:6px"><input type="text" id="asCode" placeholder="或输入编号 Or type code, e.g. LP-001" style="flex:1;text-transform:uppercase" onkeydown="if(event.key==='Enter')assetScanType()"><button class="as-btn" onclick="assetScanType()">查 Go</button></div>
    ${cs.miss.length?`<div class="as-scan-sub" style="margin-top:14px">这周还没看到 Not seen yet（${cs.miss.length}）</div><div class="as-miss">${cs.miss.map(a=>`<button onclick="assetScan('${esc(a.code)}')">${esc(a.code)}<span>${esc(a.holder||'—')}</span></button>`).join('')}</div>`:`<div class="as-scan-msg ok" style="margin-top:14px">✅ 本周全部盘点完 All checked this week</div>`}
  </div>`;
  scanStart();
}
window.assetScanType=()=>{const v=(document.getElementById('asCode').value||'').trim().toUpperCase();if(v)scanShow(v)};
async function scanStart(){
  const hint=()=>document.getElementById('asCamHint');
  try{await loadScriptOnce(SCAN_LIB);
    scanStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}});
    const v=document.getElementById('asVideo');if(!v){scanStop();return}
    v.srcObject=scanStream;await v.play();if(hint())hint().style.display='none';
    const cv=document.createElement('canvas'),ctx=cv.getContext('2d',{willReadFrequently:true});
    const tick=()=>{if(!scanStream)return;
      if(v.readyState>=2&&v.videoWidth){const w=Math.min(640,v.videoWidth),h=Math.round(v.videoHeight*w/v.videoWidth);cv.width=w;cv.height=h;ctx.drawImage(v,0,0,w,h);
        const r=jsQR(ctx.getImageData(0,0,w,h).data,w,h,{inversionAttempts:'dontInvert'});
        if(r&&r.data){const m=r.data.match(/[?&]a=([A-Za-z]+-\d+)/)||r.data.match(/^([A-Za-z]+-\d+)$/);if(m){if(navigator.vibrate)navigator.vibrate(80);scanShow(decodeURIComponent(m[1]).toUpperCase());return}}}
      scanTimer=requestAnimationFrame(tick)};
    tick();
  }catch(e){if(hint())hint().innerHTML='📷 打不开相机，可以直接输入编号<br>Camera not available — type the code below'}
}
function scanShow(code){
  scanStop();const o=document.getElementById('asScan');if(!o)return;
  const a=assets.find(x=>x.code===code);
  if(!a){scanHome(`❌ 找不到编号 Not found：<b>${esc(code)}</b>`);return}
  scanCur=a.id;const c=catOf(a.category_id),seen=seenWeek.has(a.id);
  o.innerHTML=scanHead()+`<div class="as-scan-body">
    <div class="as-item"><div class="as-item-code">${esc(a.code)}</div><div class="as-scan-sub">${esc(c.name_zh)} ${esc(c.name_en)} · ${esc(a.brand_model||'')}</div>
      ${seen?'<div class="as-scan-msg ok" style="margin-top:8px">这周已经盘点过 Already checked this week</div>':''}
      <div class="as-rec"><div class="as-scan-sub">记录上 Recorded</div>在 <b>${esc(a.holder||'—')}</b> 手上<div class="as-scan-sub">${esc(a.location||'—')} · ${ST[a.status]?ST[a.status].zh+' '+ST[a.status].en:''}${(a.store_ids||[]).length?' · '+storeNames(a.store_ids).map(esc).join('、'):''}</div></div></div>
    <div id="asFix" style="display:none">
      <label class="as-scan-sub">现在实际在谁手上 Actually with *</label><input type="text" id="asFixHolder" list="asHolders2">${dl('asHolders2',holderList())}
      <label class="as-scan-sub">实际放在哪 Actual place</label><input type="text" id="asFixPlace" list="asPlaces2" value="${esc(a.location||'')}">${dl('asPlaces2',placeList())}
      <label class="as-scan-sub">备注 Note</label><input type="text" id="asFixNote">
      <button class="as-btn pri" id="asFixSave" onclick="assetScanFix()">💾 保存更正 Save correction</button></div>
    <div id="asBtns"><button class="as-btn pri big" onclick="assetScanOk()">✓ 对 Correct</button>
      <button class="as-btn" onclick="document.getElementById('asFix').style.display='block';document.getElementById('asBtns').style.display='none'">✗ 不对，现在在别人手上 / 别的地方 Wrong</button></div>
    <button class="as-btn" style="margin-top:14px" onclick="scanHomeNext()">📷 扫下一个 Next</button>
  </div>`;
}
window.scanHomeNext=()=>scanHome();
window.assetScanOk=async function(){
  const id=scanCur;if(!id)return;
  try{const r=await sb.rpc('tks_asset_act',{p_asset:id,p_kind:'check',p_holder:null,p_location:null,p_status:null,p_store_ids:null,p_brand_model:null,p_serial_no:null,p_bought_on:null,p_note:null,p_photo_url:null,...who()});
    if(rpcErr(r)||!r||!r.id)throw new Error((r&&r.message)||'save failed');
    seenWeek.add(id);scanHome(`✅ ${esc(r.code)} 已盘点 Checked`);
  }catch(e){toast('❌ '+e.message)}
};
window.assetScanFix=async function(){
  const id=scanCur;if(!id)return;const h=document.getElementById('asFixHolder').value.trim();
  if(!h){toast('请填实际在谁手上 Please fill in the person');return}
  const b=document.getElementById('asFixSave');b.disabled=true;
  try{const r=await sb.rpc('tks_asset_act',{p_asset:id,p_kind:'check_fix',p_holder:h,p_location:document.getElementById('asFixPlace').value,p_status:null,p_store_ids:null,p_brand_model:null,p_serial_no:null,p_bought_on:null,p_note:document.getElementById('asFixNote').value,p_photo_url:null,...who()});
    if(rpcErr(r)||!r||!r.id)throw new Error((r&&r.message)||'save failed');
    const i=assets.findIndex(x=>x.id===id);if(i>=0)assets[i]=r;seenWeek.add(id);scanHome(`✅ ${esc(r.code)} 已更正 Corrected → ${esc(r.holder||'')}`);
  }catch(e){toast('❌ '+e.message);b.disabled=false}
};

})();
