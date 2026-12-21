const {test}=require('node:test')
const assert=require('node:assert/strict')
const {isoAt,status,instant,pace,budget}=require('./site/state')
const {checkRace,taiwan,hongKong}=require('./sources')
const {verify,merge,update}=require('./refresh')
const seed=require('./seed.json')
const races=require('./races.json')
const at='2026-12-22T01:00:00Z',next='2026-12-23T01:00:00Z'
const earth=races.find(r=>r.id==='earth'),run=races.find(r=>r.id==='samaritan')
test('five regions, separate distances and heats',()=>{
  verify(seed)
  assert.equal(new Set(seed.races.map(r=>r.region)).size,5)
  assert.equal(seed.races.filter(r=>r.series==='earth').length,2)
  assert(['schkm','schkm-21.0975','schkm-42.195'].every(id=>seed.races.some(r=>r.id===id)))
})
test('Hong Kong conversion crosses midnight and deadlines remain inclusive',()=>{
  const r={...earth,region:'日本'}
  assert.equal(isoAt(instant('2027-01-01T00:30',r)),'2026-12-31T23:30')
  assert.equal(status(r,instant(r.end,r)+40000),'報名期內')
  assert.equal(status(r,instant(r.end,r)+60000),'已截止')
  assert.equal(status({...r,end:'2027-01-07'},instant('2027-01-07T10:00',r)),'報名期內')
  assert.equal(status(r,instant('2026-09-30',r)),'即將開放')
  assert.equal(status({...r,date:''},Date.parse(at)),'待公布')
})
test('pace and buffer',()=>{
  assert.deepEqual([90,100,120].map(m=>budget(earth,m)),[10,0,-20])
  assert.equal(pace(earth),'10:00')
  assert.equal(budget({...earth,km:5,limit:60},120),0)
  assert.equal(budget(run,90),null)
})
test('status evidence excludes hidden comments and unrelated groups',()=>{
  const r=checkRace(run,'撒記慈善','報名表 <!-- 名額已滿 --> 下一步')
  assert.equal(r.state,'form')
  assert.equal(checkRace(run,'撒記慈善','報名表 名額已滿').state,'full')
  const pok=races.find(r=>r.id==='pok')
  assert.equal(checkRace(pok,'博愛中環 2027年1月3日（星期日） 截止報名','報名表 10公里 3公里 名額已滿 下一步').state,'form')
  assert.throws(()=>checkRace(run,'unavailable',''))
})
test('new, full, reopened, changes preserve observation range and same run is idempotent',()=>{
  const a={...run,state:'form',checked:at},b={...a,checked:next,state:'full'}
  const first=merge(null,[a],at),second=merge(first,[b],next)
  assert.deepEqual(merge(second,[b],next),second)
  assert.equal(second.log[0].from,at)
  const changed=merge(second,[{...a,checked:next,end:'2027-01-30'}],next)
  assert.match(changed.log[0].diff.join(' '),/重開.*截止/)
  assert.throws(()=>merge(second,[],at))
  assert.throws(()=>verify({...second,races:[]}))
})
test('calendar discovery parses HK and Taiwan independently',()=>{
  const hk=hongKong('<h2>2027</h2><tr><td>3.1</td><td><a href="https://example.org/">跑</a></td><td>路跑</td><td>3,5,10K,半馬</td><td>香港</td></tr>')
  assert.deepEqual(hk.map(r=>r.km),[5,10,21.0975])
  const raw='competition-date-title dates=20270212/ 【測試】 &cid=1 competition-place"><span>臺北市</span><i class="event-item event_item">10K</i>'
  assert.equal(taiwan(raw)[0].date,'2027-02-12')
  assert.equal(taiwan(raw.replace('臺北市','香港')).length,0)
})
test('failed refresh preserves last good data and total failure blocks publishing',async()=>{
  const fail=async()=>{throw Error('offline')}
  const t=new Date(Date.parse(seed.asOf)+3600000).toISOString()
  const res=await update(seed,async u=>u===earth.url?'國家地理路跑 報名時間 起 2026-10-01 12:00:00 迄 2027-01-07 23:59:00':fail(),t)
  const kept=res.races.find(r=>r.id===run.id)
  assert(kept.failed)
  assert.equal(kept.checked,seed.races.find(r=>r.id===run.id).checked)
  assert(seed.races.every(r=>res.races.some(x=>x.id===r.id)))
  await assert.rejects(update(seed,fail,t),/All official/)
})

