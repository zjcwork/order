import test from 'node:test'
import assert from 'node:assert/strict'
import {emptyOrderQuery,filterBySampleType,groupColorReviews,matchesOrderQuery,orderColorRows,orderSearchInfo,referenceMarksFor,referenceOrderFor,referenceReportInterval} from '../src/order-query.js'
import {readOrders,samples,seed} from '../src/data.js'
import {orderColors,reportedColorQuantity} from '../src/confirmation.js'
import {sizingChoices} from '../src/inbound-catalog.js'
import {trialCardDemoOrders} from '../src/trial-card-demo.js'

test('打样类型标签按色号计数，保留混合订单的原色号索引，审色草稿只影响颜色审核',()=>{
  const order={id:'A',color:'白',colorCode:'01',sampleType:'大货',
    otherColors:[{color:'红',colorCode:'02',sampleType:'抄样'},{color:'蓝',colorCode:'03',sampleType:'复样'}],
    labDraft:{1:{color:'红',colorCode:'02',sampleType:'打样'}}}
  const rows=[{order},{order:{id:'B'}}]
  const report=filterBySampleType(rows,'抄样','report')
  assert.deepEqual(report.counts,{全部:4,打样:1,抄样:1,不打不抄:2})
  assert.equal(report.groups.length,1)
  assert.equal(report.groups[0].order,order)
  assert.deepEqual(report.groups[0].colors.map(({line,index})=>[line.colorCode,index]),[['02',1]])
  const lab=filterBySampleType(rows,'打样','lab')
  assert.deepEqual(lab.counts,{全部:4,打样:2,抄样:0,不打不抄:2})
  assert.deepEqual(lab.groups[0].colors.map(item=>item.index),[1,2])
  assert.deepEqual(filterBySampleType(rows,'抄样','lab').groups,[])
  assert.deepEqual(filterBySampleType(rows,'全部','process').counts,report.counts)
})

test('工艺待审核逐行显示色号及打样类型，筛选后按可见色号合并订单',()=>{
  const order={id:'A',colorCode:'漂白',sampleType:'不打不抄',
    otherColors:[{colorCode:'3#雾蓝',sampleType:'打样'},{colorCode:'8#炭灰',sampleType:'不打不抄'}]}
  const grouped=[{order,review:{label:'待开卡'}}]
  const list=type=>orderColorRows(filterBySampleType(grouped,type,'process').groups)
  assert.deepEqual(list('全部').map(row=>[row.line.colorCode,row.type,row.rowSpan]),[
    ['漂白','不打不抄',3],['3#雾蓝','打样',0],['8#炭灰','不打不抄',0],
  ])
  const filtered=list('打样')
  assert.equal(filtered.length,1)
  assert.deepEqual([filtered[0].key,filtered[0].rowSpan],[list('全部')[1].key,1])
  assert.equal(filtered[0].order,order)
  assert.equal(filtered[0].review,grouped[0].review)
})

test('工艺审核按验收记录当时的色号筛选，保留操作对应的原记录',()=>{
  const order={id:'A',sampleType:'不打不抄'}
  const record={id:'pass',snapshot:{colors:[{colorCode:'旧色',sampleType:'打样'}]}}
  const result=filterBySampleType([{key:'prior',order,record},{key:'current',order}],'打样','process')
  assert.deepEqual(result.counts,{全部:2,打样:1,抄样:0,不打不抄:1})
  assert.deepEqual(result.groups.map(row=>[row.key,row.record,row.colors[0].line.colorCode]),[['prior',record,'旧色']])
})

test('待开卡按通知编号，多色号共享同一条通知和操作',()=>{
  const notices=[
    {key:'notice-A',order:{id:'A',colorCode:'白',otherColors:[{colorCode:'蓝',sampleType:'打样'}]}},
    {key:'notice-B',order:{id:'B',colorCode:'黑',sampleType:'打样'}},
  ]
  const list=type=>orderColorRows(filterBySampleType(notices,type,'process').groups)
  const all=list('全部')
  assert.deepEqual(all.map(row=>[row.groupIndex,row.rowSpan,row.line.colorCode]),[[0,2,'白'],[0,0,'蓝'],[1,1,'黑']])
  const filtered=list('打样')
  assert.deepEqual(filtered.map(row=>[row.key,row.groupIndex,row.rowSpan]),[[all[1].key,0,1],[all[2].key,1,1]])
  assert.equal(filtered[0].order,notices[0].order)
})

