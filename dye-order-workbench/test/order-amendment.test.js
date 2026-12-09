import test from 'node:test'
import assert from 'node:assert/strict'
import {amendConfirmedOrder} from '../src/order-amendment.js'
import {colorOrderFields, orderColors, photoReport, reportTime} from '../src/confirmation.js'
import {getFields, persistOrder, saveIntake, seed, storeKey} from '../src/data.js'
import {act, stageOf} from '../src/workflow.js'
import {orderProcessingRows} from '../src/order-report.js'

const actor = {name:'林晓',role:'业务跟单员'}
const labActor = {name:'陈宁',role:'化验室'}
const amend = (order,fields,reason='客户更新来样') => amendConfirmedOrder(order,fields,reason,actor)

test('参考订字可暂存并在确认后修改，变更时间、人员、原因和字段值一起保存',()=>{
  const first=saveIntake({id:'DY-MARK',status:'待确认',mark:'本单'}, {referenceMark:'阳光1982'},'待确认',actor,[])
  assert.equal(getFields(first).referenceMark,'阳光1982')
  const saved=amend({...first,status:'已确认'},{referenceMark:'华锦2601'},'客户更换参考订字')
  const event=saved.history.at(-1)
  assert.equal(saved.mark,'本单')
  assert.equal(saved.referenceMark,'华锦2601')
  assert.ok(Number.isFinite(Date.parse(event.time)))
  assert.equal(event.by,actor.name)
  assert.equal(event.note,'客户更换参考订字')
  assert.deepEqual(event.changes,[{label:'参考订字',before:'阳光1982',after:'华锦2601'}])
})

test('参考订字相同也能更换选中的订单和色号，暂存与变更履历记录准确',()=>{
  const selection={referenceMark:'同名订字',referenceMarkOrderId:'DY-REF-1',referenceMarkColorCode:'漂白'}
  const original=saveIntake({...complete(),status:'待确认'},selection,'待确认',actor,[])
  assert.deepEqual(Object.fromEntries(Object.keys(selection).map(key=>[key,getFields(original)[key]])),selection)
  const updated=amend({...original,status:'已确认'},{
    referenceMark:'同名订字',referenceMarkOrderId:'DY-REF-2',referenceMarkColorCode:'耐光藏青',
  })
  assert.equal(updated.referenceMarkOrderId,'DY-REF-2')
  assert.equal(updated.referenceMarkColorCode,'耐光藏青')
  assert.deepEqual(updated.history.at(-1).changes,[
    {label:'参考订单号',before:'DY-REF-1',after:'DY-REF-2'},
    {label:'参考色号',before:'漂白',after:'耐光藏青'},
  ])
})

test('加工要求多选沿用旧单内容，明细与汇总同步保存并可删除',()=>{
  const order=complete()
  const rows=orderProcessingRows(order)
  const source=structuredClone(order)
  const added=[...rows,{category:'烧毛要求',indicator:'重烧毛',content:'双面处理'},
    {category:'包装要求',indicator:'打短卷',content:'每卷 50 米'}]
  const saved=amend(order,{requirements:added})
  assert.deepEqual(order,source)
  assert.deepEqual(saved.requirements,added)
  assert.equal(saved.pretreatment,'重烧毛：双面处理')
  assert.equal(saved.packagingRequirement,'打短卷：每卷 50 米')
  assert.equal(saved.handle,order.handle)
  assert.deepEqual(saved.original,order.original)
  const changed=added.map(row=>row.category==='包装要求'?{...row,content:'每卷 40 米'}:row)
  const updated=amend(saved,{requirements:changed.filter(row=>row.category!=='烧毛要求')})
  assert.equal(updated.pretreatment,null)
  assert.equal(updated.packagingRequirement,'打短卷：每卷 40 米')
  assert.ok(updated.history.at(-1).changes.some(change=>change.label==='加工要求'))
})