test('calendar conflicts and ambiguous quotas do not imply open entries',()=>{
  const row='competition-date-title dates=20270313/ 【測試】 報名日期:2026-10-10 13:00:00~2027-03-27 23:59:00% &cid=12 competition-place"><span>臺中市</span><i class="event-item event_item">9K</i>'
  assert.equal(taiwan(row)[0].end,undefined)
  assert.throws(()=>checkRace(run,'撒記慈善','報名表 10公里 名額已滿 下一步'))
})

test('HK series close on a different date cannot populate the Jan 10 divisions',async()=>{
  const {supplement}=require('./hongkong')
  const rows=[5,10].map(km=>({id:'test-'+km,name:'SALOMON香港動力挑戰賽',km,region:'香港',date:'2027-01-10',list:'https://fitz.hk/'}))
  await supplement(rows,new Map(),async()=>'',at,[])
  for(const r of rows.slice(0,2)){
    assert.equal(r.state,'full')
    assert.equal(r.end,undefined)
  }
})
test('unknown, closed and failed entries are excluded from registration filter',()=>{
  const {withinPeriod}=require('./site/state')
  for(const item of [{list:'source'},{end:'2026-11-23'},{state:'full'},{failed:true,end:'2027-01-24'}])assert(!withinPeriod({...run,...item},Date.parse(at)))
  assert(withinPeriod(earth,Date.parse(at)))
})
test('Hong Kong feed uses local time and suppresses deadlines after race day',()=>{
  const {events}=require('./hongkong')
  const race='BEGIN:VEVENT\nUID:race-test\nURL:https://www.startline.hk/events/test\nSUMMARY:🏃 Example\nDTSTART;VALUE=DATE:20270418\nEND:VEVENT\n'
  const close='BEGIN:VEVENT\nUID:reg-close-test\nURL:https://www.startline.hk/events/test\nDTSTART:20270417T180000Z\nEND:VEVENT'
  assert.equal(events(race+close,'').get('test').end,'2027-04-18T02:00')
  assert.equal(events(race+close.replace('0417','0517'),'').get('test').end,undefined)
})

test('source log counts failures once per run, recovers and forgets old runs',()=>{
  const {monitor,methods,reason}=require('./monitor')
  let previous=seed
  const check=(i,problem='',count=10)=>{
    const timestamp=new Date(Date.parse(next)+i*86400000).toISOString()
    const audit=monitor(previous,timestamp)
    audit.record('hk',[...methods.hk,'https://fitz.hk/'],count,problem)
    previous={...previous,asOf:timestamp,monitor:audit.report(previous.races)}
    return previous.monitor.sources[0]
  }
  const good=check(0)
  assert.equal(check(1,'HTTP 403',0).streak,1)
  assert.equal(check(1,'HTTP 403',0).streak,1)
  assert.equal(check(2,'HTTP 403',0).lastGood,good.lastGood)
  assert.equal(check(3,'HTTP 403',0).streak,3)
  const fixed=check(4)
  assert.equal(fixed.streak,0)
  assert.equal(fixed.lastReason,'HTTP 403')
  assert.equal(check(5,'',4).streak,1)
  check(40)
  assert.equal(previous.monitor.runs.length,1)
  assert.equal(reason(new Error('403')),'HTTP 403')
  assert.equal(reason({name:'TimeoutError'}),'連線逾時')
  assert.doesNotMatch(reason(Error('private test payload')),/private/)
})

