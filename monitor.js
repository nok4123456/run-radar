// Rules describe the actual readers. Only stable keys and safe summaries go into the public log.
const methods={
  hk:['Fitz 香港賽曆','sources.hongKong','按年份及表格欄位讀取日期、距離、地點及連結。截止另查其他來源。'],
  tw:['運動筆記','sources.taiwan','按賽事編號、縣市及距離核對報名起訖，排除遲過賽日嘅截止日期。'],
  jp:['Run Japan','sources.japan','從首頁、六個地區及已收錄賽事核對組別、報名時間及關閉公告。'],
  ics:['起跑線 · 賽事及期限','hongkong.events','用日曆事件識別碼分辨賽日、開始、截止，轉為香港時間。'],
  labels:['起跑線 · 報名狀態','hongkong.statuses','按 2027 賽事連結配對額滿、截止及報名標記。'],
  kings:['皇者之戰','hongkong.bulletins','按跨年賽事標題核對大會公告嘅截止日期。'],
  unicef:['UNICEF 超能跑','hongkong.bulletins','從活動頁內嵌嘅截止報名段落讀取日期。'],
  goat:['羊咩同行越野賽','hongkong.bulletins','核對賽名、屆別、賽日同截止報名段落。']
}
function official(spec){
  const rule=spec.kind|| (spec.form?'form':'notice')
  const how={
    form:'核對大會名稱及公開報名表。遇到未指明組別嘅額滿訊息會暫停判斷。',
    notice:'核對官方頁面名稱及取消或延期公告。其他資料沿用已整理嘅記錄。',
    watch:'搜尋新一屆賽事公告，唔會沿用上屆日期。',
    japan:'核對日文賽事平台列出嘅當地報名期及截止公告。'
  }[rule]||'按大會指定格式讀取報名日期。'+(spec.form?'另核對報名表狀態。':'')
  return [spec.name,'sources.checkRace / '+rule,how,spec.url]
}
function reason(error){
  const msg=error?.message
  if(/^\d{3}$/.test(msg))return 'HTTP '+msg
  if(error?.name==='TimeoutError'||/TIMEOUT/.test(error?.cause?.code))return '連線逾時'
  if(['ENOTFOUND','EAI_AGAIN'].includes(error?.cause?.code))return '無法解析網址'
  if(/CERT|TLS/.test(error?.cause?.code))return '網站憑證或加密連線錯誤'
  return ({
    'Waiting room':'報名平台排隊中','fetch failed':'無法連線','Unexpected page length':'回應大小異常','Empty feed':'未讀到預期賽事',
    'Unknown page':'賽名或報名表格式不符','Date missing':'搵唔到預期日期','Japan date':'無法辨識日本日期',
    'Run Japan dates':'報名期間格式改變','No 10K':'未見 10K 組別','Unknown form':'未能確認表格狀態',
    'Ambiguous group status':'額滿訊息未能配對組別','Run Japan format':'賽曆格式改變',
    'Invalid dates':'日期矛盾或格式不符','Page changed':'未見預期網頁欄位'
  })[msg]||'讀取或解析失敗'
}
function monitor(previous,at){
  const records=new Map()
  function record(key,info,count,problem=''){
    const [name,rule,how,url]=info
    const current=records.get(key)
    const total=(current?.count||0)+count
    const note=problem||current?.problem||''
    records.set(key,{key,name,rule,how,url,count:total,problem:note})
  }
  async function read(key,url,get,parse,size){
    try{
      const value=parse(await get(url))
      const count=size(value)
      if(!count)throw Error('Page changed')
      record(key,[...methods[key],url],count)
      return value
    }catch(e){
      record(key,[...methods[key],url],0,reason(e))
    }
  }
  function report(races){
    const last=previous?.monitor
    if(previous?.asOf===at&&last)return last
    const sources=[...records.values()].map(s=>{
      const prior=last?.sources?.find(x=>x.key===s.key)
      const baseline=prior?.goodCount
      const drop=baseline>=6&&s.count*2<=baseline
      if(drop&&!s.problem)s.problem='數量由 '+baseline+' 跌至 '+s.count+'，請查賽曆或格式'
      return {...s,streak:s.problem?(prior?.streak||0)+1:0,
        lastGood:s.problem?prior?.lastGood||null:at,goodCount:s.problem?baseline||0:s.count,
        lastBad:s.problem?at:prior?.lastBad||null,lastReason:s.problem||prior?.lastReason||''}
    }).sort((a,b)=>b.streak-a.streak||a.key.localeCompare(b.key))
    const known=new Set(previous?.races.map(r=>r.id))
    const added=races.filter(r=>r.date&&!r.redirect&&!known.has(r.id))
    const run={at,added:added.length,series:new Set(added.map(r=>r.series)).size,
      checked:sources.length,errors:sources.filter(s=>s.problem).map(s=>({key:s.key,name:s.name,reason:s.problem}))}
    const cutoff=Date.parse(at)-30*86400000
    return {sources,runs:[run,...(last?.runs||[]).filter(r=>Date.parse(r.at)>cutoff)].slice(0,90)}
  }
  function warn(key,problem){
    const entry=records.get(key)
    if(entry&&!entry.problem)entry.problem=problem
  }
  return {record,read,report,warn}
}
module.exports={methods,official,reason,monitor}
