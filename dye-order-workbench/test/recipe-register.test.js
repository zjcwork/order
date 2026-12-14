import test from 'node:test'
import assert from 'node:assert/strict'
import {buildOrderTracking} from '../src/order-management.js'
import {buildRecipeRegister,findRecipeDetails,matchesRecipe,recipeDifferences} from '../src/recipe-register.js'
import {trialCardDemoOrders} from '../src/trial-card-demo.js'

const track=orders=>buildOrderTracking(orders,new Map(orders.map(order=>[order.id,{marks:[order.mark]}])))

test('按配方号归档多个版本；相同订字和色号的不同配方各占一行',()=>{
  const orders=['C100 V2','c100v10','C101','C100 V2','C100'].map((recipeNo,index)=>({
    id:'O'+index,mark:'测试订字',fabric:'棉布',colorCode:'蓝',recipeNo,status:'已确认',created:'2026-11-10',
  }))
  orders.at(-1).mark='只登记配方号的订字'
  const groups=buildRecipeRegister(track(orders))
  assert.deepEqual(groups.map(group=>group.key),['C100','C101'])
  assert.deepEqual(groups[0].versions.map(v=>v.label),['V10','V2'])
  assert.equal(groups[0].versions[1].contexts.length,2)
  assert.equal(groups[1].versions[0].label,'版本未登记')
  assert.ok(matchesRecipe(groups[0],{term:'c100v10'}))
  assert.ok(matchesRecipe(groups[0],{term:'只登记配方号的订字'}))
  assert.ok(!matchesRecipe(groups[1],{term:'c100'}))
  assert.equal(findRecipeDetails(groups,' c100 ').group,groups[0])
  assert.equal(findRecipeDetails(groups,'c100v2').versionKey,groups[0].versions.find(version=>version.revision===2).key)
  assert.equal(findRecipeDetails(groups,'C1000').group,undefined)
})

test('按流程卡、DM、类型和创建日期查询，变更对比只取所选版本的材料差异',()=>{
  const groups=buildRecipeRegister(track(trialCardDemoOrders('2026-12-03T12:00:00')))
  const group=groups.find(g=>g.versions[0].contexts[0].dmNumbers.length)
  const [v2,v1]=group.versions
  const dm=v2.contexts[0].dmNumbers[0]
  assert.ok(matchesRecipe(group,{term:dm.toLowerCase()}))
  assert.ok(matchesRecipe(group,{term:v2.uses[0].cardId,type:v2.recipeType,dates:['2026-01-01','2026-12-31']}))
  assert.ok(!matchesRecipe(group,{term:v2.uses[0].cardId,dates:['2027-01-01','2027-01-31']}))
  assert.deepEqual(recipeDifferences(v1,v2).map(({field,before,after})=>[field,before,after]),
    [['比例','0.6 克/千克','0.7 克/千克']])
  const changed=structuredClone(v2)
  changed.stages[0].materials=[['NEW',0,'水量','助剂']]
  const changes=recipeDifferences(v2,changed)
  assert.equal(changes.find(item=>item.field==='新增用料').after,'0 克/升')
  assert.ok(changes.some(item=>item.field==='移除用料'))
})
