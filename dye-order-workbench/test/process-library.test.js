import test from 'node:test'
import assert from 'node:assert/strict'
import {buildProcessLibrary,buildTrialIssueLibrary,filterProcessCards,filterProcessLibrary} from '../src/process-library.js'
import {trialCardDemoOrders} from '../src/trial-card-demo.js'

const step=(planned='温度 80℃')=>({name:'染色',planned,actual:'温度 79℃',percent:100})
const order=(id,steps=[step()])=>({id,mark:'订字'+id,fabric:'棉布',colorCode:'B',color:'蓝',
  card:{id:'CARD-'+id,time:'2026-12-02',steps},history:[]})

test('工艺库默认按列表订字完整匹配，多订字可命中任一项，缺少或找不到订字时为空',()=>{
  const groups=buildProcessLibrary([order('a'),order('b'),order('c')],row=>({
    a:['梁达2A0625弹'],b:['梁达2A0625弹-1'],c:['其他订字','第二订字'],
  })[row.id])
  const ids=options=>filterProcessLibrary(groups,options).map(group=>group.cards[0].orderId).sort()
  const filter={marks:['梁达2A0625弹','第二订字'],fabric:'棉布'}
  assert.deepEqual(ids(filter),['a','c'])
  assert.deepEqual(ids({...filter,marks:[]}),[])
  assert.deepEqual(ids({...filter,marks:['梁达']}),[])
  assert.deepEqual(ids({...filter,query:'CARD-b'}),[])
  assert.deepEqual(ids({...filter,scope:'similar'}),['a','b','c'])
  assert.deepEqual(ids({...filter,scope:'all',query:'CARD-b'}),['b'])
})

test('工艺库弹窗的日期、颜色和工卡条件须同时匹配同一张卡同一色号',()=>{
  const a=order('a'),b=order('b')
  a.otherColors=[{colorCode:'W',color:'白'}]
  a.card.time='2026-12-02T19:00:00'
  a.card.cardType='正常转卡'
  b.mark=a.mark
  b.fabric='涤纶'
  b.card.time='2026-12-03T08:30:00'
  const groups=buildProcessLibrary([a,b])
  const filters={dates:['2026-12-02','2026-12-02'],mark:'订字a',colorCode:'W',fabric:'棉布',color:'白',
    cardType:'正常转卡',cardId:'card-a',processNo:groups[0].processNo}
  const find=changes=>filterProcessLibrary(groups,{scope:'all',filters:{...filters,...changes}})
  assert.deepEqual(find({}),groups)
  assert.deepEqual(find({color:'蓝'}),[])
  assert.deepEqual(find({dates:['2026-12-03','2026-12-03']}),[])
  assert.deepEqual(find({fabric:'涤纶'}),[])
})

test('相同订字、工序及设定汇总成工艺库条目，流程卡重复快照只计一次',()=>{
  const a=order('a'),b=order('b'),c=order('c',[step('温度 90℃')])
  b.mark=a.mark
  c.mark=a.mark
  a.card.finishedAt='2026-12-02'
  a.card.inspections=[{id:'i1',confirmation:'通过',snapshot:{cardId:a.card.id,steps:[step()]}}]
  a.history=[{action:'重新带布',cardId:a.card.id,steps:[step()]}]
  const before=JSON.stringify([a,b,c])
  const library=buildProcessLibrary([a,b,c])
  assert.equal(library.length,2)
  const common=library.find(row=>row.cards.length===2)
  assert.deepEqual(common.marks,['订字a'])
  assert.deepEqual(common.colorCodes,['B'])
  assert.equal(common.reworkRate,50)
  assert.equal(common.additionRate,null)
  assert.deepEqual(common.cards.map(card=>card.cardId).sort(),['CARD-a','CARD-b'])
  assert.equal(JSON.stringify([a,b,c]),before)
})

test('回修按原工艺版本归属，旧流程卡按其卡号归属，不影响新卡',()=>{
  const a=order('a',[step('温度 90℃')])
  a.history=[{action:'重新带布',cardId:'OLD-CARD',steps:[step('温度 80℃')]}]
  const library=buildProcessLibrary([a])
  assert.equal(library.length,2)
  assert.equal(library.find(row=>row.cards[0].cardId==='OLD-CARD').reworkRate,100)
  assert.equal(library.find(row=>row.cards[0].cardId==='CARD-a').reworkRate,0)
})

test('整卡工艺聚合全部色号，支持订字解析且无工艺的订单不列入工艺库',()=>{
  const a={...order('a'),otherColors:[{colorCode:'W',color:'白'}]}
  const library=buildProcessLibrary([a,{id:'empty',history:[]}],row=>['引用'+row.id])
  assert.equal(library.length,1)
  assert.deepEqual(library[0].marks,['引用a'])
  assert.deepEqual(library[0].colorCodes,['B','W'])
})

