'use strict'
const $=s=>document.querySelector(s), data=JSON.parse($('#data').textContent)
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;")
const icons={heart:'M20.8 4.6a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z',pin:'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 0-6 0 3 3 0 0 0 6 0Z',search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5',filter:'M3 6h4m4 0h10M3 18h11m4 0h3M11 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM18 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',right:'m9 5 7 7-7 7',close:'M5 5l14 14M19 5 5 19',calendar:'M3 5h18v16H3zM3 10h18M8 3v4m8-4v4',list:'M3 5h2m4 0h12M3 12h2m4 0h12M3 19h2m4 0h12',log:'M3 11a9 9 0 1 1 2 7M3 4v7h6m3-4v6l4 2',share:'M12 15V2m-5 5 5-5 5 5M5 11H3v10h18V11h-2'}
const icon=(k,n=18,fill=false)=>`<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="${fill?'currentColor':'none'}" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[k]}"/></svg>`
const save=(k,v)=>{try{localStorage.setItem('radar.'+k,JSON.stringify(v))}catch{}}
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem('radar.'+k))??d}catch{return d}}
const saved=new Set(load('saved',[])), modal=$('#modal'), races=data.races, byId=new Map(races.map(r=>[r.id,r]))
const today=()=>isoAt(Date.now()).slice(0,10), md=t=>t?.slice(5,10).replace('-','/'), stamp=t=>isoAt(t).replace('T',' '),old=t=>!t||Date.now()-Date.parse(t)>36*3600000
const done=r=>['已額滿','已截止','已完結','取消'].includes(status(r))
const when=(t,r)=>!t?'待公布':t.length===10?t+'（鐘點未公布）':isoAt(instant(t,r)).replace('T',' ')+(offset(r)===9?' 香港 ／ '+t.replace('T',' ')+' 當地':'')
const hkDate=(t,r)=>t.length===10?t:isoAt(instant(t,r)).slice(0,10)
const gap=r=>r.end?Math.round((Date.parse(hkDate(r.end,r))-Date.parse(today()))/86400000):Infinity
const soon=r=>!r.failed&&!done(r)&&r.date&&gap(r)>=0&&gap(r)<=14
const badge=r=>`<span class="badge ${done(r)?'':soon(r)?'warm':status(r)==='報名期內'?'good':'cold'}">${status(r)}</span>`
const dayLabel=d=>d?'星期'+'日一二三四五六'[new Date(d).getUTCDay()]:''
const title=r=>esc(r.name)+(r.group?' <small>· '+esc(r.group)+'</small>':'')
const chip=t=>`<span class="tag">${esc(t)}</span>`
const tags=r=>`<span class="tag dist">${km(r)}</span>`+r.tags.map(chip).join('')
const book=r=>`<button class="book ${saved.has(r.id)?'on':''}" data-save="${esc(r.id)}" aria-label="收藏 ${esc(r.name)} ${km(r)}" aria-pressed="${saved.has(r.id)}">${icon('heart',21,saved.has(r.id))}</button>`
const link=(url,text,css='link')=>/^https:\/\//.test(url||'')?`<a class="${css}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)} ↗</a>`:''
const select=(opts,val)=>opts.map(k=>`<option ${k===val?'selected':''}>${esc(k)}</option>`).join('')
const defaults={month:'所有月份',style:'所有性質',terrain:'所有路面',cut:'所有時限',stage:'所有狀態',target:'',exact:false}
let f={...defaults,...load('settings',{})}, tab='全部',view='list',order='推薦排序',max=18,month='2027-01',mode='比賽日',chosen='',logDay='',logKind='全部變動',lastFocus
const months=[...new Set(races.filter(r=>r.date).map(r=>r.date.slice(0,7)))].sort()
const nav={list:'賽事總覽',calendar:'賽事月曆',log:'更新紀錄'}
const tabs=['全部','香港','海外旅跑','主題跑','越野跑','待公布']
const timeLabel=r=>r.limit?pace(r)+' / km':r.suggest?'大會建議時間':''
function deadline(r){
  if(!r.date)return r.notice?'新公告待核實':'追蹤下一屆'
  if(status(r)==='已額滿')return '以報名頁為準'
  if(status(r)==='即將開放')return md(hkDate(r.begin,r))+' 開放'
  if(r.failed)return '最新狀態待核實'
  if(!r.end)return r.method||'截止日期待核實'
  const g=gap(r)
  return md(hkDate(r.end,r))+' 截止'+(done(r)||g>60?'':g===0?' · 今日':g>0?' · 餘 '+g+' 日':'')
}
function row(r){
  return `<article class="row"><div class="day"><b>${md(r.date)||'待定'}</b>${dayLabel(r.date)||'2027'}</div>
  <div><h3><button data-open="${esc(r.id)}">${title(r)}</button></h3>
  <div class="meta"><span class="pin">${icon('pin',14)}${esc(r.region)} · ${esc(r.place)}</span>${tags(r)}</div></div>
  <div class="limit">${r.limit?'<b>'+r.limit+' 分鐘</b>':r.suggest?'<b>建議 '+r.suggest+' 分</b>':'時限待核實'}<small>${timeLabel(r)|| (r.list?'賽曆資料':'查看大會資料')}</small></div>
  <div class="end">${badge(r)}<small>${esc(deadline(r))}</small></div>
  ${book(r)}<span class="go">${icon('right',17)}</span></article>`
}
function matches(r){
  if(view==='saved'&&!saved.has(r.id))return false
  if(tab==='香港'&&r.region!=='香港'||tab==='海外旅跑'&&r.region==='香港'||tab==='主題跑'&&!r.tags.includes('主題')||tab==='越野跑'&&!r.tags.includes('越野')||tab==='待公布'&&r.date||tab==='即將截止'&&!soon(r)||tab==='報名期內'&&status(r)!==tab)return false
  const d=$('#dist').value,c=$('#region').value,q=$('#search').value.trim().toLowerCase()
  if(d&&(d==='8–11K'?r.km<8||r.km>11:d!==km(r))||c&&r.region!==c)return false
  if(f.month!==defaults.month&&!r.date.startsWith(f.month)||f.style!==defaults.style&&!r.tags.includes(f.style))return false
  if(f.terrain!==defaults.terrain&&(f.terrain==='越野')!==r.tags.includes('越野'))return false
  if(f.cut!==defaults.cut&&!(r.limit>=parseInt(f.cut)))return false
  if(f.exact&&(!r.limit||!f.target||budget(r,+f.target)<0))return false
  if(f.stage!==defaults.stage&&(f.stage==='未截止'?done(r)||!r.date:f.stage!==status(r)))return false
  return !q||[r.name,r.group,r.region,r.place,r.original,r.route,km(r),r.tags].join(' ').toLowerCase().includes(q)
}
function rank(r){
  return (done(r)?1000:!r.date?400:0)+(r.km===10?0:r.km>11?120:35)+(r.list?45:0)+(r.tags.includes('越野')?100:0)+(r.tags.includes('競技')?17:0)+(r.tags.includes('休閒')?0:10)+(r.region==='香港'?0:6)+(r.limit>=120?0:r.limit>=100?5:12)+(status(r)==='待核實'?10:0)
}
const dateOrder=(a,b)=>(a.date||'z').localeCompare(b.date||'z')
const compare=(a,b)=>order==='比賽日期'?dateOrder(a,b):order==='最快截止'?Number(done(a))-Number(done(b))||gap(a)-gap(b)||dateOrder(a,b):rank(a)-rank(b)||gap(a)-gap(b)||dateOrder(a,b)
const opening=()=>races.filter(r=>status(r)==='報名期內').length
function render(){
  $('#nav').innerHTML=Object.entries(nav).map(([k,v])=>`<button class="${view===k?'sel':''}" data-view="${k}" aria-pressed="${view===k}">${icon(k,16)}${v}</button>`).join('')
  $('#saved').innerHTML=icon('heart')+'我的收藏 <b>'+saved.size+'</b>'
  $('#saved').classList.toggle('sel',view==='saved')
  $('#hero').hidden=view!=='list'
  $('#quick').innerHTML=[['報名期內',opening()],['即將截止',races.filter(soon).length],['待公布',races.filter(r=>!r.date).length]].map(([label,num])=>`<button data-quick="${label}"><strong>${num}</strong>${label}</button>`).join('')
  const delayed=old(data.asOf)
  $('#asOf').className=delayed?'stale':''
  $('#asOf').textContent=(delayed?'資料可能已過期 · ':'')+'更新於 '+stamp(data.asOf)+(data.issues.length?' · 部分未核實':'')
  $('#logLink').hidden=view==='log'
  $('#tabs').hidden=$('#controls').hidden=view==='log'
  $('#tabs').innerHTML=tabs.map(t=>`<button data-tab="${t}" aria-pressed="${t===tab}" class="${t===tab?'sel':''}">${t}</button>`).join('')
  results()
}
function results(){
  const out=$('#content')
  if(view==='log'){out.innerHTML=updates();return}
  const filters=Object.keys(defaults).filter(k=>defaults[k]!==f[k])
  $('#filter').classList.toggle('on',!!filters.length)
  $('#active').innerHTML=(!tabs.includes(tab)?`<button data-tab="全部">${tab} ×</button>`:'')+filters.map(k=>`<button data-clear="${k}">${esc(k==='target'?'10K '+f[k]+' 分鐘':k==='exact'?'時限足夠':f[k])} ×</button>`).join('')+((filters.length||$('#dist').value||$('#region').value||$('#search').value)?'<button id="reset">重設</button>':'')
  const all=races.filter(matches).sort(compare)
  if(view==='calendar'){out.innerHTML=calendar(all);return}
  const label=view==='saved'?'我的收藏':tab==='全部'?'探索賽事':tab
  out.innerHTML=`<div class="bar"><h2>${label}<small aria-live="polite">${all.length} 個組別</small></h2><select id="sort" aria-label="排序">${select(['推薦排序','最快截止','比賽日期'],order)}</select></div>`+
  (all.length?'<div class="list">'+all.slice(0,max).map(row).join('')+'</div>':empty())+(all.length>max?`<button class="smallBtn more" id="more">顯示更多 · 尚餘 ${all.length-max} 個組別</button>`:'')
}
const empty=()=>`<div class="empty panel"><p>${view==='saved'&&!saved.size?'撳賽事旁邊嘅心形，就可以喺呢部裝置收藏。':'暫時未有符合條件嘅賽事。'}</p><button class="link" data-view="list">返回全部賽事</button></div>`
function calendar(all){
  const [y,m]=month.split('-').map(Number),days=new Date(y,m,0).getDate(),pad=n=>String(n).padStart(2,'0')
  const events=[]
  for(const r of all){
    const list=mode==='比賽日'?[['比賽',r.date]]:[['開放',r.begin],['截止',r.end],...(r.steps||[])]
    for(const [what,t] of list)if(t){
      const d=t.length===10?t:isoAt(instant(t,r)).slice(0,10)
      if(d.startsWith(month)&&(!chosen||d===chosen))events.push({r,d,what})
    }
  }
  events.sort((a,b)=>a.d.localeCompare(b.d))
  const cells=Array(new Date(y,m-1,1).getDay()).fill('<span></span>')
  for(let i=1;i<=days;i++){
    const d=month+'-'+pad(i),n=all.filter(r=>mode==='比賽日'?r.date===d:[r.begin,r.end,...(r.steps||[]).map(e=>e[1])].some(t=>t&&(t.length===10?t:isoAt(instant(t,r)).slice(0,10))===d)).length
    cells.push(`<button data-day="${d}" ${!n?'disabled':''} class="${chosen===d?'chosen':''}">${i}${n?'<small>'+n+' 組</small>':''}</button>`)
  }
  return `<div class="bar"><div class="switch"><button data-move="-1" aria-label="上一月">‹</button><b>${y} 年 ${m} 月</b><button data-move="1" aria-label="下一月">›</button></div><div class="switch">${['比賽日','報名日'].map(t=>`<button data-mode="${t}" class="${mode===t?'sel':''}">${t}</button>`).join('')}</div></div>
    <div class="panel week">${Array.from('日一二三四五六',x=>'<strong>'+x+'</strong>').join('')+cells.join('')}</div>
    <div class="bar"><h2>${chosen||'本月'} · ${mode}</h2>${chosen?'<button data-day="">顯示全月</button>':''}</div>
    <div class="panel">${events.map(({r,d,what})=>`<div class="item">${md(d)} · ${what}　<button data-open="${esc(r.id)}">${title(r)} · ${km(r)}</button></div>`).join('')||'<p class="empty">本月未有符合條件嘅日期。</p>'}</div>`
}
function raceHistory(r){
  const events=data.log.filter(e=>e.id===r.id)
  return events.map(e=>`<p>${stamp(e.at)}　${esc(e.diff.join(' · '))}${e.from&&e.diff.some(d=>d.endsWith('→ 已額滿'))?'<br>上次核實於 '+stamp(e.from)+'，確實額滿時間未明。':''}</p>`).join('')
}
function updates(){
  const days=[...new Set([today(),...data.log.map(e=>stamp(e.at).slice(0,10))])]
  const day=logDay||today(),events=data.log.filter(e=>stamp(e.at).startsWith(day)&&(logKind==='全部變動'||e.diff.join(' ').includes(logKind)))
  return `<div class="bar"><h2>每日更新紀錄</h2><div class="switch"><select aria-label="日期" id="logDay">${select(days,day)}</select><select aria-label="變動" id="logKind">${select(['全部變動','新增','額滿','重開','截止','延期','取消'],logKind)}</select></div></div>
    <p class="desc">${data.issues.length?'未能核實，保留上次資料 · '+esc(data.issues.join('、')):'按香港日期顯示。首次收錄日未必係開放報名日。'}</p>
    <h3 class="section">${events.length} 項變動</h3><div class="panel">${events.map(e=>{const r=byId.get(e.id);return `<div class="item"><button data-open="${esc(r.id)}">${title(r)} · ${km(r)}</button><span>${stamp(e.at).slice(-5)}　${esc(e.diff.join(' · '))}</span></div>`}).join('')||`<p class="empty">${day>stamp(data.asOf).slice(0,10)?'今日未完成更新。':'未見符合條件嘅變動。'}</p>`}</div>`
}
function show(heading,body,actions=''){
  if(!modal.open)lastFocus=document.activeElement
  modal.innerHTML=`<div class="heading"><h2 id="dialogTitle">${heading}</h2><button class="close" id="close" aria-label="關閉">${icon('close',24)}</button></div><div class="detail">${body}</div>${actions?'<div class="actions">'+actions+'</div>':''}`
  modal.showModal();modal.scrollTop=0;$('#close').focus()
}
function prefs(){
  const fields={month:[defaults.month,...months],style:[defaults.style,'休閒','競技','慈善','主題','娛樂','越野'],terrain:[defaults.terrain,'非越野類','越野'],cut:[defaults.cut,'90 分鐘或以上','100 分鐘或以上','120 分鐘或以上','150 分鐘或以上'],stage:[defaults.stage,'未截止','報名期內','額滿即止','即將開放','賽曆登記期','待核實','待公布','已截止','已額滿','已完結']}
  const labels=['比賽月份','賽事性質','路面分類','完賽時限','報名狀態']
  show('篩選賽事',`<form id="prefs"><div class="grid">${Object.keys(fields).map((k,i)=>`<label class="field">${labels[i]}<select name="${k}">${select(fields[k],f[k])}</select></label>`).join('')}
  <label class="field">預計 10K 分鐘<input type="number" name="target" value="${esc(f.target)}" min="20" max="600" placeholder="例如 120"></label></div>
  <label class="check"><input type="checkbox" name="exact" ${f.exact?'checked':''}> 只睇時限足夠嘅組別</label><p>按相同配速推算各距離，不計爬升、起跑延誤及中途截跑。只儲存喺呢個瀏覽器。</p></form>`,'<button class="share" id="reset">重設</button><button class="primary" form="prefs">套用篩選</button>')
}
const fact=(a,b)=>`<div class="fact"><span>${esc(a)}</span><b>${esc(b)}</b></div>`
function detail(r){
  const delta=r.limit&&f.target?budget(r,Number(f.target)):null
  const cutoff=r.limit?r.limit+' 分鐘 · '+pace(r)+' / km':r.suggest?'建議 '+r.suggest+' 分鐘，實際時限待核實':'未核實'
  const historyText=r.heat||r.last||'未有可靠嘅往屆組別額滿時間或抽籤數據。'
  show(title(r),`<div class="tags">${badge(r)}${tags(r)}</div>
    <p>${esc(r.original||'')} ${esc(r.region)} · ${esc(r.place)}</p>
    ${r.failed||old(r.checked)?'<p class="badge warm">未能取得最新資料，請到大會網站確認。</p>':''}
    ${r.notice?'<p>'+esc(r.notice)+'</p>':''}
    <div class="facts">
    ${fact('比賽日期',r.date?r.date+' '+dayLabel(r.date)+' '+(r.start?r.start+' 當地':''):'待公布')}
    ${fact('報名方式',r.method||'見報名頁')}
    ${r.begin?fact('開放',when(r.begin,r)):''}
    ${fact('截止',r.end?when(r.end,r):r.method?'額滿即止':'未公布或待核實')}
    ${(r.steps||[]).map(([k,v])=>fact(k,when(v,r))).join('')}
    ${fact('費用',r.fee||'見報名頁')+fact('完賽時限',cutoff)}
    </div>
    ${delta===null?'':`<p><b>按你嘅配速，${delta===0?'剛好達到時限，未有緩衝':delta>0?'有 '+delta+' 分鐘緩衝':'超時 '+(-delta)+' 分鐘'}。</b></p>`}
    ${r.limit&&!f.target?'<button class="link" id="pace">設定預計時間，計算緩衝 →</button>':''}
    <h3>路線與出發</h3><p>${esc(r.route||r.place+' · 詳細路線、爬升及中途關門請查大會資料。')}</p>
    ${r.note?'<p>'+esc(r.note)+'</p>':''}${link(r.map,'路線及詳情')}
    ${r.region!=='香港'?'<h3>旅跑安排</h3><p>'+esc(r.travel||'出發前請向主辦方核對海外報名渠道、付款方式、當地收件要求及最遲領包時間。')+'</p>':''}
    <h3>搶手程度與紀錄</h3><p>${esc(historyText)}</p>${link(r.proof,'往屆來源')}${raceHistory(r)}
    <h3>資料來源</h3><p>${r.checked?'上次讀取 '+stamp(r.checked):'待核實'} · 香港時間</p>
    <p>${r.list?'此組別按公開賽曆收錄，截止及餘額請向主辦方確認。':'報名期內仍有機會提早額滿。日期如無鐘點，請提前報名。'}</p>
    ${link(r.url,r.list?'賽事資料':'大會資料')}${link(r.list,'賽曆來源')}
    <p id="shareMsg" role="status"></p>`,
    book(r)+`<button class="share" data-share="${esc(r.id)}">${icon('share')}分享</button>`+link(r.form||r.apply||r.url,done(r)||!r.date?'查看來源':r.form||r.apply?'查看報名':'賽事詳情','primary'))
}
function syncHash(){
  const id=location.hash.slice(1),r=byId.get(id)
  if(r)detail(r)
  else if(modal.open)modal.close()
}
function closeModal(){
  if(location.hash)historyReplace()
  modal.close()
}
function historyReplace(){window.history.replaceState(null,'',location.href.split('#')[0])}
function reset(){
  f={...defaults};save('settings',f);tab='全部';order='推薦排序';chosen=''
  for(const k of ['search','region','dist'])$('#'+k).value=''
}
function applySettings(){
  save('settings',f);max=18;chosen=''
  if(f.month!==defaults.month)month=f.month
  render()
}
async function shareRace(id){
  const url=location.href.split('#')[0]+'#'+id
  try{
    if(location.protocol==='file:'){ $('#shareMsg').textContent='離線檔案未有公開連結，可分享大會資料。';return }
    if(navigator.share)await navigator.share({title:byId.get(id).name,url})
    else{await navigator.clipboard.writeText(url);$('#shareMsg').textContent='賽事連結已複製。';$('#shareMsg').scrollIntoView({block:'center'})}
  }catch(e){if(e.name!=='AbortError')window.prompt('複製賽事連結',url)}
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button,a')
  if(!b)return
  const d=b.dataset
  if(d.open){location.hash=d.open;return}
  if(d.save){
    saved.has(d.save)?saved.delete(d.save):saved.add(d.save);save('saved',[...saved])
    const focusModal=modal.open
    if(focusModal)b.outerHTML=book(byId.get(d.save))
    render()
    ;(focusModal?modal:document).querySelector('[data-save="'+CSS.escape(d.save)+'"]')?.focus({preventScroll:true})
    return
  }
  if(d.share){shareRace(d.share);return}
  if(b.id==='close'){closeModal();return}
  if(b.id==='pace'||b.id==='filter'){if(location.hash)historyReplace();prefs();return}
  if(b.id==='about'){
    show('資料來源與限制',`<p>賽事資料按組別整理，優先採用大會資料及報名表。香港另參考 ${link('https://fitz.hk/hksports-timetable/','Fitz')}，台灣參考 ${link('https://running.biji.co/index.php?q=competition','運動筆記')}，日本參考 ${link('https://runjapan.jp/','Run Japan')}。澳門及韓國目前追蹤指定大會。</p><p>推薦排序優先考慮 10K、休閒、香港及較寬鬆嘅時限。組別分類屬編輯判斷。未標越野嘅賽事亦可能有斜路。</p><p>每日檢查部分公開頁面，並非實時庫存。賽曆登記期只代表平台列出嘅日期。未能核實嘅名額、時間及路線請向大會查詢。往屆熱度只供參考。</p><p>收藏同設定只喺本機保留。本站唔會代辦報名或收取費用。</p>`);return
  }
  if(d.view||['home','saved'].includes(b.id)){
    e.preventDefault();view=d.view||(b.id==='saved'?'saved':'list');tab='全部';chosen='';logDay=''
    if(b.id==='home'||b.closest('.empty'))reset()
    if(view==='calendar'&&f.month!==defaults.month)month=f.month
  }else if(d.quick){reset();tab=d.quick;order='最快截止'}
  else if(d.tab){tab=d.tab;chosen='';if(tab==='待公布'&&view==='calendar')view='list'}
  else if(d.clear){f[d.clear]=defaults[d.clear];if(d.clear==='target')f.exact=false;applySettings();return}
  else if(b.id==='reset'){reset();if(modal.open)closeModal()}
  else if(d.move){const date=new Date(month+'-01');date.setUTCMonth(date.getUTCMonth()+Number(d.move));month=date.toISOString().slice(0,7);chosen='';f.month=defaults.month;save('settings',f)}
  else if(d.mode){mode=d.mode;chosen=''}
  else if('day' in d)chosen=chosen===d.day?'':d.day
  else if(b.id==='more'){max+=24;results();return}
  else return
  max=18;render()
  if(d.tab){$('#tabs .sel')?.focus({preventScroll:true});$('#tabs .sel')?.scrollIntoView({block:'nearest',inline:'nearest'})}
})
document.addEventListener('submit',e=>{
  if(e.target.id!=='prefs')return
  e.preventDefault()
  const values=Object.fromEntries(new FormData(e.target))
  if(values.exact&&!values.target){const i=e.target.elements.target;i.required=true;i.reportValidity();return}
  f={...defaults,...values,exact:!!values.exact};closeModal();applySettings()
})
document.addEventListener('change',e=>{
  const el=e.target
  if(el.closest('dialog'))return
  if(el.id==='sort')order=el.value
  if(el.id==='logDay')logDay=el.value
  if(el.id==='logKind')logKind=el.value
  if(['sort','logDay','logKind','dist','region'].includes(el.id)){max=18;chosen='';results()}
})
$('#search').oninput=()=>{max=18;chosen='';results()}
$('#searchLabel').insertAdjacentHTML('afterbegin',icon('search',20))
$('#filter').insertAdjacentHTML('afterbegin',icon('filter',19))
$('#saved').dataset.view='saved'
modal.onclose=()=>{if(location.hash)historyReplace();if(lastFocus?.isConnected)lastFocus.focus({preventScroll:true})}
modal.onclick=e=>{if(e.target===modal&&e.target.getBoundingClientRect().x>e.clientX)closeModal()}
window.addEventListener('hashchange',syncHash)
render();syncHash()
