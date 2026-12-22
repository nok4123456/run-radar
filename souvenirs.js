// Keep race-entry evidence separate from optional, group-specific souvenirs.
const {plain,jpDetails}=require('./sources')
const {isoAt}=require('./site/state')
const {reason}=require('./monitor')
const catalogue=require('./souvenirs.json')

function imageLinks(html,url){
  const links=new Set()
  for(const m of html.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'').matchAll(/<img\b[^>]*?\s(?:data-src|src)\s*=\s*["']([^"']{1,1000})["']/gi)){
    try{
      const u=new URL(m[1].replaceAll('&amp;','&'),url)
      if(u.protocol==='https:'&&!u.username&&!u.password)links.add(u.href)
    }catch{}
  }
  return links
}

// Only translate recognised prize fields. Never infer a 10K gift from the marathon.
function japanPrize(html,r){
  if(!jpDetails('prize',html,r.url).some(x=>x.km===r.km&&x.date===r.date))throw Error('Page changed')
  const text=plain(html)
  const prize=text.match(/參與獎 (.{1,260}?) (?:Award Ceremony|Capacity)\b/)?.[1]
  if(!prize||prize==='Available')return
  if(/^(?:Original )?T-shirts?$/i.test(prize))return {pack:'大會紀念 T 恤。'}
  if(/^(?:Original )?Towel$/i.test(prize))return {pack:'大會紀念毛巾。'}
  if(prize==='T-shirt, Finisher towel for finishers')return {pack:'活動 T 恤。',finish:'完賽毛巾。'}
  if(/^Original towel, Number card clips, Nisshin Oillio Group products \(planned\), PICSOON\b/.test(prize))
    return {pack:'紀念毛巾、號碼布夾同相片下載服務。',extra:'大會亦計劃送日清 Oillio 產品。'}
  if(prize==='Mizuno Special T-Shirt, Miura Daikon (tentative)')return {pack:'Mizuno 特別版 T 恤。',extra:'另有三浦蘿蔔，暫定安排。'}
  if(prize==='Event exclusive short-sleeve T-Shirt, Coupons that can be used at participating stores in the Katsushika City (planned)')
    return {pack:'賽事限定短袖 T 恤。',extra:'另計劃派發葛飾區指定商戶優惠券。'}
  if(/^Original towel(?:, etc\.)? \((?:tentative|TBA)\)$/i.test(prize))return {extra:'大會暫列紀念毛巾，款式同安排待確認。'}
  if(r.km===10){
    if(/(?:^|, )10km: Original face towel(?:,|$)/.test(prize))return {pack:'10K 組專屬面巾。'}
    if(prize==='Cooling poncho (medal for the 2km); special prize: *kibigara* (millet-stalk) craft (for participants aged 65 and older)')
      return {pack:'降溫披肩。',extra:'65 歲或以上另有粟稈工藝品，獎牌只屬 2K 組。'}
    if(prize.startsWith('[Full, Half, 10km] Original event T-shirt, Sado-grown Koshihikari rice, meal voucher for use at event venue ['))
      return {pack:'活動 T 恤、佐渡產越光米同會場餐券。'}
  }
  throw Error('Page changed')
}

async function enrichSouvenirs(batch,prior,get,at,audit){
  const today=isoAt(at).slice(0,10)
  const rows=new Map(batch.filter(r=>!r.redirect&&r.date>=today).map(r=>[r.id,r]))
  const previous=r=>{
    const old=prior.get(r.id)
    if(old?.date===r.date&&old.km===r.km&&old.souvenirs&&old.souvenirs.at<=at)return old.souvenirs
  }
  for(const r of batch){
    const saved=previous(r)
    if(!r.redirect&&r.date&&r.date<today&&saved)r.souvenirs={...saved,stale:true}
    else delete r.souvenirs
  }
  async function check(rule){
    const group=rule.groups.flatMap(([id,date,km])=>{
      const r=rows.get(id)
      return r?.date===date&&r.km===km?[r]:[]
    })
    if(!group.length)return
    const {key,url,gallery,items,photos=[]}=rule
    const info=[group[0].name+' · 紀念品','souvenirs.'+key,'核對本屆、指定組別、禮品描述及已識別嘅大會圖片連結。',url]
    let problem=''
    try{
      const html=await get(url)
      const text=plain(html)
      if(!rule.signals.every(x=>text.includes(x)))throw Error('Page changed')
      if(photos.length){
        const links=imageLinks(gallery?await get(gallery):html,gallery||url)
        if(!photos.every(([,src])=>links.has(src)))throw Error('Page changed')
      }
    }catch(e){problem=reason(e)}
    for(const r of group){
      const old=previous(r)
      if(problem&&old?.url===url&&old.at>catalogue.checked){
        r.souvenirs={...old,stale:true}
      }else if(!problem||catalogue.checked<=at){
        r.souvenirs={items,photos,url,gallery,at:problem?catalogue.checked:at,stale:!!problem}
      }
    }
    audit.record('souvenirs-'+key,info,problem?0:group.length,problem)
  }
  const jobs=catalogue.sources.map(rule=>()=>check(rule))
  for(const r of rows.values()){
    if(r.region!=='日本'||!/^https:\/\/runjapan\.jp\/entry\/runtes\/smp\/competitiondetail\.do\?raceId=E\d+(?:&div=1)?$/.test(r.url))continue
    jobs.push(async()=>{
      const old=previous(r)
      let problem=''
      try{
        const items=japanPrize(await get(r.url),r)
        if(!items&&old)throw Error('Page changed')
        if(items)r.souvenirs={items,url:r.url,photos:[],at,stale:false}
      }catch(e){
        problem=reason(e)
        if(old?.url===r.url)r.souvenirs={...old,stale:true}
      }
      if(r.souvenirs||problem)audit.record('souvenirs-'+r.id,[r.name+' · 參與獎','souvenirs.japanPrize','核對 Run Japan 嘅距離、賽日及參與獎欄位。',r.url],problem?0:1,problem)
    })
  }
  for(let i=0;i<jobs.length;i+=4)await Promise.all(jobs.slice(i,i+4).map(run=>run()))
}
module.exports={imageLinks,japanPrize,enrichSouvenirs}
