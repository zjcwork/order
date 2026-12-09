import test from 'node:test'
import assert from 'node:assert/strict'
import { photoReport, checks, issuesFor, requiredMeters, orderColors, colorQuantityText, originalWarpNotice } from '../src/confirmation.js'
import { saveIntake, getFields, confirmOrder } from '../src/data.js'
import { stageOf } from '../src/workflow.js'

const actor = {role:'业务跟单员', name:'林晓'}
test('列表直接确认待确认订单，保留资料并记录确认操作',()=>{
  const source={id:'DY-CONFIRM',status:'待确认',fabric:'汗布',checkVersion:1,
    otherColors:[{colorCode:'A'}],history:[{action:'创建客户报单'}]}
  const initial=structuredClone(source)
  const saved=confirmOrder(source,actor)
  assert.equal(saved.status,'已确认')
  assert.equal(stageOf(saved),'lab')
  assert.deepEqual(saved.otherColors,source.otherColors)
  assert.deepEqual(saved.original,getFields(source))
  assert.equal(saved.history.at(-1).action,'确认订单并送化验室')
  assert.deepEqual(source,initial)
  assert.throws(()=>confirmOrder(saved,actor),/待确认/)
  assert.throws(()=>confirmOrder(source,{role:'化验室',name:'陈宁'}),/业务跟单员/)
})
const issues = values => checks.flatMap(group => issuesFor(group, values))
const complete = () => ({
  ...photoReport(), client:'测试客户', warp:'棉', weft:'粘胶', blend:'经纬各 50%',
  sizing:'未上浆', edge:'无', color:'青色', depth:'浅', matchRef:'客户色样 A01',
  reportedAt:'2026-11-30 09:14', bathResult:'排缸员复核为 1:8', shrinkage:'无要求', metersPerRoll:32.5,
})

test('逐色显示缸数与原报单数量，预排自动带入该色单位并保留旧单已录的计量单位',()=>{
  const lines=orderColors({colorVats:1,colorRolls:1,colorQtyUnit:'匹',otherColors:[
    {colorVats:2,colorQtyUnit:'米',colorRolls:133.5,planQtyUnit:'匹'},
    {colorVats:1,colorQtyUnit:'kg',colorRolls:720,rolls:24,planQtyUnit:'匹'},
    {colorQtyUnit:'米',colorRolls:100,rolls:70},
    {},
  ]})
  assert.deepEqual(lines.map(line=>colorQuantityText(line)),['1缸 | 1匹','2缸 | 133.5米','1缸 | 720kg','100米','—'])
  assert.deepEqual(lines.map(line=>line.planQtyUnit),['匹','米','匹','米','匹'])
  assert.equal(colorQuantityText(lines[2],true),'24匹')
  assert.equal(colorQuantityText(orderColors({colorVats:1,reportedMeters:60})[0]),'1缸 | 60米')
  assert.equal(colorQuantityText(orderColors({qtyUnit:'kg',colorRolls:10})[0]),'10kg')
})

test('照片报单保留数量、原始单位、浴比原值和分钟级交期', () => {
  const o = photoReport()
  assert.deepEqual(checks.map(g=>g.title), ['白坯信息','成品要求','加工要求','颜色信息','交期要求'])
  assert.deepEqual([o.colorVats,o.colorRolls], [1,7.5])
  assert.deepEqual([o.fabric,o.width,o.widthUnit,o.weight,o.weightUnit], ['短纤与棉',6,'cm',3,'g'])
  assert.deepEqual([o.colorCode,o.qty,o.qtyUnit,o.vats,o.rolls,o.vatWeight,o.bathRaw], ['1',7.5,'匹',1,7.5,2.8,'353'])
  assert.deepEqual([o.clientDue,o.factoryDue], ['无要求','2026-12-02 12:02'])
  assert.deepEqual([o.stockPacks,o.stockRolls,o.stockMeters], [4.8,1,3652.8])
  assert.ok(issues(o).includes('bathResult'))
  assert.ok(issues(o).includes('matchRef'))
  assert.ok(issues(o).includes('shrinkage'))
  assert.ok(!issues(o).includes('metersPerRoll'))
  assert.equal(requiredMeters(o), null)
})

test('用布量按总匹数和实际每匹米数核算，库存米数与预排缸数不参与计算', () => {
  assert.equal(requiredMeters({...photoReport(),vats:3,metersPerRoll:32.5}), 243.75)
  assert.equal(requiredMeters({...photoReport(),metersPerRoll:0}), null)
  assert.equal(requiredMeters({...complete(),stockExcluded:true}), null)
})

