import {currentInspection} from './trial-cycle.js'
import {trialCardDetailRows} from './trial-card-details.js'
import {isRecipeMethod,parameterKey,usesRecipeProcess} from './process-parameters.js'
import {owningOrder,trialCardViews} from './trial-card-context.js'

export const recipeProcessCodes=['0210','02100','02100-1','02100B','02100Y','0210B','0210BH','0210Y','0211','0211-2']

export function prepareIssueStep(step,recipeNo='') {
  if (!usesRecipeProcess(step.name)) return step
  const issued=String(recipeNo || '').trim()
  return {...step,parameters:step.parameters.map(item=>{
    if (item.label==='配方') return {...item,setting:/^c[^\s]+$/i.test(issued)?issued:''}
    if (isRecipeMethod(item.label) && !recipeProcessCodes.includes(item.setting)) return {...item,setting:''}
    return item
  })}
}

function planSteps(source, actual = false) {
  if (source?.steps?.length) {
    const steps=source.steps.map(step => ({
      name:(step.processName || step.name)?.trim() || '',
      planned:(actual ? step.actual?.trim() || step.planned : step.planned)?.trim() || '',
    }))
    return steps.every(step=>step.name && step.planned) ? steps : []
  }
  const planned=(actual ? source?.actualProcess || source?.process || source?.plannedProcess : source?.plannedProcess)?.trim()
  return planned ? [{name:'整卡工艺',planned}] : []
}

export function trialProcessSources(orders) {
  const sources={cards:[],history:[],trials:[],standard:[]}
  for (const order of orders.flatMap(trialCardViews)) {
    const card=order.card
    const openingTimes=new Map((order.history || []).filter(event=>event.action==='开立带布卡')
      .map(event=>[event.cardId,event.time]))
    const common={orderId:order.id,mark:order.mark || order.client,fabric:order.fabric,
      colorCode:order.colorCode,color:order.color,width:order.width,widthUnit:order.widthUnit,
      weight:order.weight,weightUnit:order.weightUnit,finishedWidth:order.finishedWidth,
      finishedWeight:order.finishedWeight}
    function add(group,source,key,actual=false,metadata={}) {
      const colorGroups=new Map()
      for (const step of source?.steps || []) {
        const index=step.colorIndex ?? 'shared'
        if (!colorGroups.has(index)) colorGroups.set(index,{...source,steps:[],colorCode:step.colorCode,color:step.color})
        colorGroups.get(index).steps.push(step)
      }
      if (!colorGroups.size) colorGroups.set('shared',source)
      for (const [index,route] of colorGroups) {
        const steps=planSteps(route,actual)
        if (!steps.length) continue
        const cardId=source.cardId || source.id || card?.id
        const currentCard=cardId===card?.id?card:undefined
        sources[group].push({...common,...metadata,key:JSON.stringify([order.id,cardId,group,key,index]),
          cardId,createdAt:source.cardTime || currentCard?.time || openingTimes.get(cardId),
          cardType:source.cardType || currentCard?.cardType || currentCard?.type || '带布卡',
          colorIndex:index==='shared'?null:index,sourceAction:source.action,
          colorCode:route.colorCode ?? common.colorCode,color:route.color ?? common.color,
          time:source.time || source.cardTime || card?.time,status:source.result || (source.finishedAt?'已完工':'进行中'),steps,
          details:route.steps?.length ? structuredClone(route.steps) : steps.map(step=>({...step,
            planned:route.plannedProcess || '',actual:route.actualProcess || route.process || ''})),
          linkedVat:order.linkedVat || '',reason:source.reason || source.note || ''})
      }
    }
    if (card) {
      const review=order.review?.cardId===card.id ? order.review : null
      const inspection=currentInspection(order)
      let libraryCard=card
      if(inspection && card.steps?.length){
        const steps=structuredClone(card.steps)
        const confirmed=inspection.confirmedSteps && trialCardDetailRows({steps:inspection.confirmedSteps})
        for(const row of trialCardDetailRows(card)){
          if(row.field!=='setting') continue
          const step=steps[row.index-1]
          step.confirmedValues ??= {}
          step.confirmedValues[row.pi]=inspection.confirmationValues?.[row.key] ??
            confirmed?.find(item=>item.index===row.index && item.label===row.label)?.setting ??
            (inspection.confirmation==='通过'?row.actual:undefined)
        }
        libraryCard={...card,steps}
      }
      add('cards',libraryCard,'current',false,{confirmation:review && {by:review.by,time:review.time}})
      if (card.finishedAt) add('history',card,'current',true)
      for (const record of card.inspections || []) {
        if (record.confirmation!=='通过') continue
        const source=record.snapshot || card
        const accepted=record.confirmedSteps ? {...source,steps:record.confirmedSteps,time:record.confirmedAt} : source
        add('trials',accepted,record.id,!record.confirmedSteps,{
          confirmation:record.snapshot && !record.supersededAt ? {by:record.confirmedBy,time:record.confirmedAt} : null,
        })
      }
    }
    for (const [index,event] of (order.history || []).entries()) {
      if (owningOrder(order).additionalTrials?.length &&
          (event.cardId ? event.cardId!==card?.id : card!==owningOrder(order).card)) continue
      if (event.action==='重新带布' || event.action==='工艺审核退回原卡复做') add('history',event,index,true,{
        change:{key:order.id+'-'+index,action:event.action,by:event.by,time:event.time,note:event.note},
        confirmation:event.review?.cardId && event.review.cardId===event.cardId
          ? {by:event.review.by,time:event.review.time} : null,
      })
    }
  }
  for (const rows of Object.values(sources)) rows.sort((a,b)=>String(b.time || '').localeCompare(String(a.time || '')))
  return sources
}

export function issueProcessSteps(rows) {
  return rows.map(row=>row.parameters ? {
    name:row.name?.trim() || '',
    parameters:row.parameters.map(item=>Object.fromEntries(['label','setting','finishedItem','finishedSetting']
      .map(key=>[key,String(item[key] || '').trim()]))),
    planned:row.parameters.flatMap(item=>[
      item.setting?.trim() && parameterKey(item.label)+'：'+item.setting.trim(),
      item.finishedSetting?.trim() && parameterKey(item.finishedItem)+'：'+item.finishedSetting.trim(),
    ]).filter(Boolean).join('，') || row.name?.trim() || '',
  } : ({
    name:row.name?.trim() || '',
    planned:[row.technique?.trim() && '工艺：'+row.technique.trim(),row.planned?.trim(),
      row.finishedItem?.trim() && '完成品：'+row.finishedItem.trim(),
      row.finishedSetting?.trim() && '完成品设定：'+row.finishedSetting.trim()].filter(Boolean).join('，'),
  }))
}
