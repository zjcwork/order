import assert from 'node:assert/strict'
import test from 'node:test'
import {suggestPlan,checkPlan,createWorkCards,issuePlanningBatches,productionCapacity,equipmentCapacity,routeSteps} from '../src/production-planning.js'
import {demoBatches, demoOrders, demoResources, demoVats} from '../src/production-planning-demo.js'

const resources = [
  {id:'P1', name:'前处理 01', stage:'prep'},
  {id:'D1', name:'染缸 01', stage:'dye', minKg:100, maxKg:450, initialFamily:'blue'},
  {id:'D2', name:'染缸 02', stage:'dye', minKg:300, maxKg:850, initialFamily:'gray'},
  {id:'F1', name:'后整理 01', stage:'finish'},
]
const batch = (id, family, kg, due) => ({id, orderId:id, mark:id, colorCode:id, family, kg, due, durations:[2,4,2]})
const task = (plan, id, stage) => plan.find(op=>op.batchId===id && op.stage===stage)

test('the 100-order demo schedules one to three batches on each of the 40 vats within three days',()=>{
  assert.equal(demoOrders.length,100)
  assert.equal(new Set(demoOrders.map(order=>order.id)).size,100)
  assert.equal(new Set(demoOrders.map(order=>order.number)).size,100)
  assert.equal(new Set(demoBatches.map(batch=>batch.id)).size,demoBatches.length)
  const selectedOrders=new Set(demoOrders.filter(order=>order.defaultScheduled).map(order=>order.id))
  const selected=demoBatches.filter(batch=>selectedOrders.has(batch.orderId))
  const plan=suggestPlan(selected,demoResources)
  const dye=plan.filter(operation=>operation.stage==='dye')
  assert.equal(dye.length,79)
  for (const vat of demoVats) {
    const tasks=dye.filter(operation=>operation.resourceId===vat.id)
    assert.ok(tasks.length>=1 && tasks.length<=3,vat.name)
    assert.ok(tasks.every(operation=>operation.start>=0 && operation.end<=72))
    tasks.sort((a,b)=>a.start-b.start)
    for (let index=1;index<tasks.length;index++) {
      assert.equal(tasks[index].start,tasks[index-1].end,vat.name+' 后续批次应连续进缸')
    }
    assert.ok(Math.min(...tasks.map(operation=>operation.start))<=8,vat.name+' 首缸须在8小时内进缸')
  }
  assert.deepEqual(checkPlan(selected,demoResources,plan).errors,[])
  assert.equal(new Set(demoOrders.map(order=>order.orderType)).size,4)
  assert.equal(new Set(demoBatches.map(batch=>batch.colorType)).size,6)
  assert.ok(demoOrders.some(order=>order.due< -48))
  assert.ok(demoOrders.some(order=>order.due>336))
})

test('the demo has 40 unique dye vats and can still suggest a five-batch plan before the deadlines', () => {
  assert.equal(demoVats.length,40)
  assert.equal(new Set(demoVats.map(vat=>vat.id)).size,40)
  assert.equal(demoResources.filter(resource=>resource.stage==='dye').length,40)
  const equipmentCounts=Object.fromEntries(['prep','setting','finish'].map(stage=>[stage,
    demoResources.filter(device=>device.stage===stage).reduce((counts,{equipment})=>{
      counts[equipment]=(counts[equipment] ?? 0)+1
      return counts
    },{})]))
  assert.deepEqual(equipmentCounts,{
    prep:{轧光机:1,烧毛机:2,酶退机:1,退煮机:1,平蒸机:1,平洗机:1,丝光机:1,冷堆机:1},
    setting:{定型机:6,烘干机:1},
    finish:{罐蒸机:4,蒸呢机:1,预缩机:1},
  })
  assert.equal(demoResources.length,62)
  const batches=demoBatches.filter(batch=>['1201','1202','1203'].includes(batch.orderId))
  const plan=suggestPlan(batches,demoResources)
  const {errors,washes}=checkPlan(batches,demoResources,plan)
  assert.deepEqual(errors,[])
  assert.ok(washes.length>0)
  assert.equal(createWorkCards(batches,demoResources,plan).length,5)
  assert.equal(new Set(demoBatches.map(batch=>batch.flowCardNumber)).size,demoBatches.length)
  for (const batch of demoBatches) {
    assert.match(batch.flowCardNumber,batch.cardNumber ? /^Y\d+$/ : /^PD\d+$/)
    const schedulable={...batch,due:Infinity}
    const cards=createWorkCards([schedulable],demoResources,suggestPlan([schedulable],demoResources))
    assert.equal(cards[0].number,batch.flowCardNumber.replace(/^PD/i,'Y'))
  }
})

