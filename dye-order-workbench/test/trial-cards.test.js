import test from 'node:test'
import assert from 'node:assert/strict'
import {act, stageOf} from '../src/workflow.js'
import {applyTrialAction, trialState, isCardOpenOverDay} from '../src/trial-cards.js'
import {persistTrialBatch, storeKey} from '../src/data.js'
import {trialCardViews,updateSelectedTrial} from '../src/trial-card-context.js'
import {issueProcessSteps,trialProcessSources} from '../src/trial-processes.js'
import {buildOrderTracking,pendingProcessReview} from '../src/order-management.js'
import {productionProgress} from '../src/order-production-progress.js'
import {confirmationProcessSteps} from '../src/trial-card-details.js'

const production = {name:'周岚', role:'生产科'}
const execution = {name:'沈悦', role:'带布执行'}
const sales = {name:'林晓', role:'业务跟单员'}
const time = '2026-12-01T10:00:00.000Z'

test('开卡超时按实际24小时计算，恰好一天、未来和无效时间不标红',()=>{
  const opened='2026-12-01T10:00:00.000Z'
  assert.equal(isCardOpenOverDay(opened,'2026-12-02T09:59:59.999Z'),false)
  assert.equal(isCardOpenOverDay(opened,'2026-12-02T10:00:00.000Z'),false)
  assert.equal(isCardOpenOverDay(opened,'2026-12-02T10:00:00.001Z'),true)
  assert.equal(isCardOpenOverDay('2026-12-02T18:00:00+08:00','2026-12-03T10:00:01Z'),true)
  assert.equal(isCardOpenOverDay('2026-12-05T10:00:00Z',opened),false)
  assert.equal(isCardOpenOverDay(null,opened),false)
  assert.equal(isCardOpenOverDay('invalid',opened),false)
})
const eligible = {
  id:'DY-T1', status:'已确认', client:'华锦', fabric:'棉布', orderType:'客户报单', mark:'甲12',
  color:'黑', colorCode:'B3', reportLots:[{id:'lot-1',mark:'乙6'}],
  lab:{decision:'通过', colors:[{color:'黑',colorCode:'B3',needsTrial:'否'}]}, history:[],
}
const noticeFields = {quantity:2, unit:'米', cut:false, note:'请备布'}
const inspection = {width:125, ph:6.5, meterSample:'半米样', checks:{'工艺':true,'套色':true,'手感':null}, result:'合格', note:'验收一轮'}
const route = {owner:execution.name, due:'2026-12-03', steps:[{name:'染色',planned:'活性染色'}]}
function begin(order = eligible) {
  return act(act(order,'issue',route,production,time),'start',{},execution,time)
}
function finish(order = begin(), actual = '水洗两道') {
  const completed = act(order,'reportStep',{stepId:'step-1',percent:100,actual},execution,time)
  return act(completed,'finish',{result:'带布完成'},execution,time)
}

test('确认工艺归入所选卡的验收记录，可从带布工艺取用，保留当时的验收快照',()=>{
  const pending=applyTrialAction(finish(),'inspect',inspection,execution,time)
  const snapshot=structuredClone(pending.card.inspections[0].snapshot)
  const fields={result:'通过',steps:[{name:'平蒸',planned:'温度：62°C'}]}
  const saved=applyTrialAction(pending,'confirm',fields,production,time)
  assert.equal(trialState(saved),'done')
  assert.equal(saved.card.id,pending.card.id)
  assert.deepEqual(saved.card.steps,pending.card.steps)
  assert.deepEqual(saved.card.inspections[0].snapshot,snapshot)
  assert.deepEqual(trialProcessSources([saved]).trials[0].steps,fields.steps)
  assert.throws(()=>applyTrialAction(pending,'confirm',{...fields,steps:[]},production,time),/工序/)
  const failed=applyTrialAction(finish(),'inspect',{...inspection,result:'不合格'},execution,time)
  assert.throws(()=>applyTrialAction(failed,'confirm',fields,production,time),/不合格/)
})

