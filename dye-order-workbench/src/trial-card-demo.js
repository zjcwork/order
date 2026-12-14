import dayjs from 'dayjs'
import {act,labColorValues} from './workflow.js'
import {applyTrialAction,inspectionItems} from './trial-cards.js'
import {withDemoSizing} from './demo-sizing.js'

export const trialDemoVersion = 1

const lab = {role:'化验室',name:'陈宁'}
const production = {role:'生产科',name:'周岚'}
const execution = {role:'带布执行',name:'沈悦'}
const fabricSpecs = {
  '全涤提花纬弹':{composition:'100% 涤纶',dye:'分散染料'},
  'T/R纬弹':{composition:'65% 涤纶 / 35% 粘胶',dye:'分散＋活性染料'},
  '阳粘纬弹':{composition:'65% 阳离子涤纶 / 35% 粘胶',dye:'分散＋活性染料'},
  '全棉提花':{composition:'100% 棉',dye:'活性染料'},
  '色织清洗纬弹':{composition:'95% 涤纶 / 5% 氨纶',dye:'分散染料'},
}
const finishedSpecs = {
  '全涤提花纬弹':{finishedWidth:'150–153 cm',finishedWeight:'215 ± 5 g/m²',shrinkage:'≤3%'},
  'T/R纬弹':{finishedWidth:'150–155 cm',finishedWeight:'220 ± 5 g/m²',shrinkage:'≤3%'},
  '阳粘纬弹':{finishedWidth:'150–153 cm',finishedWeight:'225 ± 5 g/m²',shrinkage:'≤3%'},
  '全棉提花':{finishedWidth:'150–155 cm',finishedWeight:'205 ± 5 g/m²',shrinkage:'≤5%'},
  '色织清洗纬弹':{finishedWidth:'150–155 cm',finishedWeight:'230 ± 5 g/m²',shrinkage:'≤3%'},
}

export function demoFabricRequirements(fabric) {
  return withDemoSizing({fabric,width:157,weight:210,blend:fabricSpecs[fabric]?.composition,
    ...(finishedSpecs[fabric] ?? finishedSpecs['T/R纬弹']),finish:'柔软定型'})
}

const issuedDemoRecipes={'DY-DEMO-TRIAL-001':'C261130001','DY-DEMO-TRIAL-003':'C261130003'}
const demoOrderId=index=>'DY-DEMO-TRIAL-'+String(index+1).padStart(3,'0')
const demoSampling={
  '002':{sampleType:'抄样',copyOrderId:'DY-DEMO-TRIAL-004',copyColorCode:'耐光藏青'},
  '003':{sampleType:'打样'},
  '005':{sampleType:'打样'},
  '006':{sampleType:'打样'},
  '008':{sampleType:'打样'},
}

