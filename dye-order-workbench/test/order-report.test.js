import test from 'node:test'
import assert from 'node:assert/strict'
import {buildOrderReport, sameReportFabric} from '../src/order-report.js'
import {balance, readLots, warehouseKey} from '../src/warehouse.js'
import {orderColors} from '../src/confirmation.js'
import {intakeColors, persistOrder, readOrders, saveIntake, storeKey} from '../src/data.js'

const lot = {id:'B01', receipt:'IA01', client:'华锦纺织', sales:'张青', fabric:'棉汗布',
  mark:'夏款', width:160, weight:180, composition:'棉', unit:'匹', quantity:10,
  location:'A-1', receivedAt:'2026-11-29T02:10:00Z', storedAt:'2026-11-29T03:10:00Z'}
const secondLot = {...lot, id:'B02', receipt:'IA02', unit:'米', quantity:240, widthUnit:'cm', weightUnit:'g/m²'}
const color = {fullProcess:true, color:' 青绿 ', colorCode:'C1', colorVats:2, reportedRolls:3.5,
  reportedMeters:100.1, sampleType:'大货', requestedDye:'活性', colorNote:'依原样'}
const secondColor = {fullProcess:false, color:'水蓝', colorCode:'', colorVats:1, reportedRolls:1.5,
  reportedMeters:50.2, sampleType:'复样', requestedDye:'分散', colorNote:'另一色样'}
const draft = {orderType:'试样单', sales:'王宁', client:'华锦纺织',
  allocations:[{lotId:'B01', quantity:5},{lotId:'B02', quantity:90}], colors:[color,secondColor]}
const lots = [lot,secondLot]
const build = (changes = {}, inventory = lots, orders = []) => buildOrderReport({...draft,...changes},inventory,orders)

test('打样类型按色号保存，缺省为不打不抄，兼容旧报单',()=>{
  const report=build({colors:[{...color,sampleType:undefined},secondColor,color]})
  assert.deepEqual([report.sampleType,...report.otherColors.map(line=>line.sampleType)],['不打不抄','打样','不打不抄'])
})

test('报单用各颜色的米数汇总订单数量，每个批次仍按原单位锁定', () => {
  const report = build({allocations:[{lotId:'B01',quantity:5,settledAt:'虚假销账',actual:0},{lotId:'B02',quantity:90}]})
  assert.deepEqual(report.allocations,draft.allocations)
  assert.deepEqual([report.qty, report.qtyUnit],[150.3, '米'])
  assert.deepEqual([report.client,report.sales,report.orderType,report.fabric],['华锦纺织','王宁','试样单','棉汗布'])
  assert.deepEqual([report.width,report.widthUnit,report.weight,report.weightUnit],[160,'cm',180,'g/m²'])
  assert.match(report.reportedAt,/^\d{4}-\d\d-\d\d \d\d:\d\d$/)
  assert.deepEqual(report.reportLots.map(l => [l.id,l.receipt,l.sales,l.mark,l.quantity,l.unit,l.composition,l.location]),[
    ['B01','IA01','张青','夏款',5,'匹','棉','A-1'],['B02','IA02','张青','夏款',90,'米','棉','A-1'],
  ])
  for (const [row,expected] of [[report,color],[report.otherColors[0],secondColor]]) {
    assert.deepEqual([row.color,row.colorCode,row.fullProcess,row.requestedDye,row.reportedRolls,row.reportedMeters,
      row.colorVats,row.vats,row.colorRolls,row.rolls,row.colorQtyUnit,row.planQtyUnit,row.colorNote],[
      expected.color.trim(),expected.colorCode,expected.fullProcess,expected.requestedDye,expected.reportedRolls,
      expected.reportedMeters,expected.colorVats,expected.colorVats,expected.reportedMeters,expected.reportedMeters,
      '米','米',expected.colorNote])
  }
  assert.equal(report.lab,undefined)
})