test('确认工艺后可另行审核，审核沿用确认时的工艺设定',()=>{
  const pending=applyTrialAction(finish(),'inspect',inspection,execution,time)
  const fields={result:'通过',steps:[{name:'平蒸',planned:'温度：62°C'}]}
  const confirmed=applyTrialAction(pending,'confirmProcess',fields,production,time)
  assert.equal(pendingProcessReview(confirmed).label,'待审核')
  assert.equal(buildOrderTracking([confirmed],new Map())[0].orderStatus,'工艺审核')
  const reviewed=applyTrialAction(confirmed,'approve',{},production,time)
  assert.deepEqual(reviewed.history.slice(-2).map(event=>event.action),['确认带布验收','订单工艺审核通过'])
  assert.equal(reviewed.review.process,'1. 平蒸：温度：62°C')
  assert.deepEqual(reviewed.card.steps,pending.card.steps)
  assert.equal(pendingProcessReview(reviewed),null)
  assert.equal(buildOrderTracking([reviewed],new Map())[0].orderStatus,'进行中')
  assert.throws(()=>applyTrialAction(reviewed,'confirmProcess',fields,production,time),/当前环节/)
  assert.throws(()=>applyTrialAction(pending,'confirmProcess',fields,sales,time),/生产科/)
  const failed=applyTrialAction(finish(),'inspect',{...inspection,result:'不合格'},execution,time)
  assert.throws(()=>applyTrialAction(failed,'confirmProcess',fields,production,time),/不合格/)
  assert.equal(failed.card.inspections[0].confirmation,null)
})

test('带布通知从工艺选择弹窗开卡，复用开卡权限和工序校验并进入进行中',()=>{
  const noticed=applyTrialAction(eligible,'notice',noticeFields,sales,time)
  const issued=applyTrialAction(noticed,'issue',route,production,time)
  assert.equal(trialState(issued),'running')
  assert.equal(issued.card.requiresAcceptance,true)
  assert.equal(issued.card.owner,execution.name)
  assert.deepEqual(issued.card.steps.map(({name,planned,percent,actual})=>({name,planned,percent,actual})),
    [{name:'染色',planned:'活性染色',percent:0,actual:''}])
  assert.deepEqual(issued.trialNotice,noticed.trialNotice)
  assert.throws(()=>applyTrialAction(noticed,'issue',route,sales,time),/生产科/)
  assert.throws(()=>applyTrialAction(noticed,'issue',{...route,steps:[]},production,time),/至少/)
  assert.throws(()=>applyTrialAction(issued,'issue',route,production,time),/当前环节/)
})

test('审色通过且任一颜色要求带布时自动列出通知，也允许给其他已审订单发手动通知', () => {
  const automatic = {...eligible,lab:{...eligible.lab,colors:[...eligible.lab.colors,{needsTrial:'是'}]}}
  assert.equal(trialState(eligible),null)
  assert.equal(trialState(automatic),'notice')
  const legacy={...eligible,needsTrial:'是',lab:{decision:'通过'}}
  assert.equal(trialState(applyTrialAction(legacy,'issue',route,production,time)),'running')
  assert.equal(trialState({...automatic,status:'待补充'}),null)
  const noticed = applyTrialAction(eligible,'notice',noticeFields,sales,time)
  assert.deepEqual(noticed.trialNotice,{...noticeFields,by:sales.name,time})
  assert.equal(trialState(noticed),'notice')
  assert.equal(noticed.card,undefined)
  assert.equal(applyTrialAction(noticed,'notice',noticeFields,sales),noticed)
  assert.throws(() => applyTrialAction({...eligible,lab:undefined},'notice',noticeFields,sales))
  assert.throws(() => applyTrialAction(eligible,'notice',{...noticeFields,quantity:0},sales))
  const toggled = applyTrialAction(automatic,'cut',{cut:true},execution,time)
  assert.equal(toggled.trialNotice.cut,true)
  assert.equal(toggled.trialNotice.by,execution.name)
  assert.equal(toggled.trialNotice.time,time)
  assert.equal(toggled.card,undefined)
  assert.equal(applyTrialAction(toggled,'cut',{cut:true},execution),toggled)
  assert.equal(applyTrialAction(toggled,'cut',{cut:false},execution).trialNotice.cut,false)
  assert.throws(() => applyTrialAction(begin(toggled),'cut',{cut:false},sales))
})

