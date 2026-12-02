import test from 'node:test'
import assert from 'node:assert/strict'
import {emptyOrderQuery,groupColorReviews,matchesOrderQuery,orderSearchInfo,referenceMarksFor} from '../src/order-query.js'
import {readOrders,samples,seed} from '../src/data.js'
import {orderColors,reportedColorQuantity} from '../src/confirmation.js'

test('参考订字从引用的订单及其批次取值，候选去重并排除本单',()=>{
  const order={id:'DY-1',mark:'当前订字',referenceOrder:'DY-2',otherColors:[{referenceOrder:'DY-3'},{referenceOrder:'DY-2'}]}
  const others=[order,{id:'DY-2',original:{mark:'历史订字'}},{id:'DY-3',allocations:[{lotId:'B1'}]},
    {id:'DY-4',reportLots:[{id:'B2',mark:'历史订字'}]}]
  assert.deepEqual(referenceMarksFor(order,others,[{id:'B1',mark:'批次订字'}]),{
    linked:['历史订字','批次订字'],choices:['历史订字','批次订字'],
  })
  const copy={id:'DY-1',colorCode:'C',color:'红',lab:{decision:'通过',
    colors:[{colorCode:'C',color:'红',sampleType:'抄样',copyOrderId:'DY-2',copyColorCode:'B'}]}}
  assert.deepEqual(referenceMarksFor(copy,others).linked,['历史订字'])
})

test('审色标签按订单计数，区分暂存、通过、退回和重新送审',()=>{
  const pending={status:'已确认',labDraft:[{},{}],otherColors:[{}]}
  const passed={status:'已确认',lab:{decision:'通过'}}
  const returned={status:'待补充',lab:{decision:'退回'}}
  const resubmitted={...returned,status:'已确认'}
  assert.deepEqual(groupColorReviews([{status:'待确认'},{status:'待补充'},pending,passed,returned,resubmitted]),{
    待审核:[pending,resubmitted],已审核:[passed,returned],
  })
})

test('业务色号示例同步更新逐色数量和审色记录，客户自定义的色号仍按原文读取',()=>{
  const orders=seed().slice(0,6)
  assert.deepEqual(orderColors(orders[0]).map(row=>row.colorCode),['730E-1','门555'])
  const legacy=orders.map((order,i)=>{
    const prior=samples[i], second=samples[i+1]
    const old={color:prior.name,colorCode:prior.code,shade:prior.hex,
      otherColors:[{color:second.name,colorCode:second.code,shade:second.hex}]}
    return {...order,...old,original:{...order.original,...old}}
  })
  const genuine={...legacy[0],reportVersion:1}
  const loaded=readOrders({getItem:()=>JSON.stringify([...legacy,genuine])})
  for(const [i,order] of loaded.slice(0,6).entries()){
    const lines=orderColors(order)
    assert.deepEqual(lines.map(line=>line.colorCode),orderColors(orders[i]).map(line=>line.colorCode))
    assert.deepEqual(lines.map(reportedColorQuantity),orderColors(orders[i]).map(reportedColorQuantity))
    if(order.card) assert.ok(lines.every(line=>line.scheduledVatNo))
    if(order.lab?.decision==='通过') assert.deepEqual(order.lab.colors.map(line=>line.colorCode),lines.map(line=>line.colorCode))
  }
  assert.equal(loaded[6].colorCode,genuine.colorCode)
})

test('报单数量按色号及原单位显示，缸数、匹数和米数各出现一次',()=>{
  assert.equal(reportedColorQuantity({colorVats:2,reportedRolls:3.5,reportedMeters:140,colorRolls:140,colorQtyUnit:'米'}),'2 缸 · 3.5 匹 · 140 米')
  assert.equal(reportedColorQuantity({colorVats:1,colorRolls:720,colorQtyUnit:'kg',reportedRolls:24}),'1 缸 · 24 匹')
  assert.equal(reportedColorQuantity({colorVats:1,colorRolls:720,colorQtyUnit:'kg'}),'1 缸 · 匹数或米数待补充')
  assert.equal(reportedColorQuantity({colorRolls:10.5,colorQtyUnit:'匹'}),'10.5 匹')
  assert.equal(reportedColorQuantity({colorRolls:125.5,colorQtyUnit:'米'}),'125.5 米')
  assert.equal(reportedColorQuantity({vats:2,rolls:15}),'—')
})

test('新旧示例均使用逐色布量，旧单的重量和人工填写的数量不被换算',()=>{
  const fresh=seed()
  const legacy=fresh.map(order=>{
    const firstKg=Math.round(order.qty*0.6)
    const previous=row=>({...row,colorRolls:firstKg,colorQtyUnit:'kg',
      ...(row.planQtyUnit && {planQtyUnit:'kg'}),
      otherColors:row.otherColors.map(line=>({...line,colorRolls:order.qty-firstKg,colorQtyUnit:'kg',
        ...(line.planQtyUnit && {planQtyUnit:'kg'})}))})
    return {...previous(order),original:previous(order.original)}
  })
  const edited={...legacy[0],colorRolls:717}
  const real={...legacy[1],reportVersion:1}
  const loaded=readOrders({getItem:()=>JSON.stringify([...legacy,edited,real])})
  for(const [i,order] of fresh.entries()){
    for(const row of [order,order.original,loaded[i],loaded[i].original]){
      const quantities=orderColors(row).map(reportedColorQuantity)
      assert.ok(quantities.every(value=>/\d (匹|米)/.test(value)))
      assert.deepEqual(quantities,orderColors(order).map(reportedColorQuantity))
    }
    assert.equal(loaded[i].qty,legacy[i].qty)
  }
  assert.deepEqual(loaded.slice(-2),JSON.parse(JSON.stringify([edited,real])))
})

