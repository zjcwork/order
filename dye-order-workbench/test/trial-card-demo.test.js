import test from 'node:test'
import assert from 'node:assert/strict'
import {ensureTrialCardDemos,persistOrder,readOrders,storeKey} from '../src/data.js'
import {trialCardDemoOrders} from '../src/trial-card-demo.js'
import {applyTrialAction,trialState} from '../src/trial-cards.js'

const date='2026-11-30T14:00:00+08:00'
const actor={role:'生产科',name:'周岚'}

test('王盛亮定的三个色号属于同一订单，旧示例只补一次并保留手工调整',async()=>{
  const [order]=trialCardDemoOrders(date)
  const codes=['漂白','3#雾蓝','8#炭灰']
  assert.deepEqual([order.colorCode,...order.otherColors.map(line=>line.colorCode)],codes)
  assert.deepEqual(order.original.otherColors,order.otherColors)
  assert.deepEqual(order.lab.colors.map(line=>line.colorCode),codes)
  const legacy=structuredClone(order)
  delete legacy.original.otherColors
  delete legacy.otherColors
  legacy.lab.colors=legacy.lab.colors.slice(0,1)
  let value=JSON.stringify([legacy]),writes=0
  const storage={getItem:()=>value,setItem:(_,data)=>{value=data;writes++}}
  const {records}=await ensureTrialCardDemos(storage,date)
  assert.deepEqual(JSON.parse(value),JSON.parse(JSON.stringify([order])))
  assert.deepEqual(records[0].lab.colors.map(line=>line.colorCode),codes)
  await ensureTrialCardDemos(storage,date)
  assert.equal(writes,1)
  const edited={...legacy,otherColors:[{colorCode:'自选色号'}]}
  value=JSON.stringify([edited])
  assert.deepEqual((await ensureTrialCardDemos(storage,date)).records,JSON.parse(value))
  assert.equal(writes,1)
})

test('平开旧抄样单补齐第二个色号，保留首色的抄样参照',async()=>{
  const order=trialCardDemoOrders(date).find(row=>row.mark==='平开2K8573-364')
  const codes=['耐光藏青','2#浅灰']
  assert.deepEqual([order.colorCode,...order.otherColors.map(line=>line.colorCode)],codes)
  const legacy=structuredClone(order)
  delete legacy.original.otherColors
  legacy.otherColors=[]
  legacy.lab.colors=legacy.lab.colors.slice(0,1)
  let value=JSON.stringify([legacy])
  const storage={getItem:()=>value,setItem:(_,data)=>{value=data}}
  await ensureTrialCardDemos(storage,date)
  await ensureTrialCardDemos(storage,date)
  const [saved]=JSON.parse(value)
  assert.equal(saved.id,order.id)
  assert.deepEqual([saved.colorCode,...saved.otherColors.map(line=>line.colorCode)],codes)
  assert.deepEqual(saved.original.otherColors,order.original.otherColors)
  assert.deepEqual(saved.lab.colors,JSON.parse(JSON.stringify(order.lab.colors)))
})

test('带布通知同时包含已出和未出配方，旧演示订单打开时也能带出相同配方号',async()=>{
  const notices=trialCardDemoOrders(date).filter(order=>trialState(order)==='notice')
  assert.equal(notices.find(order=>order.mark==='梁达2A0625弹').recipeNo,'C261130003')
  assert.ok(notices.some(order=>!order.recipeNo))
  const stored=structuredClone(notices)
  for (const order of stored) delete order.recipeNo
  let value=JSON.stringify(stored)
  const storage={getItem:()=>value,setItem:(_,data)=>{value=data}}
  const {records}=await ensureTrialCardDemos(storage,date)
  assert.deepEqual(records.map(order=>order.recipeNo),notices.map(order=>order.recipeNo))
})

test('补齐带布演示的打样类型，保留已填写类型和非演示订单',async()=>{
  const [bulk,copy,sample,source]=trialCardDemoOrders(date)
  assert.deepEqual([bulk.sampleType,copy.sampleType,sample.sampleType],['不打不抄','抄样','打样'])
  assert.equal(copy.lab.colors[0].copyOrderId,source.id)
  assert.equal(copy.lab.colors[0].copyColorCode,source.colorCode)
  const legacy=structuredClone(sample)
  delete legacy.sampleType
  delete legacy.lab.colors[0].sampleType
  const edited={...bulk,sampleType:'抄样',lab:{...bulk.lab,colors:[{...bulk.lab.colors[0],sampleType:'抄样'}]}}
  const actual={id:'USER-ORDER',status:'已确认',lab:{decision:'通过',colors:[{}]}}
  let value=JSON.stringify([legacy,edited,actual])
  const storage={getItem:()=>value,setItem:(_,data)=>{value=data}}
  const {records}=await ensureTrialCardDemos(storage,date)
  assert.equal(records[0].lab.colors[0].sampleType,'打样')
  assert.deepEqual(records[0].history,legacy.history)
  assert.equal(records[1].sampleType,'抄样')
  assert.equal(records[1].lab.colors[0].sampleType,'抄样')
  assert.deepEqual(records[2],actual)
})

