import test from 'node:test'
import assert from 'node:assert/strict'
import {inspectionItems,applyTrialAction,trialState} from '../src/trial-cards.js'
import {trialCardDemoOrders} from '../src/trial-card-demo.js'
import {prepareInlineInspection} from '../src/inline-inspection.js'

const complete=()=>({width:151.25,ph:0,checks:Object.fromEntries(inspectionItems.map(item=>[item,true])),note:'表格验收'})

test('表格验收保留pH零值、数值精度及全部勾叉，任一叉判为不合格',()=>{
  const draft=complete()
  const accepted=prepareInlineInspection(draft)
  assert.deepEqual(accepted.errors,{})
  assert.equal(accepted.fields.result,'合格')
  assert.equal(accepted.fields.width,151.25)
  assert.equal(accepted.fields.ph,0)
  draft.checks.手感=false
  assert.equal(prepareInlineInspection(draft).fields.result,'不合格')
  assert.equal(prepareInlineInspection(draft).fields.checks.手感,false)
})

test('检测数据缺失、超范围或验收项目未判定时阻止保存，不把空值当零或合格',()=>{
  for(const patch of [{width:null},{width:''},{width:0},{width:-1},{width:Infinity},{ph:''},{ph:null},{ph:-1},{ph:14.1},
    {checks:{工艺:true}},{checks:{...complete().checks,手感:null}},{checks:{...complete().checks,手感:'是'}}]) {
    const result=prepareInlineInspection({...complete(),...patch})
    assert.equal(result.fields,null)
    assert.ok(Object.keys(result.errors).length)
  }
})

test('行内验收可不填已移除的米样，保存后进入待确认且快照保持完整',()=>{
  const order=trialCardDemoOrders('2026-12-02T10:00:00+08:00').find(row=>trialState(row)==='inspect')
  const fields=prepareInlineInspection(complete()).fields
  const saved=applyTrialAction(order,'inspect',fields,{name:'林晓',role:'业务跟单员'})
  assert.equal(trialState(saved),'confirm')
  assert.equal(saved.card.inspections.at(-1).ph,0)
  assert.equal(saved.card.inspections.at(-1).meterSample,null)
  assert.equal(saved.card.inspections.at(-1).snapshot.cardId,order.card.id)
  assert.equal(saved.card.inspections.at(-1).checks.手感,true)
})
