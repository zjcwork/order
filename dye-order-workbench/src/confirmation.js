import dayjs from 'dayjs'
import {planVatLines} from './vat-planning.js'
export {displayPlanBath} from './vat-planning.js'

const input = (key,label,options={}) => ({key,label,type:'text',...options})
const numeric = (key,label,unit,options={}) => input(key,label,{type:'number',unit,min:0.01,...options})
const select = (key,label,choices) => input(key,label,{type:'choice',choices})
const dateFormat = 'YYYY-MM-DD'
export const timeFormat = dateFormat+' HH:mm'
export function reportTime(order) {
  return order.reportedAt || (!order.checkVersion && order.created ? dayjs(order.created).format(timeFormat) : '')
}

// Older reports stored percentages in the same text field as fibre names.
export function fiberNames(value) {
  if(typeof value!=='string') return ''
  if(!/[%％]/.test(value)) return value
  const percentage=/(?:约|至少|至多|不低于|不高于|不少于|不超过|[<>≤≥≈])?\s*\d+(?:\.\d+)?(?:\s*%?\s*[-~–—至]\s*\d+(?:\.\d+)?)?\s*%(?:左右|以上|以下)?/g
  return value.normalize('NFKC').replace(percentage,'\n').replace(/\(\s*\)/g,'\n')
    .split(/[\n/、,;+|]+/).map(name=>name.trim()).filter(Boolean).join('、')
}

function warpCompositionKey(value) {
  const names=fiberNames(value).split('、').map(name=>name.trim()).filter(name=>name && name!=='未填写' && name!=='—')
  return [...new Set(names)].sort().join('、')
}

export function sameWarpComposition(a,b) {
  return warpCompositionKey(a)===warpCompositionKey(b)
}

export function originalWarpNotice(order,current) {
  let original=order.original?.warp
  if (!order.original) {
    const change=order.history?.flatMap(event=>event.changes || []).find(item=>item.label==='经向成分')
    original=change ? change.before : order.warp
  }
  const reported=warpCompositionKey(original)
  const selected=warpCompositionKey(current)
  return reported && selected && reported!==selected ? original.trim() : null
}

// Values already supplied by a report or a warehouse lot are authoritative during confirmation.
export function reportedFabricSpecs(source) {
  const specs={}
  const original=source?.original
  const name=source?.fabric?.trim() || original?.fabric?.trim()
  if(name) specs.fabric=name
  for(const [key,defaultUnit] of [['width','cm'],['weight','g/m²']]) {
    const record=[source,original].find(row=>Number.isFinite(Number(row?.[key])) && Number(row[key])>0)
    if(!record) continue
    specs[key]=Number(record[key])
    specs[key+'Unit']=record[key+'Unit'] || defaultUnit
  }
  return specs
}

const quantityUnits=['匹','米','kg','件','码']
export const sampleTypeChoices=['打样','抄样','不打不抄']
export function normalizeSampleType(value,fallback='不打不抄') {
  const type=String(value ?? '').trim()
  if (type==='大货') return '不打不抄'
  if (type==='复样') return '打样'
  return sampleTypeChoices.includes(type) ? type : fallback
}
export const colorFields = [
  input('colorCode','色号'), input('color','颜色'), input('depth','深浅',{suggest:['浅色','中色','深色']}),
  input('colorNote','颜色备注',{optional:true}),select('sampleType','打样类型',sampleTypeChoices),
  numeric('colorVats','颜色缸数','缸',{min:1,integer:true}),numeric('colorRolls','颜色总量'),select('colorQtyUnit','颜色数量单位',['匹','米']),
  numeric('vats','预排缸数','缸',{min:1,integer:true}),numeric('rolls','预排总量'),select('planQtyUnit','预排数量单位',quantityUnits),
  input('vatType','排缸类型',{suggest:['小缸','中缸','大缸']}),input('scheduledVatNo','排产缸号',{optional:true}),numeric('vatWeight','预估缸重','kg'),
  input('bathRaw','推荐浴比'),input('bathResult','浴比核实结果',{hint:'填写核实后的比例或原值含义'}),
  input('referenceOrder','参考订单',{optional:true,hint:'选择或输入订单号'}),
  input('matchRef','对色依据',{hint:'填写色样、色卡号或选择参考订单'}),
]