function complete() {
  return saveIntake(null,{...photoReport(),client:'华锦纺织',sizing:'无浆',warp:'棉',weft:'粘胶',edge:'无',
    color:'海蓝',colorCode:'B01',depth:'深色',matchRef:'来样',reportedAt:'2026-11-30 09:14',
    bathResult:'核实为 1:8',shrinkage:'无要求',requestedDye:'活性染料',reportedMeters:240},
    '已确认',actor,[])
}

test('限定已确认订单及业务跟单员、经办人和变更原因，空白或无实际变化不能留痕', () => {
  const order = complete()
  for (const [record,fields,reason,user] of [
    [null,{finish:'预缩'},'要求更新',actor],
    [{...order,status:'待确认'},{finish:'预缩'},'要求更新',actor],
    [order,{finish:'预缩'},'要求更新',labActor],
    [order,{finish:'预缩'},'要求更新',{...actor,name:' '}],
    [order,{finish:'预缩'},' ',actor],
    [order,{},'更新',actor],
    [order,{finish:' ',color:'  海蓝  '},'更新',actor],
  ]) assert.throws(() => amendConfirmedOrder(record,fields,reason,user),/确认|跟单员|经办人|原因|变更|修改/)
})

test('只保留可编辑字段的实际变化，订单号、白坯规格、库存、原报单与流程受保护', () => {
  const order = {...complete(),allocations:[{lotId:'B1',quantity:3}],review:{cardId:'C1'}}
  const old = structuredClone(order)
  const saved = amend(order,{finish:' 预缩定型 ',factoryDue:'2026-12-04 16:30',shade:'伪造',fabric:'其他',
    width:190,weight:200,allocations:[],stockMeters:0,original:{},id:'DY-OTHER',client:'其他客户',
    qty:42,lab:{decision:'通过'},review:null,card:{id:'新卡'},status:'待补充',history:[]},'  客户确认新交期  ')
  assert.deepEqual(order,old)
  assert.deepEqual([saved.status,saved.finish,saved.factoryDue,saved.due],['已确认','预缩定型','2026-12-04 16:30','2026-12-04'])
  for(const key of ['id','client','qty','fabric','width','weight','allocations','stockMeters','original','lab','review','card','shade'])
    assert.deepEqual(saved[key],order[key])
  const event = saved.history.at(-1)
  assert.deepEqual(saved.history.slice(0,-1),order.history)
  assert.deepEqual([event.action,event.note,event.by,event.department],['修改已确认订单','客户确认新交期','林晓','业务跟单员'])
  assert.ok(Number.isFinite(Date.parse(event.time)))
  assert.deepEqual(event.changes.map(change=>[change.label,change.before,change.after]),[
    ['后整理要求','','预缩定型'],['厂内交期','2026-12-02 12:02','2026-12-04 16:30'],
  ])
})

test('旧订单原有缺项可逐步补正；初始化的报单时间、计量单位、颜色色块和空值均不构成改动', () => {
  const old = {...seed().find(order=>order.status==='已确认'),warp:'棉 95% / 氨纶 5%'}
  delete old.sizing
  delete old.original.sizing
  const initialized = {...getFields(old),reportedAt:reportTime(old),qtyUnit:'kg',widthUnit:'cm',weightUnit:'g/m²',
    planQtyUnit:'匹',shade:'#000000',warp:'棉、氨纶',colorNote:' ',otherColors:orderColors(old).slice(1)}
  assert.throws(() => amend(old,initialized),/实际|变更|修改/)
  const saved = amend(old,{...initialized,sizing:'未上浆'})
  assert.deepEqual(saved.history.at(-1).changes,[{label:'浆料',before:'',after:'未上浆'}])
  assert.equal(saved.reportedAt,old.reportedAt)
  assert.equal(saved.warp,old.warp)
  assert.deepEqual(saved.otherColors,old.otherColors)
  assert.throws(() => amend(old,{colorCode:''}),/色号/)
  assert.throws(() => amend(old,{vats:-2}),/预排缸数/)
})

