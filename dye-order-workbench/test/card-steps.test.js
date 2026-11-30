import test from 'node:test'
import assert from 'node:assert/strict'
import {act} from '../src/workflow.js'
import {applyTrialAction,trialState} from '../src/trial-cards.js'

const production = {role:'生产科', name:'周岚'}
const execution = {role:'带布执行', name:'沈悦'}
const order = {id:'DY-T', status:'已确认', lab:{decision:'通过'}, history:[]}
const fields = {
  owner:'沈悦', due:'2026-12-05', plannedProcess:'水洗 → 水洗',
  steps:[{name:'水洗', planned:'清水洗一次'}, {name:'水洗', planned:'复洗一次'}],
}
const issued = () => act(order,'issue',fields,production)
const running = () => act(issued(),'start',{},execution)
function reported(o, i, percent, actual) {
  return act(o,'reportStep',{stepId:o.card.steps[i].id, percent, actual},execution)
}
function ready() {
  return reported(reported(running(),0,100,'清水洗一次'),1,100,'复洗两次')
}

test('工艺审核与带布验收可以独立办理，退回重带时保留原轮记录',()=>{
  const planned=act(order,'issue',{...fields,requiresAcceptance:true},production)
  const started=act(planned,'start',{},execution)
  const finished=act(reported(reported(started,0,100,'初洗'),1,100,'复洗'),'finish',{result:'已完成'},execution)
  const approved=act(finished,'approve',{},production)
  assert.equal(trialState(approved),'inspect')
  const inspected=applyTrialAction(approved,'inspect',{width:160,ph:6.3,meterSample:'有',result:'不合格'},execution)
  assert.equal(trialState(inspected),'confirm')
  const retry=applyTrialAction(inspected,'confirm',{result:'不通过',note:'手感偏硬，调整复洗'},production)
  assert.equal(trialState(retry),'running')
  assert.equal(retry.card.id,approved.card.id)
  assert.deepEqual(retry.history.at(-1).review,approved.review)
  assert.equal(retry.card.inspections[0].confirmation,'不通过')
})

test('每道工序保存独立计划，相同工序名称也能分别登记',()=>{
  const card = issued().card
  assert.ok(Array.isArray(card.steps),'开卡时应保存工序明细')
  assert.equal(card.steps.length,2)
  assert.notEqual(card.steps[0].id,card.steps[1].id)
  assert.deepEqual(card.steps.map(s=>[s.planned,s.percent,s.actual]),[['清水洗一次',0,''],['复洗一次',0,'']])
  assert.throws(()=>act(order,'issue',{...fields,steps:[]},production))
  assert.throws(()=>act(order,'issue',{...fields,steps:[{name:'水洗',planned:' '}]},production))
})
test('只更新选中的工序，汇总整卡进度并留下经办记录',()=>{
  const original=running()
  assert.ok(original.card.steps)
  const row=reported(original,1,40,'复洗进行中')
  assert.equal(row.card.percent,20)
  assert.deepEqual(row.card.steps.map(s=>s.percent),[0,40])
  assert.equal(row.card.steps[1].by,execution.name)
  assert.equal(row.history.at(-1).stepId,row.card.steps[1].id)
  assert.throws(()=>reported(row,1,20,''))
  assert.throws(()=>reported(row,0,100,'  '))
  assert.throws(()=>act(row,'reportStep',{stepId:'missing',percent:20,actual:'工艺'},execution))
  assert.throws(()=>act(row,'reportStep',{stepId:row.card.steps[0].id,percent:50,actual:'工艺'},production))
  assert.throws(()=>act(row,'progress',{percent:95,operation:'覆盖整卡'},execution))
  assert.throws(()=>act(row,'finish',{actualProcess:'试图直接完工',result:'完成'},execution))
})
test('审核明细取自本卡完工工序，原拟用工艺保留，不能用请求替换',()=>{
  assert.ok(issued().card.steps)
  const finished=act(ready(),'finish',{result:'带布合格',actualProcess:'抄写错误'},execution)
  const approved=act(finished,'approve',{steps:[],actualProcess:'任意工艺'},production)
  assert.deepEqual(approved.review.steps.map(s=>[s.name,s.planned,s.actual]),[
    ['水洗','清水洗一次','清水洗一次'],['水洗','复洗一次','复洗两次'],
  ])
  assert.equal(approved.review.cardId,finished.card.id)
  assert.match(approved.review.process,/复洗两次/)
  assert.doesNotMatch(approved.review.process,/抄写错误|任意工艺/)
})
test('退回原卡时保存上一轮工序明细，复做时沿用拟用工艺',()=>{
  assert.ok(issued().card.steps)
  const finished=act(ready(),'finish',{result:'待复核'},execution)
  const returned=act(finished,'rework',{note:'重做复洗'},production)
  assert.equal(returned.card.id,finished.card.id)
  assert.deepEqual(returned.card.steps.map(s=>[s.percent,s.actual]),[[0,''],[0,'']])
  assert.equal(returned.card.steps[1].planned,'复洗一次')
  assert.equal(returned.history.at(-1).steps[1].actual,'复洗两次')
})
test('旧执行卡可补录工序，保留原卡号、历史总进度和原拟用工艺',()=>{
  const old=act(order,'issue',{owner:'沈悦',due:fields.due,plannedProcess:'原计划全文'},production)
  const started=act(old,'start',{},execution)
  const previous=act(started,'progress',{operation:'染色',percent:60},execution)
  const detailed=act(previous,'detailPlan',{steps:[{name:'染色',planned:'原染色计划',percent:60,actual:'进行中'}]},production)
  assert.equal(detailed.card.legacy.percent,60)
  assert.equal(detailed.card.legacy.plannedProcess,'原计划全文')
  assert.equal(detailed.card.id,previous.card.id)
  assert.equal(detailed.card.steps[0].percent,60)
  assert.throws(()=>act(detailed,'detailPlan',fields,production))
})
test('新示例覆盖逐道执行与有差异的工艺审核',async()=>{
  const {seed}=await import('../src/data.js')
  const rows=seed()
  const inProgress=rows.find(o=>o.card?.startedAt && !o.card?.finishedAt)
  assert.ok(inProgress?.card.steps?.some(step=>step.percent>0 && step.percent<100))
  const pending=rows.find(o=>o.card?.finishedAt && !o.review)
  assert.ok(pending?.card.steps?.some(step=>step.planned!==step.actual))
})
