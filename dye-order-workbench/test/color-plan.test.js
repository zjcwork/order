import test from 'node:test'
import assert from 'node:assert/strict'
import {updateColorPlan} from '../src/color-plan.js'
import {plannedOrderColors,displayPlanBath} from '../src/confirmation.js'
import {act,labColorValues} from '../src/workflow.js'
import {confirmOrder,saveIntake} from '../src/data.js'

const actor={role:'业务跟单员',name:'林晓'}
const order={id:'DY-PLAN',status:'待确认',color:'蓝',colorCode:'A',colorRolls:20,colorQtyUnit:'匹',
  otherColors:[{color:'红',colorCode:'B',colorRolls:900,colorQtyUnit:'米',colorNote:'保留备注'}],history:[]}

test('确认列表逐色登记带布需求，审色沿用登记并可逐色调整',()=>{
  const lab={role:'化验室',name:'陈宁'}
  const first=updateColorPlan(order,0,'needsTrial','否',actor)
  const saved=updateColorPlan(first,1,'needsTrial','是',actor)
  const choices=row=>plannedOrderColors(row).map((line,i)=>labColorValues(row,line,i).needsTrial)
  assert.deepEqual(choices(order),[undefined,undefined])
  assert.deepEqual(choices(saved),['否','是'])
  assert.throws(()=>updateColorPlan(order,0,'needsTrial','其他',actor))
  assert.throws(()=>confirmOrder(saved,actor),/色号 B.*带布米数/)
  assert.throws(()=>saveIntake(saved,{},'已确认',actor,[saved]),/色号 B.*带布米数/)
  for(const amount of [0,-1,Infinity,NaN]) assert.throws(()=>updateColorPlan(saved,1,'trialMeters',amount,actor),/大于零/)
  assert.throws(()=>updateColorPlan(saved,0,'trialMeters',12,actor),/先选择/)
  const measured=updateColorPlan(saved,1,'trialMeters',2.75,actor)
  assert.equal(saveIntake(measured,{},'已确认',actor,[measured]).otherColors[0].trialMeters,2.75)
  const cleared=updateColorPlan(measured,1,'needsTrial','否',actor)
  assert.equal(cleared.otherColors[0].trialMeters,null)
  assert.throws(()=>confirmOrder(updateColorPlan(cleared,1,'needsTrial','是',actor),actor),/带布米数/)
  const confirmed=confirmOrder(measured,actor)
  assert.throws(()=>updateColorPlan(confirmed,0,'needsTrial','是',actor,'修改'))
  const draft=act(confirmed,'labEdit',{index:0,key:'needsTrial',value:'是'},lab)
  const dyes={dyes:['活性染料','酸性染料']}
  assert.throws(()=>act(draft,'labPass',dyes,lab),/色号 A.*带布米数/)
  const filled=act(draft,'labEdit',{index:0,key:'trialMeters',value:1.5},lab)
  const approved=act(filled,'labPass',dyes,lab)
  assert.deepEqual(choices(draft),['是','是'])
  assert.deepEqual(approved.lab.colors.map(line=>line.needsTrial),['是','是'])
  assert.deepEqual(choices(approved),['是','是'])
  assert.deepEqual(approved.lab.colors.map(line=>line.trialMeters),[1.5,2.75])
})

test('每色沿用报单缸数、数量和单位，根据每缸公斤数选择缸型和推荐浴比',()=>{
  const source={colorVats:2,colorRolls:200,colorQtyUnit:'kg',otherColors:[
    {colorVats:1,reportedMeters:1500},{colorVats:1,reportedMeters:1501}
  ],weight:200,width:100}
  const plan=plannedOrderColors(source)
  assert.deepEqual(plan.map(row=>[row.vats,row.rolls,row.planQtyUnit,row.vatType,row.vatWeight,displayPlanBath(row)]),[
    [2,200,'kg','小缸',100,'1:10'],[1,1500,'米','中缸',300,'1:8'],[1,1501,'米','大缸',300.2,'1:6']
  ])
  assert.equal(source.vatType,undefined)
})

test('按报单每匹米数换算缸重；同单位历史报单可按颜色数量分摊订单公斤数',()=>{
  const fabric={colorVats:2,colorRolls:8,colorQtyUnit:'匹',reportedMeters:400,reportedRolls:8,width:60,widthUnit:'英寸',weight:250}
  assert.equal(plannedOrderColors(fabric)[0].vatWeight,76.2)
  const old={qty:1200,colorVats:1,colorQtyUnit:'匹',colorRolls:24,
    otherColors:[{colorVats:2,colorQtyUnit:'匹',colorRolls:16}]}
  assert.deepEqual(plannedOrderColors(old).map(line=>line.vatWeight),[720,240])
  assert.equal(plannedOrderColors({...old,rolls:12})[0].vatWeight,360)
  for(const line of plannedOrderColors({...old,qtyUnit:'米',bathRaw:'1:8'}))
    assert.equal(displayPlanBath(line),null)
})

test('手工修正缸重后可重新选型，已核实浴比优先，缺少预排数量时隐藏浴比',()=>{
  const single={colorVats:1,colorRolls:80,colorQtyUnit:'kg'}
  const changed=updateColorPlan(single,0,'vatWeight',120,actor)
  assert.equal(plannedOrderColors(changed)[0].vatType,'中缸')
  const resized=updateColorPlan(changed,0,'rolls',50,actor)
  assert.equal(plannedOrderColors(resized)[0].vatWeight,50)
  assert.equal(displayPlanBath(plannedOrderColors({...single,bathResult:'1:9'})[0]),'1:9')
  assert.equal(displayPlanBath(plannedOrderColors({vatType:'小缸',vatWeight:80,bathRaw:'1:8'})[0]),null)
})

test('列表编辑只改对应色号的预排字段，带入原数量单位并保留原报单',()=>{
  const initial=structuredClone(order)
  const saved=updateColorPlan(order,1,'rolls',800,actor)
  assert.equal(saved.otherColors[0].rolls,800)
  assert.equal(saved.otherColors[0].planQtyUnit,'米')
  assert.equal(saved.otherColors[0].colorNote,'保留备注')
  assert.equal(saved.rolls,undefined)
  assert.deepEqual(order,initial)
  const first=updateColorPlan(saved,0,'vats',2,actor)
  assert.equal(first.vats,2)
  assert.deepEqual(first.otherColors,saved.otherColors)
  assert.equal(updateColorPlan(first,0,'vats',2,actor),first)
  for(const [key,value] of [['vats',1.5],['rolls',0],['vatWeight',-1],['colorCode','修改']])
    assert.throws(()=>updateColorPlan(order,0,key,value,actor))
})

test('已确认订单的行内修改需要原因，保留原报单及流程，并记录前后值',()=>{
  const confirmed={...order,status:'已确认',original:structuredClone(order),card:{id:'CARD'},lab:{decision:'通过'}}
  assert.throws(()=>updateColorPlan(confirmed,0,'vatType','大缸',actor))
  assert.throws(()=>updateColorPlan(order,0,'vats',2,{role:'化验室',name:'陈宁'}))
  const saved=updateColorPlan(confirmed,0,'vatType','大缸',actor,'调整预排方案')
  assert.equal(saved.vatType,'大缸')
  assert.deepEqual(saved.original,confirmed.original)
  assert.deepEqual(saved.card,confirmed.card)
  assert.deepEqual(saved.lab,confirmed.lab)
  assert.equal(saved.history.at(-1).note,'调整预排方案')
  assert.deepEqual(saved.history.at(-1).changes,[{label:'颜色明细第 1 行 · 排缸类型',before:'',after:'大缸'}])
})
