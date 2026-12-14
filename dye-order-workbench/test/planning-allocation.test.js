import assert from 'node:assert/strict'
import test from 'node:test'
import {allocatePlanningRows} from '../src/planning-allocation.js'
import {demoBatches,demoResources} from '../src/production-planning-demo.js'
import {checkPlan,createWorkCards,suggestPlan} from '../src/production-planning.js'

test('allocating an order to a different vat updates its route and keeps card allocation fields',()=>{
  const items=demoBatches.filter(batch=>batch.orderId==='1201' && batch.colorCode==='8#炭灰')
  const plan=suggestPlan(items,demoResources)
  const rows=[{kg:260,resourceId:'D07',position:1,isFirstVat:true,bathRatio:7}]
  const result=allocatePlanningRows(demoBatches,items.map(batch=>batch.id),plan,[],items,rows,demoResources)
  const batch=result.batches.find(batch=>batch.id===items[0].id)
  assert.equal(result.plan.find(op=>op.stage==='dye').resourceId,'D07')
  assert.deepEqual(checkPlan([batch],demoResources,result.plan).errors,[])
  const card=createWorkCards([batch],demoResources,result.plan)[0]
  assert.equal(card.bathRatio,7)
  assert.equal(card.isFirstVat,true)
  assert.equal(card.queuePosition,1)
  assert.match(batch.flowCardNumber,/^PD/)
  assert.equal(card.number,batch.flowCardNumber.replace(/^PD/i,'Y'))
})

test('splitting a batch balances quantity, creates distinct cards and reserves the requested queue positions',()=>{
  const items=demoBatches.filter(batch=>batch.orderId==='1201' && batch.colorCode==='3#雾蓝')
  const rows=[1,2].map(position=>({kg:210,resourceId:'D01',position,isFirstVat:position===1,bathRatio:7}))
  const result=allocatePlanningRows(demoBatches,items.map(batch=>batch.id),suggestPlan(items,demoResources),[],items,rows,demoResources)
  const selected=result.batches.filter(batch=>result.selectedBatchIds.includes(batch.id))
  assert.equal(selected.length,2)
  assert.equal(selected.reduce((sum,batch)=>sum+batch.kg,0),420)
  assert.equal(new Set(selected.map(batch=>batch.flowCardNumber)).size,2)
  const dye=result.plan.filter(op=>op.stage==='dye')
  assert.ok(dye[1].start>=dye[0].end)
  assert.deepEqual(checkPlan(selected.map(batch=>({...batch,due:100})),demoResources,result.plan).errors,[])
  assert.throws(()=>allocatePlanningRows(demoBatches,[],[],[],items,[{...rows[0],kg:100}],demoResources),/预配数量/)
  assert.throws(()=>allocatePlanningRows(demoBatches,[],[],[],items,[{...rows[0],kg:420,resourceId:'D02',bathRatio:10}],demoResources),/浴比/)
  assert.equal(items[0].kg,420)
})
