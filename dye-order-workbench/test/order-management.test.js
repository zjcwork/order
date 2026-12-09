import test from 'node:test'
import assert from 'node:assert/strict'
import {buildOrderTracking,orderProgress,pendingProcessReview} from '../src/order-management.js'
import {filterBySampleType} from '../src/order-query.js'
import {flowCardStatus,productionProgress,progressTiming} from '../src/order-production-progress.js'
import {orderProcessHistory} from '../src/order-process-history.js'
import {orderRecipeHistory} from '../src/order-recipe-history.js'

const dye = (recipe,method) => ({name:'染色',planned:'配方：'+recipe+'，工艺：'+method,
  parameters:[{label:'配方',setting:recipe},{label:'工艺',setting:method}]})
function sample(id,day,options={}) {
  return {id,mark:'甲-1',colorCode:'藏青',created:'2026-11-'+day+'T00:00:00Z',
    status:'已确认',lab:{decision:'通过'},history:[],...options}
}
function card(order,steps) {
  return {id:'T2611'+order.created.slice(8,10)+'001',orderId:order.id,steps,time:order.created}
}
const track=orders=>buildOrderTracking(orders,new Map(orders.map(o=>[o.id,{marks:[o.mark],keywords:[]}])))

test('订单状态按确认、审色和工艺审核的实际进度显示',()=>{
  const order=sample('A','05',{otherColors:[{colorCode:'红'}]})
  const status=changes=>track([{...order,...changes}])[0].orderStatus
  assert.equal(status({status:'待确认'}),'订单确认')
  assert.equal(status({status:'待补充'}),'订单确认')
  assert.equal(status({lab:null}),'颜色审核')
  assert.equal(status({}),'工艺审核')
  order.card={...card(order,[]),startedAt:order.created}
  assert.equal(status({}),'工艺审核')
  order.card.finishedAt=order.created
  assert.equal(status({}),'工艺审核')
  order.card.inspections=[{confirmation:'通过',snapshot:{cardId:order.card.id,finishedAt:order.created,completionIndex:-1}}]
  assert.equal(status({}),'进行中')
  assert.equal(status({card:null,review:{method:'直接审核'}}),'进行中')
})

test('工艺待审核涵盖已确认订单各环节，只有明确无需带布才走直接审核',()=>{
  const base=sample('A','05')
  const direct={...base,lab:{decision:'通过',colors:[{colorCode:'藏青',needsTrial:'否'}]}}
  const mixed={...direct,otherColors:[{colorCode:'红',needsTrial:'是'}]}
  assert.equal(pendingProcessReview({...base,status:'待确认'}),null)
  assert.deepEqual(pendingProcessReview({...base,lab:null}),
    {method:'待判定',label:'待审核',color:'purple',detail:'待化验室审核'})
  assert.deepEqual(pendingProcessReview({...direct,otherColors:[{colorCode:'红'}]}),
    {method:'待判定',label:'待审核',color:'default',detail:'带布要求待确认'})
  assert.deepEqual(pendingProcessReview(direct),{method:'直接审核',label:'待审核',color:'cyan'})
  assert.deepEqual(pendingProcessReview(mixed),{method:'带布后审核',label:'待开卡',color:'gold'})
  assert.equal(pendingProcessReview({...direct,trialNotice:{}}).method,'带布后审核')
  assert.equal(pendingProcessReview({...direct,review:{time:base.created}}),null)
})

test('工艺待审核识别本轮验收及工艺确认，历史已确认记录不隐藏重带订单',()=>{
  const order=sample('A','05')
  order.card={...card(order,[]),requiresAcceptance:true,finishedAt:order.created}
  assert.equal(pendingProcessReview(order).label,'待验收')
  const inspection={result:'合格',snapshot:{cardId:order.card.id,finishedAt:order.created,completionIndex:-1}}
  order.card.inspections=[inspection]
  assert.equal(pendingProcessReview(order).label,'待确认')
  inspection.result='不合格'
  assert.equal(pendingProcessReview(order).label,'待确认')
  assert.equal(pendingProcessReview(order).detail,'带布验收不合格')
  inspection.result='合格'
  inspection.confirmation='通过'
  assert.equal(pendingProcessReview(order),null)
  order.card.finishedAt=null
  order.card.operation='待复做'
  assert.equal(pendingProcessReview(order).label,'进行中')
  assert.equal(pendingProcessReview(order).detail,'待开始')
  order.card.startedAt=order.created
  order.card.operation='染色'
  assert.equal(pendingProcessReview(order).label,'进行中')
  order.card.finishedAt=order.created
  delete order.card.inspections
  delete order.card.requiresAcceptance
  assert.equal(pendingProcessReview(order).label,'待审核')
})