test('report distinguishes connection, missing fields and incomplete form, never publishes raw failures',async()=>{
  const t=new Date(Date.parse(seed.asOf)+1000).toISOString()
  const res=await update(seed,async u=>{
    if(u===earth.url)return '國家地理路跑 報名時間 起 2026-10-01 12:00:00 迄 2027-01-07 23:59:00'
    if(u===run.url)return '撒記慈善'
    if(u===run.form)throw Error('403')
    if(u.includes('fitz.hk'))return '<html>empty</html>'
    throw Error('private test payload')
  },t)
  const source=k=>res.monitor.sources.find(s=>s.key===k)
  assert.equal(source('race-earth').count,2)
  assert.match(source('race-samaritan').problem,/報名表.*403/)
  assert.match(source('hk').problem,/未讀到/)
  assert.doesNotMatch(JSON.stringify(res),/private test payload/)
  assert(res.monitor.runs[0].errors.length)
})

test('HK discovery accepts a future 10K without a manual list and keeps the link across missing days',async()=>{
  const {supplement,calendar,annual}=require('./hongkong')
  const url='https://www.startline.hk/events/new-autumn-2027'
  const source='BEGIN:VEVENT\nUID:race-new\nURL:'+url+'\nSUMMARY:🏃 Autumn\nDESCRIPTION:路跑｜10K / 2K\nDTSTART;VALUE=DATE:20270918\nEND:VEVENT\n'
  const prev=new Map(),batch=[]
  await supplement(batch,prev,async u=>u===calendar?source:u===annual?'<a href="/events/new-autumn-2027">已截止</a>':'',at,[])
  const found=batch.find(r=>r.name==='Autumn')
  assert.equal(found.km,10)
  assert.equal(status(found,Date.parse(at)),'已截止')
  const later=[]
  await supplement(later,new Map([[found.id,found]]),async()=>'',next,[])
  assert.deepEqual(later.find(r=>r.id===found.id),{...found,failed:true})
})
test('official deadline rule needs the right edition, event and registration wording',()=>{
  const {bulletins,deadline}=require('./hongkong')
  const [,,url,day,match]=bulletins.find(b=>b[0]==='goat')
  const title='羊咩同行越野賽 8 Feb 2027 '
  assert.equal(deadline(match(title+'截止報名日期 2027年1月4日'),day,url).end,'2027-01-04')
  for(const text of ['愉景灣沙灘體能同樂日 報名截止日期 2027年1月31日',title+'額外捐款截止日期 2027年1月8日','羊咩同行越野賽 2026 截止報名日期 2026年1月4日'])
    assert.equal(match(text)||null,null)
  assert.throws(()=>deadline(match(title+'截止報名日期 2027年3月4日'),day,url))
})
test('Run Japan matches actual running groups, their own date, and their own time limit',()=>{
  const {jpDetails}=require('./sources')
  const body='Marathons in Japan New Run Date 舉辦日 April 24 2027 - April 25 2027 Location 舉辦地 Tokyo , Japan 報名期間 December 1 2026 09:00 - March 22 2027 23:59 <dt>5km【4/24】</dt><dd>Time Limit：45 Minutes</dd><dt>10km【4/25】</dt><dd>Time Limit：1 hour and 40 minutes</dd>'
  const parse=s=>jpDetails('E123',s,'https://runjapan.jp/')
  const [r]=parse(body)
  assert.equal(r.date,'2027-04-25')
  assert.equal(r.limit,100)
  assert.equal(r.end,'2027-03-22T23:59')
  assert.equal(parse(body.replace('New Run','Ski Marathon')).length,0)
  assert.equal(parse(body.replace('10km','110km')).length,0)
  assert.throws(()=>parse(body.replace('【4/25】','')))
})
test('Run Japan splits truncated regional lists and rechecks races that left the homepage',async()=>{
  const {japan}=require('./sources')
  const calls=[],warnings=[]
  const row=i=>'<section class="event-region-section"><a href="competitiondetail.do?raceId=E'+i+'"></a><p class="event-distances">5km</p></section>'
  const feed=(n,rows='')=>'<span class="sum-num">'+n+'</span>'+rows
  const result=await japan('',async url=>{
    calls.push(url)
    if(url.endsWith('15-24'))return feed(11,Array.from({length:10},(_,i)=>row(i)).join(''))
    if(url.endsWith('20-24'))return feed(1,row(123).replace('5km','10km'))
    if(url.includes('raceId='))return 'Marathons in Japan New Run Date 舉辦日 April 24 2027 Location 舉辦地 Tokyo , Japan 報名期間 December 1 2026 09:00 - March 22 2027 23:59 <dt>10km</dt><dd>Time Limit：2 hours</dd>'
    return feed(0)
  },[{series:'jp-E456'}],warnings)
  assert(calls.some(s=>s.endsWith('15-19')))
  assert.deepEqual(result.map(r=>r.series).sort(),['jp-E123','jp-E456'])
  assert.deepEqual(warnings,['首頁格式改變'])
})