test('报单只接受可领用的已入库批次，重复、已占用和过量均不通过', () => {
  assert.throws(() => build({allocations:[]}),/批次|库存/)
  assert.throws(() => build({},[lot]),/批次|库存/)
  assert.throws(() => build({},[lot,{...secondLot,storedAt:null}]),/入库/)
  assert.throws(() => build({allocations:[draft.allocations[0],draft.allocations[0]]}),/合并|重复/)
  assert.throws(() => build({allocations:[{lotId:'B01',quantity:11}]}),/库存/)
  const held = {id:'DY01', allocations:[{lotId:'B02',quantity:151}]}
  assert.throws(() => build({},lots,[held]),/B02.*库存/)
  for (const quantity of [null, -1, 0, 0.00001]) {
    assert.throws(() => build({allocations:[{lotId:'B01',quantity}]}),/用量|数量/)
  }
})

test('已选批次必须属于报单客户，采用相同的品名、白坯门幅和克重', () => {
  assert.equal(sameReportFabric(lot,secondLot),true)
  for (const key of ['client','fabric','width','weight','widthUnit','weightUnit']) {
    const updated = {...secondLot,[key]:({width:161,weight:181,widthUnit:'英寸',weightUnit:'g'})[key] || '其他'}
    if (key!=='client') assert.equal(sameReportFabric(lot,updated),false)
    assert.throws(() => build({},[lot,updated]),/客户|品名|门幅|规格|克重/)
  }
  assert.throws(() => build({client:'另一客户'}),/客户/)
})

test('批次的经纬纱支保留在库存快照，不替跟单员填写纤维成分', () => {
  const inventory = lots.map(lot => ({...lot,warp:'32S',weft:'40S'}))
  const report = build({},inventory)
  assert.deepEqual(report.reportLots.map(lot => [lot.warp,lot.weft]),[['32S','40S'],['32S','40S']])
  assert.equal(report.warp,undefined)
  assert.equal(report.weft,undefined)
  assert.equal(report.composition,'棉')
})

test('两组可选成品范围区分空白与零，拒绝负数、倒置和无效日期', () => {
  const blank = build({widthMin:' ',widthMax:null,finishedWidthUnit:'cm',weightMin:'',finishedWeightUnit:'g/m²',clientDue:''})
  assert.ok(!blank.finishedWidth && !blank.finishedWeight && !blank.clientDue)
  const valid = build({widthMin:0,widthMax:156,finishedWidthUnit:'cm',weightMin:180,finishedWeightUnit:'g/m²',
    clientDue:'2028-02-29',finishedSize:'L–XL',shrinkage:'3',shrinkageText:'按客户来样'})
  assert.deepEqual([valid.widthMin,valid.widthMax,valid.weightMin,valid.clientDue,valid.finishedSize,valid.shrinkage,valid.shrinkageText],
    [0,156,180,'2028-02-29','L–XL','3','按客户来样'])
  assert.match(valid.finishedWidth,/0.*156.*cm/)
  assert.match(valid.finishedWeight,/≥.*180.*g\/m²/)
  for(const changes of [{widthMin:-1},{weightMax:-1},{widthMin:160,widthMax:159},{weightMin:180,weightMax:170},
    {widthMax:'ABC'},{clientDue:'Invalid Date'},{clientDue:'2026-02-29'},{clientDue:'2026-13-12'},{clientDue:'2026-2-01'}]) {
    assert.throws(() => build(changes),/门幅|克重|范围|交期|日期/)
  }
})

test('颜色米数合计超出订单可接收的数量范围时拒绝提交', () => {
  for (const amounts of [[0.001],[5e7,5e7],[1e308,1e308]]) {
    assert.throws(() => build({colors:amounts.map(reportedMeters => ({...color,reportedMeters}))}),/订单数量|米数/)
  }
  for (const amount of [0.01,99999999]) assert.equal(build({colors:[{...color,reportedMeters:amount}]}).qty,amount)
})

