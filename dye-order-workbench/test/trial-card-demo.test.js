import test from 'node:test'
import assert from 'node:assert/strict'
import {ensureTrialCardDemos,persistOrder,readOrders,storeKey} from '../src/data.js'
import {trialCardDemoOrders} from '../src/trial-card-demo.js'
import {applyTrialAction,trialState} from '../src/trial-cards.js'

const date='2026-11-30T14:00:00+08:00'
const actor={role:'生产科',name:'周岚'}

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
