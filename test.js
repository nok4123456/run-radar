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

const {parseEntry,checkPeriod,sourceFor,applyEntry,enrichEntries}=require('./entry')
const {withinPeriod}=require('./site/state')
const street=races.find(r=>r.id==='street')
const exampleForm='街馬 - 社區跑 10 km 週日 2027年2月14日 · 10:45 起步時間 10:45 報名截止 2027/01/14 報名中 立即報名'
const examplePeriod='報名開始 2026-11-19 12:00 報名截止 2027-01-14 23:59'

test('WeRun pairs distance, date, start time and precise cutoff',()=>{
  const s=sourceFor(street)
  const other=exampleForm.replace('10 km','5 km').replace('報名中','已額滿')
  assert.deepEqual(parseEntry(s,street,other+exampleForm+examplePeriod),{kind:'open',begin:'2026-11-19T12:00',end:'2027-01-14T23:59'})
  assert.throws(()=>parseEntry(s,street,other+examplePeriod))
  assert.throws(()=>parseEntry(s,street,exampleForm.replace('14日','13日')))
  assert.throws(()=>parseEntry(s,street,exampleForm.replaceAll('10:45','09:30')))
  assert.equal(parseEntry(s,street,exampleForm+exampleForm.replace('報名中','已額滿')).kind,'partial')
  const open={...street,entry:{kind:'open'},end:'2027-01-14T23:59'}
  assert.equal(status(open,Date.parse('2027-01-14T15:59:59Z')),'報名期內')
  assert.equal(status(open,Date.parse('2027-01-14T16:00:00Z')),'已截止')
})
test('RaceResults series end cannot masquerade as a station deadline',()=>{
  const r={date:'2027-01-31',km:10},s={rule:'raceresults',marker:'玄武鎮',series:true}
  const body='Registration closes 26 February 2027 12:00 Register Now 玄武鎮 10 km 31 January 2027 Starts at 09:00'
  const v=parseEntry(s,r,body)
  assert.equal(v.kind,'series')
  assert.equal(v.end,undefined)
  assert.equal(v.seriesEnd,'2027-02-26T12:00')
  assert.throws(()=>parseEntry(s,r,body.replace('10 km','20 km')))
  assert.equal(parseEntry({...s,series:false},r,body.replace('26 February','26 January')).end,'2027-01-26T12:00')
  assert.throws(()=>checkPeriod({end:'2027-02-29'},r))
})
test('official forms require positive evidence for the target distance',()=>{
  const form={rule:'sportsoho',marker:'Test'}
  const r={date:'2027-01-31',km:10}
  assert.equal(parseEntry(form,r,'Test 2027 報名表 下一步').kind,'form')
  assert.equal(parseEntry(form,r,'Test 2027 報名表 名額已滿。').kind,'full')
  assert.throws(()=>parseEntry(form,r,'Test 2025 報名表 已截止報名'))
  assert.throws(()=>parseEntry(form,r,'Test 2027 報名表 3公里 名額已滿 下一步'))
  assert(!withinPeriod({...r,entry:{kind:'form'}},Date.parse(at)))
  const joy={rule:'joymiles',marker:'Race'}
  const page='Race 比賽日期2027年1月31日 報名日期：2026年11月16日－2026年12月31日 加入購物車 <div class="elementor-countdown-expire--message">報名已截止</div>'
  assert.equal(parseEntry(joy,r,page).end,'2026-12-31')
  assert.throws(()=>parseEntry(joy,r,'<title>Waiting Room</title>'+page))
  assert.equal(parseEntry({rule:'jotform',marker:'Race'},r,'Race 2027.1.31 截止日期 Registration Deadline 2027.1.2 登記及付款').end,'2027-01-02')
})
test('station-specific tentative dates stay out of confirmed entries',()=>{
  const r={km:16.4,date:'2027-01-31'}
  const v=parseEntry({marker:'港島徑',rule:'four'},r,'截止報名日期 (暫定): 港島徑: 2027年1月24日 衛奕信徑: 2027年2月27日')
  applyEntry(r,{...v,at},at)
  assert.equal(r.end,'2027-01-24')
  assert.equal(status(r,Date.parse(at)),'暫定截止')
  assert(!withinPeriod(r,Date.parse(at)))
  assert.equal(status(r,Date.parse('2027-01-26')),'待核實')
})
test('a blocked form preserves dated evidence without claiming a fresh check, then recovers',async()=>{
  const {monitor}=require('./monitor')
  const row={...street},day=async (r,old,get,when)=>enrichEntries([r],new Map([[r.id,old]]),get,when,monitor(null,when))
  await day(row,null,async()=>exampleForm+examplePeriod,at)
  const later={...street}
  await day(later,row,async()=>{throw Error('403')},next)
  assert.equal(later.end,row.end)
  assert.equal(later.entry.at,at)
  assert.equal(status(later,Date.parse(next)),'上次報名中')
  assert(!withinPeriod(later,Date.parse(next)))
  const fresh={...street}
  await day(fresh,later,async()=>exampleForm.replace('報名中','已額滿'),next)
  assert.equal(status(fresh,Date.parse(next)),'已額滿')
  const closed={...street,state:'closed'}
  applyEntry(closed,row.entry,next)
  assert.equal(status(closed,Date.parse(next)),'已截止')
  const nextYear={...street,date:'2028-02-14'}
  await day(nextYear,row,async()=>{throw Error('403')},next)
  assert.equal(nextYear.entry,undefined)
})
test('automatic readers use only supported HTTPS event routes',()=>{
  const sample={name:'新跑步賽',series:'new',url:'https://werun.hk/race/NEW27'}
  assert.equal(sourceFor(sample).rule,'werun')
  for(const url of ['https://example.org/event/123','https://werun.hk/other','http://werun.hk/race/NEW27'])
    assert.equal(sourceFor({...sample,url}),undefined)
})
test('local supplement saves public observations only, without resetting stale timestamps',()=>{
  const {collect}=require('./local-check')
  const v={kind:'open',at,end:'2027-01-14',url:'https://werun.hk/race/HKS27-NR'}
  const first=collect({asOf:at,races:[{...street,entry:v,ignored:'private test payload'}]}, {})
  assert.deepEqual(first[street.id],{date:street.date,km:10,entry:v})
  assert.deepEqual(collect({asOf:next,races:[{...street,entry:{...v,stale:true}}]},first),first)
})

