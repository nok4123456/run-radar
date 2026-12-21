// Optional on-demand verification. Runs locally and never publishes or changes Git state.
const fs=require('node:fs/promises')
const path=require('node:path')
const {update,build,verify,fetcher}=require('./refresh')
const history='https://nok4123456.github.io/run-radar/history.json'
function collect(data,existing){
  const out={...existing}
  for(const r of data.races){
    let entry
    if(r.entry?.at===data.asOf&&!r.entry.stale){
      const {stale,...facts}=r.entry
      entry=facts
    }else if(r.region==='台灣'&&r.list&&r.end&&!r.failed&&r.checked===data.asOf){
      entry={kind:'deadline',at:r.checked,begin:r.begin,end:r.end,url:r.list,label:'運動筆記'}
    }
    if(!entry||Date.parse(out[r.id]?.entry?.at)>Date.parse(entry.at))continue
    out[r.id]={date:r.date,km:r.km,entry}
  }
  return out
}
async function run(){
  const get=fetcher()
  const previous=verify(JSON.parse(await get(history+'?at='+Date.now())))
  const data=await update(previous,get)
  const out=collect(data,require('./local-evidence.json'))
  await build(data)
  const file=path.join(__dirname,'local-evidence.json')
  await fs.writeFile(file+'.tmp',JSON.stringify(out,null,2)+'\n')
  await fs.rename(file+'.tmp',file)
  console.log('本機核對完成，已保留上次有效嘅日期。未發布。')
  console.log('仍須覆核',data.issues)
  console.log(path.join(__dirname,'public','index.html'))
}
if(require.main===module)run().catch(e=>{console.error('未能完成本機核對。',e.message);process.exitCode=1})
module.exports={collect}
