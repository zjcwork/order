const shaping=['温度(±2°C)','车速(±2m/min)','上超喂','下超喂']
const dimensions=['进布门幅(±1.5cm)','落布门幅(±1.5cm)','四面弹烫缩率','克重']
const recipeFields=['配方','工艺']
export const processStageLabels=['一阶段工艺','二阶段工艺','三阶段工艺']
const dyeRecipeFields=['配方',...processStageLabels]
export const isRecipeMethod=label=>label==='工艺' || processStageLabels.includes(label)
const schemas={
  白坯发货:[[],[]],订边缝纫:[[],[]],成品收货:[['收货匹数米数'],[]],
  平蒸:[['温度(±3°C)','车速(±2m/min)'],['落布门幅']],
  减量:[recipeFields,['减量后门幅','刻盘重量','克重']],
  中和:[['工艺说明'],[]],染色:[dyeRecipeFields,[]],
  生坯定型:[shaping,dimensions],预定型:[shaping,dimensions],
  上油定型:[['温度(±2°C)','车速(±2m/min)','硅油','柔软','浓度(±5g/L)'],['进布门幅(±1.5cm)','落布门幅(±1.5cm)','克重']],
  烘干定型:[shaping,['进布门幅(±1.5cm)','落布门幅(±1.5cm)','克重','四面弹烫缩率']],
  酶退浆:[['温度','车速'],['落布门幅']],白坯烧毛:[['车速','火口'],[]],
  冷堆:[['工艺说明'],[]],磨毛:[['车速','道数'],['落布门幅']],水洗:[['温度','时间'],[]],
}
export const processNames=Object.keys(schemas)
export const usesRecipeProcess=name=>schemas[name]?.[0]===recipeFields || schemas[name]?.[0]===dyeRecipeFields
export const parameterKey=label=>String(label || '').replace(/[（(].*?[）)]/g,'').trim()

const unitAliases=new Map([
  ['°C','℃','摄氏度'],['°F','℉'],['m/min','米/分钟','米/分'],['min','分钟'],['h','小时'],
  ['cm','厘米','公分'],['mm','毫米'],['m','米'],['g/L','克/升'],['L/h','升/小时'],
  ['%','％'],['g/m²','g/m2','克/平方米'],['g','克'],['MPa'],['kg','千克'],
].flatMap(([unit,...aliases])=>[unit,...aliases].map(name=>[name,unit])))
const defaultUnits={
  温度:'°C',车速:'m/min',保温:'min',时间:'min',液碱:'g/L',浓度:'g/L',双氧水浓度:'g/L',
  硅油:'g/L',柔软:'g/L',汽油量:'L/h',落布门幅:'cm',进布门幅:'cm',减量后门幅:'cm',
  四面弹烫缩率:'%',克重:'g/m²',
}
function measurementValue(value) {
  const match=String(value ?? '').trim().match(/^([<>≤≥]?\s*[+-]?(?:\d+(?:\.\d+)?|\.\d+))\s*([\p{L}°%％℃℉][\p{L}\p{N}°%％/²³·]*)$/u)
  return match ? {number:match[1],unit:unitAliases.get(match[2]) || match[2]} : null
}

// Only format the displayed cells. Copied recipes retain the recorded values and units.
export function processMeasurement(process,label,setting='',actual='') {
  const original={label,setting,actual}
  if (!label || label==='工艺说明' || (usesRecipeProcess(process) && (label==='配方' || isRecipeMethod(label)))) return original
  const key=parameterKey(label)
  const standard=schemas[process]?.flat().find(item=>parameterKey(item)===key)
  const annotation=text=>text?.match(/[（(]([^()（）]+)[）)]$/)?.[1]
  const qualifier=annotation(label)
  const standardQualifier=annotation(standard) || ''
  const tolerance=text=>text?.match(/^±\s*\d+(?:\.\d+)?/)?.[0] || ''
  const standardUnit=unitAliases.get(standardQualifier.replace(tolerance(standardQualifier),'').trim()) || defaultUnits[key]
  const recordedUnit=qualifier?.replace(tolerance(qualifier),'').trim()
  if (recordedUnit && !unitAliases.has(recordedUnit)) return original

  const planned=measurementValue(setting)
  const measured=measurementValue(actual)
  const recordedUnits=new Set([planned?.unit,measured?.unit].filter(Boolean))
  if (recordedUnits.size>1) return original
  const unit=unitAliases.get(recordedUnit) || planned?.unit || measured?.unit || standardUnit
  if (!unit || (recordedUnits.size && !recordedUnits.has(unit))) return original
  const allowance=tolerance(qualifier) || (unit===standardUnit ? tolerance(standardQualifier) : '')
  return {label:key+'('+allowance+unit+')',setting:planned?.number ?? setting,actual:measured?.number ?? actual}
}

