const {isoAt}=require('./site/state')
const {plain}=require('./sources')
const annual='https://www.startline.hk/2027'
const calendar='https://www.startline.hk/calendar.ics'
const {monitor,methods}=require('./monitor')
const officialNews='https://www.acthk.org/p/11-news'
const unicef='https://run.unicef.org.hk/powerun/zh'
const meta=require('./hk-extra.json')

function local(raw){
  const p=raw.match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)\d\d(Z?))?$/)
  if(!p)return ''
  const d=p[1]+'-'+p[2]+'-'+p[3]
  if(!p[4])return d
  const t=d+'T'+p[4]+':'+p[5]
  return p[6]?isoAt(t+'Z'):t
}
function statuses(html){
  const result=new Map()
  for(const m of html.matchAll(/<a\b[^>]*href="\/events\/([a-z0-9-]+)"[^>]*>([\s\S]*?)<\/a>/g)){
    const label=plain(m[2]).match(/已額滿|已截止|報名中|報名狀態未確認/)?.[0]
    if(label)result.set(m[1],label)
  }
  return result
}
function events(ics,html){
  const result=new Map(),states=html instanceof Map?html:statuses(html)
  for(const part of ics.replace(/\r?\n[ \t]/g,'').split('BEGIN:VEVENT').slice(1)){
    const fields={}
    for(const row of part.split('BEGIN:VALARM')[0].split(/\r?\n/)){
      const m=row.match(/^([A-Z]+)(?:;[^:]+)?:(.*)$/)
      if(m)fields[m[1]]=m[2]
    }
    const key=fields.URL?.match(/^https:\/\/www\.startline\.hk\/events\/([a-z0-9-]+)$/)?.[1]
    if(!key||!fields.DTSTART)continue
    const time=local(fields.DTSTART)
    if(!time)continue
    const item=result.get(key)||{key,list:fields.URL,label:states.get(key)}
    result.set(key,item)
    if(fields.UID?.startsWith('reg-close-'))item.end=time
    if(fields.UID?.startsWith('reg-open-'))item.begin=time
    if(!fields.UID?.startsWith('race-'))continue
    const desc=(fields.DESCRIPTION||'').split('\\n')
    Object.assign(item,{date:time.slice(0,10),name:fields.SUMMARY?.replace(/^🏃\s*/,''),place:fields.LOCATION,
      url:desc.find(s=>s.startsWith('官方網站：https://'))?.slice(5),type:desc[0]})
  }
  for(const [id,r] of result){
    if(!r.date||!r.name||!r.date.startsWith('2027')){result.delete(id);continue}
    if(r.end&&(r.end.slice(0,10)>r.date||r.begin>r.end)){
      delete r.end
      r.notice='系列報名期限與分站日期不符，請查單站安排。'
    }
    if(r.label==='已截止')r.state='closed'
    else if(r.label==='已額滿')r.state='full'
    else if(r.label==='報名中'&&!r.notice)r.state='listed'
    if(!r.url?.startsWith('https://'))r.url=r.list
  }
  return result
}

