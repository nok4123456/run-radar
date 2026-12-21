function offset(r) {return ['日本','韓國'].includes(r.region)?9:8}
function isoAt(iso,zone=8) {return new Date(+new Date(iso)+zone*3600000).toISOString().slice(0,16)}
function instant(t,r,finish=false) {
  if (!t) return NaN
  return Date.parse(t+(t.length===10?(finish?'T23:59:59':'T00:00'):finish&&t.length===16?':59':'')+'+0'+offset(r)+':00')
}
function staleEntry(r,now=Date.now()){
  const t=r.entry?.at||r.checked
  return !!(r.failed||r.entry?.stale||(t&&now-Date.parse(t)>36*3600000))
}
function status(r,now=Date.now()){
  if (r.state==='cancel') return '取消'
  if (!r.date) return '待公布'
  if (instant(r.date,r,true)<now) return '已完結'
  if (r.state==='postpone') return '延期'
  if (r.state==='full') return '已額滿'
  const v=r.entry
  if(r.state==='closed')return '已截止'
  if(v?.conflict)return '待核實'
  if(instant(r.end,r,true)<now)return ['tentative','series'].includes(v?.kind)?'待核實':'已截止'
  if(instant(r.begin,r)>now) return '即將開放'
  if(r.state==='wait') return '候補'
  if(v?.kind==='series')return '分站待核實'
  if(v?.kind==='tentative')return '暫定截止'
  const stale=staleEntry(r,now)
  if(v?.kind==='form')return stale?'上次表格可開':'表格可開'
  if(v?.kind==='partial')return stale?'待核實':'部分開放'
  if(v?.kind==='open')return stale?'上次報名中':'報名期內'
  if(stale)return '待核實'
  if(v?.kind==='deadline')return '日期未截止'
  if(v?.kind==='future')return '待核實'
  if(r.list)return r.end||r.state==='listed'?'賽曆登記期':'待核實'
  if(r.end||r.state==='form') return '報名期內'
  return r.method==='額滿即止'?'額滿即止':'待核實'
}
function withinPeriod(r,now=Date.now()){
  if(staleEntry(r,now))return false
  const phase=status(r,now)
  return phase==='報名期內'||phase==='日期未截止'||(phase==='賽曆登記期'&&!!r.end)
}
function cutoffLabel(r,now=Date.now()){
  if(status(r,now)==='已額滿')return '原定截止（已額滿）'
  if(r.entry?.conflict)return '截止待核實'
  if(r.entry?.kind==='series')return '系列截止'
  if(r.entry?.kind==='tentative')return '暫定截止'
  return '截止'
}
function budget(r,min){return r.limit?Math.round((r.limit-min*r.km/10)*10)/10:null}
function pace(r){
  const sec=Math.floor(r.limit*60/r.km)
  return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0')
}
function km(r){return r.km===21.0975?'半馬':r.km===42.195?'全馬':r.km+'K'}
if (typeof module!=='undefined') module.exports={status,withinPeriod,staleEntry,cutoffLabel,instant,isoAt,budget,pace,km}