test('旧示例恢复订单类型时优先用原始报单，保留业务报单原值',()=>{
  const legacy=seed().slice(0,3).map(order=>({...order,orderType:'客户报单',
    original:{...order.original,orderType:undefined}}))
  legacy[1].original.orderType='厂外改染'
  legacy[2].reportVersion=1
  const rows=readOrders({getItem:()=>JSON.stringify(legacy)})
  assert.deepEqual(rows.map(order=>order.orderType),['试样单','厂外改染','客户报单'])
  assert.deepEqual(rows.map(order=>order.original.orderType),['试样单','厂外改染',undefined])
})

test('示例原始报单带出浆料，旧示例回填时保留人工修改及真实报单',()=>{
  const orders=[...seed(),...trialCardDemoOrders()]
  const legacy=orders.map(order=>{
    assert.ok(sizingChoices.includes(order.sizing), order.fabric)
    assert.equal(order.original.sizing,order.sizing)
    const copy=structuredClone(order)
    delete copy.sizing
    delete copy.original.sizing
    return copy
  })
  const edited={...legacy[0],checkVersion:1,sizing:'淀粉浆+PVA浆'}
  const real={...legacy[0],reportVersion:1}
  const savedOriginal={...edited,original:{...edited.original,sizing:'PVA浆'}}
  const restored=readOrders({getItem:()=>JSON.stringify([...legacy,edited,real,savedOriginal])})
  for (const [i,order] of orders.entries()) {
    assert.equal(restored[i].original.sizing,order.sizing)
    assert.equal(restored[i].sizing,order.sizing)
  }
  assert.equal(restored.at(-3).sizing,edited.sizing)
  assert.equal(restored.at(-3).original.sizing,orders[0].sizing)
  assert.equal(restored.at(-2).original.sizing,undefined)
  assert.equal(restored.at(-1).original.sizing,'PVA浆')
})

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

test('参考订字重名时按选中的订单识别，旧记录只在订字唯一时推断',()=>{
  const current={id:'DY-1',mark:'当前订字'}
  const older={id:'DY-2',mark:'重复订字'}
  const newer={id:'DY-3',mark:'重复订字'}
  const fromLot={id:'DY-4',allocations:[{lotId:'B4'}]}
  const orders=[current,older,newer,fromLot]
  const lots=[{id:'B4',mark:'批次订字'}]
  assert.equal(referenceOrderFor(current.id,{referenceMark:'重复订字',referenceMarkOrderId:older.id},orders,lots),older)
  assert.equal(referenceOrderFor(current.id,{referenceMark:'重复订字'},orders,lots),undefined)
  assert.equal(referenceOrderFor(current.id,{referenceMark:'批次订字'},orders,lots),fromLot)
  assert.equal(referenceOrderFor(current.id,{referenceMark:'当前订字'},orders,lots),undefined)
})

test('报单间隔按自然月计算，恰好六个月不标红',()=>{
  const compare=referenceReportInterval
  assert.deepEqual(compare('2026-08-31 10:30','2026-02-28 10:30'),{text:'6 个月 3 天',overSixMonths:true})
  assert.deepEqual(compare('2026-08-31 10:30','2026-03-01 10:30'),{text:'5 个月 30 天',overSixMonths:false})
  assert.deepEqual(compare('2026-04-30 10:30','2025-10-31 10:30'),{text:'6 个月',overSixMonths:false})
  assert.deepEqual(compare('2025-10-31 10:30','2026-04-30 10:31'),{text:'6 个月 1 分钟',overSixMonths:true})
  assert.equal(compare('', '2026-11-30 10:30'),null)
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