test('fresh extensions survive stale platform evidence and conflicting periods need verification',()=>{
  const row={...street,checked:next,end:'2027-01-17'}
  applyEntry(row,{at,kind:'closed',end:'2026-12-22'},next)
  assert.equal(row.end,'2027-01-17')
  assert.equal(status(row,Date.parse(next)),'待核實')
  assert(!withinPeriod(row,Date.parse(next)))
  const later={...street,checked:next,begin:'2027-01-03'}
  applyEntry(later,{at,kind:'open',end:'2026-12-31'},next)
  assert.equal(later.end,undefined)
  assert.equal(later.entry.conflict,true)
})
test('snapshots expire after 36 hours even if the scheduler never runs again',()=>{
  const now=Date.parse(at)+36*3600000
  const row={...street,checked:next,entry:{at,kind:'open'},end:'2027-01-14'}
  assert(withinPeriod(row,now))
  assert(!withinPeriod(row,now+1))
  assert.equal(status(row,now+1),'上次報名中')
  assert.equal(status({...row,entry:undefined,checked:at},now+1),'待核實')
  assert.equal(status({...row,state:'full'},now+1),'已額滿')
})
test('calendar labels distinguish series, tentative and full groups',()=>{
  const {cutoffLabel}=require('./site/state')
  for(const [kind,expected] of [['series','系列截止'],['tentative','暫定截止'],['open','截止']])
    assert.equal(cutoffLabel({...street,entry:{kind}},Date.parse(at)),expected)
  assert.equal(cutoffLabel({...street,state:'full'},Date.parse(at)),'原定截止（已額滿）')
})
test('a deadline passing during consecutive outages is logged once',()=>{
  const row={...street,checked:at,end:'2026-12-23',entry:{at,kind:'open'}}
  let snapshot=merge(null,[row],at)
  for(const date of [next,'2026-12-24T01:00:00Z','2026-12-25T01:00:00Z']){
    snapshot=merge(snapshot,[{...row,failed:true,entry:{...row.entry,stale:true}}],date)
  }
  const transitions=snapshot.log.filter(x=>x.diff.some(s=>s.endsWith('→ 已截止')))
  assert.equal(transitions.length,1)
  assert.equal(transitions[0].from,at)
})

