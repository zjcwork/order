import assert from 'node:assert/strict'
import test from 'node:test'
import * as queue from '../src/production-planning-queue.js'

const {findPlanningRows,updatePlanningSelection}=queue

const batches=[
  {id:'A1',orderId:'A',orderNumber:'DD-01',mark:'王盛亮定',client:'王盛纺织',salesperson:'赵玉琴',colorType:'浅色',colorCode:'3#雾蓝',due:12},
  {id:'A2',orderId:'A',orderNumber:'DD-01',mark:'王盛亮定',client:'王盛纺织',salesperson:'赵玉琴',colorType:'深色',colorCode:'8#炭灰',due:12},
  {id:'B1',orderId:'B',orderNumber:'DD-02',mark:'PX110039-Q',client:'PX纺织',salesperson:'朱建深',colorType:'浅色',colorCode:'2#浅灰',due:26},
  {id:'C1',orderId:'C',orderNumber:'DD-03',cardNumber:'Y261214001',mark:'阳光1887宝',client:'阳光纺织',salesperson:'赵玉琴',colorType:'漂白',colorCode:'漂白',due:33},
  {id:'C2',orderId:'C',orderNumber:'DD-03',cardNumber:'Y261214002',mark:'阳光1887宝',client:'阳光纺织',salesperson:'赵玉琴',colorType:'深色',colorCode:'炭黑',due:33},
]

test('search combines salesperson, color and inclusive delivery-date filters at the batch level',()=>{
  const rows=findPlanningRows(batches,[],{keyword:'dd-01 雾蓝',salesperson:'赵玉琴',colorType:'浅色',from:0,until:24})
  assert.deepEqual(rows.map(row=>[row.id,row.batches.map(batch=>batch.id)]),[['A',['A1']]])
  assert.deepEqual(findPlanningRows(batches,[],{until:12}),[])
  assert.deepEqual(findPlanningRows(batches,[],{sort:'latest'}).map(row=>row.id),['B','A'])
})

test('existing work cards match by card number, appear individually, and leave the queue once scheduled',()=>{
  const rows=findPlanningRows(batches,[{batchId:'C1'}],{mode:'cards',keyword:'y261214'})
  assert.deepEqual(rows.map(row=>[row.id,row.title,row.batches.map(batch=>batch.id)]),
    [['C2','Y261214002',['C2']]])
  assert.deepEqual(findPlanningRows(batches,[],{keyword:'Y261214001'}),[])
})

test('facet counts include every matching pending batch and ignore only the facet being counted',()=>{
  const filters={mode:'cards',salesperson:'赵玉琴',colorType:'漂白'}
  const counts=queue.planningFacetCounts(batches,[{batchId:'C1'}],filters,'colorType')
  assert.equal(counts.total,1)
  assert.deepEqual([...counts.byValue],[['深色',1]])
  const orderCounts=queue.planningFacetCounts(batches,[],{salesperson:'赵玉琴'},'salesperson')
  assert.deepEqual([...orderCounts.byValue],[['赵玉琴',2],['朱建深',1]])
})

test('customer, specific color and order type narrow the available batches independently of depth',()=>{
  const ready=[
    {...batches[0],colorName:'蓝色',orderType:'正常订单'},
    {...batches[1],colorName:'炭灰',orderType:'正常订单'},
    {...batches[2],colorName:'蓝色',orderType:'厂外重修'},
  ]
  const blue=findPlanningRows(ready,[],{colorName:'蓝色',colorType:'浅色'})
  assert.deepEqual(blue.map(row=>row.batches[0].id),['A1','B1'])
  assert.deepEqual(findPlanningRows(ready,[],{colorName:'蓝色',client:'PX纺织',orderType:'正常订单'}),[])
  const repair=findPlanningRows(ready,[],{colorName:'蓝色',client:'PX纺织',orderType:'厂外重修'})
  assert.deepEqual(repair.map(row=>row.batches[0].id),['B1'])
})

test('process exclusions distinguish setting before dyeing, setting after dyeing, and other equipment',()=>{
  const dye={stage:'dye',name:'染色'}
  const set={stage:'setting',equipment:'定型机'}
  const ready=[
    {...batches[0],route:[{name:'酶退浆'},set,dye]},
    {...batches[1],route:[dye,set,{name:'罐蒸'}]},
    {...batches[2],route:[dye,{stage:'setting',equipment:'烘干机'}]},
  ]
  const matching=excludedProcesses=>findPlanningRows(ready,[],{excludedProcesses})
    .flatMap(row=>row.batches.map(batch=>batch.id))
  assert.deepEqual(matching(['enzyme']),['A2','B1'])
  assert.deepEqual(matching(['pre-setting']),['A2','B1'])
  assert.deepEqual(matching(['post-setting']),['A1','B1'])
  assert.deepEqual(matching(['post-setting','steam']),['A1','B1'])
  assert.deepEqual(matching(['enzyme','steam']),['B1'])
})

test('delivery shortcuts place each time boundary in exactly one bucket',()=>{
  const [all,overdue,week,fortnight,later]=queue.planningDeadlineOptions(12)
  assert.deepEqual([all,overdue,week,fortnight,later].map(({from,until})=>[from,until]),[
    [undefined,undefined],[undefined,12],[12,180],[180,348],[348,undefined],
  ])
  assert.deepEqual(findPlanningRows(batches,[],overdue),[])
  assert.deepEqual(findPlanningRows(batches,[],week).map(row=>row.id),['A','B'])
})

test('selecting visible batches preserves other selections and deselecting one batch keeps only remaining work',()=>{
  const plan=[{batchId:'A1'},{batchId:'A2'}]
  const added=updatePlanningSelection(['A1','A2'],plan,['A1','C1'],true)
  assert.deepEqual(added.selectedBatchIds,['A1','A2','C1'])
  assert.equal(added.checked,false)
  const removed=updatePlanningSelection(added.selectedBatchIds,added.plan,['A1'],false)
  assert.deepEqual(removed.selectedBatchIds,['A2','C1'])
  assert.deepEqual(removed.plan,[{batchId:'A2'}])
})
