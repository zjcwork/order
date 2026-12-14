import test from 'node:test'
import assert from 'node:assert/strict'
import {demoBatches,demoStart} from '../src/production-planning-demo.js'
import {defaultQuery,deriveCard,filterWorkCards,mergeCards,workCards,workSteps,workTotals} from '../src/work-cards.js'

const cards=workCards()
test('工卡查询可按开卡日期、类型和文本组合筛选，包含日期边界',()=>{
  const [card]=cards
  assert.ok(filterWorkCards(cards,defaultQuery).every(item=>item.type==='正常转卡'))
  assert.deepEqual(filterWorkCards(cards,{...defaultQuery,number:' y2612140001 ',mark:'王盛',dates:[demoStart,demoStart],
    printStatus:'未打印',current:'白坯发货',status:'进行中',head:'头缸',client:card.client,salesperson:card.salesperson}),[card])
  assert.equal(filterWorkCards(cards,{types:[]}).length,cards.length)
  assert.equal(filterWorkCards(cards,{types:['回修开卡'],number:card.number}).length,0)
})
test('转出的排产工卡优先展示，模拟卡号不重复',()=>{
  const batch=demoBatches[0]
  const issued={batchId:batch.id,number:cards[0].number,vat:'染缸 05',mark:batch.mark,isFirstVat:false}
  const result=workCards({cards:[issued]})
  assert.equal(new Set(result.map(card=>card.number)).size,cards.length)
  assert.equal(result[0].vat,'染缸 05')
  assert.equal(result[0].head,'连缸')
  assert.equal(result[0].printed,false)
})
test('未确认的工艺保留原设定，已确认的工艺逐项使用确认值并与完成品并排',()=>{
  const updates={1:{state:'已确认',items:[
    {parameter:'温度',before:'50 ℃',after:'55 ℃',confirmed:'54 ℃'},
    {parameter:'时间',before:'12 min',after:'10 min',confirmed:'10 min'},
  ]}}
  const lines=card=>workSteps(card).filter(line=>line.name==='平蒸')
  assert.deepEqual(lines(cards[0]).map(line=>line.setting),['50','12'])
  const changed=lines(workCards(null,updates)[0])
  assert.deepEqual(changed.map(line=>line.setting),['54','10'])
  assert.deepEqual(changed.map(line=>line.span),[2,0])
  assert.equal(changed[0].product,'落布门幅')
  assert.equal(workSteps(cards[1]).filter(line=>line.span && line.completedAt).length,cards[1].done)
})
test('按筛选结果统计缸数、米数与匹数，空结果归零',()=>{
  const result=workTotals([cards[0],cards[2]])
  assert.equal(result.合计缸数,2)
  assert.equal(result.发货缸数,1)
  assert.equal(result.未发匹数,cards[2].plannedPieces)
  assert.equal(result.实配米数+result.未发米数,result.预配米数)
  assert.ok(Object.values(workTotals([])).every(value=>value===0))
})
test('同单同色未发货工卡允许拼卡，拆分后总量不变',()=>{
  const [a,b]=cards.slice(2,4)
  assert.throws(()=>mergeCards([cards[0],b]))
  assert.throws(()=>deriveCard(a,'拆卡',{pieces:a.plannedPieces},cards))
  const merged=workCards(null,{},mergeCards([a,b]))
  assert.equal(merged.length,cards.length-1)
  assert.equal(merged[2].plannedPieces,a.plannedPieces+b.plannedPieces)
  assert.equal(workTotals(merged).预配米数,workTotals(cards).预配米数)
  const split=workCards(null,{},deriveCard(a,'拆卡',{pieces:2},cards))
  assert.equal(split.length,cards.length+1)
  assert.equal(workTotals(split).预配米数,workTotals(cards).预配米数)
  assert.equal(workTotals(split).预配匹数,workTotals(cards).预配匹数)
})
test('回修与改染工卡独立开卡，保留原卡与关联卡号',()=>{
  const original=cards[0]
  const repair=deriveCard(original,'回修开卡',{repairStage:'后整理',repairStep:'定型',defect:'色差'},cards)
  const recolor=deriveCard(original,'改染开卡',{colorCode:'7#',color:'雾灰'},cards)
  const result=workCards(null,{},{...repair,...recolor})
  assert.equal(result[0].colorCode,original.colorCode)
  assert.equal(result.at(-1).colorCode,'7#')
  assert.equal(result.at(-2).defect,'色差')
  assert.ok(result.slice(-2).every(card=>card.chain===original.number && !card.done))
})