test('工艺审核的打样类型按色号汇总，优先使用已审核类型',()=>{
  const order=sample('A','05',{color:'蓝',sampleType:'大货',
    otherColors:[{colorCode:'红',sampleType:'复样'},{colorCode:'白',sampleType:'大货'},{colorCode:'灰'}],
    lab:{decision:'通过',colors:[{colorCode:'藏青',color:'蓝',sampleType:'抄样'}]}})
  const counts=order=>filterBySampleType([{order}],'全部','process').counts
  assert.deepEqual(counts(order),{全部:4,抄样:1,打样:1,不打不抄:2})
  assert.deepEqual(counts(sample('B','05')),{全部:1,抄样:0,打样:0,不打不抄:1})
  order.lab.colors[0].sampleType=' '
  order.sampleType='复样'
  assert.deepEqual(counts(order),{全部:4,抄样:0,打样:2,不打不抄:2})
  assert.equal(order.sampleType,'复样')
})

test('order progress distinguishes confirmation, rework, acceptance and process approval',()=>{
  const order=sample('A','03')
  assert.equal(orderProgress({...order,status:'待补充'}).label,'订单待补充')
  assert.equal(orderProgress({...order,lab:undefined}).label,'待化验室审核')
  order.card={...card(order,[]),operation:'待复做'}
  assert.equal(orderProgress(order).label,'带布待开始')
  order.card.startedAt=order.created
  assert.equal(orderProgress(order).label,'带布进行中')
  const [reopened]=track([order])
  assert.equal(reopened.tracking.trial.label,'进行中')
  assert.equal(reopened.tracking.trial.detail,order.card.id)
  assert.ok(!productionProgress(reopened).trial.operation)
  Object.assign(order.card,{operation:'已完工',finishedAt:order.created,requiresAcceptance:true})
  assert.equal(orderProgress(order).label,'带布待验收')
  order.card.inspections=[{snapshot:{cardId:order.card.id,finishedAt:order.created,completionIndex:-1}}]
  assert.equal(orderProgress(order).label,'验收待确认')
  order.card.inspections[0].confirmation='通过'
  assert.equal(orderProgress(order).label,'待工艺审核')
  order.review={cardId:order.card.id}
  assert.equal(orderProgress(order).label,'工艺已通过')
})

test('history uses exact marks and prior orders, keeps individual rework snapshots and their own recipes',()=>{
  const order=sample('A','05',{recipeNo:'Cnew'})
  order.card=card(order,[dye('Cnew','02100-1')])
  const oldPlan={action:'重新带布',cardId:order.card.id,steps:[dye('Cold','0210')],time:order.created}
  order.history=[oldPlan,{...oldPlan,steps:[{name:'染色',planned:'活性染色，浴比 1:8'}]}]
  const older=sample('B','01',{recipeNo:'Cprior'})
  const similar=sample('C','01',{mark:'甲-12',recipeNo:'Cwrong'})
  const newer=sample('D','06',{recipeNo:'Cfuture'})
  const rows=track([order,older,similar,newer])
  const [current]=rows[0].current
  assert.equal(current.recipeNos.join(), 'Cnew')
  assert.deepEqual(current.methods,['02100-1'])
  assert.match(current.processVersion,/^G\d+ V\d+$/)
  assert.deepEqual(orderRecipeHistory(rows[0],rows).map(version=>version.number).sort(),['Cnew','Cold','Cprior'])
  assert.equal(rows[0].archived.length,2)
  assert.ok(rows[0].archived.find(route=>route.recipeNos.includes('Cold')).processVersion!==current.processVersion)
})

test('color-specific routes and unissued recipes retain the correct scope',()=>{
  const order=sample('A','05')
  order.card=card(order,[{...dye('C101','0210'),colorIndex:0,colorCode:'蓝'},
    {...dye('','0211-2'),colorIndex:1,colorCode:'红'}])
  const [row]=track([order])
  assert.deepEqual(row.current.map(r=>[r.colorLabel,r.recipeNos,r.methods]),
    [['蓝',['C101'],['0210']],['红',[],['0211-2']]])
  assert.deepEqual(row.archived,[])
})

test('legacy whole-card plan and actual remain separately visible',()=>{
  const order=sample('A','03')
  order.card={...card(order,undefined),plannedProcess:'水洗两道',actualProcess:'水洗三道'}
  const [row]=track([order])
  assert.equal(row.current[0].details[0].planned,'水洗两道')
  assert.equal(row.current[0].details[0].actual,'水洗三道')
})