export function withTrialDemoDefaults(order) {
  if(!order.trialDemoVersion || !order.id?.startsWith('DY-DEMO-TRIAL-'))return order
  const defaults=finishedSpecs[order.fabric]
  const missing=Object.fromEntries(Object.entries(defaults || {}).filter(([key])=>
    order[key]==null || String(order[key]).trim()==='' || order[key]==='未填写'))
  if (!Object.hasOwn(order,'recipeNo') && issuedDemoRecipes[order.id]) missing.recipeNo=issuedDemoRecipes[order.id]
  const sampling=demoSampling[order.id.slice('DY-DEMO-TRIAL-'.length)] || {sampleType:'不打不抄'}
  const [first,...otherColors]=order.lab?.colors || []
  if (order.lab?.decision==='通过' && first?.colorCode===order.colorCode && first?.color===order.color &&
      first && order.sampleType===undefined && first.sampleType===undefined) {
    missing.sampleType=sampling.sampleType
    missing.lab={...order.lab,colors:[{...first,...sampling},...otherColors]}
  }
  // Reviewing a copy sample saved an empty otherColors array even for a single-color order.
  const spec=specimens.find((entry,index)=>entry.otherColors && entry.mark===order.mark && demoOrderId(index)===order.id)
  if(spec && order.original?.mark===spec.mark && order.fabric===spec.fabric &&
      order.colorCode===order.original.colorCode && order.colorCode===first?.colorCode &&
      !order.otherColors?.length && !Object.hasOwn(order.original,'otherColors') &&
      order.lab?.decision==='通过' && order.lab.colors?.length===1 && !order.card && !order.labDraft) {
    missing.otherColors=structuredClone(spec.otherColors)
    missing.original={...order.original,otherColors:structuredClone(spec.otherColors)}
    const review=missing.lab || order.lab
    missing.lab={...review,colors:[...review.colors,...missing.otherColors.map((line,i)=>({
      ...labColorValues(order,line,i+1),dye:fabricSpecs[spec.fabric].dye,
    }))]}
  }
  return Object.keys(missing).length?{...order,...missing}:order
}
const routes = [
  [
    {name:'酶退浆',planned:'温度 60℃，保温 30 分钟'},
    {name:'生坯定型',planned:'车速 55 m/min，落布门幅 157 cm'},
    {name:'白坯烧毛',planned:'汽油量 14 L/h，车速 30 m/min'},
    {name:'平蒸',planned:'温度 100℃，时间 12 分钟'},
    {name:'减量',planned:'工艺：0210'},
  ],
  [
    {name:'冷堆',planned:'室温堆置 8 小时'},
    {name:'预定型',planned:'温度 205℃，车速 30 m/min，落布门幅 150 cm'},
    {name:'磨毛',planned:'轻磨单面，按来样核对绒感'},
    {name:'染色',planned:'活性染色，浴比 1:8'},
    {name:'上油定型',planned:'温度 200℃，车速 50 m/min，落布门幅 153 cm'},
  ],
]
const specimens = [
  {state:'notice',mark:'王盛亮定',fabric:'全涤提花纬弹',type:'正常订单',hours:1,qty:2,note:'2 只 ABC',otherColors:[
    {color:'雾蓝',colorCode:'3#雾蓝',shade:'#8399b1',colorVats:1,colorRolls:12,colorQtyUnit:'匹',bathRaw:'1:8',sampleType:'打样'},
    {color:'炭灰',colorCode:'8#炭灰',shade:'#51565b',colorVats:1,colorRolls:8,colorQtyUnit:'匹',bathRaw:'1:8',sampleType:'不打不抄'},
  ]},
  {state:'notice',mark:'平开2K8573-364',fabric:'T/R纬弹',type:'正常订单',hours:2,qty:3,note:'留样核对色光',otherColors:[
    {color:'浅灰',colorCode:'2#浅灰',shade:'#b9babd',colorVats:1,colorRolls:12,colorQtyUnit:'匹',bathRaw:'1:8',sampleType:'打样'},
  ]},
  {state:'notice',mark:'梁达2A0625弹',fabric:'阳粘纬弹',type:'预打样',hours:0.5,qty:1,note:'布不够，补带大货'},
  {state:'running',mark:'PX110039-Q',fabric:'T/R纬弹',type:'正常订单',hours:4.4,step:1},
  {state:'running',mark:'阳光1887宝',fabric:'阳粘纬弹',type:'预打样',hours:5,step:3},
  {state:'running',mark:'王欧27030-提花',fabric:'全棉提花',type:'预打样',hours:18,step:2},
  {state:'running',mark:'平月2k2548',fabric:'T/R纬弹',type:'预打样',hours:28,step:4},
  {state:'retry',mark:'梁达2A0625弹',fabric:'阳粘纬弹',type:'预打样',hours:30,step:0,note:'手感偏硬，调整柔软后重新带布'},
  {state:'inspect',mark:'HA张屹3495',fabric:'全棉提花',type:'正常订单',hours:22,note:'8 只大货',width:151,ph:4.13},
  {state:'inspect',mark:'HA张屹6155',fabric:'全棉提花',type:'正常订单',hours:23,note:'按原工艺复核',width:150,ph:4.15},
  {state:'inspect',mark:'JS-90260383',fabric:'色织清洗纬弹',type:'预打样',hours:46,note:'核对门幅及弹力',width:150,ph:4.2},
  {state:'confirm',mark:'平月260569-464',fabric:'T/R纬弹',type:'正常订单',hours:3,note:'老批号',width:151,ph:4.13},
  {state:'confirm',mark:'卫登K26-47',fabric:'全棉提花',type:'正常订单',hours:4,note:'4 只大货',width:150,ph:4.15},
  {state:'confirm',mark:'红林172476',fabric:'阳粘纬弹',type:'预打样',hours:32,note:'手感偏硬，建议复带',width:142,ph:4.13,failed:true},
  {state:'done',mark:'华智19028',fabric:'T/R纬弹',type:'正常订单',hours:26,note:'老批号',width:152,ph:4.15,printed:true},
  {state:'done',mark:'梁吉2A0450弹',fabric:'全棉提花',type:'预打样',hours:28,note:'21 只 ABC',width:142,ph:4.15,printed:true},
  {state:'done',mark:'龙广3726',fabric:'阳粘纬弹',type:'正常订单',hours:48,note:'一只大货',width:142,ph:4.15},
  {state:'done',mark:'统军TL817',fabric:'T/R纬弹',type:'正常订单',hours:50,note:'按来样确认',width:154,ph:4.2,printed:true},
]