// Match by edition and event, never by day alone. Keep existing shared URLs.
const fixed={
  '皇者之戰馬拉松':'kings-battle-marathon','UNICEF Hero Run 超能跑':'unicef-hero-run-powerun',
  'SALOMON香港動力挑戰賽':'salomon-hong-kong','明愛樂晴跑':'caritas-wellness-link-run',
  '啟德探索跑':'kai-tak-discovery-run','RMAC沙田10K河畔賽':'rmac-shatin-10k-riverside-race',
  '四神記—玄武鎮':'four-sacred-beasts-black-tortoise','四神記—白虎躍':'four-sacred-beasts-tiger-leap',
  'Protrek羊初三越野賽':'protrek-cny-goat-tour','羊咩同行越野賽 Trail Pulse Goat 2gether':'trail-pulse-goat-2gether',
  '綠色力量環島行':'green-power-hike','HK50 West':'hk50-west','中國海岸馬拉松':'china-coast-marathon'
}
const featured=new Set(['standard-chartered-hong-kong-marathon','community-chest-shkp-go-challenge','run-with-love','pokoi-central-charity-run','streetathon-neighbourhood-run','kai-tak-run','joyful-charity-run','sbhk-run-for-life'].map(x=>x+'-2027'))
function extras(r){
  const def=meta.races[r.key]
  if(def)return def
  if(!/^(路跑|越野跑|定向)｜/.test(r.type))return []
  const ds=Array.from(r.type.matchAll(/(?:^|[｜ /、])(\d+(?:\.\d+)?)\s*(?:K(?:M)?\b|公里)/ig),m=>+m[1]).filter(d=>d>=5&&d<=11)
  if(/十公里/.test(r.type))ds.push(10)
  if(/五公里/.test(r.type))ds.push(5)
  if(/半馬/.test(r.type))ds.push(21.0975)
  if(/全馬/.test(r.type))ds.push(42.195)
  return [...new Set(ds)].map(km=>({km}))
}
function enrich(r,item,at,trust){
  const base={...r,second:item.list}
  if(!r.failed)base.checked=at
  if(r.date!==item.date){
    for(const k of ['end','begin','state','sourceStatus'])delete base[k]
    if(item.key==='salomon-hong-kong-2027'&&r.date==='2027-01-10'&&[5,10].includes(r.km)){
      base.state='full';base.note='1 月 10 日組別已列為額滿，系列其他賽日的截止日期不適用。'
    }else base.notice='賽曆日期不一致，請查個別組別。'
    return base
  }
  if(r.failed){
    for(const k of ['end','begin','state','sourceStatus','notice','proof'])delete base[k]
  }
  if(item.end)base.end=item.end
  if(item.begin)base.begin=item.begin
  if(item.state)base.state=item.state
  if(item.notice)base.notice=item.notice
  if(item.label)base.sourceStatus=item.label
  const facts=meta.notes[item.key]
  if(facts)Object.assign(base,facts)
  if(item.key==='trail-pulse-goat-2gether-2027'&&r.km===5)base.group='親子組'
  if(item.label==='報名中'&&facts?.state&&!trust[item.key]){delete base.state;delete base.end;base.notice='賽曆與往次公告不同，請查大會最新消息。'}
  if(item.key==='kai-tak-discovery-run-2027'){
    Object.assign(base,{tags:['定向','主題'],limit:r.km===10?120:60,start:r.km===10?'08:30':'08:45',fee:r.km===10?'HK$248':'HK$198'})
  }
  if(trust[item.key]){
    if(facts?.state==='closed'&&facts.end!==trust[item.key].end)delete base.state
    Object.assign(base,trust[item.key])
  }
  return base
}
const bulletins=[
  ['kings','kings-battle-marathon-2027',officialNews,'2027-01-01',s=>plain(s).match(/皇者之戰馬拉松跨越2026.{0,60}截止報名時間[：:]\s*(2026)年(\d+)月(\d+)日，早上(\d\d:\d\d)/)],
  ['unicef','unicef-hero-run-powerun-2027',unicef,'2027-01-03',s=>s.match(/截止報名.{0,45}(2026)年(\d+)月(\d+)日.{0,18}中午(12)時/)],
  ['goat','trail-pulse-goat-2gether-2027','https://www.trailpulse-hk.com/goat2gether','2027-02-08',s=>{
    const t=plain(s)
    if(/羊咩同行越野賽/.test(t)&&/8 Feb(?:ruary)? 2027/i.test(t))
      return t.match(/截止報名日期[：:]?\s*(202[67])年(\d+)月(\d+)日/)
  }]
]
function deadline(match,day,url){
  if(!match)return
  const [,y,m,d,time]=match
  const date=y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0')
  if(!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||date>day)throw Error('Invalid dates')
  return {end:date+(time?'T'+(time==='12'?'12:00':time):''),proof:url}
}
async function supplement(batch,prior,get,at,issues,audit=monitor(null,at)){
  const trust={}
  const [labels,feed]=await Promise.all([
    audit.read('labels',annual,get,statuses,m=>m.size),
    audit.read('ics',calendar,get,s=>s,s=>events(s,'').size),
    ...bulletins.map(async ([rule,key,url,day,match])=>{
      const result=await audit.read(rule,url,get,s=>deadline(match(s),day,url),v=>v?1:0)
      if(result)trust[key]=result
      else issues.push(methods[rule][0])
    })
  ])
  const fresh=events(feed||'',labels||'')
  if(!fresh.size||!labels)issues.push('香港起跑線')
  const seen=new Set(featured)
  const matched=new Set()
  // Keep the original public ID when an existing Startline group later appears on Fitz.
  const knownGroups=new Map()
  for(const old of prior.values())if(old.id.startsWith('sl-'))knownGroups.set((old.second||old.list)+'|'+old.km,old.id)
  for(let i=0;i<batch.length;i++){
    let r=batch[i]
    if(r.region!=='香港'||!r.list||!r.date.startsWith('2027'))continue
    const exact=[...fresh.values()].filter(x=>x.date===r.date&&x.url===r.url&&extras(x).some(g=>g.km===r.km))
    const same=[...prior.values()].filter(x=>x.id.startsWith('sl-')&&x.url===r.url&&x.date===r.date&&x.km===r.km)
    const fallback=same.length===1?same[0]:null
    const key=fixed[r.name]?fixed[r.name]+'-2027':exact.length===1?exact[0].key:fallback?.series.slice(3)
    const item=fresh.get(key)||meta.backup[key]
    if(!item){
      if(fallback&&!prior.has(r.id))batch[i]={...fallback,failed:true}
      continue
    }
    // An event can gain a second distance after its first listing.
    matched.add(key+'|'+r.km)
    if(item.date!==r.date||meta.races[key])seen.add(key)
    const oldId=knownGroups.get(item.list+'|'+r.km)
    if(oldId&&!prior.has(r.id)&&!meta.races[key]){
      r={...r,id:oldId,series:prior.get(oldId).series}
    }
    const updated=enrich(r,item,at,trust)
    const prev=prior.get(r.id)
    if(prev?.proof&&!trust[key]&&bulletins.some(b=>b[1]===key)&&prev.date===r.date){
      batch[i]={...prev,failed:true}
    }else if((!fresh.has(key)||!item.label&&prev?.sourceStatus)&&!trust[key]){
      const last=prior.get(r.id)
      batch[i]=last?.second?{...last,failed:true}:{...updated,failed:true,checked:meta.checked}
    }else{
      if(fresh.has(key)&&item.label)delete updated.failed
      if(trust[key])delete updated.failed
      if(!updated.failed)updated.checked=at
      batch[i]=updated
    }
  }
  for(const item of new Map([...Object.entries(meta.backup),...fresh]).values()){
    if(seen.has(item.key))continue
    const series='sl-'+item.key
    for(const group of extras(item)){
      if(matched.has(item.key+'|'+group.km))continue
      const id=series+'-'+(group.code||group.km)
      const previous=prior.get(id)
      const duplicate=batch.some(r=>r.date===item.date&&r.km===group.km&&r.url===item.url&&r.series!==series)
      if(duplicate&&!previous)continue
      if((!fresh.has(item.key)||!item.label&&previous?.sourceStatus)&&previous){batch.push({...previous,failed:true});continue}
      const tags=[...(/越野/.test(item.type)?['越野']:[]),...(/慈善|公益/.test(item.name)?['慈善']:[])]
      const r={id,series,date:item.date,name:item.name,place:item.place||'香港',region:'香港',tags,
        url:item.url,list:item.list,...group}
      const row=enrich(r,item,at,trust)
      if(!fresh.has(item.key)&&!trust[item.key]){row.failed=true;row.checked=meta.checked}
      if(previous?.proof&&!trust[item.key]&&bulletins.some(b=>b[1]===item.key)&&previous.date===row.date){
        batch.push({...previous,failed:true});continue
      }
      batch.push(row)
    }
  }
  const ids=new Set(batch.map(r=>r.id))
  for(const r of prior.values())if(r.id.startsWith('sl-')&&!ids.has(r.id))batch.push({...r,failed:true})
  for(const r of meta.other)batch.push({...r})
  for(const w of meta.watch){
    const announced=batch.find(r=>r.region==='香港'&&r.date&&r.km===w.km&&r.name.includes(w.match)&&r.date.startsWith('2027')&&!r.failed)
    if(announced){
      if(prior.has(w.id))batch.push({...w,redirect:announced.id})
      continue
    }
    batch.push(w)
  }
}
module.exports={events,supplement,calendar,annual,bulletins,deadline}