test('保留原确认校验，包括跨字段要求、合法交期和新增颜色的完整度', () => {
  const order = complete()
  for(const fields of [{color:''},{rolls:0},{factoryDue:'2026-02-31 12:00'},{bathResult:'353'},
    {warp:'100%'},{otherColors:[{color:'黑',colorCode:'B2'}]}]) assert.throws(() => amend(order,fields))
  const withDescription = amend(order,{shrinkage:null,shrinkageText:'按客户样'})
  assert.equal(withDescription.shrinkageText,'按客户样')
  assert.throws(() => amend(withDescription,{shrinkageText:null}),/缩率/)
})

test('缺少原始快照的旧单先保留修改前资料，历史数量的显示格式不会形成额外改动', () => {
  const old = {...seed().find(row=>row.status==='已确认'),vats:'待排',rolls:'7.50'}
  delete old.original
  const saved = amend(old,{...getFields(old),rolls:7.5,finish:'改为预缩'})
  assert.equal(saved.original.finish,old.finish)
  assert.deepEqual(saved.original.otherColors,old.otherColors)
  assert.equal(saved.rolls,'7.50')
  assert.equal(saved.vats,'待排')
  assert.deepEqual(saved.history.at(-1).changes,[{label:'后整理要求',before:old.finish,after:'改为预缩'}])
})

test('颜色行新增、删除和改色均可追溯，删除首色后次色原始资料随该色保留', () => {
  const first = complete()
  const red = {...orderColors(first)[0],color:'朱红',colorCode:'R1',colorNote:'客户二色'}
  const added = amend(first,{otherColors:[red]})
  assert.deepEqual(orderColors(added).map(row=>row.color),['海蓝','朱红'])
  assert.ok(added.history.at(-1).changes.some(change=>change.after.includes('朱红')))
  const order = {...added,otherColors:[{...added.otherColors[0],requestedDye:'酸性染料',reportedMeters:150}]}
  const promoted = amend(order,colorOrderFields(orderColors(order).slice(1)))
  assert.deepEqual([promoted.color,promoted.colorCode,promoted.requestedDye,promoted.reportedMeters],['朱红','R1','酸性染料',150])
  assert.ok(promoted.history.at(-1).changes.some(change=>change.before.includes('海蓝')))
  const revised = amend(promoted,{color:'豆沙粉',colorCode:'16-1511 TCX'})
  assert.equal(revised.shade,'#bf9298')
  assert.equal(revised.requestedDye,'酸性染料')
})

test('改动已审颜色身份后重回化验室，保留上次审核及卡号、已审工艺，复核后恢复原环节', () => {
  const order = seed().find(row=>stageOf(row)==='approved')
  const next = amend(order,{otherColors:order.otherColors.map(row=>({...row,colorCode:'订正-02',shade:'#bad'}))})
  assert.equal(stageOf(next),'lab')
  assert.deepEqual(next.history.at(-1).previousLab,order.lab)
  assert.deepEqual(next.card,order.card)
  assert.deepEqual(next.review,order.review)
  assert.deepEqual(next.original,order.original)
  const passed=act(next,'labPass',{dyes:['活性染料','分散染料']},labActor)
  assert.equal(stageOf(passed),'approved')
  assert.equal(passed.lab.colors[1].colorCode,'订正-02')
  assert.deepEqual(amend(order,{colorNote:'客户补充备注'}).lab,order.lab)
})

test('通过原订单持久化入口保存修改，旧版本并发提交不覆盖已记录的修改', async () => {
  const order=complete()
  const values=new Map([[storeKey,JSON.stringify([order])]])
  const storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)}
  await persistOrder(order,previous=>amend(previous,{finish:'第一版'}),storage)
  await assert.rejects(persistOrder(order,previous=>amend(previous,{finish:'第二版'}),storage),/已更新/)
  assert.equal(JSON.parse(values.get(storeKey))[0].finish,'第一版')
})