test('原卡完工后验收，保存当时卡片和订单，生产科确认后仍能独立审核工艺', () => {
  const issued = act(eligible,'issue',route,production,time)
  assert.equal(trialState(issued),'running')
  assert.throws(() => applyTrialAction(issued,'inspect',inspection,execution))
  const ended = finish()
  assert.equal(trialState(ended),'inspect')
  const inspected = applyTrialAction(ended,'inspect',inspection,execution,time)
  assert.equal(trialState(inspected),'confirm')
  const [record] = inspected.card.inspections
  assert.deepEqual([record.width,record.ph,record.meterSample,record.by,record.note],[125,6.5,'半米样','沈悦','验收一轮'])
  assert.deepEqual(record.checks,{'工艺':true,'pH':null,'带色':null,'浆料':null,'小样':null,'烘干':null,'套色':true,'弹力':null,'手感':null})
  assert.equal(record.snapshot.cardId,ended.card.id)
  assert.ok(record.snapshot.cut == null, '旧卡未登记切布')
  assert.equal(record.snapshot.steps[0].actual,'水洗两道')
  assert.deepEqual(record.snapshot.marks,['甲12','乙6'])
  assert.throws(() => applyTrialAction(inspected,'inspect',inspection,execution))
  assert.throws(() => applyTrialAction(inspected,'confirm',{result:'通过'},sales))
  const accepted = applyTrialAction(inspected,'confirm',{result:'通过',note:'复核完成'},production,time)
  assert.equal(trialState(accepted),'done')
  assert.deepEqual([accepted.card.inspections[0].confirmation,accepted.card.inspections[0].confirmationNote,
    accepted.card.inspections[0].confirmedBy,accepted.card.inspections[0].confirmedAt],['通过','复核完成','周岚',time])
  assert.equal(stageOf(accepted),'review')
  assert.equal(trialState(act(accepted,'approve',{},production,time)),'done')
  assert.equal(trialState(act(ended,'approve',{},production,time)),null)
})

test('退回和重新带布沿用原卡，单独保存并可按编号打印每次实际验收', () => {
  const first = applyTrialAction(finish(),'inspect',{...inspection,checks:{工艺:true,烘干:false},result:'不合格'},sales,time)
  assert.equal(first.card.inspections[0].checks['烘干'],false)
  assert.throws(() => applyTrialAction(first,'confirm',{result:'通过'},production))
  assert.throws(() => applyTrialAction(first,'confirm',{result:'不通过'},production))
  const returned = applyTrialAction(first,'confirm',{result:'不通过',note:'重做水洗'},production,time)
  assert.equal(trialState(returned),'running')
  assert.equal(returned.card.id,first.card.id)
  assert.equal(returned.card.steps[0].percent,0)
  assert.equal(returned.history.at(-1).steps[0].actual,'水洗两道')
  const second = applyTrialAction(finish(returned,'水洗三道'),'inspect',inspection,execution,time)
  const [original,latest] = second.card.inspections
  assert.notEqual(original.id,latest.id)
  assert.deepEqual([original.confirmation,original.confirmationNote,original.snapshot.steps[0].actual],['不通过','重做水洗','水洗两道'])
  assert.equal(latest.snapshot.steps[0].actual,'水洗三道')
  const printed = applyTrialAction(second,'print',{recordId:original.id},sales,time)
  assert.equal(printed.card.inspections[0].printedAt,time)
  assert.equal(printed.card.inspections[0].printedBy,sales.name)
  assert.ok(!printed.card.inspections[1].printedAt)
  assert.equal(applyTrialAction(printed,'print',{recordId:original.id},execution),printed)
  assert.throws(() => applyTrialAction(printed,'print',{recordId:'其他卡'},sales))
})