const reportGroups = [
  {key:'basic',title:'白坯信息',overview:true,fields:[
    input('fabric','品名'),numeric('width','白坯门幅'),select('widthUnit','门幅单位',['cm','英寸']),
    numeric('weight','白坯克重'),select('weightUnit','克重单位',['g/m²','g']),input('sizing','浆料',{hint:'填写浆料或未上浆'}),
    input('warp','经向成分',{hint:'如 棉、氨纶',formatValue:fiberNames}),input('weft','纬向成分',{hint:'如 涤纶',formatValue:fiberNames}),input('edge','丙纶边',{hint:'填写有、无或具体要求'}),
    input('blend','总比例',{optional:true,hint:'填写报单上的总比例（选填）'}),input('composition','报单成分描述',{optional:true}),
  ]},
  {key:'finished',title:'成品要求',overview:true,fields:[
    input('finishedWidth','成品门幅',{suggest:['无要求'],hint:'填写指标及单位，或选无要求'}),
    input('finishedWeight','成品克重',{suggest:['无要求'],hint:'填写指标及单位，或选无要求'}),
    input('shrinkage','缩率（%）',{suggest:['无要求'],hint:'填写百分比或选无要求'}),
    input('shrinkageText','文字缩率',{optional:true,hint:'填写收缩要求或约定说明'}),
    input('finishedSize','尺码（cm）',{optional:true,hint:'输入尺码或范围'}),
  ]},
  {key:'processing',title:'加工要求',overview:true,fields:[
    input('pretreatment','前道要求',{optional:true}),
    input('finish','后整理要求',{optional:true}),
    input('packagingRequirement','包装要求',{optional:true}),
    input('handle','手感要求',{suggest:['客户提供的品质样','无要求'],hint:'填写客户品质样或约定的手感标准'}),
  ]},
  {key:'quality',title:'质量指标',overview:true,fields:[
    input('ph','布面 pH 值',{hint:'填写指标范围或无要求',suggest:['无要求']}),
    input('warpShrinkage','经向缩水率（%）',{optional:true,hint:'填写数值或允许范围'}),
    input('weftShrinkage','纬向缩水率（%）',{optional:true,hint:'填写数值或允许范围'}),
    input('dryRub','干摩擦牢度',{hint:'填写等级或无要求',suggest:['无要求']}),
    input('wetRub','湿摩擦牢度',{hint:'填写等级或无要求',suggest:['无要求']}),
  ]},
  {key:'color',title:'颜色信息',fields:colorFields},
  {key:'delivery',title:'交期要求',fields:[
    input('reportedAt','报单时间',{type:'datetime'}),input('clientDue','期望交期',{type:'expectation'}),input('factoryDue','厂内交期',{type:'datetime'}),
  ]},
]
export const checks=reportGroups.filter(group=>group.key!=='quality')
const stockReportFields=[
  numeric('stockPacks','剩余库存（件）','件',{min:0}),numeric('stockRolls','剩余库存（匹）','匹',{min:0}),
  numeric('stockMeters','剩余库存（米）','米',{min:0}),numeric('metersPerRoll','实际每匹米数','米/匹'),
]
export const reportFields=reportGroups.flatMap(group=>group.key==='delivery'?[...stockReportFields,...group.fields]:group.fields)