test('只统计有效核对资料，原浴比不能直接充当核实说明', () => {
  assert.deepEqual(issues(complete()), [])
  const invalid = issues({...complete(),width:-1,vats:0.5,bathResult:' 353 ',factoryDue:'2026-02-31 12:02'})
  for (const key of ['width','vats','bathResult','factoryDue']) assert.ok(invalid.includes(key))
})

test('照片可暂存、重开、补齐后送化验室，原始报单保留照片中的原值', () => {
  const draft = saveIntake(null, {...photoReport(),width:160}, '待补充',actor,[])
  assert.equal(draft.original.width,6)
  assert.equal(getFields(draft).factoryDue,'2026-12-02 12:02')
  assert.throws(()=>saveIntake(draft,{},'已确认',actor,[draft]))
  assert.throws(()=>saveIntake(null,{...complete(),client:'  '},'已确认',actor,[]))
  const checked = saveIntake(draft, complete(),'已确认',actor,[draft])
  assert.equal(stageOf(checked),'lab')
  assert.equal(checked.original.bathResult,undefined)
  assert.equal(checked.due,'2026-12-02')
})

test('每种颜色分别核对报单和预排数量，可用参考订单作为对色依据',()=>{
  const order=complete()
  const second={...orderColors(order)[0],color:'红',colorCode:'2',rolls:2.25,vats:2,matchRef:'',referenceOrder:'DY-004'}
  const multi={...order,otherColors:[second]}
  assert.equal(orderColors(multi).length,2)
  assert.deepEqual(issues(multi),[])
  assert.equal(requiredMeters(multi),316.875)
  assert.ok(issues({...multi,otherColors:[{...second,colorRolls:null}]}).length>0)
  const saved=saveIntake(null,multi,'已确认',actor,[])
  assert.equal(getFields(saved).otherColors[0].referenceOrder,'DY-004')
})

test('报单时间独立于创建时间与内外交期，历史订单沿用原报单时间',()=>{
  const order=complete()
  assert.ok(issues({...order,reportedAt:''}).includes('reportedAt'))
  const saved=saveIntake(null,order,'已确认',actor,[])
  assert.equal(saved.reportedAt,order.reportedAt)
  assert.notEqual(saved.created,order.reportedAt)
})

test('多色号分别保留米或匹，按各色预排总量合计用布，米数不重复乘缸数',()=>{
  const first={...complete(),colorCode:'2#',colorRolls:133,rolls:133,colorQtyUnit:'米',planQtyUnit:'米',vats:2,metersPerRoll:null}
  const second={...orderColors(first)[0],colorCode:'3#',colorRolls:266,rolls:266}
  const order={...first,otherColors:[second]}
  assert.equal(requiredMeters(order),399)
  assert.deepEqual(issues(order),[])
  const saved=getFields(saveIntake(null,order,'已确认',actor,[]))
  assert.deepEqual(orderColors(saved).map(c=>[c.colorCode,c.colorQtyUnit,c.planQtyUnit]),[['2#','米','米'],['3#','米','米']])
  const mixed={...order,otherColors:[{...second,planQtyUnit:'匹',rolls:2}]}
  assert.equal(requiredMeters(mixed),null)
  assert.equal(requiredMeters({...mixed,metersPerRoll:30}),193)
  assert.equal(orderColors(complete())[0].planQtyUnit,'匹')
})

test('删除首个色号时提升下一行并清除前一色号的专属资料',async()=>{
  const {colorOrderFields}=await import('../src/confirmation.js')
  const order={...complete(),colorNote:'第一色备注',referenceOrder:'DY-旧',otherColors:[{colorCode:'3#',color:'红',rolls:266,planQtyUnit:'米'}]}
  const next={...order,...colorOrderFields(orderColors(order).slice(1))}
  assert.equal(next.colorCode,'3#')
  assert.equal(next.planQtyUnit,'米')
  assert.ok(!next.colorNote && !next.referenceOrder && !next.bathResult)
  assert.equal(orderColors(next).length,1)
})

test('多色归档按订单计数，化验室须逐色选染料后才能开一张带布卡',async()=>{
  const {collectSamples,orderHasSample}=await import('../src/color-archive.js')
  const {act}=await import('../src/workflow.js')
  const silk={...complete(),color:'青色',colorCode:'01'}
  const red={...orderColors(silk)[0],color:'红色',colorCode:'02'}
  const order=saveIntake(null,{...silk,otherColors:[red,red]},'已确认',actor,[])
  const samples=collectSamples([order])
  assert.equal(samples.length,2)
  assert.ok(samples.every(s=>s.count===1 && orderHasSample(order,s.key)))
  const lab={name:'陈宁',role:'化验室'}
  assert.throws(()=>act(order,'labPass',{dye:'活性染料'},lab))
  assert.throws(()=>act(order,'labPass',{dyes:['a','','b']},lab))
  const reviewed=act(order,'labPass',{dyes:['活性染料','分散染料','分散染料']},lab)
  assert.equal(reviewed.lab.colors[1].colorCode,'02')
  assert.equal(reviewed.lab.colors[1].dye,'分散染料')
  assert.equal(stageOf(reviewed),'issue')
})