function sampleOrder(spec,index,now) {
  const opened = now.subtract(spec.hours,'hour')
  const at = minute => opened.add(minute,'minute').toISOString()
  const fabric = fabricSpecs[spec.fabric]
  const color = index%2
    ? {color:'藏青',colorCode:'耐光藏青',shade:'#303c61'}
    : {color:'白色',colorCode:'漂白',shade:'#fafaf4'}
  const order = withDemoSizing(withTrialDemoDefaults({
    id:demoOrderId(index),trialDemoVersion,
    sampleType:demoSampling[String(index+1).padStart(3,'0')]?.sampleType || '不打不抄',
    client:spec.mark.slice(0,2)+'纺织',mark:spec.mark,fabric:spec.fabric,orderType:spec.type,
    sales:'赵玉琴',owner:'林晓',created:at(-120),reportedAt:opened.subtract(2,'hour').format('YYYY-MM-DD HH:mm'),
    status:'已确认',composition:fabric.composition,
    width:157,widthUnit:'cm',weight:210,weightUnit:'g/m²',qty:600,qtyUnit:'kg',
    colorVats:1,colorRolls:20,colorQtyUnit:'匹',bathRaw:'1:8',...color,
    ...(spec.otherColors && {otherColors:structuredClone(spec.otherColors)}),
    process:fabric.dye.replace('染料','染色'),finish:'柔软定型',
    due:opened.add(3,'day').format('YYYY-MM-DD'),
    history:[{action:'录入客户报单',time:at(-120),by:'林晓'},
      {action:'确认订单',time:at(-115),by:'林晓'}],
  }))
  const {history,...original} = order
  order.original = structuredClone(original)
  return order
}

