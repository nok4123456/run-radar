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
  assert.equal(seed.races.filter(r=>r.series==='schkm').length,3)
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
  assert.equal(res.races.length,seed.races.length)
  await assert.rejects(update(seed,fail,t),/All official/)
})

test('calendar conflicts and ambiguous quotas do not imply open entries',()=>{
  const row='competition-date-title dates=20270313/ 【測試】 報名日期:2026-10-10 13:00:00~2027-03-27 23:59:00% &cid=12 competition-place"><span>臺中市</span><i class="event-item event_item">9K</i>'
  assert.equal(taiwan(row)[0].end,undefined)
  assert.throws(()=>checkRace(run,'撒記慈善','報名表 10公里 名額已滿 下一步'))
})