test('主色副色使用一致的色块，改选标准色更新自动色号并保留客户色号',async()=>{
  const {intakeColors,nextSampleCode}=await import('../src/data.js')
  assert.equal(nextSampleCode('深海蓝','19-4024 TCX','豆沙粉'),'16-1511 TCX')
  assert.equal(nextSampleCode('深海蓝','客户 A100','豆沙粉'),'客户 A100')
  assert.equal(nextSampleCode('','1','深海蓝'),'1')
  const normalized=intakeColors({color:'深海蓝',otherColors:[{color:' 豆沙粉 ',colorCode:'16-1511 TCX'}]})
  assert.equal(normalized.shade,'#344d69')
  assert.equal(normalized.otherColors[0].shade,'#bf9298')
  assert.equal(normalized.otherColors[0].color,'豆沙粉')
})

test('旧单使用记录创建时的报单时间，新报单缺少原始时间时留空',async()=>{
  const {reportTime}=await import('../src/confirmation.js')
  assert.equal(reportTime({created:'2026-11-29 11:20'}),'2026-11-29 11:20')
  assert.equal(reportTime({checkVersion:1,created:'2026-11-29 11:20'}),'')
  assert.equal(reportTime({reportedAt:'2026-11-28 12:00'}),'2026-11-28 12:00')
})

test('未填写库存或领布资料的订单可直接确认并进入化验室审核',()=>{
  const order=complete()
  for(const key of ['stockPacks','stockRolls','stockMeters','metersPerRoll','stockExcluded','allocations']) delete order[key]
  assert.deepEqual(issues(order),[])
  const saved=saveIntake(null,order,'已确认',actor,[])
  assert.equal(stageOf(saved),'lab')
  const old=getFields({...order,stockPacks:0,stockRolls:2,stockMeters:450,metersPerRoll:225})
  assert.deepEqual([old.stockPacks,old.stockRolls,old.stockMeters,old.metersPerRoll],[0,2,450,225])
})

test('白坯信息和成品要求分别核对，已有订单的字段按区域统计缺项', () => {
  const fabric=checks[0]
  const order={...complete(),width:null,finishedWeight:'',shrinkage:''}
  assert.deepEqual(issuesFor(fabric,order),['width'])
  const finished=checks.find(g=>g.key==='finished')
  assert.deepEqual(issuesFor(finished,order),['finishedWeight','shrinkage'])
  assert.deepEqual(issuesFor(finished,{...order,finishedWeight:'无要求',shrinkage:'≤3%'}),[])
  assert.equal(fabric.fields.filter(f=>f.key==='warp').length,1)
})

test('经纬向只核对成分名称，总比例可空，历史报单仍保留原文',async()=>{
  const {fiberNames}=await import('../src/confirmation.js')
  const order={...complete(),warp:'棉、氨纶',weft:'涤纶',blend:''}
  assert.deepEqual(issues(order),[])
  const saved=saveIntake(null,order,'已确认',actor,[])
  assert.equal(saved.weft,'涤纶')
  assert.ok(issues({...order,warp:''}).includes('warp'))
  assert.ok(issues({...order,weft:'100%'}).includes('weft'))
  for(const [input,names] of [
    ['棉、氨纶','棉、氨纶'],['PA66','PA66'],['95% 棉 / 5% 氨纶','棉、氨纶'],
    ['棉 ６７．５％、涤纶 ３２．５％','棉、涤纶'],['65%棉35%涤','棉、涤'],['棉（95%）/ 氨纶（5%）','棉、氨纶'],
  ]) assert.equal(fiberNames(input),names)
  const original={...order,photoSource:false,warp:'棉 95% / 氨纶 5%'}
  const draft=saveIntake(null,original,'待补充',actor,[])
  assert.equal(draft.original.warp,original.warp)
})