export const trialRequirementField=select('needsTrial','是否需要带布',['是','否'])
export const referenceMarkFields=[
  input('referenceMark','参考订字',{optional:true}),
  input('referenceMarkOrderId','参考订单号',{optional:true}),
  input('referenceMarkColorCode','参考色号',{optional:true}),
]
export const trialMetersField=numeric('trialMeters','带布米数','米')
export const reportColorKeys=['fullProcess','reportedRolls','reportedMeters','requestedDye',trialRequirementField.key,trialMetersField.key]
export function validTrialMeters(value) {
  return Number.isFinite(value) && value>0
}
export function requireTrialMeters(lines) {
  const index=lines.findIndex(line=>line.needsTrial==='是' && !validTrialMeters(line.trialMeters))
  if(index>=0) throw new Error('请为'+(lines[index].colorCode?'色号 '+lines[index].colorCode:'第 '+(index+1)+' 色')+' 填写大于零的带布米数')
}
const colorKeys=[...colorFields.map(f=>f.key),...reportColorKeys,'shade']
export function orderColors(order) {
  const first=Object.fromEntries(colorKeys.filter(k=>order[k]!=null).map(k=>[k,order[k]]))
  return [first,...(order.otherColors||[])].map(line=>{
    const colorQtyUnit=line.colorQtyUnit || (line.colorRolls!=null && order.qtyUnit) ||
      (line.reportedMeters!=null?'米':line.reportedRolls!=null?'匹':order.qtyUnit || '匹')
    const planQtyUnit=(line.rolls!=null && line.planQtyUnit) || colorQtyUnit
    return {...line,sampleType:normalizeSampleType(line.sampleType),colorQtyUnit,planQtyUnit}
  })
}
export function colorQuantityText(line,planned=false) {
  const vats=planned?line.vats:line.colorVats
  const unit=planned?line.planQtyUnit:line.colorQtyUnit
  const total=planned?line.rolls:line.colorRolls ?? (unit==='米'?line.reportedMeters:unit==='匹'?line.reportedRolls:null)
  const parts=[]
  if(vats!=null) parts.push(vats+'缸')
  if(total!=null) parts.push(total+unit)
  return parts.join(' | ') || '—'
}
export function plannedOrderColors(order) {
  return planVatLines(order,orderColors(order))
}
export function colorOrderFields(lines) {
  const [first,...otherColors]=lines.map(line=>({...line,sampleType:normalizeSampleType(line.sampleType)}))
  return {...Object.fromEntries(colorKeys.map(key=>[key,first[key]??null])),otherColors}
}
export function reportedColorQuantity(line) {
  const rolls=line.reportedRolls ?? (line.colorQtyUnit==='匹' ? line.colorRolls : null)
  const meters=line.reportedMeters ?? (line.colorQtyUnit==='米' ? line.colorRolls : null)
  const parts=[]
  if(line.colorVats!=null) parts.push(line.colorVats+' 缸')
  if(rolls!=null) parts.push(rolls+' 匹')
  if(meters!=null) parts.push(meters+' 米')
  if(rolls==null && meters==null && (parts.length || line.colorRolls!=null)) parts.push('匹数或米数待补充')
  return parts.join(' · ') || '—'
}
export function plannedQuantities(order) {
  const totals={'米':0,'匹':0}
  for(const row of plannedOrderColors(order)) {
    if(!Number.isFinite(row.rolls) || row.rolls<=0 || !Object.hasOwn(totals,row.planQtyUnit)) return null
    totals[row.planQtyUnit]+=row.rolls
  }
  return totals
}
export function requiredMeters(order) {
  const totals=plannedQuantities(order)
  if(order.stockExcluded || !totals) return null
  if(!totals['匹']) return Number(totals['米'].toFixed(4))
  if(!Number.isFinite(order.metersPerRoll) || order.metersPerRoll<=0) return null
  return Number((totals['米']+totals['匹']*order.metersPerRoll).toFixed(4))
}

function validField(field, order) {
  const value=field.formatValue?field.formatValue(order[field.key]):order[field.key]
  if(field.key==='shrinkage' && order.shrinkageText?.trim()) return true
  if(field.optional || (field.key==='matchRef' && order.referenceOrder?.trim())) return true
  if(field.key==='bathResult' && /^\s*1\s*[:：]\s*\d+(?:\.\d+)?\s*$/.test(order.bathRaw||'')) return true
  if(field.type==='number') return Number.isFinite(value) && value>=field.min && (!field.integer || Number.isInteger(value))
  if(typeof value!=='string' || !value.trim()) return false
  if(field.type==='choice') return field.choices.includes(value)
  if(field.type==='expectation' && value==='无要求') return true
  if(field.type==='datetime' || field.type==='expectation') {
    const format=field.type==='datetime'?timeFormat:dateFormat
    return dayjs(value).isValid() && dayjs(value).format(format)===value
  }
  if(field.key==='bathResult' && /^\s*\d+\s*$/.test(order.bathRaw||'')) {
    return value.trim()!==order.bathRaw.trim()
  }
  return true
}

export function colorIssues(line) {
  return colorFields.filter(f=>!validField(f,line)).map(f=>f.key)
}

export function issuesFor(group, order) {
  if(group.key==='color') return plannedOrderColors(order).flatMap((line,i)=>colorIssues(line).map(k=>i?'otherColors.'+(i-1)+'.'+k:k))
  return group.fields.filter(field=>!validField(field,order)).map(field=>field.key)
}

export function photoReport() {
  return {
    checkVersion:1, photoSource:true, fabric:'短纤与棉', width:6,widthUnit:'cm',weight:3,weightUnit:'g',
    colorCode:'1', sampleType:'打样',colorVats:1,colorRolls:7.5,vats:1,rolls:7.5,qty:7.5,qtyUnit:'匹',
    vatType:'中缸',vatWeight:2.8,bathRaw:'353',finishedWidth:'无要求',finishedWeight:'无要求',
    handle:'客户提供的品质样',ph:'4–6',dryRub:'4 级',wetRub:'4 级',
    stockPacks:4.8,stockRolls:1,stockMeters:3652.8,clientDue:'无要求',factoryDue:'2026-12-02 12:02',due:'2026-12-02',
  }
}