test('tracking separates live trial progress from sampling requirements and production scheduling',()=>{
  const first=sample('A','05',{sampleType:'打样',scheduledVatNo:' A-01 ',recipeNo:'C123',
    otherColors:[{colorCode:'红',sampleType:'复样',vats:3}]})
  first.card={...card(first,[dye('C123','0210')]),startedAt:first.created,operation:'染色',percent:65}
  const second=sample('B','05',{sampleType:'大货',lab:{decision:'通过',colors:[{colorCode:'藏青',needsTrial:'否'}]}})
  const [running,bulk]=track([first,second])
  assert.deepEqual(running.tracking.trial,{label:'进行中',color:'processing',percent:65,detail:first.card.id+' · 染色'})
  assert.equal(running.tracking.sampling.label,'待分配')
  assert.deepEqual(running.tracking.production,{running:0,completed:0,notStarted:4})
  assert.deepEqual(running.colorStages.map(color=>color.scheduledVatNo),['A-01',''])
  assert.equal(bulk.tracking.trial.label,'无需带布')
  assert.equal(bulk.tracking.sampling.label,'待分配')
  assert.deepEqual(bulk.tracking.production,{running:0,completed:0,notStarted:0})
})

test('a confirmed trial does not imply that the order has been sampled or produced',()=>{
  const order=sample('A','05',{sampleType:'抄样',recipeNo:'C123'})
  order.card={...card(order,[]),finishedAt:order.created,percent:100,inspections:[{
    confirmation:'通过',snapshot:{cardId:card(order,[]).id,finishedAt:order.created,completionIndex:-1},
  }]}
  const [{tracking}]=track([order])
  assert.deepEqual(tracking.trial,{label:'已完成',color:'green',percent:100})
  assert.equal(tracking.sampling.label,'待分配')
  assert.deepEqual(tracking.production,{running:0,completed:0,notStarted:0})
})

test('打样状态按色号的流程卡汇总，进行中显示已登记的枪数',()=>{
  const order=sample('A','05',{sampleType:'打样',otherColors:[{colorCode:'红',sampleType:'打样'}]})
  const first={type:'打样',number:'DM-1',startedAt:order.created,shotCount:0}
  const second={type:'打样',number:'DM-2',colorIndex:1,startedAt:order.created,shotCount:2}
  const status=cards=>track([{...order,flowCards:cards}])[0].tracking.sampling
  assert.equal(status([{...first,startedAt:null,label:'未开始'},{...second,startedAt:null,label:'未开始'}]).label,'待分配')
  assert.equal(status([{...first,startedAt:null}]).label,'待分配')
  assert.deepEqual(status([first,second]),{label:'进行中',color:'processing',shotCount:2,owners:[]})
  assert.deepEqual(status([{...first,owner:'陈宁'},{...second,owner:'沈悦'}]).owners,['陈宁','沈悦'])
  assert.deepEqual(status([{...first,owner:'陈宁'},{...second,owner:' 陈宁 '},
    {...first,number:'DM-3',finishedAt:order.created,owner:'沈悦'}]).owners,['陈宁'])
  assert.equal(status([first]).shotCount,0)
  assert.equal(status([first,{...second,shotCount:null}]).shotCount,null)
  assert.equal(status([{...first,finishedAt:order.created}]).label,'待分配')
  assert.equal(status([first,second].map(card=>({...card,finishedAt:order.created}))).label,'已完成')
})

test('量产按缸跨色号汇总，预排余量计入未开始，打样卡不计入量产',()=>{
  const order=sample('A','05',{vats:4,otherColors:[{colorCode:'红',vats:2}],flowCards:[
    {type:'打样',number:'DM1',label:'进行中',shotCount:3},
    {type:'量产',number:'Y1',startedAt:'2026-11-05 08:00'},
    {type:'量产',number:'Y2',startedAt:'2026-11-05 09:00',finishedAt:'2026-11-05 12:00'},
    {type:'量产',number:'Y3',label:'未开工'},
    {type:'量产',number:'Y4',colorIndex:1,startedAt:'2026-11-06 08:00'},
  ]})
  const at=time=>buildOrderTracking([order],new Map(),time)[0]
  const early=at('2026-11-05 10:00')
  assert.deepEqual(early.tracking.production,{running:2,completed:0,notStarted:4})
  assert.equal(productionProgress(early,'2026-11-05 10:00').groups[1].cards.at(-1).label,'未开始')
  assert.deepEqual(at('2026-11-06 09:00').tracking.production,{running:2,completed:1,notStarted:3})
  assert.deepEqual(track([{...order,orderType:'预打样',flowCards:[]}])[0].tracking.production,
    {running:0,completed:0,notStarted:0})
})