test('每一颜色需要名称、缸数、匹数和米数，允许未定色号或染料', () => {
  assert.throws(() => build({colors:[]}),/颜色/)
  for (const edits of [{color:' '},{colorVats:0},{colorVats:1.5},{reportedRolls:null},{reportedRolls:0},{reportedMeters:-1}]) {
    assert.throws(() => build({colors:[color,{...secondColor,...edits}]}),/颜色|缸数|匹数|米数/)
  }
  const row=build({colors:[{...color,requestedDye:undefined,colorCode:undefined}]})
  assert.ok(!row.colorCode && !row.requestedDye)
  for (const edits of [{orderType:'未知'},{sales:' '},{client:''}]) assert.throws(() => build(edits),/类型|业务员|客户/)
})

test('加工要求保留每项指标和可选内容，同时进入确认单对应栏目', () => {
  const requirements = [
    {category:'手感要求',indicator:'柔软',content:'按客户样'},
    {category:'包装要求',indicator:'匹装',content:''},
    {category:'烧毛要求',indicator:'双面烧毛',content:'二正二反'},
    {category:'磨毛要求',indicator:'轻磨',content:'正面'},
    {category:'后整理要求',indicator:'预缩',content:'两次'},
  ]
  const report = build({requirements})
  assert.deepEqual(report.requirements,requirements)
  assert.match(report.handle,/柔软.*按客户样/)
  assert.match(report.packagingRequirement,/匹装/)
  assert.match(report.pretreatment,/双面烧毛.*二正二反/)
  assert.match(report.finish,/轻磨.*正面/)
  assert.match(report.finish,/预缩.*两次/)
})

test('提交后进入待确认并占用库存，原始报单持久保存各色用量、批次和加工条目', async () => {
  const values = new Map([[storeKey,'[]'],[warehouseKey,JSON.stringify(lots)]])
  const storage = {getItem:key => values.get(key) ?? null, setItem:(key,value) => values.set(key,value)}
  const actor = {role:'业务跟单员',name:'王宁'}
  const requirements = [{category:'后整理要求',indicator:'预缩',content:'两次'}]
  const submit = (request) => persistOrder(null,(_,live) => {
    const fields = buildOrderReport(request,readLots(storage),live)
    return saveIntake(null,intakeColors(fields),'待确认',actor,live)
  },storage)
  await submit({...draft,requirements,widthMin:58,widthMax:60,finishedWidthUnit:'英寸',
    weightMin:150,weightMax:165,finishedWeightUnit:'g/m²',clientDue:'2026-12-09'})
  const [saved] = readOrders(storage)
  assert.deepEqual([saved.status,saved.reportVersion,saved.checkVersion],['待确认',1,1])
  assert.deepEqual([balance(lot,[saved]).available,balance(secondLot,[saved]).available],[5,150])
  const original = saved.original
  assert.deepEqual([original.orderType,original.sales,original.qty,original.qtyUnit],['试样单','王宁',150.3,'米'])
  assert.deepEqual(original.reportLots.map(row => [row.id,row.quantity]),[['B01',5],['B02',90]])
  assert.deepEqual([original.widthMin,original.widthMax,original.finishedWidthUnit,original.weightMin,original.weightMax,
    original.finishedWeightUnit,original.clientDue],[58,60,'英寸',150,165,'g/m²','2026-12-09'])
  assert.deepEqual(original.requirements,requirements)
  assert.deepEqual(orderColors(original).map(row => [row.color,row.reportedRolls,row.reportedMeters,row.requestedDye,row.fullProcess]),
    [['青绿',3.5,100.1,'活性',true],['水蓝',1.5,50.2,'分散',false]])
  await assert.rejects(submit({...draft,allocations:[{lotId:'B01',quantity:6}]}),/库存/)
  assert.equal(readOrders(storage).length,1)
})