function simulateTrial(order,spec,index,orders) {
  const opened=dayjs(order.created).add(2,'hour')
  const at=minute=>opened.add(minute,'minute').toISOString()
  const sampling=demoSampling[order.id.slice(-3)]
  const forReview=sampling?.copyOrderId ? {...order,labDraft:[{color:order.color,colorCode:order.colorCode,...sampling}]} : order
  const dye=fabricSpecs[order.fabric].dye
  let current=act(forReview,'labPass',{dye,dyes:[dye,...(order.otherColors || []).map(()=>dye)],
    note:'已按来样核对色光及染料'},lab,at(-90),orders)
  current = applyTrialAction(current,'notice',{quantity:spec.qty || 2,unit:'米',cut:index!==1,
    note:spec.note || '带布时留半米样'},lab,at(-60))
  if (spec.state==='notice') return current
  current = act(current,'issue',{owner:execution.name,due:order.due,steps:routes[index%routes.length]},production,at(0))
  // Fixture card numbers follow the flow-card convention in the supplied examples.
  const cardId = 'T'+opened.format('YYMMDD')+String(22+index).padStart(3,'0')
  current.card.id = cardId
  current.history.at(-1).cardId = cardId
  current = act(current,'start',{},execution,at(5))
  const inProgress = spec.state==='running'
  for (const [i,step] of current.card.steps.entries()) {
    if (inProgress && i>spec.step) break
    const percent = inProgress && i===spec.step ? 45 : 100
    const actual = i===1 && !inProgress ? step.planned.replace('55','58').replace('150','148') : step.planned
    current = act(current,'reportStep',{stepId:step.id,percent,actual},execution,at(10+i*5))
  }
  if (inProgress) return current
  current = act(current,'finish',{result:spec.failed?'手感偏硬，提交验收复核':'已完成逐道带布，提交验收'},execution,at(40))
  if (spec.state==='inspect') return current
  const failed = spec.failed || spec.state==='retry'
  const checks = Object.fromEntries(inspectionItems.map(item=>[item,!(failed && item==='手感')]))
  current = applyTrialAction(current,'inspect',{width:spec.width || 151,ph:spec.ph || 4.13,
    meterSample:index%2?'无':'有',checks,result:failed?'不合格':'合格',
    note:spec.note || '布面、色光与来样一致'},execution,at(50))
  if (spec.state==='retry') {
    return applyTrialAction(current,'confirm',{result:'不通过',note:spec.note},production,at(60))
  }
  if (spec.state==='done') {
    current = applyTrialAction(current,'confirm',{result:'通过',note:'门幅、色光及手感符合来样要求'},production,at(60))
    if (spec.printed) current = applyTrialAction(current,'print',{recordId:current.card.inspections[0].id},production,at(65))
  }
  return current
}

export function trialCardDemoOrders(date = dayjs()) {
  const now = dayjs(date)
  const orders=specimens.map((spec,index)=>sampleOrder(spec,index,now))
  return orders.map((order,index)=>simulateTrial(order,specimens[index],index,orders))
}

export function trialLibraryDemoCards(orders) {
  return orders.flatMap(order=>{
    const sequence=Number(order.id?.slice(-3))
    if (!order.trialDemoVersion || !/^DY-DEMO-TRIAL-00[1-3]$/.test(order.id)) return []
    const created=dayjs(order.created || order.reportedAt || '')
    if (!created.isValid()) return []
    const {id:orderId,mark,fabric,color,colorCode,width,widthUnit,weight,weightUnit,finishedWidth,finishedWeight}=order
    return [2,1,0].flatMap(version=>{
      const issued=created.subtract(3-version,'month').hour(9).minute(0).second(0).millisecond(0)
      const process=(name,planned,actual=planned)=>({name,planned,actual,percent:100})
      return [0,1].map(use=>{
        const time=issued.add(use,'day').toISOString()
        const cardId='T'+issued.add(use,'day').format('YYMMDD')+String(900+sequence*2+use)
        const additionCount=Number(use+version<2)
        const reworked=use+version<2
        const speed=25+version*2
        const finishWidth=150+version
        const steps=[
          process('预定型',`温度：${195+version*3}℃，车速：${speed} m/min`),
          process('染色',`温度：${sequence===1?130:125}℃，浴比：1:8`),
          process('上油定型',`温度：${165+version*5}℃，落布门幅：${finishWidth} cm`,
            `温度：${165+version*5}℃，落布门幅：${finishWidth-Number(reworked)} cm`),
        ]
        steps[0].confirmedValues=[String(195+version*3),String(speed)]
        steps[2].confirmedValues=[String(165+version*5)]
        if(reworked) steps[2].changeValues=[String(165+version*5+2)]
        return {orderId,mark,fabric,color,colorCode,width,widthUnit,weight,weightUnit,finishedWidth,finishedWeight,
          cardId,createdAt:time,time,cardType:'带布卡',colorIndex:0,steps,details:steps,additionCount,
          standard:sequence===3 && version===2,
          sourceAction:reworked?'重新带布':undefined,status:'已完工',
          linkedVat:additionCount?'加料 1 次':'无加料',reason:reworked?'门幅偏差，已调整定型':''}
      })
    })
  })
}