test('a batch with two front-end operations schedules by machine type and records the full route on its card', () => {
  const machines=[...resources,
    {id:'B1',name:'烧毛机 01',stage:'prep',equipment:'烧毛机'},
    {id:'W1',name:'平洗机 01',stage:'prep',equipment:'平洗机'},
    {id:'S1',name:'定型机 01',stage:'setting',equipment:'定型机'},
  ]
  const batches=[{...batch('A','blue',350,12),route:[
    {stage:'prep',equipment:'烧毛机',code:'0602',name:'平烧',standardHours:1},
    {stage:'prep',equipment:'平洗机',code:'0603',name:'平洗',standardHours:1},
    {stage:'dye',code:'1001',name:'染色',standardHours:4},
    {stage:'setting',equipment:'定型机',code:'1101',name:'定型',standardHours:2},
  ]}]
  const plan=suggestPlan(batches,machines)
  assert.deepEqual(plan.map(op=>[op.resourceId,op.start,op.end]),[['B1',0,1],['W1',1,2],['D1',2,6],['S1',6,8]])
  const card=createWorkCards(batches,machines,plan)[0]
  assert.equal(card.vat,'染缸 01')
  assert.deepEqual(card.operations.map(op=>op.resourceId),['B1','W1','D1','S1'])
  assert.deepEqual(card.operations.map(op=>[op.code,op.name,op.standardHours]),
    [['0602','平烧',1],['0603','平洗',1],['1001','染色',4],['1101','定型',2]])
  const wrongMachine=plan.map(op=>op.resourceId==='W1'?{...op,resourceId:'B1'}:op)
  assert.ok(checkPlan(batches,machines,wrongMachine).errors.some(error=>error.kind==='capacity'))
  const wrongOrder=plan.map(op=>op.resourceId==='W1'?{...op,start:0,end:1}:op)
  assert.ok(checkPlan(batches,machines,wrongOrder).errors.some(error=>error.kind==='sequence'))
  assert.equal(suggestPlan(batches,machines.filter(device=>device.id!=='W1')).length,0)
  const missingStandard=[{...batches[0],route:batches[0].route.map(step=>step.code==='1001'?{...step,standardHours:0}:step)}]
  assert.equal(suggestPlan(missingStandard,machines).length,0)
  assert.ok(checkPlan(missingStandard,machines,[]).errors.some(error=>error.kind==='duration'))
})

test('the demo reserves six to eight hours per dye batch and keeps each other step at its own standard',()=>{
  for (const batch of demoBatches) {
    const plan=suggestPlan([batch],demoResources)
    const dye=task(plan,batch.id,'dye')
    assert.ok(dye.end-dye.start>=6 && dye.end-dye.start<=8,batch.mark)
    for (const operation of plan) {
      assert.equal(operation.standardHours,routeSteps(batch).find(step=>step.id===operation.id)?.standardHours)
    }
  }
})