test('重新带布可退回执行中、待验收或待确认原卡，保留已登记的工序和验收', () => {
  const partial = act(begin(),'reportStep',{stepId:'step-1',percent:40,actual:'浸润'},execution,time)
  const completed = finish()
  const inspected = applyTrialAction(completed,'inspect',inspection,execution,time)
  for (const source of [partial,completed,inspected]) {
    assert.throws(() => applyTrialAction(source,'retry',{note:'核对工艺'},sales))
    const reopened = applyTrialAction(source,'retry',{note:'核对工艺'},production,time)
    assert.equal(trialState(reopened),'running')
    assert.equal(reopened.card.id,source.card.id)
    assert.deepEqual([reopened.card.steps[0].planned,reopened.card.steps[0].actual,reopened.card.percent],['活性染色','',0])
    assert.deepEqual(reopened.history.at(-1).steps,source.card.steps)
    assert.equal(applyTrialAction(reopened,'retry',{note:'核对工艺'},production),reopened)
    if (source === inspected) {
      assert.equal(reopened.card.inspections[0].supersededAt,time)
      assert.ok(!reopened.card.inspections[0].confirmedAt)
    }
  }
})

test('从工艺审核入口退回后再次完工，同一时间戳也须按新一轮重新验收', () => {
  const previous = applyTrialAction(finish(),'inspect',inspection,execution,time)
  const returned = act(previous,'rework',{note:'执行记录需核对'},production,time)
  assert.equal(trialState(returned),'running')
  const completed = finish(returned)
  assert.equal(completed.card.finishedAt,previous.card.finishedAt)
  assert.equal(trialState(completed),'inspect')
  assert.throws(() => applyTrialAction(completed,'confirm',{result:'通过'},production))
  assert.equal(applyTrialAction(completed,'inspect',inspection,execution,time).card.inspections.length,2)
})

test('仓库查询补出的订字随本次验收存档，后续来源批次变更保留原记录', () => {
  const marks = [' 甲12 ','乙6','乙6','丙81']
  const inspected = applyTrialAction(finish(),'inspect',{...inspection,marks},sales,time)
  marks[0] = '更改'
  const stored = JSON.parse(JSON.stringify(inspected))
  assert.deepEqual(stored.card.inspections[0].snapshot.marks,['甲12','乙6','丙81'])
})

test('拒绝无效实测值、验收选项、匿名提交以及异单卡', () => {
  const ended = finish()
  for (const change of [{width:0},{width:' '},{ph:-1},{ph:15},{ph:''},{meterSample:' '},{checks:{工艺:'否'}},{result:'未知'}]) {
    assert.throws(() => applyTrialAction(ended,'inspect',{...inspection,...change},execution))
  }
  assert.throws(() => applyTrialAction(ended,'inspect',inspection,{role:'带布执行',name:' '}))
  assert.throws(() => applyTrialAction({...ended,card:{...ended.card,orderId:'DY-other'}},'inspect',inspection,execution))
})

function orderStorage(rows) {
  let saved = rows == null ? null : JSON.stringify(rows)
  return {
    reads:0, writes:0,
    getItem(key) { assert.equal(key,storeKey); this.reads++; return saved },
    setItem(key,value) { assert.equal(key,storeKey); this.writes++; saved = value },
    records() { return JSON.parse(saved) },
  }
}

