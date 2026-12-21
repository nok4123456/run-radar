const {plain}=require('./sources')
const {reason}=require('./monitor')
const {isoAt}=require('./site/state')
const catalogue=require('./entry-sources.json')
const local=require('./local-evidence.json')
const methods={
  werun:['WeRun','按賽日、距離及起步時間讀取各組報名狀態。個人同隊制唔一致時顯示部分開放。'],
  four:['迷你四徑','按分站名稱讀取暫定截止日期，唔套用系列期限。'],
  sportsoho:['Sportsoho','核對本屆表格。只有下一步按鈕唔代表所選組別有位。'],
  joymiles:['Joymiles','核對本屆報名期同名額，排除倒數器隱藏嘅到期文字。'],
  jotform:['Jotform','核對活動日期、報名欄位同截止日期。'],
  raceresults:['RaceResults','核對單站賽日、距離及報名期限。'],
  girls:['大會專頁','核對當屆 10 公里組別及香港時間截止公告。'],
  green:['綠色力量','核對開始日期及額滿即止條款。'],
  wild:['Wildtrek','核對羊初三本屆公告，排除系列其他賽事。'],
  coast:['AVOHK','核對本屆中國海岸馬拉松網上報名公告。'],
  ground:['The Ground','核對公眾四人組嘅剩餘名額標記。']
}
function requireMatch(ok){if(!ok)throw Error('Page changed');return ok}
const pad=n=>String(n).padStart(2,'0')
const date=(y,m,d)=>[y,pad(m),pad(d)].join('-')
const cn=day=>day.split('-').map((x,i)=>Number(x)+['年','月','日'][i]).join('')
const dayOf=s=>date(...s.match(/\d+/g))
function checkPeriod(v,r){
  for(const s of [v.begin,v.end].filter(Boolean)){
    const d=s.slice(0,10)
    if(!/^\d{4}-\d\d-\d\d(?:T(?:[01]\d|2[0-3]):[0-5]\d)?$/.test(s)||!Number.isFinite(Date.parse(d))||
       new Date(d).toISOString().slice(0,10)!==d||d>r.date)throw Error('Invalid dates')
  }
  if(v.begin&&v.end&&v.begin>(v.end.length===10?v.end+'T23:59':v.end))throw Error('Invalid dates')
  return v
}
function weRun(t,r,s){
  const rows=[...t.matchAll(/(\d+(?:\.\d+)?)\s*km\s+週.\s+(\d{4}年\d+月\d+日)\s*·\s*\d\d:\d\d\s+起步時間\s+(\d\d:\d\d)\s+報名截止\s+(\d{4}\/\d\d\/\d\d)\s+(報名中|已額滿|名額已滿|已截止|報名已截止|尚未開放|即將開放)/gi)]
    .filter(m=>+m[1]===(s.distance||r.km)&&m[2]===cn(r.date)&&(!r.start||m[3]===r.start))
  requireMatch(rows.length)
  const ends=new Set(rows.map(m=>m[4].replaceAll('/','-')))
  requireMatch(ends.size===1)
  const end=rows[0][4].replaceAll('/','-')
  const period=t.match(/報名開始\s+(\d{4}-\d\d-\d\d \d\d:\d\d)\s+報名截止\s+(\d{4}-\d\d-\d\d \d\d:\d\d)/)
  const states=new Set(rows.map(m=>m[5]==='報名中'?'open':/滿/.test(m[5])?'full':/截止/.test(m[5])?'closed':'future'))
  const kind=states.size===1?[...states][0]:states.has('open')?'partial':'closed'
  const result={kind,end}
  if(period&&period[2].startsWith(end)){
    result.begin=period[1].replace(' ','T')
    result.end=period[2].replace(' ','T')
  }
  if(kind==='future')requireMatch(result.begin)
  return result
}
function sportForm(t,r){
  if(/(?:報名表|立即報名)\s*(?:活動)?名額已滿/.test(t))return {kind:'full'}
  if(/報名已截止|報名已結束|已截止報名/.test(t))return {kind:'closed'}
  if(/名額已滿|已額滿|暫停報名/.test(t))throw Error('Ambiguous group status')
  requireMatch(/報名表/.test(t)&&/下一步/.test(t))
  return {kind:'form'}
}
function parseEntry(s,r,html,event=''){
  if(/<title[^>]*>[^<]*(?:Waiting Room|Just a moment)/i.test(html))throw Error('Waiting room')
  const t=plain(html.replace(/<div[^>]+class="elementor-countdown-expire--message"[^>]*>[\s\S]*?<\/div>/gi,''))
  requireMatch(t.includes(s.marker))
  let m
  switch(s.rule){
    case 'werun':return weRun(t,r,s)
    case 'four':{
      const list=requireMatch(t.split(/截止報名日期\s*[(（]暫定[)）]/)[1])
      const day=requireMatch(list.split(s.marker)[1]?.match(/^\s*[:：]\s*(\d{4}年\d+月\d+日)/))
      return {kind:'tentative',end:dayOf(day[1])}
    }
    case 'sportsoho':
      requireMatch(/2027|2026-27/.test(t.slice(0,100))||plain(event).includes(cn(r.date))&&plain(event).includes(s.marker))
      return sportForm(t,r)
    case 'jotform':{
      const when=r.date.split('-').map(Number).join('.')
      requireMatch(t.includes(cn(r.date))||t.includes(when))
      if(/報名已截止|已停止接受報名/.test(t))return {kind:'closed'}
      if(/名額已滿|已額滿/.test(t))throw Error('Ambiguous group status')
      m=t.match(/截止日期\s*Registration Deadline\s*(\d{4}\.\d{1,2}\.\d{1,2})/i)
      if(m&&/登記及付款/.test(t))return {kind:'open',end:dayOf(m[1]),cap:/先到先得/.test(t)}
      requireMatch(/提交報名/.test(t)&&t.toLowerCase().includes(r.km+'km'))
      return {kind:'form'}
    }
    case 'joymiles':
      requireMatch(t.includes(cn(r.date)))
      if(/報名已截止|本活動已截止/.test(t))return {kind:'closed'}
      if(/全部名額已滿|所有組別已額滿/.test(t))return {kind:'full'}
      const start=t.match(/報名開始[：:]\s*(\d{4}年\d+月\d+日)\s*中午(12:\d\d)開始\s*名額有限，額滿即止/)
      if(start&&t.includes(r.km+'公里')&&t.includes('立即報名'))return {kind:'form',begin:dayOf(start[1])+'T'+start[2],cap:true}
      m=requireMatch(t.match(/報名日期[：:]\s*(\d{4}年\d+月\d+日)[－至–-](\d{4}年\d+月\d+日)/))
      requireMatch(/加入購物車/.test(t)&&!/缺貨|售罄|已額滿/.test(t))
      return {kind:'open',begin:dayOf(m[1]),end:dayOf(m[2]),cap:/額滿即止/.test(t)}
    case 'raceresults':{
      const english=t.match(/Registration closes\s+(\d{1,2} [A-Za-z]+ 20\d\d) (\d\d:\d\d)/i)
      if(english){
        const dateOf=text=>new Date(text+' 00:00 GMT').toISOString().slice(0,10)
        const groups=[...t.matchAll(/(\d+(?:\.\d+)?) km (?:([0-9]{1,2} [A-Za-z]+ 20\d\d) )?Starts at (\d\d:\d\d)/g)]
        const single=t.match(/information\s+(\d{1,2} [A-Za-z]+ 20\d\d) Registration closes/i)
        const matches=groups.filter(g=>+g[1]===r.km&&(g[2]?dateOf(g[2])===r.date:single&&dateOf(single[1])===r.date))
        requireMatch(matches.length)
        const end=dateOf(english[1])+'T'+english[2]
        if(/全部組別已額滿|All categories sold out/i.test(t))return {kind:'full'}
        if(/Registration closed|報名已截止/i.test(t))return {kind:'closed'}
        if(/sold out|已額滿/i.test(t))throw Error('Ambiguous group status')
        requireMatch(t.includes('Register Now'))
        if(s.series||groups.some(m=>m[2]&&dateOf(m[2])!==r.date)){
          return {kind:'series',seriesEnd:end,...(end.slice(0,10)<=r.date?{end}:{})}
        }
        return {kind:'open',end}
      }
      requireMatch(t.includes(cn(r.date))||t.includes(r.date)||t.includes(r.date.replaceAll('-','/')))
      requireMatch(new RegExp('(?:^|[^.0-9])'+r.km+'\\s*(?:km?|公里)','i').test(t))
      if(/全部組別已額滿|所有組別已滿/.test(t))return {kind:'full'}
      if(/所有組別已截止/.test(t))return {kind:'closed'}
      m=requireMatch(t.match(/(?:截止報名日期|報名截止日期|Registration Deadline)\s*[:：]?\s*(\d{4}[年/-]\d{1,2}[月/-]\d{1,2})日?(?:\s+(\d\d:\d\d))?/i))
      return {kind:'deadline',end:dayOf(m[1])+(m[2]?'T'+m[2]:'')}
    }
    case 'girls':
      requireMatch(t.includes(cn(r.date))&&/10\s*公里/.test(t))
      if(/報名已截止|報名已結束/.test(t))return {kind:'closed'}
      m=requireMatch(t.match(/報名將於\s*(\d{4}年\d+月\d+日)[，,]\s*(\d\d:\d\d)\s*HKT截止/))
      return {kind:'open',end:dayOf(m[1])+'T'+m[2]}
    case 'green':
      requireMatch(t.includes('2026年10月8日')&&t.includes('活動額滿即止'))
      return {kind:'form',begin:'2026-10-08T10:00',cap:true}
    case 'wild':
      requireMatch(/Feb8,2027/.test(t.replace(/\s/g,''))&&/初三齊開跑 羊年不躺平 現正接受報名/.test(t))
      return {kind:'open'}
    case 'coast':
      requireMatch(/21st Feb 2027/.test(t)&&/Race Entry is Now OPEN/i.test(t))
      return {kind:'open'}
    case 'ground':
      m=requireMatch(t.match(/Public team of 4 Sat 27 Feb.{0,46}?(Spots available|Sold out)/i))
      return {kind:/sold/i.test(m[1])?'full':'open'}
    default:throw Error('Page changed')
  }
}