test('不同工序顺序、不同完成品设定不可合并，工艺执行进度不影响版本',()=>{
  const parameters=[{label:'温度(±5°C)',setting:'55',finishedItem:'落布门幅',finishedSetting:'165'}]
  const a=order('a',[{name:'平蒸',planned:'温度：55',parameters}])
  const b=order('b',[{name:'平蒸',planned:'温度：55',parameters:[{...parameters[0],finishedSetting:'168'}]}])
  b.mark=a.mark
  assert.equal(buildProcessLibrary([a,b]).length,2)
  const c=order('c',[step(),{name:'水洗',planned:'清洗'}])
  const d=order('d',[{name:'水洗',planned:'清洗'},step()])
  d.mark=c.mark
  assert.equal(buildProcessLibrary([c,d]).length,2)
})

test('不同订字不共用工艺，工艺号在重排、增加其他订字及重复记录后保持稳定',()=>{
  const a=order('a'),b=order('b'),c=order('c')
  const library=buildProcessLibrary([a,b])
  assert.equal(library.length,2)
  assert.equal(new Set(library.map(row=>row.processNo)).size,2)
  assert.ok(library.every(row=>/^G\d{9}$/.test(row.processNo)))
  const numbers=new Map(library.map(row=>[row.marks[0],row.processNo]))
  a.card.inspections=[{id:'i1',confirmation:'通过',snapshot:{cardId:a.card.id,steps:[step()]}}]
  for(const row of buildProcessLibrary([c,b,a])) {
    if(numbers.has(row.marks[0]))assert.equal(row.processNo,numbers.get(row.marks[0]))
  }
})

test('工艺号采用日期流水号，同订字共用主号并按使用时间区分版本',()=>{
  const a=order('a'),b=order('b',[step('温度 90℃')])
  a.card.id='T261012072'
  a.card.time='2026-10-12T08:00:00Z'
  b.mark=a.mark
  b.card.id='T261013080'
  b.card.time='2026-10-13T08:00:00Z'
  const library=buildProcessLibrary([b,a])
  assert.equal(library.length,2)
  assert.ok(library.every(row=>row.processNo==='G261012072'))
  assert.equal(library.find(row=>row.cards[0].cardId===a.card.id).version,'V1')
  assert.equal(library.find(row=>row.cards[0].cardId===b.card.id).version,'V2')
})

test('没有订字的流程卡不会因同客户同工艺被合并',()=>{
  const a={...order('a'),mark:'',client:'相同客户'},b={...order('b'),mark:'',client:'相同客户'}
  const library=buildProcessLibrary([a,b])
  assert.equal(library.length,2)
  assert.ok(library.every(row=>row.marks.length===0))
})

test('开卡工艺库为示例订字提供可按流程卡号查询的历史工艺，并排除指定的复做示例',()=>{
  const orders=trialCardDemoOrders('2026-11-30T14:00:00+08:00')
  const marks=['梁达2A0625弹']
  const original=filterProcessLibrary(buildProcessLibrary(orders),{marks})[0]
  const library=buildTrialIssueLibrary(orders)
  const same=filterProcessLibrary(library,{marks})
  assert.deepEqual(same.map(group=>group.version),['V3','V2','V1'])
  assert.deepEqual(library.filter(group=>group.standard).map(group=>[group.marks,group.version]),[[marks,'V3']])
  assert.ok(library.every(group=>group.cards.every(card=>/^Y\d{9}$/.test(card.cardId))))
  assert.equal(original.processNo,'G261129029')
  assert.ok(same.every(group=>group.processNo==='G260830906'))
  const examples=same.filter(group=>group.processNo!==original.processNo)
  assert.deepEqual(examples.map(group=>group.additionRate),[0,50,100])
  assert.deepEqual(examples.map(group=>group.reworkRate),[0,50,100])
  const card=examples[1].cards[0]
  assert.ok(card.details.some(step=>step.planned && step.actual))
  assert.deepEqual(filterProcessLibrary(library,{scope:'all',filters:{cardId:card.cardId}}),[examples[1]])
  assert.equal(filterProcessLibrary(library,{marks:['王盛亮定']}).length,3)
})

test('工艺库用同一 Y 号显示和检索使用记录，保留带布卡原号和工艺版本',()=>{
  for (const [sourceId,expected] of [
    ['T261129029','Y261129029'],['Y261129029','Y261129029'],['y261129029','Y261129029'],
    ['DB-261129-17','Y-DB-261129-17'],
  ]) {
    const source=order('A')
    source.card.id=sourceId
    const [original]=buildProcessLibrary([source])
    const library=buildTrialIssueLibrary([source])
    const [group]=library
    assert.equal(group.processNo,original.processNo)
    assert.equal(group.version,original.version)
    assert.deepEqual(group.cards,[{...original.cards[0],cardId:expected}])
    const filters={cardId:expected.toLowerCase()}
    assert.deepEqual(filterProcessCards(group.cards,filters),group.cards)
    assert.deepEqual(filterProcessLibrary(library,{scope:'all',filters}),[group])
    assert.equal(source.card.id,sourceId)
  }
})