test('equipment bottleneck uses standard work hours against the available hours of that machine type', () => {
  const machines=[
    {id:'W1',stage:'prep',equipment:'平洗机'},
    {id:'B1',stage:'prep',equipment:'烧毛机'},
    {id:'B2',stage:'prep',equipment:'烧毛机'},
  ]
  const operations=[
    {resourceId:'W1',start:2,end:9,standardHours:6},
    {resourceId:'W1',start:24,end:27,standardHours:3},
    {resourceId:'B1',start:0,end:5,standardHours:5},
    {resourceId:'B2',start:0,end:5,standardHours:5},
  ]
  const [prep]=productionCapacity(machines,operations,0,1)
  assert.equal(prep.standardHours,16)
  assert.equal(prep.availableHours,69)
  assert.deepEqual(prep.bottleneck,{equipment:'平洗机',standardHours:6,availableHours:23,percent:26})
})

test('suggestions schedule by delivery date, prefer the vat already on the same family, and respect vat capacity', () => {
  const batches=[batch('LATE','gray',650,35),batch('FIRST','blue',350,12)]
  const plan=suggestPlan(batches,resources)
  assert.equal(task(plan,'FIRST','prep').start,0)
  assert.equal(task(plan,'FIRST','dye').resourceId,'D1')
  assert.equal(task(plan,'LATE','dye').resourceId,'D2')
  assert.deepEqual(checkPlan(batches,resources,plan).errors,[])
})

test('suggestions reserve a wash hour after a family change and continue through the night', () => {
  const batches=[batch('A','blue',200,12),batch('B','gray',200,38)]
  const plan=suggestPlan(batches,resources)
  assert.equal(task(plan,'A','dye').end,6)
  assert.equal(task(plan,'B','dye').start,7)
  assert.equal(task(plan,'B','finish').start,11)
  assert.equal(checkPlan(batches,resources,plan).warnings.length,1)
  const cards=createWorkCards(batches,resources,plan)
  const issuedCheck=checkPlan([],resources,[],cards)
  assert.equal(issuedCheck.warnings.length,0)
  assert.deepEqual(issuedCheck.washes.map(({resourceId,start,end})=>[resourceId,start,end]),[['D1',6,7]])
})

test('a vat changing colors reserves cleaning immediately after the previous batch', () => {
  const batches=[batch('A','blue',200,36),batch('B','gray',200,58)]
  batches[0].durations=[2,10,2]
  const plan=suggestPlan(batches,resources)
  assert.equal(task(plan,'B','dye').start,13)
  const early=plan.map(op=>op.id==='B:dye'?{...op,start:12,end:16}:op)
  assert.ok(checkPlan(batches,resources,early).errors.some(error=>error.kind==='changeover'))
})

test('continuous production allows an operation longer than a day and splits capacity at the visible boundaries', () => {
  const batches=[{...batch('A','blue',200,50),durations:[2,26,2]}]
  const plan=suggestPlan(batches,resources)
  assert.equal(task(plan,'A','dye').start,2)
  assert.equal(task(plan,'A','dye').end,28)
  assert.equal(task(plan,'A','finish').start,28)
  assert.deepEqual(checkPlan(batches,resources,plan).errors,[])
  const [firstDye,secondDye]=[0,1].map(day=>productionCapacity(resources,plan,day,1).find(stage=>stage.id==='dye'))
  assert.equal(firstDye.standardHours,22)
  assert.equal(secondDye.standardHours,4)
  assert.equal(firstDye.availableHours,46)
  assert.equal(secondDye.availableHours,46)
  const invalid=plan.map(op=>op.stage==='dye'?{...op,start:NaN}:op)
  assert.ok(checkPlan(batches,resources,invalid).errors.length>0)
})

test('manual changes surface capacity, route and late delivery conflicts before issuing cards', () => {
  const batches=[batch('A','blue',200,12),batch('B','blue',200,32)]
  const plan=suggestPlan(batches,resources).map(op=>op.batchId==='B' && op.stage==='dye'
    ? {...op,start:2,end:6} : op.batchId==='B' && op.stage==='finish' ? {...op,start:31,end:33} : op)
  const {errors}=checkPlan(batches,resources,plan)
  assert.ok(errors.some(e=>e.kind==='overlap'))
  assert.ok(errors.some(e=>e.kind==='sequence'))
  assert.ok(errors.some(e=>e.kind==='late'))
  assert.throws(()=>createWorkCards(batches,resources,plan),/排产检查未通过/)
})

