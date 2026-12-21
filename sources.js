// Offer calendar listings separately from organiser-confirmed facts.
const {reason}=require('./monitor')
const feeds={hk:'https://fitz.hk/hksports-timetable/',tw:'https://running.biji.co/index.php?q=competition',jp:'https://runjapan.jp/'}
const plain=s=>s.replace(/<!--[\s\S]*?-->/g,' ').replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;|\u200b/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim()
const pad=n=>String(n).padStart(2,'0')
const date=(y,m,d)=>[y,pad(m),pad(d)].join('-')
const local=t=>t.replace(' ','T').slice(0,16)
function listing(id,region,place,name,day,km,url,source,type=''){
  const tags=[]
  if (/越野|山徑|Trail/i.test(type+name)) tags.push('越野')
  if (/慈善|公益|UNICEF/i.test(name)) tags.push('慈善')
  if (/Hero Run|主題|派對|櫻花|動漫|卡通|變裝|彩色|超能跑|恐龍|美食|甜點|Palooza/i.test(name)) tags.push('主題')
  return {id:id+'-'+km,series:id,name,region,place,date:day,km,url,list:source,tags}
}
function hongKong(html){
  const data=[]
  for (const section of html.split(/<h2\b/i).slice(1)){
    const year=section.match(/^[^]*?(20\d\d)\s*<\/(?:strong|h2)>/i)?.[1]
    if(!year||year<'2027')continue
    for (const row of section.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)){
      const cells=Array.from(row[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi),m=>m[1])
      if(cells.length<5)continue
      const [when,name,type,dist,place]=cells.map(plain)
      const parts=when.match(/^(\d{1,2})\.(\d{1,2})$/)
      const url=cells[1].match(/href=["'](https:\/\/[^"']+)/i)?.[1]?.replace(/&amp;/g,'&')
      if(!parts||!url||!/路跑|越野|長跑|馬拉松/.test(type)) continue
      const day=date(year,+parts[1],+parts[2])
      const ds=(dist.match(/\d+(?:\.\d+)?/g)||[]).map(Number).filter(n=>n===5||n>=8&&n<=11)
      if(dist.includes('半馬'))ds.push(21.0975)
      if(dist.includes('全馬'))ds.push(42.195)
      let link
      try{link=new URL(url)}catch{continue}
      const id='hk-'+year+'-'+Buffer.from(link.hostname+link.pathname).toString('base64url')
      for(const n of new Set(ds)) data.push(listing(id,'香港',place,name,day,n,url,feeds.hk,type))
    }
  }
  return data
}
function taiwan(html){
  const data=[]
  for(const row of html.split('competition-date-title').slice(1)){
    const day=row.match(/dates=(20\d\d)(\d\d)(\d\d)\//)
    const cid=row.match(/[?&]cid=(\d+)/)?.[1]
    const title=row.match(/【([^】]{1,125})】/)?.[1]
    const place=row.match(/competition-place">\s*<span>([^<]+)</)?.[1]
    if(!cid||!title||!place||!/[縣市]$/.test(place)||!day||day[1]<'2027'||/國家地理路跑|跑癮症候群|鐵人|自行車|游泳/.test(title))continue
    const times=row.match(/報名日期:([\d :\-]+)~([\d :\-]+)/)
    for(const m of row.matchAll(/class="event-item event_item">\s*(\d+(?:\.\d+)?)K/gi)){
      const n=+m[1]
      if(n<8||n>11)continue
      const item=listing('tw-'+cid,'台灣',place,plain(title),date(...day.slice(1)),n,'https://running.biji.co/index.php?q=competition&act=info&cid='+cid,feeds.tw)
      if(times&&times[1].length>=16&&times[2].length>=16){
        item.begin=local(times[1]);item.end=local(times[2])
      }
      if(item.end&&(item.end.slice(0,10)>item.date||item.begin>item.end)){delete item.end;delete item.begin;item.notice='賽曆日期有矛盾，請向主辦方核實。'}
      data.push(item)
    }
  }
  return data
}
function jpTime(s) {
  const ms=Date.parse(s+' GMT')
  if(!Number.isFinite(ms)) throw Error('Japan date')
  return new Date(ms).toISOString().slice(0,16)
}
function jpPeriod(t){
  const m=t.match(/報名期間\s+([A-Za-z]+ \d{1,2} \d{4} \d\d:\d\d)\s*-\s*([A-Za-z]+ \d{1,2} \d{4} \d\d:\d\d)/)
  if(!m)throw Error('Run Japan dates')
  return {begin:jpTime(m[1]),end:jpTime(m[2])}
}
const japanRegions=['01-07','08-14','15-24','25-30','31-39','40-47']
const jpDistance=/(?:^|[^.\d])(8|9|10|11)(?:\.0)?\s*km\b/i
function jpDetails(id,html,url){
  const t=plain(html)
  const d=t.match(/Marathons in Japan (.{1,145}?) Date .*?舉辦日 ([a-z]+ \d+ 20\d\d)(?: - ([a-z]+ \d+ 20\d\d))? Location .*?舉辦地 (.{1,92}?) , Japan/i)
  if(!d)throw Error('Page changed')
  const first=jpTime(d[2]+' 00:00').slice(0,10)
  const last=d[3]?jpTime(d[3]+' 00:00').slice(0,10):first
  if(!first.startsWith('2027-')||/\bski(?:ing)?\b|triathlon|cycling|swimming/i.test(d[1]))return []
  const sections=Array.from(html.matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/gi))
  const groups=new Map()
  for(const [,title,body] of sections){
    const label=plain(title)
    const km=+label.match(jpDistance)?.[1]
    if(!km||/relay|walk|wheelchair|mile|[×x]\s*\d/i.test(label))continue
    let day=first
    if(first!==last){
      const mark=label.match(/【(\d{1,2})\/(\d{1,2})】/)
      if(!mark)throw Error('Date missing')
      day=date(2027,...mark.slice(1))
      if(day<first||day>last)throw Error('Invalid dates')
    }
    if(groups.has(km)){delete groups.get(km).limit;continue}
    const period=jpPeriod(t)
    if(period.begin>period.end||period.end.slice(0,10)>day)throw Error('Invalid dates')
    const r={...listing('jp-'+id,'日本',d[4],d[1],day,km,url,feeds.jp),...period,
      kind:'japan',check:'Run Japan',state:/An entry has been closed/i.test(t)?'closed':''}
    if(/\bAnime\b|costume|character run/i.test(d[1]))r.tags.push('主題')
    const time=plain(body).match(/Time Limit[：:]\s*(?:(\d+)\s*Hours?(?:\s+and)?)?\s*(?:(\d+)\s*Min(?:utes?)?\.?)?(?=\s*(?:$|[,＊*]))/i)
    const minutes=Number(time?.[1]||0)*60+Number(time?.[2]||0)
    if(minutes>0)r.limit=minutes
    groups.set(km,r)
  }
  if(!sections.length&&jpDistance.test(t))throw Error('Page changed')
  return [...groups.values()]
}
async function japan(html,get,known=[],warnings=[]){
  const ids=new Set()
  const add=s=>{for(const m of s.matchAll(/competitiondetail\.do\?raceId=(E\d+)/g))ids.add(m[1])}
  add(html)
  if(!ids.size)warnings.push('首頁格式改變')
  const areas=[...japanRegions]
  for(const area of areas){
    try{
      const page=await get(feeds.jp+'entry/runtes/smp/racesearchdetail.do?command=search&prefectureIds='+area)
      const total=page.match(/class="sum-num">(\d+)</)?.[1]
      if(!total)throw Error('Page changed')
      const rows=page.split('class="event-region-section"').slice(1).filter(s=>s.includes('competitiondetail.do?raceId='))
      const [low,high]=area.split('-').map(Number)
      if(+total>rows.length&&rows.length>=10&&low<high){
        const middle=Math.floor((low+high)/2)
        areas.push(pad(low)+'-'+pad(middle),pad(middle+1)+'-'+pad(high))
      }else if(rows.length!==Number(total))warnings.push(area+' 列表未讀齊')
      for(const row of rows){
        const distances=row.match(/class="event-distances">([\s\S]*?)<\/p>/)?.[1]
        if(!distances||jpDistance.test(plain(distances)))add(row.split('</section>')[0])
      }
    }catch(e){warnings.push(area+' '+reason(e))}
  }
  for(const r of known)if(/^jp-E\d+$/.test(r.series))ids.add(r.series.slice(3))
  const results=[]
  ids.delete('E339150')
  ids.delete('E338650')
  if(ids.size>80)warnings.push('超過每日 80 個詳情頁上限')
  const queue=[...ids].slice(0,80)
  for(let i=0;i<queue.length;i+=3){
    await Promise.all(queue.slice(i,i+3).map(async id=>{
      const url=feeds.jp+'entry/runtes/smp/competitiondetail.do?raceId='+id+'&div=1'
      try{
        const rows=jpDetails(id,await get(url),url)
        results.push(...rows)
      }catch(e){warnings.push(id+' '+reason(e))}
    }))
  }
  return results
}
function checkRace(r,html,form=''){
  const t=plain(html), f=plain(form)
  if(!t.toLowerCase().includes(r.check.toLowerCase())||r.form&&!/報名表|參賽報名|名額已滿|截止報名/.test(f))throw Error('Unknown page')
  if(['kai','samaritan','chest'].includes(r.series)&&/20\d\d/.test(f.slice(0,80))&&!f.slice(0,80).includes('2027'))throw Error('Unknown page')
  const value={...r}
  const extract=re=>{const m=t.match(re);if(!m)throw Error('Date missing');return m}
  if(r.kind==='watch'){
    if(/2027\s*(?:金沙中國)?澳門國際十公里/.test(t)) value.notice='已見新一屆公告，日期及名額請查官網'
    return value
  }
  if(r.kind==='earth'){
    const m=extract(/報名時間 起 ([\d-]+ [\d:]+) 迄 ([\d-]+ [\d:]+)/)
    value.begin=local(m[1]);value.end=local(m[2])
  }
  if(r.kind==='life'){
    const m=extract(/報名時間\s+(\d{4}\/\d+\/\d+).{1,20}?(\d{4}\/\d+\/\d+)/)
    value.begin=m[1].replaceAll('/','-');value.end=m[2].replaceAll('/','-')
  }
  if(r.kind==='love')value.end=extract(/(\d{4}\/\d\d\/\d\d) 截止報名/)[1].replaceAll('/','-')
  if(['joy','pok'].includes(r.kind)){
    const m=extract(r.kind==='pok'?/(\d{4})年(\d+)月(\d+)日.{0,10}截止報名/:/截止報名日期[：:]\s*(\d{4})年(\d+)月(\d+)日/)
    value.end=date(...m.slice(1))
  }
  if(r.kind==='japan'){
    Object.assign(value,jpPeriod(t))
    value.state=/An entry has been closed/i.test(t)?'closed':''
  }
  if(r.form){
    value.groupVisible=new RegExp('(?:^|[^.0-9])'+r.km+'\\s*(?:公里|km)','i').test(f)
    if(r.kind==='pok'&&!/10公里/.test(f)&&!/名額已滿/.test(f))throw Error('No 10K')
    const full=r.kind==='pok'?/10公里\s*名額已滿|報名表 名額已滿/.test(f):/報名表\s*(?:活動)?名額已滿/.test(f)
    if(!full&&r.kind!=='pok'&&/名額已滿|已額滿|暫停報名/.test(f))throw Error('Ambiguous group status')
    value.state=full?'full':/已截止報名|報名已截止|報名已結束/.test(f)?'closed':/下一步|選擇參加組別/.test(f)?'form':''
    if(!value.state)throw Error('Unknown form')
  }
  if(/本(?:屆)?(?:活動|賽事)(?:現已|決定|將會|已)取消/.test(t))value.state='cancel'
  else if(/本(?:屆)?(?:活動|賽事)(?:現已|決定|將會|已)延期/.test(t))value.state='postpone'
  return value
}
module.exports={plain,feeds,hongKong,taiwan,japan,jpDetails,checkRace}
