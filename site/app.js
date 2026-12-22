'use strict'
const $=s=>document.querySelector(s), data=JSON.parse($('#data').textContent)
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;")
const icons={heart:'M20.8 4.6a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z',pin:'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 0-6 0 3 3 0 0 0 6 0Z',search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5',filter:'M3 6h4m4 0h10M3 18h11m4 0h3M11 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM18 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',right:'m9 5 7 7-7 7',close:'M5 5l14 14M19 5 5 19',calendar:'M3 5h18v16H3zM3 10h18M8 3v4m8-4v4',list:'M3 5h2m4 0h12M3 12h2m4 0h12M3 19h2m4 0h12',log:'M3 11a9 9 0 1 1 2 7M3 4v7h6m3-4v6l4 2',share:'M12 15V2m-5 5 5-5 5 5M5 11H3v10h18V11h-2'}
const icon=(k,n=18,fill=false)=>`<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="${fill?'currentColor':'none'}" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[k]}"/></svg>`
const save=(k,v)=>{try{localStorage.setItem('radar.'+k,JSON.stringify(v))}catch{}}
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem('radar.'+k))??d}catch{return d}}
const saved=new Set(load('saved',[])), modal=$('#modal'), races=data.races.filter(r=>!r.redirect), byId=new Map(data.races.map(r=>[r.id,r]))
const today=()=>isoAt(Date.now()).slice(0,10), md=t=>t?.slice(5,10).replace('-','/'), stamp=t=>isoAt(t).replace('T',' '),old=t=>!t||Date.now()-Date.parse(t)>36*3600000
const done=r=>['已額滿','已截止','已完結','取消'].includes(status(r))
const when=(t,r)=>!t?'待公布':t.length===10?t+'（鐘點未公布）':isoAt(instant(t,r)).replace('T',' ')+(offset(r)===9?' 香港 ／ '+t.replace('T',' ')+' 當地':'')
const hkDate=(t,r)=>t.length===10?t:isoAt(instant(t,r)).slice(0,10)
const gap=r=>r.end?Math.round((Date.parse(hkDate(r.end,r))-Date.parse(today()))/86400000):Infinity
const soon=r=>withinPeriod(r)&&r.date&&gap(r)>=0&&gap(r)<=14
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
const months=Array.from({length:12},(_,i)=>'2027-'+String(i+1).padStart(2,'0'))
const nav={list:'賽事總覽',calendar:'賽事月曆',log:'更新紀錄'}
const tabs=['全部','香港','海外旅跑','主題跑','越野跑','紀念品','其他距離','待公布']
const timeLabel=r=>r.limit?pace(r)+' / km':r.suggest?'大會建議時間':''
function deadline(r){
  if(r.watchMonth)return '上屆 '+Number(r.watchMonth.slice(-2))+' 月 · 今年未公布'
  if(!r.date)return r.notice?'新公告待核實':'追蹤下一屆'
  if(status(r)==='已額滿')return r.end?'原定 '+md(r.end)+' 截止':'名額已滿'
  if(status(r)==='已截止'&&!r.end)return '已停止報名'
  if(status(r)==='即將開放')return md(hkDate(r.begin,r))+' 開放'
  if(!r.entry?.conflict&&r.entry?.kind==='series')return r.end?'系列 '+md(r.end)+' 截止':'單站期限未公布'
  if(r.end){
    const hk=r.end.length===10?r.end:isoAt(instant(r.end,r))
    const text=hk.slice(0,10).replaceAll('-','/')+(hk.length>10?' '+hk.slice(11):'')
    const prefix=r.entry?.conflict?'待核實 ':r.entry?.kind==='tentative'?'暫定 ':''
    return prefix+text+(prefix?'':' 截止')
  }
  if(r.entry?.cap||r.method==='額滿即止')return '額滿即止'
  if(r.entry?.kind==='form')return '未確認組別餘額'
  if(r.notice)return '見分站公告'
  if(r.failed)return '上次資料 · 待核實'
  if(r.state==='listed')return '未確認組別餘額'
  if(r.entry?.kind==='open')return '截止日未公布'
  return '報名期限待核實'
}
function evidence(r){
  const v=r.entry
  if(!r.date)return ''
  const label=v?.label||(r.proof&&r.end?'大會公告':r.list?'公開賽曆':r.form?'報名表':'大會資料')
  const time=v?.at||r.checked
  if(v?.conflict)return '日期有變 · 待核實'
  return (staleEntry(r)?'上次 · ':'')+label+(time?' · '+md(isoAt(time)):'')
}
function entrySummary(r){
  const v=r.entry
  if(!r.date)return ''
  const whenChecked=v?.at||r.checked
  const last=staleEntry(r)||!whenChecked
  const label=v?.label||(r.list?'賽曆':'大會資料')
  const details={
    open:'已見大會或平台報名資料，可能提早額滿。',
    series:'報名平台列有此站及組別。系列期限唔等同單站截止日，請先確認所選組別。',
    tentative:'大會只公布暫定截止日，實際截止同餘額待核實。',
    partial:'同一距離有部分組別已停止報名，請核對個人或隊制。',
    form:'報名入口可開，未確認所選組別仲有位。',
    deadline:'已見報名期限，餘額待核實。',
    full:'所選組別已額滿，原定截止日不再適用。',
    closed:'報名已截止。'
  }
  const message=v?.conflict?'新資料同上次報名紀錄嘅日期唔一致，現列出新資料，請向大會確認。':status(r)==='已截止'?'報名已截止。':status(r)==='已額滿'?details.full:details[v?.kind]||
    (r.state==='listed'?'賽曆列為報名中，未能確認組別餘額。':r.list?'尚未從報名平台確認組別狀態。':'餘額以大會為準。')
  return '<section class="entryBox"><b>'+esc(label)+'</b> · '+esc(whenChecked?(last?'上次核對 ':'核對於 ')+stamp(whenChecked):'未有核對時間')+
    '<p>'+esc((last&&!v?.conflict?'沿用上次資料，請重查。':'')+message)+'</p>'+
    (v?.cap&&r.end?'<p>名額有限，額滿即止。</p>':'')+
    (v?.kind==='open'&&r.end&&!v.end?'<p>截止時間取自賽曆，請向大會確認。</p>':'')+
    (v?link(v.url,'查看核對來源'):'')+'</section>'
}
function row(r){
  return `<article class="row"><div class="day"><b>${md(r.date)||(r.watchMonth?Number(r.watchMonth.slice(-2))+'月':'待定')}</b>${dayLabel(r.date)||(r.watchMonth?'上屆':'2027')}</div>
  <div><h3><button data-open="${esc(r.id)}">${title(r)}</button></h3>
  <div class="meta"><span class="pin">${icon('pin',14)}${esc(r.region)} · ${esc(r.place)}</span>${tags(r)}${giftTag(r)}</div></div>
  <div class="limit">${r.limit?'<b>'+r.limit+' 分鐘</b>':r.suggest?'<b>建議 '+r.suggest+' 分</b>':'時限待核實'}<small>${timeLabel(r)|| (r.list?'賽曆資料':'查看大會資料')}</small></div>
  <div class="end">${badge(r)}<small>${esc(deadline(r))}</small>${r.date?'<small class="sourceStamp">'+esc(evidence(r))+'</small>':''}</div>
  ${book(r)}<span class="go">${icon('right',17)}</span></article>`
}
function matches(r){
  if(tab==='紀念品'&&!r.souvenirs)return false
  if(view==='saved'&&!saved.has(r.id))return false
  if(tab==='其他距離'&&(r.region!=='香港'||[5,10,21.0975,42.195].includes(r.km)||r.km>=8&&r.km<=11))return false
  if(tab==='香港'&&r.region!=='香港'||tab==='海外旅跑'&&r.region==='香港'||tab==='主題跑'&&!r.tags.includes('主題')||tab==='越野跑'&&!r.tags.includes('越野')||tab==='待公布'&&r.date||tab==='即將截止'&&!soon(r)||tab==='報名期內'&&status(r)!==tab)return false
  const d=$('#dist').value,c=$('#region').value,q=$('#search').value.trim().toLowerCase()
  if(d&&(d==='8–11K'?r.km<8||r.km>11:d!==km(r))||c&&r.region!==c)return false
  if(!(view==='calendar'&&mode==='報名日')&&f.month!==defaults.month&&!(r.date||r.watchMonth||'').startsWith(f.month)||f.style!==defaults.style&&!r.tags.includes(f.style))return false
  if(f.terrain!==defaults.terrain&&(f.terrain==='越野')!==r.tags.includes('越野'))return false
  if(f.cut!==defaults.cut&&!(r.limit>=parseInt(f.cut)))return false
  if(f.exact&&(!r.limit||!f.target||budget(r,+f.target)<0))return false
  if(f.stage!==defaults.stage&&(f.stage==='未截止'?!withinPeriod(r):f.stage!==status(r)))return false
  return !q||[r.name,r.group,r.region,r.place,r.original,r.route,km(r),r.tags,...Object.values(r.souvenirs?.items||{})].join(' ').toLowerCase().includes(q)
}
function rank(r){
  return (done(r)?1000:!r.date?400:0)+(r.km===10?0:r.km>11?120:35)+(r.list?45:0)+(r.tags.includes('越野')?100:0)+(r.tags.includes('競技')?17:0)+(r.tags.includes('休閒')?0:10)+(r.region==='香港'?0:6)+(r.limit>=120?0:r.limit>=100?5:12)+(status(r)==='待核實'?10:0)
}
const dateOrder=(a,b)=>(a.date||'z').localeCompare(b.date||'z')
const compare=(a,b)=>order==='比賽日期'?dateOrder(a,b):order==='最快截止'?Number(done(a))-Number(done(b))||gap(a)-gap(b)||dateOrder(a,b):rank(a)-rank(b)||gap(a)-gap(b)||dateOrder(a,b)
const opening=()=>races.filter(r=>status(r)==='報名期內').length
function render(){
  const insideLog=view==='log'||view==='health'
  const current=insideLog?'log':view
  $('#nav').innerHTML=Object.entries(nav).map(([k,v])=>`<button class="${current===k?'sel':''}" data-view="${k}" aria-pressed="${current===k}">${icon(k,16)}${v}</button>`).join('')
  $('#saved').innerHTML=icon('heart')+'我的收藏 <b>'+saved.size+'</b>'
  $('#saved').classList.toggle('sel',view==='saved')
  $('#hero').hidden=view!=='list'
  $('#quick').innerHTML=[['報名期內',opening()],['即將截止',races.filter(soon).length],['待公布',races.filter(r=>!r.date).length]].map(([label,num])=>`<button data-quick="${label}"><strong>${num}</strong>${label}</button>`).join('')
  const delayed=old(data.asOf)
  $('#asOf').className=delayed?'stale':''
  $('#asOf').textContent=(delayed?'資料可能已過期 · ':'')+'更新於 '+stamp(data.asOf)+(data.issues.length?' · 部分未核實':'')
  $('#logLink').hidden=insideLog
  $('#tabs').hidden=$('#controls').hidden=insideLog
  $('#tabs').innerHTML=tabs.map(t=>`<button data-tab="${t}" aria-pressed="${t===tab}" class="${t===tab?'sel':''}">${t}</button>`).join('')
  results()
}
function results(){
  const out=$('#content')
  if(view==='health'){out.innerHTML=sourceHealth();return}
  if(view==='log'){out.innerHTML=updates();return}
  const filters=Object.keys(defaults).filter(k=>defaults[k]!==f[k])
  $('#filter').classList.toggle('on',!!filters.length)
  $('#active').innerHTML=(!tabs.includes(tab)?`<button data-tab="全部">${tab} ×</button>`:'')+filters.map(k=>`<button data-clear="${k}">${esc(k==='target'?'10K '+f[k]+' 分鐘':k==='exact'?'時限足夠':f[k])} ×</button>`).join('')+((filters.length||$('#dist').value||$('#region').value||$('#search').value)?'<button id="reset">重設</button>':'')
  const all=races.filter(matches).sort(compare)
  const hk=tab==='香港'||tab==='其他距離'||$('#region').value==='香港'
  const monthBar=hk?hkMonths():''
  if(view==='calendar'){out.innerHTML=monthBar+calendar(all);return}
  const label=view==='saved'?'我的收藏':tab==='全部'?'探索賽事':tab
  out.innerHTML=monthBar+`<div class="bar"><h2>${label}<small aria-live="polite">${all.length} 個組別</small></h2><select id="sort" aria-label="排序">${select(['推薦排序','最快截止','比賽日期'],order)}</select></div>`+
  ((hk&&f.month!==defaults.month)?monthList(all):(all.length?'<div class="list">'+all.slice(0,max).map(row).join('')+'</div>':empty()))+(all.length>max&&!(hk&&f.month!==defaults.month)?`<button class="smallBtn more" id="more">顯示更多 · 尚餘 ${all.length-max} 個組別</button>`:'')
}
const empty=()=>`<div class="empty panel"><p>${view==='saved'&&!saved.size?'撳賽事旁邊嘅心形，就可以喺呢部裝置收藏。':'暫時未有符合條件嘅賽事。'}</p><button class="link" data-view="list">返回全部賽事</button></div>`
function hkMonths(){
  const has=(m,key)=>races.some(r=>r.region==='香港'&&r[key]?.startsWith(m))
  const active=view==='calendar'?month:f.month
  return '<section class="season" aria-label="香港全年賽事"><div class="strip">'+
    (view==='calendar'?'':'<button data-month="" aria-pressed="'+(active===defaults.month)+'">全年</button>')+
    months.map((m,i)=>'<button data-month="'+m+'" aria-pressed="'+(m===active)+'">'+(i+1)+'月<small>'+(has(m,'date')?'有賽事':has(m,'watchMonth')?'上屆':'未見')+'</small></button>').join('')+
    '</div><p>香港全年概覽 · 「上屆」只供參考，未有新一屆日期。距離及狀態篩選套用於下方清單。</p></section>'
}
function watchPanel(all,m){
  const list=all.filter(r=>r.watchMonth===m)
  return list.length?'<h3 class="section">往屆同月 · 2027 待公布</h3><div class="list">'+list.map(row).join('')+'</div>':''
}
function monthList(all){
  const dated=all.filter(r=>r.date)
  return (dated.length?'<div class="list">'+dated.map(row).join('')+'</div>':'<p class="panel empty">呢個月未有符合條件嘅已公布賽事。</p>')+watchPanel(all,f.month)
}
function calendar(all){
  const [y,m]=month.split('-').map(Number),days=new Date(y,m,0).getDate(),pad=n=>String(n).padStart(2,'0')
  const events=[]
  for(const r of all){
    const last=staleEntry(r)&&!r.entry?.conflict?'上次資料 · ':''
    const list=mode==='比賽日'?[['比賽',r.date]]:[[last+(r.entry?.conflict?'開放待核實':'開放'),r.begin],[last+cutoffLabel(r),r.end],...(r.steps||[])]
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
    <div class="panel">${events.map(({r,d,what})=>`<div class="item">${md(d)} · ${esc(what)}　<button data-open="${esc(r.id)}">${title(r)} · ${km(r)}</button></div>`).join('')||'<p class="empty">本月未有符合條件嘅日期。</p>'}</div>`+(!chosen&&mode==='比賽日'?watchPanel(all,month):'')
}
function raceHistory(r){
  const events=data.log.filter(e=>e.id===r.id)
  return events.map(e=>`<p>${stamp(e.at)}　${esc(e.diff.join(' · '))}${e.from&&e.diff.some(d=>d.endsWith('→ 已額滿'))?'<br>上次核實於 '+stamp(e.from)+'，確實額滿時間未明。':''}</p>`).join('')
}
function sourceHealth(){
  const audit=data.monitor
  const back='<button class="link" data-view="log">← 更新紀錄</button>'
  if(!audit?.runs?.length)return back+'<p class="empty">呢份舊快照未有來源紀錄。</p>'
  const {sources,runs}=audit
  const broken=sources.filter(s=>s.problem),priority=broken.filter(s=>s.streak>=3)
  const unknown=races.filter(r=>r.date&&r.date>=today()&&!r.failed&&!r.entry?.stale&&!r.end&&!done(r)&&r.state!=='postpone')
  const stale=races.filter(r=>(r.failed||r.entry?.stale)&&r.date>=today())
  const stampOr=t=>t?stamp(t):'未有紀錄'
  function source(s){
    const state=s.streak>=3?'優先跟進':s.problem?'要檢查':'正常'
    const label=s.problem?s.problem:s.count+' 項 · 最近成功 '+stampOr(s.lastGood)
    return '<details class="source"><summary><span class="signal '+(s.streak>=3?'alert':s.problem?'watch':'')+'">'+state+'</span><span><b>'+esc(s.name)+'</b><small>'+esc(label)+'</small></span></summary>'+
      '<div class="method"><code>'+esc(s.rule)+'</code><p>'+esc(s.how)+'</p>'+
      (s.problem?'<p>連續 '+s.streak+' 次異常 · 本次讀到 '+s.count+' 項<br>最近成功 '+stampOr(s.lastGood)+'</p>':'')+
      (s.lastBad&&!s.problem?'<p>上次異常 '+stampOr(s.lastBad)+' · '+esc(s.lastReason)+'</p>':'')+
      link(s.url,'查閱來源')+'</div></details>'
  }
  function group(label,rows,desc){
    return '<details class="queue panel"><summary>'+label+' · '+rows.length+' 組</summary><p class="desc">'+desc+'</p>'+
      rows.slice().sort(dateOrder).map(r=>'<button data-open="'+esc(r.id)+'">'+md(r.date)+'　'+title(r)+' · '+esc(km(r))+'</button>').join('')+'</details>'
  }
  function run(entry){
    return '<details class="source"><summary><span class="signal '+(entry.errors.length?'watch':'')+'">'+(entry.errors.length?entry.errors.length+' 異常':'正常')+'</span><span><b>'+stamp(entry.at)+'</b><small>'+entry.checked+' 項檢查 · 新增 '+entry.added+' 個組別</small></span></summary>'+
      '<div class="method">'+(entry.errors.map(e=>'<p>'+esc(e.name)+' · '+esc(e.reason)+'</p>').join('')||'全部來源檢查通過。')+'</div></details>'
  }
  const stat=(n,name)=>'<div><b>'+n+'</b><span>'+name+'</span></div>'
  return '<section class="health">'+back+'<div class="bar"><h2>來源檢查與擷取規則</h2></div>'+
    '<div class="metrics">'+stat(sources.length-broken.length,'正常')+stat(broken.length,'有異常')+stat(priority.length,'優先跟進')+stat(runs[0].added,'新增組別')+'</div>'+
    '<p class="desc">香港時間 · 上次發布 '+stamp(data.asOf)+'。連續 3 次異常會標為優先跟進。數量比上次正常少一半時亦會提示（至少 6 項起計）。</p>'+
    (old(data.asOf)?'<p class="late">已超過 36 小時未更新，請查看排程。</p>':'')+
    '<h3>待核對資料</h3>'+group('更新失敗，保留舊資料',stale,'重試成功前，請直接查閱大會頁面。')+
    group('未有確實截止日期',unknown,'包括額滿即止、只列出報名狀態，或者仍未搵到限期嘅賽事。')+
    '<h3>擷取規則</h3><p class="desc">撳開查看方法、來源同最近一次成功時間。各規則按賽事、組別或公告計數，會有重疊。正常只代表讀到指定欄位。</p>'+
    '<div class="panel">'+sources.map(source).join('')+'</div>'+
    '<h3>近 30 日紀錄</h3><p class="desc">只收錄已發布嘅檢查，最多 90 次。整次執行失敗或冇執行，請查 '+link('https://github.com/nok4123456/run-radar/actions/workflows/pages.yml','GitHub Actions')+'。</p>'+
    '<div class="panel">'+runs.map(run).join('')+'</div></section>'
}
function updates(){
  const days=[...new Set([today(),...data.log.map(e=>stamp(e.at).slice(0,10))])]
  const day=logDay||today(),events=data.log.filter(e=>stamp(e.at).startsWith(day)&&(logKind==='全部變動'||e.diff.join(' ').includes(logKind)))
  return `<div class="bar"><h2>每日更新紀錄</h2><div class="switch"><select aria-label="日期" id="logDay">${select(days,day)}</select><select aria-label="變動" id="logKind">${select(['全部變動','新增','額滿','重開','截止','延期','取消'],logKind)}</select></div></div>
    <a class="checklink" href="#sources">來源檢查與擷取規則 <span>查看紀錄 →</span></a>
    <p class="desc">${data.issues.length?'來源需要檢查 · '+esc(data.issues.join('、')):'按香港日期顯示。首次收錄日未必係開放報名日。'}</p>
    <h3 class="section">${events.length} 項變動</h3><div class="panel">${events.map(e=>{const r=byId.get(e.id);return `<div class="item"><button data-open="${esc(r.id)}">${title(r)} · ${km(r)}</button><span>${stamp(e.at).slice(-5)}　${esc(e.diff.join(' · '))}</span></div>`}).join('')||`<p class="empty">${day>stamp(data.asOf).slice(0,10)?'今日未完成更新。':'未見符合條件嘅變動。'}</p>`}</div>`
}
function show(heading,body,actions=''){
  if(!modal.open)lastFocus=document.activeElement
  modal.innerHTML=`<div class="heading"><h2 id="dialogTitle">${heading}</h2><button class="close" id="close" aria-label="關閉">${icon('close',24)}</button></div><div class="detail">${body}</div>${actions?'<div class="actions">'+actions+'</div>':''}`
  modal.showModal();modal.scrollTop=0;$('#close').focus()
}
function prefs(){
  const fields={month:[defaults.month,...months],style:[defaults.style,'休閒','競技','慈善','主題','娛樂','越野'],terrain:[defaults.terrain,'非越野類','越野'],cut:[defaults.cut,'90 分鐘或以上','100 分鐘或以上','120 分鐘或以上','150 分鐘或以上'],stage:[defaults.stage,'未截止','報名期內','上次報名中','日期未截止','部分開放','表格可開','上次表格可開','分站待核實','暫定截止','額滿即止','即將開放','賽曆登記期','待核實','待公布','已截止','已額滿','已完結']}
  const labels=['比賽月份','賽事性質','路面分類','完賽時限','報名狀態']
  show('篩選賽事',`<form id="prefs"><div class="grid">${Object.keys(fields).map((k,i)=>`<label class="field">${labels[i]}<select name="${k}">${select(fields[k],f[k])}</select></label>`).join('')}
  <label class="field">預計 10K 分鐘<input type="number" name="target" value="${esc(f.target)}" min="20" max="600" placeholder="例如 120"></label></div>
  <label class="check"><input type="checkbox" name="exact" ${f.exact?'checked':''}> 只睇時限足夠嘅組別</label><p>按相同配速推算各距離，不計爬升、起跑延誤及中途截跑。只儲存喺呢個瀏覽器。</p></form>`,'<button class="share" id="reset">重設</button><button class="primary" form="prefs">套用篩選</button>')
}
const fact=(a,b)=>`<div class="fact"><span>${esc(a)}</span><b>${esc(b)}</b></div>`
function giftTag(r){
  const n=r.souvenirs?.photos?.length
  return r.souvenirs?'<span class="tag giftTag">紀念品'+(n?' · '+n+' 圖':'')+'</span>':''
}
function giftPanel(r){
  if(!r.date)return ''
  const s=r.souvenirs
  if(!s)return '<h3>紀念品</h3><p>未有核實嘅組別清單，請睇'+link(r.url,'大會資料')+'</p>'
  const labels={pack:'參賽包',finish:'完賽禮',extra:'領取條件',buy:'另行加購'}
  const lines=Object.entries(labels).map(([k,label])=>s.items[k]?
    '<div class="giftLine '+k+'"><dt>'+label+'</dt><dd>'+esc(s.items[k])+'</dd></div>':'').join('')
  const photos=s.photos.filter(([,src])=>/^https:\/\//.test(src))
  const gallery=rows=>'<div class="giftGrid">'+rows.map(([name,url])=>
    '<a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'" aria-label="開啟大會原圖 · '+esc(name)+'">'+
    '<img alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" src="'+esc(url)+'">'+
    '<span>'+esc(name)+' ↗</span></a>').join('')+'</div>'
  const last=s.stale||old(s.at)
  return '<section class="gifts" aria-label="賽事紀念品"><h3>紀念品'+(photos.length?' <small>撳圖放大 ↗</small>':'')+'</h3>'+
    (last?'<p class="giftNotice">上次資料 · 今次未能核實，請以大會最新公布為準。</p>':'')+
    '<dl>'+lines+'</dl>'+(photos.length?gallery(photos.slice(0,4)):'')+
    (photos.length>4?'<details><summary>再睇 '+(photos.length-4)+' 張官方圖片</summary>'+gallery(photos.slice(4))+'</details>':'')+
    '<p class="giftSource">'+link(s.url,'大會資料')+(s.gallery?link(s.gallery,'紀念品圖集'):'')+
    '<span>'+(last?'上次核對 ':'來源核對 ')+esc(md(isoAt(s.at)))+'</span></p></section>'
}
// Keep the label and organiser link accessible if an external image disappears.
modal.addEventListener('error',e=>{
  if(!e.target.matches?.('.giftGrid img'))return
  const card=e.target.parentElement
  card.href=card.closest('.gifts').querySelector('.giftSource a:last-of-type').href
  card.setAttribute('aria-label','圖片未能載入，查看大會資料 · '+card.textContent)
  const fallback=document.createElement('small')
  fallback.textContent='圖未能載入 · 睇大會頁'
  e.target.replaceWith(fallback)
},true)
function detail(r){
  const delta=r.limit&&f.target?budget(r,Number(f.target)):null
  const cutoff=r.limit?r.limit+' 分鐘 · '+pace(r)+' / km':r.suggest?'建議 '+r.suggest+' 分鐘，實際時限待核實':'未核實'
  const historyText=r.heat||r.last||'未有可靠嘅往屆組別額滿時間或抽籤數據。'
  show(title(r),`<div class="tags">${badge(r)}${tags(r)}</div>
    <p>${esc(r.original||'')} ${esc(r.region)} · ${esc(r.place)}</p>
    ${entrySummary(r)}
    ${r.watchMonth?'<p>只供參考 · 距離與月份來自往屆，唔代表 2027 年已定賽期。</p>':''}
    ${r.notice?'<p>'+esc(r.notice)+'</p>':''}
    <div class="facts">
    ${fact('比賽日期',r.date?r.date+' '+dayLabel(r.date)+' '+(r.start?r.start+' 當地':''):'待公布')}
    ${fact('報名方式',r.method||'見報名頁')}
    ${r.begin?fact('開放',when(r.begin,r)):''}
    ${fact(r.end?cutoffLabel(r):'截止',r.end?when(r.end,r):done(r)?status(r):r.entry?.cap||r.method==='額滿即止'?'額滿即止':'未公布或待核實')}
    ${(r.steps||[]).map(([k,v])=>fact(k,when(v,r))).join('')}
    ${fact('費用',r.fee||'見報名頁')+fact('完賽時限',cutoff)}
    </div>
    ${delta===null?'':`<p><b>按你嘅配速，${delta===0?'剛好達到時限，未有緩衝':delta>0?'有 '+delta+' 分鐘緩衝':'超時 '+(-delta)+' 分鐘'}。</b></p>`}
    ${r.limit&&!f.target?'<button class="link" id="pace">設定預計時間，計算緩衝 →</button>':''}
    ${giftPanel(r)}
    <h3>路線與出發</h3><p>${esc(r.route||r.place+' · 詳細路線、爬升及中途關門請查大會資料。')}</p>
    ${r.note?'<p>'+esc(r.note)+'</p>':''}${link(r.map,'路線及詳情')}
    ${r.region!=='香港'?'<h3>旅跑安排</h3><p>'+esc(r.travel||'出發前請向主辦方核對海外報名渠道、付款方式、當地收件要求及最遲領包時間。')+'</p>':''}
    <h3>搶手程度與紀錄</h3><p>${esc(historyText)}</p>${link(r.proof,r.watchMonth||r.last||r.heat?'往屆來源':'截止公告')}${raceHistory(r)}
    <h3>資料來源</h3><p>時間以香港時間顯示。未列鐘點請提前報名。</p>

    ${link(r.url,r.list?'賽事資料':'大會資料')}${link(r.list,r.list===r.second?'起跑線賽曆':'賽曆來源')}${r.list!==r.second?link(r.second,'起跑線核對'):''}
    <p id="shareMsg" role="status"></p>`,
    book(r)+`<button class="share" data-share="${esc(r.id)}">${icon('share')}分享</button>`+link(r.form||r.apply||r.url,done(r)||!r.date?'查看來源':r.form||r.apply?'查看報名':'賽事詳情','primary'))
}
function syncHash(){
  const id=location.hash.slice(1),r=byId.get(id)
  if(id==='sources'){
    if(modal.open)modal.close()
    view='health';render();window.scrollTo(0,0);return
  }
  if(!id&&view==='health'&&!modal.open){view='log';render();return}
  if(id==='hk-deadlines'||id==='souvenirs'){
    f={...defaults,target:f.target};chosen=''
    for(const k of ['search','region','dist'])$('#'+k).value=''
    view='list';tab=id==='souvenirs'?'紀念品':'香港'
    order=id==='souvenirs'?'推薦排序':'最快截止';max=100;render();historyReplace()
    requestAnimationFrame(()=>$('#content .bar')?.scrollIntoView({block:'start'}))
    return
  }
  if(/^hk-(0[1-9]|1[0-2])$/.test(id)){
    tab='香港';view='list';f={...defaults,month:'2027-'+id.slice(3)};month=f.month;render();historyReplace();return
  }
  if(r)detail(r.redirect?byId.get(r.redirect):r)
  else if(modal.open)modal.close()
}
function closeModal(){
  if(location.hash)historyReplace()
  modal.close()
}
function historyReplace(){window.history.replaceState(null,'',location.href.split('#')[0]+(view==='health'?'#sources':''))}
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
  if('month' in d){f.month=d.month||defaults.month;month=d.month||month;chosen='';max=18;render();return}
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
    show('資料來源與限制',`<p>賽事資料按組別整理，優先採用大會資料及報名表。香港另參考 ${link('https://www.startline.hk/2027','起跑線')} 同 ${link('https://fitz.hk/hksports-timetable/','Fitz')}，台灣參考 ${link('https://running.biji.co/index.php?q=competition','運動筆記')}，日本參考 ${link('https://runjapan.jp/','Run Japan')} 嘅首頁及地區賽曆。澳門及韓國目前追蹤指定大會。</p><p>推薦排序優先考慮 10K、休閒、香港及較寬鬆嘅時限。組別分類屬編輯判斷。未標越野嘅賽事亦可能有斜路。</p><p>每日檢查部分公開頁面，並非實時庫存。「賽曆登記期」按平台日期或公開報名狀態顯示。「未截止」只收錄有明確期限或報名證據嘅項目。暫定日期、只見入口同沿用舊資料嘅項目都會分開標記。未能核實嘅名額、時間及路線請向大會查詢。往屆熱度只供參考。</p><p>收藏同設定只喺本機保留。本站唔會代辦報名或收取費用。</p>`);return
  }
  if(d.view||['home','saved'].includes(b.id)){
    if(view==='health'){view='log';historyReplace();window.scrollTo(0,0)}
    e.preventDefault();view=d.view||(b.id==='saved'?'saved':'list');tab='全部';chosen='';logDay=''
    if(b.id==='home'||b.closest('.empty'))reset()
    if(view==='calendar'&&f.month!==defaults.month)month=f.month
  }else if(d.quick){reset();tab=d.quick;order='最快截止'}
  else if(d.tab){tab=d.tab;chosen='';if(view!=='calendar')f.month=defaults.month;if(tab==='待公布'&&view==='calendar')view='list'}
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