export function newProcessStep(name='') {
  const [labels,outputs]=schemas[name] || [['工艺说明'],[]]
  return {name,parameters:Array.from({length:Math.max(labels.length,outputs.length,1)},(_,index)=>({
    label:labels[index] || '',setting:'',finishedItem:outputs[index] || '',finishedSetting:'',
  }))}
}
function parse(text,process) {
  const source=String(text || '').trim()
  if (usesRecipeProcess(process)) {
    if (source===process) return []
    // Keep punctuation inside a recipe or method until the next named field.
    const [prefix,...fields]=source.split(/(?:^|[，,；;\n])\s*(配方|一阶段工艺|二阶段工艺|三阶段工艺|工艺|完成品设定|完成品|减量后门幅|刻盘重量|克重)\s*[：:=]\s*/)
    if (fields.length) {
      const rows=parse(prefix)
      for (let i=0;i<fields.length;i+=2) rows.push({label:fields[i],setting:fields[i+1].trim()})
      return rows
    }
  }
  return source.split(/[，,；;\n]+/).map(part=>{
    const match=part.trim().match(/^(.+?)(?:[：:=]\s*|\s+)(.+)$/)
    return match?{label:match[1].trim(),setting:match[2].trim()}:{label:'工艺说明',setting:part.trim()}
  }).filter(item=>item.setting)
}
function legacyParameters(step) {
  const parsed=parse(step.planned,step.processName || step.name)
  const outputs=[]
  const parameters=[]
  const outputNames=(schemas[step.processName || step.name]?.[1] || []).map(parameterKey)
  for(const item of parsed) {
    if(outputNames.includes(parameterKey(item.label))) outputs.push({finishedItem:item.label,finishedSetting:item.setting})
    else if(item.label==='完成品') outputs.push({finishedItem:item.setting,finishedSetting:''})
    else if(item.label==='完成品设定' && outputs.length) outputs.at(-1).finishedSetting=item.setting
    else parameters.push({...item,finishedItem:'',finishedSetting:''})
  }
  return Array.from({length:Math.max(parameters.length,outputs.length,1)},(_,index)=>({
    label:'',setting:'',finishedItem:'',finishedSetting:'',...parameters[index],...outputs[index],
  }))
}

function recipeParameters(parameters,process) {
  const fields=process==='染色'?dyeRecipeFields:recipeFields
  const values=new Map(fields.map(label=>[label,[]]))
  const firstMethod=fields[1]
  const outputs=[]
  for (const {label,setting,finishedItem,finishedSetting} of parameters) {
    if (finishedItem) outputs.push({finishedItem,finishedSetting})
    if (!setting) continue
    if (values.has(label)) values.get(label).push(setting)
    else if (!label || label==='工艺' || label==='工艺说明') values.get(firstMethod).push(setting)
    else values.get(firstMethod).push(label+'：'+setting)
  }
  const rows=fields.map(label=>({label,setting:values.get(label).join('，'),finishedItem:'',finishedSetting:''}))
  outputs.forEach((output,index)=>{
    rows[index]={label:'',setting:'',...rows[index],...output}
  })
  return rows
}

export function editableProcessSteps(recipe,mode='planned') {
  return (recipe.details || recipe.steps || []).map(step=>{
    const name=step.processName || step.name
    const result=newProcessStep(name)
    result.parameters=step.parameters?.length
      ? step.parameters.map(item=>({...item}))
      : legacyParameters(step)
    if (!result.parameters.length) result.parameters=newProcessStep(name).parameters
    if (mode==='actual') {
      const actual=parse(step.actual,name).flatMap((item,index,items)=>{
        if (item.label==='完成品' && items[index+1]?.label==='完成品设定') return []
        if (item.label==='完成品设定' && items[index-1]?.label==='完成品') {
          return [{label:items[index-1].setting,setting:item.setting}]
        }
        return [item]
      })
      const take=label=>{
        const key=parameterKey(label)
        const index=key?actual.findIndex(value=>parameterKey(value.label)===key):-1
        return index<0?'':actual.splice(index,1)[0].setting
      }
      result.parameters=result.parameters.map(item=>({...item,
        setting:take(item.label),finishedSetting:take(item.finishedItem),
      }))
      for (const item of actual) {
        result.parameters.push({...item,finishedItem:'',finishedSetting:''})
      }
    }
    if (usesRecipeProcess(name)) result.parameters=recipeParameters(result.parameters,name)
    return result
  })
}