test('an incomplete or incompatible route cannot be converted', () => {
  const batches=[batch('A','blue',200,12)]
  const plan=suggestPlan(batches,resources)
  const changed=plan.filter(op=>op.stage!=='finish').map(op=>op.stage==='dye' ? {...op,resourceId:'D2'} : op)
  const {errors}=checkPlan(batches,resources,changed)
  assert.ok(errors.some(e=>e.kind==='missing'))
  assert.ok(errors.some(e=>e.kind==='capacity'))
  assert.throws(()=>createWorkCards([],resources,[]),/排产检查未通过/)
})

test('converting a checked plan snapshots one card per batch and keeps its device time reserved', () => {
  const batches=[batch('A','blue',350,12),batch('B','blue',350,34)]
  const first=suggestPlan(batches.slice(0,1),resources)
  const cards=createWorkCards(batches.slice(0,1),resources,first)
  assert.equal(cards.length,1)
  assert.deepEqual(cards[0].operations.map(op=>op.stage),['prep','dye','finish'])
  assert.equal(cards[0].vat,'染缸 01')
  assert.notEqual(cards[0].operations[0],first[0])
  const next=suggestPlan(batches.slice(1),resources,cards)
  assert.ok(task(next,'B','prep').start>=task(first,'A','prep').end)
  assert.throws(()=>createWorkCards(batches.slice(0,1),resources,first,cards),/排产检查未通过/)
})

test('a scheduled existing work card keeps its original number', () => {
  const batches=[{...batch('A','blue',350,12),cardNumber:'Y261214001'}]
  const plan=suggestPlan(batches,resources)
  assert.equal(createWorkCards(batches,resources,plan)[0].number,'Y261214001')
})

test('a PD plan converts to a unique Y card only when issuing and leaves its draft unchanged',()=>{
  const batches=[{...batch('A','blue',350,12),flowCardNumber:'PD2612140001'}]
  const plan=suggestPlan(batches,resources)
  assert.equal(plan[0].cardNumber,'PD2612140001')
  const cards=createWorkCards(batches,resources,plan)
  assert.equal(cards[0].number,'Y2612140001')
  assert.equal(batches[0].flowCardNumber,'PD2612140001')
  assert.equal(plan[0].cardNumber,'PD2612140001')
  assert.ok(cards[0].operations.every(operation=>operation.cardNumber==='Y2612140001'))
  const reserved=[{number:'Y2612140001',batchId:'other',operations:[]}]
  const duplicate=createWorkCards(batches,resources,plan,reserved)
  assert.notEqual(duplicate[0].number,'Y2612140001')
  assert.match(duplicate[0].number,/^Y/)
})

test('opening one planned vat issues its complete route and preserves every other draft and selection',()=>{
  const batches=['A','B'].map((id,index)=>({...batch(id,'blue',350,40),flowCardNumber:'PD261214000'+(index+1)}))
  const plan=suggestPlan(batches,resources)
  const state={batches,plan,selectedBatchIds:['A','B'],cards:[],checked:false}
  const patch=issuePlanningBatches(state,resources,['A'])
  assert.deepEqual(patch.selectedBatchIds,['B'])
  assert.deepEqual(patch.plan,plan.filter(op=>op.batchId==='B'))
  assert.equal(patch.cards.length,1)
  assert.equal(patch.cards[0].number,'Y2612140001')
  assert.deepEqual(patch.cards[0].operations.map(op=>op.stage),['prep','dye','finish'])
  assert.ok(patch.plan.every(op=>op.cardNumber==='PD2612140002'))
  assert.equal(patch.checked,false)
  assert.deepEqual(state.selectedBatchIds,['A','B'])
  assert.equal(state.cards.length,0)
  assert.deepEqual(checkPlan([batches[1]],resources,patch.plan,patch.cards).errors,[])
  const next=issuePlanningBatches({...state,...patch},resources,['B'])
  assert.equal(next.cards.length,2)
  assert.equal(next.plan.length,0)
  assert.throws(()=>issuePlanningBatches({...state,...patch},resources,['A']),/请选择未开卡的计划/)
})

