// Offer calendar listings separately from organiser-confirmed facts.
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
async function japan(html,get) {
  const ids=[...new Set(Array.from(html.matchAll(/competitiondetail\.do\?raceId=(E\d+)/g),m=>m[1]))]
  if(!ids.length) throw Error('Run Japan format')
  const data=[]
  for(const id of ids.filter(id=>!['E339150','E338650'].includes(id)).slice(0,10)){
    const url=feeds.jp+'entry/runtes/smp/competitiondetail.do?raceId='+id+'&div=1'
    try{
      const t=plain(await get(url))
      const d=t.match(/Marathons in Japan (.{1,135}?) Date .*?舉辦日 ([a-z]+ \d+ 20\d\d) Location .*?舉辦地 (.{1,92}?) , Japan/i)
      if(!d||!/\b10\s?km\b/i.test(t)) continue
      const day=jpTime(d[2]+' 00:00').slice(0,10)
      if(day<'2027')continue
      data.push({...listing('jp-'+id,'日本',d[3],d[1],day,10,url,feeds.jp),...jpPeriod(t),kind:'japan',check:'Run Japan',state:/An entry has been closed/i.test(t)?'closed':''})
    }catch{console.warn('Skipped Japan listing',id)}
  }
  return data
}
function checkRace(r,html,form=''){
  const t=plain(html), f=plain(form)
  if(!t.toLowerCase().includes(r.check.toLowerCase())||r.form&&!/報名表|參賽報名|名額已滿|截止報名/.test(f))throw Error('Unknown page')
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
module.exports={feeds,hongKong,taiwan,japan,checkRace}