function keyFor(r){return r.second?.split('/').at(-1)||r.series.replace(/^sl-/,'')}
function sourceFor(r){
  const rule=catalogue.find(s=>s.date===r.date&&s.km.includes(r.km)&&(s.key===keyFor(r)||s.key===r.series))
  if(rule)return rule
  // Reuse the same readers for approved public event URL patterns only.
  for(const url of [r.url,r.apply]){
    const name=r.name.split(' ')[0]
    if(!url||name.length<2)continue
    const base={key:r.series,marker:name,url,discovered:true}
    if(/^https:\/\/werun\.hk\/race\/[a-z0-9_-]{1,80}$/i.test(url))return {...base,rule:'werun'}
    if(/^https:\/\/(?:www\.)?raceresults\.com\.hk\/event\/\d+$/.test(url))return {...base,rule:'raceresults'}
    if(/^https:\/\/(?:www\.)?jotform\.com\/(?:\d+|[\w-]+\/[\w-]+)$/.test(url))return {...base,rule:'jotform'}
    if(/^https:\/\/joymiles\.hk\/(?:product\/)?[\w-]+\/?$/.test(url))return {...base,rule:'joymiles'}
    if(/^https:\/\/[\w-]+\.sportsoho\.com\/(?:zh-hant\/)?form\/enrolment-form$/.test(url))return {...base,rule:'sportsoho'}
  }
}
function curated(r){
  if(r.state==='closed'||r.state==='full'){
    if(!r.list&&r.form)return {kind:r.state,end:r.end}
    return
  }
  if(r.series==='kai')return {kind:'form',cap:true}
  if(r.series==='samaritan')return {kind:r.groupVisible?'open':'form',cap:true}
  if(r.series==='love'||r.series==='pok')return {kind:r.groupVisible?'open':'form',end:r.end}
  if(r.series==='joyful')return {kind:'open',end:r.end,cap:true}
  if(r.proof&&r.end&&r.name.includes('羊咩同行'))return {kind:'open',end:r.end,cap:true}
}
function candidate(r,old,at){
  const saved=local[r.id]
  const sources=[old,saved].filter(x=>x?.date===r.date&&x.km===r.km&&x.entry&&Date.parse(x.entry.at)<=Date.parse(at))
  return sources.map(x=>x.entry).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))[0]
}
function applyEntry(r,v,at){
  // Old evidence can supply dates. It cannot overwrite new closures or a changed race date.
  checkPeriod(v,r)
  const stale=v.at!==at
  r.entry={...v,stale}
  if(stale){
    const conflict=['begin','end'].some(k=>v[k]&&r[k]&&v[k]!==r[k]&&
      !(v[k].startsWith(r[k]+'T')||r[k].startsWith(v[k]+'T')))
    const period={begin:r.begin||v.begin,end:r.end||v.end}
    if(conflict||period.begin&&period.end&&period.begin>(period.end.length===10?period.end+'T23:59':period.end)){
      r.entry.conflict=true
      return
    }
    if(!r.end&&v.end)r.end=v.end
    if(!r.begin&&v.begin)r.begin=v.begin
  }else{
    if(v.end)r.end=v.end
    if(v.begin)r.begin=v.begin
  }
  if(v.kind==='closed'||v.kind==='full'){
    if(!['cancel','postpone'].includes(r.state)&&!(stale&&['full','closed'].includes(r.state)))r.state=v.kind
  }else if(!stale&&r.failed&&v.kind==='open'&&['full','closed'].includes(r.state)){
    delete r.state
  }
  if(!stale){
    r.checked=at
    delete r.failed
  }
}
async function enrichEntries(batch,prior,get,at,audit){
  const pages=new Map()
  const request=(url,direct=false)=>{
    if(!pages.has(url))pages.set(url,Promise.resolve().then(()=>get(url,direct)))
    return pages.get(url)
  }
  async function inspect(r){
    const old=candidate(r,prior.get(r.id),at)
    const s=sourceFor(r)
    if(!s){
      const fact=r.checked===at&&!r.failed&&curated(r)
      if(fact)applyEntry(r,{...fact,at,url:r.form||r.proof||r.url,label:r.form?'大會報名表':'大會公告'},at)
      else if(old&&(r.failed||old.kind==='closed'&&r.state==='closed'))applyEntry(r,old,at)
      return
    }
    const [label,how]=methods[s.rule]
    const info=[r.name,'entry.'+s.rule,how,s.url]
    const id='entry-'+s.key
    if(s.apply)r.apply=s.apply
    else if(['werun','jotform','sportsoho','ground','joymiles','girls','raceresults'].includes(s.rule))r.apply=s.url
    try{
      const html=await request(s.url,!!s.discovered)
      const result=parseEntry(s,r,html,s.event?await request(s.event):'')
      const v=checkPeriod({...result,label,at,url:s.url},r)
      if(old?.end&&!v.end&&['open','form'].includes(v.kind))throw Error('Date missing')
      if(['closed','full'].includes(old?.kind)&&!['closed','full','open'].includes(v.kind))throw Error('Ambiguous group status')
      applyEntry(r,v,at)
      audit.record(id,info,1)
    }catch(e){
      audit.record(id,info,0,reason(e))
      if(old)applyEntry(r,old,at)
    }
  }
  for(const r of batch)if(r.region==='台灣'&&r.failed&&r.list){
    const saved=local[r.id]
    if(saved?.entry?.kind==='deadline'&&saved.date===r.date&&saved.km===r.km&&
        Date.parse(saved.entry.at)>Date.parse(r.checked)&&Date.parse(saved.entry.at)<=Date.parse(at)){
      const {begin,end}=checkPeriod(saved.entry,r)
      Object.assign(r,{begin,end,checked:saved.entry.at})
    }
  }
  const rows=batch.filter(r=>r.region==='香港'&&r.date&&r.date>=isoAt(at).slice(0,10))
  for(let i=0;i<rows.length;i+=4)await Promise.all(rows.slice(i,i+4).map(inspect))
}
module.exports={parseEntry,checkPeriod,enrichEntries,sourceFor,applyEntry}
