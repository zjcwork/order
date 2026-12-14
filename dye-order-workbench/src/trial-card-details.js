import {editableProcessSteps,processMeasurement} from './process-parameters.js'

export function trialCardHistory(order) {
  return order.card?.id ? (order.history || []).filter(event=>event.cardId===order.card.id) : []
}

const cardSteps=card=>card?.steps?.length ? card.steps : card?.plannedProcess || card?.actualProcess
    ? [{name:'整卡工艺',planned:card.plannedProcess,actual:card.actualProcess}] : []

export function trialCardDetailRows(card) {
  return cardSteps(card).flatMap((source,index)=>{
    const recipe={steps:[source]}
    const planned=editableProcessSteps(recipe)[0]
    const actual=editableProcessSteps(recipe,'actual')[0]
    const parameters=[...planned.parameters,...actual.parameters.slice(planned.parameters.length).map(item=>({...item,setting:'',finishedSetting:''}))]
    const rows=parameters.flatMap((parameter,pi)=>{
      const measured=actual.parameters[pi]
      return [
        parameter.label && {...processMeasurement(planned.name,parameter.label,parameter.setting,measured?.setting),pi,field:'setting'},
        parameter.finishedItem && {...processMeasurement(planned.name,parameter.finishedItem,parameter.finishedSetting,measured?.finishedSetting),pi,field:'finishedSetting'},
      ].filter(Boolean)
    })
    if(!rows.length)rows.push({label:'工艺说明',setting:source.planned || '',actual:source.actual || ''})
    return rows.map((row,ri)=>({...row,
      changeValue:planned.parameters[row.pi]?.[row.field==='finishedSetting'?'finishedChangeValue':'changeValue'],
      key:index+'-'+ri,index:index+1,name:source.name,
      span:ri===0?rows.length:0,note:source.note,operator:source.by,owner:source.owner || card.owner,
      startedAt:source.startedAt,finishedAt:source.finishedAt,
    }))
  })
}

export function confirmationProcessSteps(card, values = {}) {
  const details=cardSteps(card)
  const steps=editableProcessSteps({details},'actual')
  for (const row of trialCardDetailRows(card)) {
    if (!Object.hasOwn(values,row.key)) continue
    const step=steps[row.index-1]
    if (row.field) step.parameters[row.pi][row.field]=values[row.key]
    else step.parameters=[{label:row.label,setting:values[row.key]}]
  }
  return steps
}
