const fs=require('node:fs/promises')
const path=require('node:path')
const {feeds,hongKong,taiwan,japan,checkRace}=require('./sources')
const {status,isoAt,km}=require('./site/state')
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
function changes(old,r,at){
  if(!old)return ['新增']
  const diff=[]
  if(old.failed!==r.failed&&r.failed)diff.push('來源未能核實，保留上次資料')
  if(old.failed&&!r.failed)diff.push('恢復核實')
  if(!r.failed&&old.checked){
    const from=status({...old,failed:false},Date.parse(old.checked)),to=status(r,Date.parse(at))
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
    const diff=changes(prior,r,at)
    if(diff.length)log.unshift({id:r.id,at,diff,from:prior?.checked||null})
    all.set(r.id,r)
  }
  const result={version:1,asOf:at,issues,races:[...all.values()],log}
  return verify(result)
}
function fetcher(){
  const cache=new Map()
  return url=>{
    if(!cache.has(url))cache.set(url,(async()=>{
      const response=await fetch(url,{signal:AbortSignal.timeout(12000),headers:{'User-Agent':'RunRadar/1.0 (public event calendar, daily check)'}})
      if(!response.ok)throw Error(String(response.status))
      const s=await response.text()
      if(s.length<500||s.length>10000000)throw Error('Unexpected page length')
      return s
    })())
    return cache.get(url)
  }
}
async function update(previous,get=fetcher(),at=new Date().toISOString()){
  const specs=JSON.parse(await read('races.json'))
  const prior=new Map(previous?.races.map(r=>[r.id,r]))
  const batch=[],issues=[]
  async function check(spec){
    try{
      const r=checkRace(spec,await get(spec.url),spec.form?await get(spec.form):'')
      batch.push({...r,checked:at})
    }catch{
      issues.push(spec.name)
      batch.push({...prior.get(spec.id)||spec,failed:true})
    }
  }
  for(let i=0;i<specs.length;i+=5) await Promise.all(specs.slice(i,i+5).map(check))
  const matched=new Set(specs.map(r=>r.date+'|'+new URL(r.url).hostname+'|'+r.km))
  for(const [key,parse] of Object.entries({hk:hongKong,tw:taiwan,jp:japan})){
    const url=feeds[key]
    const seen=new Set()
    try{
      const found=await parse(await get(url),get)
      if(!found.length)throw Error('Empty feed')
      for(const r of found){
        const host=new URL(r.url).hostname
        if(matched.has(r.date+'|'+host+'|'+r.km)||seen.has(r.id))continue
        seen.add(r.id)
        batch.push({...r,checked:at})
      }
    }catch{issues.push({hk:'Fitz',tw:'運動筆記',jp:'Run Japan'}[key])}
    for(const r of prior.values()) if(r.list===url&&!seen.has(r.id)&&r.date>=isoAt(at).slice(0,10)&&!specs.some(x=>x.id===r.id))batch.push({...r,failed:true})
  }
  if(!batch.some(r=>r.checked===at&&!r.failed&&!r.list))throw Error('All official sources failed')
  return merge(previous,batch.sort((a,b)=>a.id.localeCompare(b.id)),at,[...new Set(issues)])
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
  console.log(data.asOf,data.races.length,'groups. Pending sources',data.issues)
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1})
module.exports={verify,merge,update,build,fetcher}