test('经向成分只提示两边都有值且成分不同的项目',()=>{
  const raw='95% 棉 / 5% 氨纶'
  const original={warp:raw}
  const order={id:'DY-WARP',original,warp:'氨纶、棉',history:[]}
  assert.equal(originalWarpNotice(order,order.warp),null)
  assert.equal(originalWarpNotice(order,'涤纶'),raw)
  const changed=saveIntake(order,{warp:'涤纶'},'待补充',actor,[order])
  assert.equal(originalWarpNotice(changed,changed.warp),raw)
  const restored=saveIntake(changed,{warp:'棉、氨纶'},'待补充',actor,[changed])
  assert.equal(originalWarpNotice(restored,restored.warp),null)
  assert.deepEqual(restored.original,original)
  const history=[{changes:[{label:'经向成分',before:'棉',after:'涤纶'}]}]
  assert.equal(originalWarpNotice({history,warp:'棉'},'棉'),null)
  assert.equal(originalWarpNotice({history,warp:'涤纶'},'涤纶'),'棉')
  assert.equal(originalWarpNotice({original:{},history,warpEdited:true},'棉'),null)
  for (const blank of [undefined,null,'','  ','未填写','100%']) {
    assert.equal(originalWarpNotice({original:{warp:blank},warpEdited:true},'涤纶'),null)
    assert.equal(originalWarpNotice(order,blank),null)
  }
  assert.equal(originalWarpNotice({warp:'棉'},'棉'),null)
  assert.equal(originalWarpNotice({original:{warp:'棉'},history:[{changes:[{label:'纬向成分'}]}]},'棉'),null)
})

test('核对已有报单时覆写请求无法更改品名、白坯数值或其单位',()=>{
  const existing={...complete(),fabric:'原品名',width:160,widthUnit:'cm',weight:180,weightUnit:'g/m²',status:'待确认',id:'DY-OLD'}
  const update={fabric:'另一品名',width:6,widthUnit:'英寸',weight:3,weightUnit:'g',sizing:'淀粉浆',edge:'有',warp:'棉',weft:'涤',blend:'6:4'}
  for(const status of ['待补充','已确认']) {
    const saved=saveIntake(existing,update,status,actor,[existing])
    for(const key of ['fabric','width','widthUnit','weight','weightUnit']) assert.equal(saved[key],existing[key])
    assert.deepEqual([saved.sizing,saved.edge,saved.weft,saved.blend],['淀粉浆','有','涤','6:4'])
  }
})

test('新单沿用照片或库存批次的规格，手工报单可初录；旧单仅能补录缺失值',()=>{
  const fromPhoto=saveIntake(null,{...photoReport(),width:200,weightUnit:'g/m²'},'待补充',actor,[])
  assert.deepEqual([fromPhoto.width,fromPhoto.weightUnit],[6,'g'])
  const lot={fabric:'批次品名',width:64,widthUnit:'英寸',weight:190,weightUnit:'g/m²'}
  const fromLot=saveIntake(null,{fabric:'其他',width:180,weight:180},'待补充',actor,[],lot)
  assert.deepEqual([fromLot.fabric,fromLot.width,fromLot.widthUnit,fromLot.weight],['批次品名',64,'英寸',190])
  const manual=saveIntake(null,{fabric:'手工品名',width:150},'待补充',actor,[])
  const filled=saveIntake(manual,{fabric:'改名',width:12,widthUnit:'英寸',weight:175,weightUnit:'g/m²'},'待补充',actor,[manual])
  assert.deepEqual([filled.fabric,filled.width,filled.widthUnit,filled.weight],['手工品名',150,'cm',175])
  assert.equal(saveIntake(filled,{weight:999},'待补充',actor,[filled]).weight,175)
  const legacy={...manual,width:null,original:{...manual.original,width:160,widthUnit:'cm'}}
  assert.equal(saveIntake(legacy,{width:890},'待补充',actor,[legacy]).width,160)
})

test('质量指标缺失可确认，旧报单已有的质量数据仍可读取',()=>{
  const order={...complete(),pretreatment:'中烧毛',finish:'罐蒸',packagingRequirement:'匹装单码',
    finishedSize:'150–155',shrinkage:'',shrinkageText:'按客户样',warpShrinkage:'≤3%',weftShrinkage:'≤2%'}
  const processing=checks.find(g=>g.key==='processing')
  assert.deepEqual(processing.fields.map(f=>f.key),['pretreatment','finish','packagingRequirement','handle'])
  assert.deepEqual(issuesFor(processing,{...order,ph:''}),[])
  const withoutQuality={...order}
  for(const key of ['ph','warpShrinkage','weftShrinkage','dryRub','wetRub']) delete withoutQuality[key]
  assert.equal(saveIntake(null,withoutQuality,'已确认',actor,[]).status,'已确认')
  assert.deepEqual(issues(order),[])
  const saved=getFields(saveIntake(null,order,'已确认',actor,[]))
  for(const key of ['pretreatment','finish','packagingRequirement','finishedSize','shrinkageText','warpShrinkage','weftShrinkage','dryRub','wetRub']) assert.equal(saved[key],order[key])
})