const {enrichSouvenirs,imageLinks,japanPrize}=require('./souvenirs')
const kits=require('./souvenirs.json')
const streetKit=kits.sources.find(x=>x.key==='street')
const kitHTML=streetKit.signals.join(' ')+streetKit.photos.map(([,src])=>'<img src="'+src+'">').join('')
async function kitCheck(row,html,previous=null,when=at){
  const audit=require('./monitor').monitor(null,when)
  const old=new Map(previous?[[previous.id,previous]]:[])
  await enrichSouvenirs([row],old,async url=>{
    assert.equal(url,streetKit.url)
    if(!html)throw Error('403')
    return html
  },when,audit)
  return audit.report([row]).sources
}
test('registration is independent from kit, finisher and add-on evidence',async()=>{
  const row={...street,state:'full',checked:at,end:'2027-01-14'}
  const before={...row}
  const sources=await kitCheck(row,kitHTML)
  const {souvenirs,...rest}=row
  assert.deepEqual(rest,before)
  assert.equal(sources[0].problem,'')
  assert.match(souvenirs.items.pack,/二揀一/)
  assert.match(souvenirs.items.finish,/限時/)
  assert.match(souvenirs.items.buy,/掛繩/)
  assert.equal(souvenirs.photos.length,8)
  assert.equal(status(row,Date.parse(at)),'已額滿')
})
test('missing images and blocked pages preserve dated evidence without resetting the clock',async()=>{
  const prior={...street}
  await kitCheck(prior,kitHTML)
  for(const body of [null,kitHTML.split('<img')[0],kitHTML.replace('ASICS','')]){
    const row={...street}
    const report=await kitCheck(row,body,prior,next)
    assert(report[0].problem)
    assert(row.souvenirs.stale)
    assert.equal(row.souvenirs.at,at)
    assert.equal(row.failed,undefined)
    assert(!prior.souvenirs.stale)
    await kitCheck(row,kitHTML,prior,next)
    assert.equal(row.souvenirs.at,next)
    assert(!row.souvenirs.stale)
  }
})
test('different editions, distances and IDs do not inherit an old souvenir',async()=>{
  for(const patch of [{date:'2028-02-14'},{km:11},{id:'unrelated'}]){
    const r={...street,...patch,souvenirs:{items:{pack:'wrong'}}}
    assert.equal((await kitCheck(r,kitHTML)).length,0)
    assert(!r.souvenirs)
  }
})
test('only catalogue photos in real image tags are matched, without scripts or pixels',()=>{
  const html='<!--<img src="/old.png">--><script>"<img src=\'tracking.gif\'>"</script><img src="data:image/png,abc"><img src="/medal.jpg"><img data-src="tee.png">'
  assert.deepEqual([...imageLinks(html,'https://example.org/run/')],['https://example.org/medal.jpg','https://example.org/run/tee.png'])
  const seen=new Set()
  for(const kit of kits.sources){
    assert(kit.signals.length&&kit.items&&kit.url.startsWith('https://'))
    for(const [id,date,km] of kit.groups){
      assert(!seen.has(id)&&date.startsWith('2027-')&&km>0)
      seen.add(id)
    }
    for(const [name,src] of kit.photos||[])assert(name&&new URL(src).protocol==='https:')
  }
})
test('Run Japan prizes follow the exact 10K date and skip unrelated distance awards',()=>{
  const r={km:10,date:'2027-04-24',url:'https://runjapan.jp/'}
  const body='Marathons in Japan New Run Date 舉辦日 April 24 2027 Location 舉辦地 Tokyo , Japan 報名期間 December 1 2026 09:00 - March 22 2027 23:59 <dt>10km</dt><dd>Time Limit：2 hours</dd> 參與獎 42.195km: T-shirt, 10km: Original face towel, Fun Run (1.7km): Original hand towel Award Ceremony'
  assert.deepEqual(japanPrize(body,r),{pack:'10K 組專屬面巾。'})
  assert.throws(()=>japanPrize(body,{...r,date:'2027-04-25'}))
  assert.throws(()=>japanPrize(body.replace('10km: Original','15km: Original'),r))
  assert.equal(japanPrize(body.replace(/參與獎.*Award/,'參與獎 Available Award'),r),undefined)
})

test('newer gift descriptions, images and dates remain together when blocked or past race day',async()=>{
  const saved={...street,souvenirs:{items:{pack:'新版跑衫'},photos:[['新圖','https://example.org/new.jpg']],at,url:streetKit.url,stale:false}}
  const row={...street}
  await kitCheck(row,null,saved,next)
  assert.deepEqual(row.souvenirs,{...saved.souvenirs,stale:true})
  assert.equal(saved.souvenirs.stale,false)
  const archived={...street}
  const sources=await kitCheck(archived,null,saved,'2027-02-15T12:00:00Z')
  assert.equal(sources.length,0)
  assert.deepEqual(archived.souvenirs,row.souvenirs)
  const different={...street,km:3}
  await kitCheck(different,null,saved,'2027-02-15T12:00:00Z')
  assert.equal(different.souvenirs,undefined)
})