test('工艺审核的所有状态均可开独立新卡，保留原卡、审色和工艺记录',()=>{
  const running=begin(), ended=finish(running)
  const inspected=applyTrialAction(ended,'inspect',inspection,execution,time)
  const done=applyTrialAction(inspected,'confirm',{result:'通过'},production,time)
  const direct=act(eligible,'approveDirect',route,production,time)
  const pendingLab={...eligible,lab:undefined}
  const states=[pendingLab,eligible,applyTrialAction(eligible,'notice',noticeFields,sales,time),
    running,ended,inspected,done,direct]
  for (const order of states) {
    const saved=applyTrialAction(order,'issueTrial',route,production,time)
    const views=trialCardViews(saved)
    const latest=views.at(-1)
    assert.equal(trialState(latest),'running')
    assert.match(latest.card.id,/^T\d{9}$/)
    assert.deepEqual(saved.lab,order.lab)
    assert.deepEqual(saved.review,order.review)
    if (order.card) {
      assert.deepEqual(saved.card,order.card)
      assert.equal(trialState(views[0]),trialState(order))
      assert.notEqual(latest.card.id,order.card.id)
    }
    if (order===pendingLab) assert.equal(stageOf(saved),'lab')
    if (order===direct) assert.equal(stageOf(saved),'approved')
  }
  assert.throws(()=>applyTrialAction(eligible,'issueTrial',route,sales,time),/生产科/)
  assert.throws(()=>applyTrialAction({...eligible,status:'待确认'},'issueTrial',route,production,time),/当前环节/)
})

test('同单多卡可分别执行、批量验收及确认，刷新后仍可按卡查进度和工艺',async()=>{
  const first=finish()
  const second=applyTrialAction(first,'issueTrial',route,production,time)
  const other=applyTrialAction({...eligible,id:'DY-T2'},'issueTrial',route,production,time,[second])
  assert.notEqual(other.card.id,second.additionalTrials[0].card.id)
  const finished=updateSelectedTrial(second,trialCardViews(second)[1],view=>
    finish(act(view,'start',{},execution,time),'新卡工艺'))
  assert.deepEqual(finished.card,first.card)
  assert.deepEqual(trialCardViews(finished).map(trialState),['inspect','inspect'])
  const storage=orderStorage([finished])
  const entries=()=>trialCardViews(storage.records()[0]).map(order=>({order,record:order.card.inspections?.[0]}))
  await persistTrialBatch(entries(),'inspect',[inspection,{...inspection,ph:8}],execution,storage)
  await persistTrialBatch(entries(),'confirm',[{result:'通过'},{result:'不通过',note:'复做新卡'}],production,storage)
  const [saved]=storage.records()
  assert.deepEqual(trialCardViews(saved).map(trialState),['done','running'])
  assert.equal(saved.card.inspections[0].ph,6.5)
  assert.equal(saved.additionalTrials[0].card.inspections[0].ph,8)
  const ids=trialCardViews(saved).map(view=>view.card.id)
  const sources=trialProcessSources([saved])
  assert.deepEqual(sources.cards.map(row=>row.cardId).sort(),[...ids].sort())
  assert.equal(sources.history.filter(row=>row.sourceAction==='重新带布').length,1)
  const [tracking]=buildOrderTracking([saved],new Map())
  assert.deepEqual(productionProgress(tracking).trials.map(row=>row.number),ids)
})

test('批量验收一次写入，各卡可分别确认通过或退回原卡重做', async () => {
  const first = finish()
  const second = finish(begin({...eligible,id:'DY-T2'}))
  const other = {...eligible,id:'DY-T3',note:'其他订单已更新'}
  const storage = orderStorage([first,other,second])
  const inspected = await persistTrialBatch([{order:first},{order:second}], 'inspect',
    [inspection,{...inspection,result:'不合格',ph:8.4}],sales,storage)
  assert.deepEqual([storage.reads,storage.writes],[1,1])
  assert.deepEqual(inspected.records.map(order => order.card?.inspections[0].ph),[6.5,undefined,8.4])
  const entries = [0,2].map(i => {
    const order = inspected.records[i]
    return {order,record:order.card.inspections[0]}
  })
  const confirmed = await persistTrialBatch(entries,'confirm',[{result:'通过'},{result:'不通过',note:'重做水洗'}],production,storage)
  assert.deepEqual(confirmed.records.map(trialState),['done',null,'running'])
  assert.deepEqual(confirmed.records[1],other)
  assert.equal(confirmed.records[2].card.inspections[0].confirmationNote,'重做水洗')
  assert.deepEqual([storage.reads,storage.writes],[2,2])
})