test('色号流程卡状态仅显示进行中或已超时，已完工及其他状态留空',()=>{
  const card={label:'进行中',startedAt:'2026-11-05T08:00:00Z',due:'2026-11-05T12:00:00Z'}
  const statusAt=(record,now)=>flowCardStatus({...record,...progressTiming(record,now)})
  assert.equal(statusAt(card,card.due),'进行中')
  assert.equal(statusAt(card,'2026-11-05T13:00:00Z'),'已超时')
  assert.equal(statusAt({...card,finishedAt:'2026-11-05T12:30:00Z'},'2026-11-05T13:00:00Z'),'')
  for (const label of ['已完成','未开工','待分配','无需打样','已排产','未登记']) {
    assert.equal(flowCardStatus({label,lateHours:0}),'')
  }
})

test('time progress stops at the recorded finish and measures lateness against the deadline',()=>{
  const card={startedAt:'2026-11-05T08:00:00Z',due:'2026-11-05T12:00:00Z'}
  assert.deepEqual(progressTiming(card,'2026-11-05T10:00:00Z'),{percent:50,lateHours:0})
  assert.deepEqual(progressTiming(card,'2026-11-05T13:30:00Z'),{percent:100,lateHours:1.5})
  assert.deepEqual(progressTiming({...card,finishedAt:'2026-11-05T11:00:00Z'},'2026-11-06T14:00:00Z'),
    {percent:75,lateHours:0})
  assert.equal(progressTiming({startedAt:'2026-11-05 08:00',due:'2026-11-05'},'2026-11-05 20:00').lateHours,0)
})

test('color progress keeps real scheduling facts separate from demo flow cards',()=>{
  const order=sample('A','05',{scheduledVatNo:'A-01',vats:1,rolls:20,planQtyUnit:'匹',
    otherColors:[{colorCode:'白',sampleType:'大货'}]})
  order.card={...card(order,[]),startedAt:order.created,due:'2026-11-05',owner:'沈悦'}
  const now='2026-11-07T14:00:00Z'
  const real=productionProgress(track([order])[0],now)
  assert.equal(real.trial.number,order.card.id)
  assert.equal(real.trial.owner,'沈悦')
  assert.deepEqual(real.groups.map(color=>color.cards.map(row=>row.label)),[['无需打样','已排产'],['无需打样','未登记']])
  assert.equal(real.groups[0].planned,'1缸 | 20匹')
  assert.ok(real.groups.every(color=>color.cards.every(row=>!row.number)))
  const demo=productionProgress(track([{...order,id:'DY-DEMO-TRIAL-001',sampleType:'打样',trialDemoVersion:1,card:null}])[0],now)
  assert.ok(demo.groups[0].cards.some(row=>row.demo && row.number.startsWith('DM') && row.finishedAt))
  assert.ok(demo.groups[0].cards.some(row=>row.demo && row.number.startsWith('Y') && row.label==='未开工'))
})

test('process history groups usage and attaches confirmations and changes to the matching version',()=>{
  const current=sample('A','05')
  const prior=sample('B','01')
  const unrelated=sample('C','01',{mark:'甲-12'})
  const reused=[dye('C101','0210')]
  const retired=[dye('C002','0211')]
  current.card=card(current,reused)
  prior.card=card(prior,reused)
  unrelated.card=card(unrelated,reused)
  prior.review={cardId:prior.card.id,by:'审核人',time:'2026-11-02T00:00:00Z'}
  const snapshot={cardId:'T261104001',cardTime:'2026-11-04T08:00:00Z',steps:retired}
  current.card.inspections=[{id:'old',confirmation:'通过',confirmedBy:'历史确认人',confirmedAt:'2026-11-04T13:00:00Z',snapshot},
    {id:'failed',result:'不合格',note:'手感偏硬',snapshot}]
  current.history=[{action:'重新带布',cardId:'T261104001',steps:retired,time:'2026-11-04T14:00:00Z',by:'操作人',note:'调整手感'}]
  const rows=track([current,prior,unrelated])
  const versions=orderProcessHistory(rows[0],rows)
  assert.equal(versions.length,2)
  const [oldVersion,reusedVersion]=versions
  assert.equal(oldVersion.confirmation.by,'历史确认人')
  assert.equal(oldVersion.uses.length,1)
  assert.equal(oldVersion.uses[0].time,'2026-11-04T08:00:00Z')
  assert.equal(oldVersion.uses[0].defect,'手感偏硬')
  assert.equal(oldVersion.reworkRate,100)
  assert.equal(oldVersion.additionRate,null)
  assert.deepEqual(oldVersion.changes.map(change=>change.note),['调整手感'])
  assert.equal(reusedVersion.confirmation.by,'审核人')
  assert.deepEqual(reusedVersion.uses.map(use=>use.orderId),['A','B'])
  assert.ok(reusedVersion.uses.every(use=>!use.defect))
  assert.equal(reusedVersion.reworkRate,0)
  assert.deepEqual(reusedVersion.changes,[])
})

