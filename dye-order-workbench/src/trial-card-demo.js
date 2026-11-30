import dayjs from 'dayjs'
import {act} from './workflow.js'
import {applyTrialAction,inspectionItems} from './trial-cards.js'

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
const routes = [
  [
    {name:'酶退浆',planned:'温度 60℃，保温 30 分钟'},
    {name:'生坯定型',planned:'车速 55 m/min，落布门幅 157 cm'},
    {name:'白坯烧毛',planned:'汽油量 14 L/h，车速 30 m/min'},
    {name:'平蒸',planned:'温度 100℃，时间 12 分钟'},
    {name:'减量',planned:'双氧水浓度 10 g/L'},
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
  {state:'notice',mark:'王盛亮定',fabric:'全涤提花纬弹',type:'正常订单',hours:1,qty:2,note:'2 只 ABC'},
  {state:'notice',mark:'平开2K8573-364',fabric:'T/R纬弹',type:'正常订单',hours:2,qty:3,note:'留样核对色光'},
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
  const order = {
    id:'DY-DEMO-TRIAL-'+String(index+1).padStart(3,'0'),trialDemoVersion,
    client:spec.mark.slice(0,2)+'纺织',mark:spec.mark,fabric:spec.fabric,orderType:spec.type,
    sales:'赵玉琴',owner:'林晓',created:at(-120),reportedAt:opened.subtract(2,'hour').format('YYYY-MM-DD HH:mm'),
    status:'已确认',composition:fabric.composition,
    width:157,widthUnit:'cm',weight:210,weightUnit:'g/m²',qty:600,qtyUnit:'kg',
    colorVats:1,colorRolls:20,colorQtyUnit:'匹',bathRaw:'1:8',...color,
    process:fabric.dye.replace('染料','染色'),finish:'柔软定型',
    due:opened.add(3,'day').format('YYYY-MM-DD'),
    history:[{action:'录入客户报单',time:at(-120),by:'林晓'},
      {action:'确认订单',time:at(-115),by:'林晓'}],
  }
  const {history,...original} = order
  order.original = structuredClone(original)
  let current = act(order,'labPass',{dye:fabric.dye,
    note:'已按来样核对色光及染料'},lab,at(-90))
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
  return specimens.map((spec,index)=>sampleOrder(spec,index,now))
}