test('列表与查询使用去重的订字，优先取报单批次快照，兼容旧单关联的库存',()=>{
  const lots=new Map([['A',{id:'A',mark:'其他'}],['C',{id:'C',mark:'平月242036-687'}]])
  const order={mark:'如华2410-142',reportLots:[{id:'A',mark:'如华2410-142'},{id:'B',mark:'PX212504'}],
    allocations:[{lotId:'A'},{lotId:'B'},{lotId:'C'}]}
  const info=orderSearchInfo(order,lots)
  assert.deepEqual(info.marks,['如华2410-142','PX212504','平月242036-687'])
  assert.ok(matchesOrderQuery(order,info,{...emptyOrderQuery,term:'px212504'}))
  assert.deepEqual(orderSearchInfo({client:'仅客户名称'},lots).marks,[])
})

test('每张示例报单有订字及两个独立色号，原始报单和模拟审色记录一致',()=>{
  const rows=seed()
  for(const order of rows){
    const codes=orderColors(order).map(line=>line.colorCode)
    assert.ok(order.mark)
    assert.equal(codes.length,2)
    assert.equal(new Set(codes).size,2)
    assert.deepEqual(orderColors(order.original).map(line=>line.colorCode),codes)
    if(order.lab?.decision==='通过') assert.deepEqual(order.lab.colors.map(line=>line.colorCode),codes)
  }
})

test('首页有两张只报成分的示例，旧示例同步更新并保留手工填写的比例',()=>{
  const firstPage=seed().slice(0,6)
  assert.deepEqual(firstPage.slice(0,2).map(order=>order.composition),['棉','棉、氨纶'])
  assert.ok(firstPage.slice(2).every(order=>order.composition.includes('%')))
  const old=firstPage.slice(0,2).map((order,i)=>{
    const composition=['100% 棉','95% 棉 / 5% 氨纶'][i]
    return {...order,composition,original:{...order.original,composition}}
  })
  const manual={...old[1],blend:'9:1'}
  const actual={...old[0],reportVersion:1}
  const restored=readOrders({getItem:()=>JSON.stringify([...old,manual,actual])})
  assert.deepEqual(restored.slice(0,2).map(order=>[order.composition,order.original.composition]),[['棉','棉'],['棉、氨纶','棉、氨纶']])
  assert.equal(restored[2].composition,manual.composition)
  assert.equal(restored[3].composition,actual.composition)
})

test('旧示例读取时补齐订字和第二色，保留已编辑记录与用户新建的单色单',()=>{
  const legacy=seed().map(order=>{
    const clone=structuredClone(order)
    delete clone.mark
    delete clone.original.mark
    delete clone.otherColors
    delete clone.original.otherColors
    if(clone.lab?.colors) clone.lab.colors=clone.lab.colors.slice(0,1)
    return clone
  })
  const edited={...legacy[0],history:[...legacy[0].history,{action:'暂存订单资料',by:'林晓'}]}
  const real={...legacy[1],history:[{action:'创建客户报单'}]}
  const storage={getItem:()=>JSON.stringify([...legacy,edited,real])}
  const restored=readOrders(storage)
  for(const order of restored.slice(0,legacy.length)){
    assert.ok(order.mark)
    assert.equal(orderColors(order).length,2)
    if(order.lab?.decision==='通过') assert.equal(order.lab.colors.length,2)
  }
  assert.deepEqual(restored.slice(-2),JSON.parse(JSON.stringify([edited,real])))
})

test('按关联批次订字、业务员、客户和报单日期组合查询，包含起止当天',()=>{
  const order={id:'DY-17',client:'华锦',reportedAt:'2026-11-30 17:24',due:'2026-12-08',allocations:[{lotId:'B1'}]}
  const lots=new Map([['B1',{mark:'JS666',sales:'朱建深'}]])
  const info=orderSearchInfo(order,lots)
  const query={...emptyOrderQuery,term:' js66 ',start:'2026-11-30',end:'2026-11-30',sales:'朱建深',client:'华锦'}
  assert.ok(matchesOrderQuery(order,info,query))
  for(const mismatch of [{start:'2026-12-01'},{end:'2026-11-29'},{sales:'项峰'},{client:'吉庆'}])
    assert.equal(matchesOrderQuery(order,info,{...query,...mismatch}),false)
  assert.ok(matchesOrderQuery(order,info,{...emptyOrderQuery,term:'dy-17'}))
})

test('报单日期缺失时支持无日期查询；旧单沿用历史报单时间',()=>{
  const order={id:'DY-42',created:'2026-11-20T10:00:00',owner:'林晓'}
  const dateQuery={...emptyOrderQuery,end:'2026-11-20',sales:'林晓'}
  assert.ok(matchesOrderQuery(order,orderSearchInfo(order,new Map()),dateQuery))
  const info=orderSearchInfo({...order,checkVersion:1},new Map())
  assert.equal(matchesOrderQuery(order,info,dateQuery),false)
  assert.ok(matchesOrderQuery(order,info,emptyOrderQuery))
})