test('批量办理遇到过时订单、无效字段或错误验收轮次时整批不写入', async () => {
  const first = finish()
  const second = finish(begin({...eligible,id:'DY-T2'}))
  const storage = orderStorage([first,second])
  const original = storage.records()
  const stale = [{order:first},{order:{...second,note:'不是最新版本'}}]
  await assert.rejects(persistTrialBatch(stale,'inspect',[inspection,inspection],sales,storage),{name:'OrderConflict'})
  await assert.rejects(persistTrialBatch([{order:first},{order:second}],'inspect',[inspection,{...inspection,width:0}],sales,storage))
  assert.equal(storage.writes,0)
  assert.deepEqual(storage.records(),original)
  const inspected = await persistTrialBatch([{order:first},{order:second}],'inspect',[inspection,inspection],sales,storage)
  const [a,b] = inspected.records
  const waiting = storage.records()
  await assert.rejects(persistTrialBatch([{order:a,record:a.card.inspections[0]},{order:b,record:{id:'上一轮'}}],
    'confirm',[{result:'通过'},{result:'通过'}],production,storage),{name:'OrderConflict'})
  assert.equal(storage.writes,1)
  assert.deepEqual(storage.records(),waiting)
  const cleared = orderStorage(null)
  await assert.rejects(persistTrialBatch([{order:first}],'inspect',[inspection],sales,cleared),{name:'OrderConflict'})
  assert.equal(cleared.writes,0)
})

test('同一订单的不同验收轮次可一起登记打印，保持各自的工序快照', async () => {
  const first = applyTrialAction(finish(),'inspect',inspection,sales,time)
  const returned = applyTrialAction(first,'confirm',{result:'不通过',note:'重做'},production,time)
  const second = applyTrialAction(finish(returned,'重做后工艺'),'inspect',inspection,sales,time)
  const [early,late] = second.card.inspections
  const entries = [{order:second,record:late},{order:second,record:early}]
  const storage = orderStorage([second])
  await assert.rejects(persistTrialBatch(entries,'print',[{recordId:late.id},{recordId:late.id}],sales,storage))
  assert.equal(storage.writes,0)
  const printed = await persistTrialBatch(entries,'print',entries.map(({record})=>({recordId:record.id})),sales,storage)
  assert.deepEqual(printed.records[0].card.inspections.map(record=>[record.printedBy,record.snapshot.steps[0].actual]),
    [[sales.name,'水洗两道'],[sales.name,'重做后工艺']])
  assert.equal(printed.records[0].history.length,second.history.length+2)
  assert.equal(storage.writes,1)
  await assert.rejects(persistTrialBatch(entries,'print',entries.map(({record})=>({recordId:record.id})),sales,storage),
    {name:'OrderConflict'})
  assert.equal(storage.writes,1)
})

test('待确认的参数可以保存到本次验收，原实际值和验收状态不变',()=>{
  const pending=applyTrialAction(finish(),'inspect',inspection,execution,time)
  const record=pending.card.inspections[0]
  const fields={recordId:record.id,values:{'0-0':'调整值'}}
  const saved=applyTrialAction(pending,'saveConfirmationValues',fields,production,time)
  assert.equal(trialState(saved),'confirm')
  assert.deepEqual(saved.card.inspections[0].confirmationValues,fields.values)
  assert.deepEqual(saved.card.inspections[0].snapshot,record.snapshot)
  assert.throws(()=>applyTrialAction(pending,'saveConfirmationValues',{...fields,recordId:'旧记录'},production,time))
})

test('确认工艺使用保存的确认值，其他参数默认来自实际工艺',()=>{
  const card={steps:[{name:'预定型',planned:'温度：205℃，落布门幅：150cm',actual:'温度：200℃，落布门幅：148cm'}]}
  const [step]=issueProcessSteps(confirmationProcessSteps(card,{'0-0':'202℃'}))
  assert.match(step.planned,/202℃/)
  assert.match(step.planned,/148cm/)
  assert.doesNotMatch(step.planned,/205℃|150cm/)
})
