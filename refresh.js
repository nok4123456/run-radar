const fs=require('node:fs/promises')
const path=require('node:path')
const {feeds,hongKong,taiwan,japan,checkRace}=require('./sources')
const {status,isoAt}=require('./site/state')
const {monitor,methods,official,reason}=require('./monitor')
const root=__dirname
const read=p=>fs.readFile(path.join(root,p),'utf8')
function verify(data){
  if(data?.version!==1||!Array.isArray(data.log)||!Array.isArray(data.races)||!data.races.length||
      !Number.isFinite(Date.parse(data.asOf))||new Set(data.races.map(x=>x.id)).size!==data.races.length)throw Error('Invalid snapshot')
  for(const r of data.races){
    if(!r.name||!r.id||!r.series||!r.region||!r.km||!r.tags||!r.url?.startsWith('https://'))throw Error('Malformed race')
    for(const key of ['date','begin','end'])if(r[key]&&(!/^\d{4}-\d\d-\d\d(T\d\d:\d\d)?$/.test(r[key])||!Number.isFinite(Date.parse(r[key]))))throw Error('Invalid race date '+r.id)
  }
  return data
}
function changes(old,r,at,previousAt){
  if(!old)return ['新增']
  const diff=[]
  if(old.failed!==r.failed&&r.failed)diff.push('來源未能核實，保留上次資料')
  if(old.failed&&!r.failed)diff.push('恢復核實')
  if(old.entry?.stale!==r.entry?.stale&&old.entry&&r.entry)diff.push(r.entry.stale?'沿用上次報名資料':'報名資料恢復核實')
  if(old.checked){
    const from=status(old,Date.parse(previousAt||old.checked)),to=status(r,Date.parse(at))
    if(from!==to)diff.push((from==='已額滿'&&to==='報名期內'?'重開 · ':'')+from+' → '+to)
  }
  for(const [k,label] of Object.entries({date:'賽日',begin:'開放',end:'截止',fee:'費用',route:'路線',notice:'公告',limit:'時限'})){
    if(old[k]!==r[k])diff.push(label+' '+(old[k]||'待定')+' → '+(r[k]||'待定'))
  }
  return diff
}
function merge(previous,batch,at,issues=[]){
  if(previous){
    verify(previous)
    if(Date.parse(previous.asOf)>Date.parse(at))throw Error('Refuse older snapshot')
  }
  const all=new Map((previous?.races||[]).map(r=>[r.id,r]))
  const log=[...(previous?.log||[])]
  for(const r of batch){
    const prior=all.get(r.id)
    const diff=changes(prior,r,at,previous?.asOf)
    if(diff.length)log.unshift({id:r.id,at,diff,from:prior?.checked||null})
    all.set(r.id,r)
  }
  const result={version:1,asOf:at,issues,races:[...all.values()],log}
  return verify(result)
}
async function download(url,direct=false){
  for(let attempt=0;attempt<2;attempt++){
    try{
      const response=await fetch(url,{redirect:direct?'error':'follow',signal:AbortSignal.timeout(10000),headers:{'User-Agent':'RunRadar/1.1 (public race calendar, daily check)'}})
      if(!response.ok)throw Error(String(response.status))
      if(Number(response.headers.get('content-length'))>10000000)throw Error('Unexpected page length')
      const s=await response.text()
      if(s.length<500||s.length>10000000)throw Error('Unexpected page length')
      return s
    }catch(e){
      if(attempt||!(e.name==='TimeoutError'||/^(fetch failed|50[0234])$/.test(e.message)))throw e
      await new Promise(resolve=>setTimeout(resolve,800))
    }
  }
}
function fetcher(){
  const cache=new Map()
  return (url,direct=false)=>{
    const key=(direct?'direct:':'')+url
    if(!cache.has(key))cache.set(key,download(url,direct))
    return cache.get(key)
  }
}
function validDates(r){
  for(const s of [r.begin,r.end,r.date].filter(Boolean)){
    if(!/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d)?$/.test(s)||!Number.isFinite(Date.parse(s))||
       new Date(s.slice(0,10)).toISOString().slice(0,10)!==s.slice(0,10))return false
  }
  if(r.begin&&r.end&&r.begin>r.end&&r.begin.slice(0,10)!==r.end)return false
  return !r.date||(!r.end||r.end.slice(0,10)<=r.date)&&(!r.begin||r.begin.slice(0,10)<=r.date)
}
async function update(previous,get=fetcher(),at=new Date().toISOString()){
  const specs=JSON.parse(await read('races.json'))
  const prior=new Map(previous?.races.map(r=>[r.id,r]))
  const batch=[],issues=[],audit=monitor(previous,at)
  async function check(spec){
    const key='race-'+spec.series,info=official(spec)
    let step='大會頁'
    try{
      const html=await get(spec.url)
      if(spec.form)step='報名表'
      const form=spec.form?await get(spec.form):''
      step='核對'
      const r=checkRace(spec,html,form)
      if(!validDates(r))throw Error('Invalid dates')
      batch.push({...r,checked:at})
      audit.record(key,info,1)
    }catch(e){
      audit.record(key,info,0,step+' · '+reason(e))
      issues.push(spec.name)
      batch.push({...prior.get(spec.id)||spec,failed:true})
    }
  }
  for(let i=0;i<specs.length;i+=5) await Promise.all(specs.slice(i,i+5).map(check))
  const matched=new Set(specs.map(r=>r.date+'|'+new URL(r.url).hostname+'|'+r.km))
  for(const [key,parse] of Object.entries({hk:hongKong,tw:taiwan,jp:japan})){
    const url=feeds[key]
    const seen=new Set(),warnings=[],info=[...methods[key],url]
    const upcoming=[...prior.values()].filter(r=>r.list===url&&r.date>=isoAt(at).slice(0,10))
    try{
      const html=await get(url).catch(e=>{
        if(key!=='jp')throw e
        warnings.push('首頁 '+reason(e))
        return ''
      })
      const found=await parse(html,get,upcoming,warnings)
      if(!found.length)throw Error('Empty feed')
      for(const r of found){
        if(!validDates(r)){warnings.push('日期矛盾或格式不符');continue}
        const host=new URL(r.url).hostname
        if(matched.has(r.date+'|'+host+'|'+r.km))continue
        if(seen.has(r.id)){
          const first=batch.find(x=>x.id===r.id)
          if(first?.date!==r.date||first?.name!==r.name)warnings.push('同一識別碼對應多場賽事')
          continue
        }
        seen.add(r.id)
        batch.push({...r,checked:at})
      }
    }catch(e){warnings.push(reason(e))}
    if(warnings.length)issues.push(info[0])
    audit.record(key,info,seen.size,[...new Set(warnings)].slice(0,8).join('、'))
    for(const r of prior.values()) if(!r.id.startsWith('sl-')&&r.id!=='walk-5'&&r.list===url&&!seen.has(r.id)&&r.date>=isoAt(at).slice(0,10)&&!specs.some(x=>x.id===r.id))batch.push({...r,failed:true})
  }
  await require('./hongkong').supplement(batch,prior,get,at,issues,audit)
  await require('./entry').enrichEntries(batch,prior,get,at,audit)
  for(let i=batch.length-1;i>=0;i--){
    const row=batch[i],old=prior.get(row.id)
    if(!validDates(row)){
      audit.warn('ics','賽曆日期無效，已隔離異常組別')
      if(old)batch[i]={...old,failed:true}
      else batch.splice(i,1)
      continue
    }
    if(row.entry?.at===at||row.failed||!row.list||!old||old.date!==row.date||row.state==='closed'||row.state==='full')continue
    const lostEnd=old.end&&!row.end&&!row.notice
    const lostStatus=['full','closed'].includes(old.state)&&!row.state
    if(lostEnd||lostStatus){
      batch[i]={...old,failed:true}
      const source=row.second?'labels':row.list===feeds.tw?'tw':row.list===feeds.jp?'jp':'hk'
      audit.warn(source,'部分組別原有嘅截止日期或名額狀態消失')
    }
  }
  await require('./souvenirs').enrichSouvenirs(batch,prior,get,at,audit)
  const report=audit.report(batch)
  for(const s of report.sources)if(s.problem)issues.push(s.name)
  if(!batch.some(r=>r.checked===at&&!r.failed&&!r.list&&r.date)){
    if(require.main===module)console.error('Last publication preserved',JSON.stringify(report.runs[0]))
    throw Error('All official sources failed')
  }
  const result=merge(previous,batch.sort((a,b)=>a.id.localeCompare(b.id)),at,[...new Set(issues)])
  result.monitor=report
  return result
}
async function build(data,folder=path.join(root,'public')){
  verify(data)
  const json=JSON.stringify(data)
  const [html,css,js,shared,art]=await Promise.all(['index.html','style.css','app.js','state.js','harbour.svg'].map(p=>read('site/'+p)))
  const parts={CSS:css,ART:art,DATA:json.replaceAll('<','\\u003c'),CODE:(shared+'\n'+js).replace(/<\/script/gi,'<\\/script')}
  await fs.mkdir(folder,{recursive:true})
  await fs.writeFile(path.join(folder,'index.html'),html.replace(/@@(\w+)@@/g,(_,k)=>parts[k]))
  await fs.writeFile(path.join(folder,'history.json'),json)
}
async function main(){
  const previous=verify(JSON.parse(await read('previous.json')))
  const data=await update(previous)
  await build(data)
  console.log(JSON.stringify(data.monitor.runs[0]))
  console.log(data.asOf,data.races.length,'groups. Pending sources',data.issues)
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1})
module.exports={verify,merge,update,build,fetcher}