test('a group discovered on Startline keeps its ID on subsequent Fitz imports, even during a feed failure',async()=>{
  const {supplement,calendar,annual}=require('./hongkong')
  const item='BEGIN:VEVENT\nUID:race-shared\nURL:https://www.startline.hk/events/shared\nSUMMARY:🏃 Shared\nDESCRIPTION:路跑｜10K\\n官方網站：https://example.org/shared\nDTSTART;VALUE=DATE:20270918\nEND:VEVENT\n'
  const get=async u=>u===calendar?item:u===annual?'<a href="/events/shared">報名中</a>':''
  let prior=new Map()
  for(let i=0;i<5;i++){
    const batch=i?hongKong('<h2>2027</h2><tr><td>9.18</td><td><a href="https://example.org/shared">Shared</a></td><td>路跑</td><td>10K</td><td>香港</td></tr>'):[]
    await supplement(batch,prior,i===3?async()=>'':get,at,[])
    const shared=batch.filter(r=>r.name==='Shared')
    assert.deepEqual(shared.map(r=>r.id),['sl-shared-10'])
    assert.equal(!!shared[0].failed,i===3)
    prior=new Map(batch.map(r=>[r.id,r]))
  }
})
test('an unverified listing does not reopen a full group before its deadline',async()=>{
  const {calendar,annual}=require('./hongkong')
  const url='https://www.startline.hk/events/quota'
  const feed='BEGIN:VEVENT\nUID:race-quota\nURL:'+url+'\nSUMMARY:🏃 Test\nDESCRIPTION:路跑｜10K\nDTSTART;VALUE=DATE:20270418\nEND:VEVENT\nBEGIN:VEVENT\nUID:reg-close-quota\nURL:'+url+'\nDTSTART:20270410T153000Z\nEND:VEVENT\n'
  const fetchDay=label=>async u=>{
    if(u===earth.url)return '國家地理路跑 報名時間 起 2026-10-01 12:00:00 迄 2027-01-07 23:59:00'
    if(u===calendar)return feed
    if(u===annual)return '<a href="/events/quota">'+label+'</a>'
    throw Error('offline')
  }
  const initial=await update(seed,fetchDay('已額滿'),at)
  const later=await update(initial,fetchDay('報名狀態未確認'),next)
  const group=later.races.find(r=>r.id==='sl-quota-10')
  assert.equal(group.end,'2027-04-10T23:30')
  assert(group.failed)
  assert.equal(status(group,Date.parse(next)),'已額滿')
  assert.match(later.monitor.sources.find(s=>s.key==='labels').problem,/消失/)
  const opened=await update(later,fetchDay('報名中'),'2026-12-24T01:00:00Z')
  assert.equal(status(opened.races.find(r=>r.id===group.id),Date.parse(next)),'賽曆登記期')
})