test('single-vat opening cannot bypass conflicts with another planned vat',()=>{
  const batches=['A','B'].map(id=>batch(id,'blue',350,40))
  const plan=suggestPlan(batches,resources)
  const first=task(plan,'A','prep')
  const overlapping=plan.map(op=>op.id==='B:prep'?{...op,start:first.start,end:first.end}:op)
  assert.throws(()=>issuePlanningBatches({batches,plan:overlapping,selectedBatchIds:['A','B'],cards:[]},resources,['A']),/排产检查未通过/)
})

test('completed front-end steps are not queued again and active vat time remains reserved',()=>{
  const b={...batch('A','blue',200,40),dyeReadyAt:2,route:[
    {stage:'prep',standardHours:12,completed:true},
    {stage:'dye',standardHours:6},
    {stage:'finish',standardHours:2},
  ]}
  const machines=resources.map(resource=>resource.id==='D1'?{...resource,availableFrom:3}:resource)
  const plan=suggestPlan([b],machines)
  assert.equal(plan.length,2)
  assert.equal(task(plan,'A','dye').start,3)
  assert.deepEqual(checkPlan([b],machines,plan).errors,[])
  const early=plan.map(op=>op.stage==='dye'?{...op,start:2,end:8}:op)
  assert.ok(checkPlan([b],machines,early).errors.some(error=>error.kind==='overlap'))
})

test('the first dye task may start at eight hours, but later first tasks block card opening',()=>{
  const b={...batch('A','blue',200,60),durations:[8,6,2]}
  const plan=suggestPlan([b],resources)
  assert.equal(task(plan,'A','dye').start,8)
  assert.deepEqual(checkPlan([b],resources,plan).errors,[])
  const late=plan.map(op=>op.stage==='prep'?op:{...op,start:op.start+0.5,end:op.end+0.5})
  assert.ok(checkPlan([b],resources,late).errors.some(error=>error.kind==='first-vat-wait'))
  assert.throws(()=>createWorkCards([b],resources,late),/排产检查未通过/)
})

test('the eight-hour limit applies to the first vat only, including after partial card opening',()=>{
  const batches=[batch('A','blue',200,40),batch('B','blue',200,60)]
  batches[0].durations=[2,8,2]
  const plan=suggestPlan(batches,resources)
  assert.equal(task(plan,'B','dye').start,10)
  assert.deepEqual(checkPlan(batches,resources,plan).errors,[])
  const patch=issuePlanningBatches({batches,plan,selectedBatchIds:['A','B'],cards:[]},resources,['A'])
  assert.deepEqual(checkPlan([batches[1]],resources,patch.plan,patch.cards).errors,[])
})

test('设备产能按时段统计，染前和染后共用定型机工时',()=>{
  const machines=['酶退机','退煮机','定型机','定型机'].map((equipment,id)=>({id,equipment}))
  const operations=[
    {resourceId:0,start:22,end:25},{resourceId:1,start:26,end:28},
    {resourceId:2,start:28,end:31},{stage:'dye',start:31,end:36},
    {resourceId:3,start:36,end:40},
  ].map(op=>({...op,batchId:'A'}))
  const metrics=equipmentCapacity(machines,operations,1,1)
  assert.deepEqual(metrics.map(item=>[item.name,item.standardHours,item.availableHours]),
    [['酶退机',1,23],['退煮机',2,23],['染前定型',3,46],['染后定型',4,46]])
})

test('设备每天可用23小时，三天负荷超额时显示完整百分比',()=>{
  const machines=Array.from({length:6},(_,id)=>({id,equipment:'定型机'}))
  const metric=equipmentCapacity(machines,[],0,3,{染前定型:[153,159,144]})[2]
  assert.equal(metric.availableHours,414)
  assert.equal(metric.percent,110)
})