test('参考图示例涵盖全部带布队列、工艺差异、验收失败和打印状态',()=>{
  const orders=trialCardDemoOrders(date)
  assert.equal(orders.length,18)
  assert.equal(new Set(orders.map(order=>order.id)).size,18)
  const grouped=Object.groupBy(orders,trialState)
  assert.deepEqual(Object.fromEntries(Object.entries(grouped).map(([key,rows])=>[key,rows.length])),{
    notice:3,running:5,inspect:3,confirm:3,done:4,
  })
  const running=grouped.running.find(order=>order.mark==='PX110039-Q')
  assert.equal(running.card.operation,'预定型')
  assert.ok(running.card.steps.some(step=>step.percent>0 && step.percent<100))
  assert.ok(orders.every(order=>!order.card || order.card.orderId===order.id))
  const awaiting=grouped.confirm.find(order=>order.mark==='红林172476')
  assert.equal(awaiting.card.inspections[0].checks['手感'],false)
  assert.throws(()=>applyTrialAction(awaiting,'confirm',{result:'通过'},actor))
  const retry=grouped.running.find(order=>order.card.reworkNote)
  assert.equal(retry.card.inspections[0].confirmation,'不通过')
  assert.ok(retry.card.inspections[0].snapshot.steps.some(step=>step.actual!==step.planned))
  assert.ok(grouped.done.some(order=>order.card.inspections[0].printedAt))
  assert.ok(grouped.done.some(order=>!order.card.inspections[0].printedAt))
})

test('带布演示订单均带有完整的成品门幅、克重和缩率要求',()=>{
  const orders=trialCardDemoOrders(date)
  assert.ok(orders.every(order=>order.finishedWidth?.includes('cm')))
  assert.ok(orders.every(order=>order.finishedWeight?.includes('g/m²')))
  assert.ok(orders.every(order=>order.shrinkage?.includes('%')))
})

test('已有演示订单只补空缺成品要求，保留自定义内容、办理进度与历史快照',async()=>{
  const demo=trialCardDemoOrders(date).find(order=>order.card?.inspections?.length)
  delete demo.finishedWidth
  delete demo.shrinkage
  demo.finishedWeight='185 ± 3 g/m²'
  const original={id:'USER-KEEP',fabric:demo.fabric,finishedWidth:'',finishedWeight:'',shrinkage:''}
  let value=JSON.stringify([demo,original]),writes=0
  const storage={getItem:()=>value,setItem:(_,data)=>{value=data;writes++}}
  const updated=(await ensureTrialCardDemos(storage,date)).records
  assert.ok(updated[0].finishedWidth)
  assert.ok(updated[0].shrinkage)
  assert.equal(updated[0].finishedWeight,'185 ± 3 g/m²')
  assert.deepEqual(updated[0].card,demo.card)
  assert.deepEqual(updated[0].history,demo.history)
  assert.deepEqual(updated[0].original,demo.original)
  assert.deepEqual(updated[1],original)
  await ensureTrialCardDemos(storage,date)
  assert.equal(writes,1)
})

test('已保存的旧订单也能补入示例，刷新和重复加载不会重置办理进度',async()=>{
  const original={id:'USER-001',status:'已确认',fabric:'客户面料',note:'保留手工备注',
    lab:{decision:'通过'},history:[{action:'人工确认'}]}
  let value=JSON.stringify([original])
  let writes=0
  const storage={
    getItem:key=>key===storeKey?value:null,
    setItem:(key,data)=>{assert.equal(key,storeKey);value=data;writes++},
  }
  const loaded=await ensureTrialCardDemos(storage,date)
  assert.equal(loaded.records.length,19)
  assert.deepEqual(loaded.records.at(-1),original)
  assert.equal(writes,1)
  const pending=loaded.records.find(order=>trialState(order)==='confirm' && order.card.inspections[0].result==='合格')
  const confirmed=await persistOrder(pending,order=>applyTrialAction(order,'confirm',{result:'通过'},actor),storage)
  const printed=await persistOrder(confirmed.order,order=>applyTrialAction(order,'print',
    {recordId:order.card.inspections[0].id},actor),storage)
  const before=JSON.parse(value)
  const reopened=await ensureTrialCardDemos(storage,'2026-12-01T14:00:00+08:00')
  assert.equal(writes,3)
  assert.deepEqual(reopened.records,before)
  assert.deepEqual(readOrders(storage),before)
  const saved=reopened.records.find(order=>order.id===printed.order.id)
  assert.equal(trialState(saved),'done')
  assert.ok(saved.card.inspections[0].printedAt)
  assert.deepEqual(saved.card.inspections[0].snapshot,printed.order.card.inspections[0].snapshot)
})