test('unconfirmed plans have no confirmation and example versions appear only on marked demo orders',()=>{
  const order=sample('A','05')
  const rows=track([order])
  assert.deepEqual(orderProcessHistory(rows[0],rows),[])
  const demo=sample('DY-DEMO-TRIAL-001','05',{trialDemoVersion:1})
  const demoRows=track([demo])
  const examples=orderProcessHistory(demoRows[0],demoRows)
  assert.equal(examples.length,2)
  assert.ok(examples.every(version=>version.demo))
  assert.deepEqual(examples.map(version=>version.additionRate),[0,100])
  assert.equal(examples[1].uses[0].dyeCheck,'正常')
  demo.card=card(demo,[dye('C101','0210')])
  const liveRows=track([demo])
  const [live]=orderProcessHistory(liveRows[0],liveRows)
  assert.equal(live.confirmation,null)
  assert.equal(live.demo,undefined)
})

test('recipe history keeps exact versions, scoped ratios and observed card uses',()=>{
  const order=sample('A','05',{recipeNo:'C-ISSUED',bathRaw:'1:8',bathResult:'1：7',
    otherColors:[{colorCode:'红',bathRaw:'303',bathResult:'旧缸号'}]})
  const older=sample('B','01',{recipeNo:'C-320v1'})
  const unrelated=sample('C','01',{mark:'甲-12',recipeNo:'C-WRONG'})
  const newer=sample('D','06',{recipeNo:'C-NEWER'})
  order.card=card(order,[{...dye('C-320v2','0210'),colorCode:'藏青',colorIndex:0},
    {...dye('C-321v1','0211'),colorCode:'红',colorIndex:1}])
  order.card.inspections=[{id:'pass',confirmation:'通过',snapshot:{cardId:order.card.id,
    cardTime:order.card.time,steps:order.card.steps}}]
  order.history=[{action:'重新带布',cardId:order.card.id,steps:[order.card.steps[0]]}]
  const rows=track([order,older,unrelated,newer])
  const history=orderRecipeHistory(rows[0],rows)
  assert.deepEqual(history.map(version=>version.number).sort(),['C-320v1','C-320v2','C-321v1','C-ISSUED'])
  const version=history.find(record=>record.number==='C-320v2')
  assert.deepEqual(version.uses.map(use=>use.cardId),[order.card.id])
  assert.deepEqual(version.bathRatios,['1:7'])
  assert.equal(version.uses.length,1)
  assert.equal(version.uses[0].colors,'藏青')
  assert.equal(version.confirmation,undefined)
  assert.equal(version.reworkRate,100)
  assert.equal(version.additionRate,null)
  assert.deepEqual(version.stages,[])
  assert.deepEqual(history.find(record=>record.number==='C-321v1').bathRatios,[])
  assert.equal(history.find(record=>record.number==='C-321v1').reworkRate,0)
  assert.deepEqual(history.find(record=>record.number==='C-ISSUED').uses,[])
})

test('recipe materials and changes are demo only and never replace an issued recipe',()=>{
  const order=sample('DY-DEMO-TRIAL-001','05',{recipeNo:'C-ISSUED',trialDemoVersion:1})
  const rows=track([order])
  const versions=orderRecipeHistory(rows[0],rows)
  assert.deepEqual(versions.map(version=>version.number),['C-ISSUED V2','C-ISSUED V1','C-ISSUED'])
  assert.ok(versions.slice(0,2).every(version=>version.demo && version.stages.length))
  assert.ok(versions[0].confirmation.by && versions[0].confirmation.time)
  assert.deepEqual(versions.map(version=>version.additionRate),[0,100,null])
  assert.equal(versions[0].changes.length,1)
  assert.deepEqual(versions[2].stages,[])
})
