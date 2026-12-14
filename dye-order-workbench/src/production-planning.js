export const productionStages = [
  {id:'prep', name:'前道'},
  {id:'dye', name:'染色'},
  {id:'setting', name:'定型'},
  {id:'finish', name:'后整理'},
]
export const shiftHours = 24
export const changeoverHours = 1
export const maxFirstVatWaitHours = 8

const byStart = (a,b)=>a.start-b.start || a.end-b.end
const validTimeRange = (start,end)=>Number.isFinite(start) && Number.isFinite(end) && start>=0 && end>start
const onResource = (operations, id)=>operations.filter(op=>op.resourceId===id).sort(byStart)
const issuedOperations = cards=>cards.flatMap(card=>card.operations)
const needsWash = (previous,family)=>Boolean(previous && previous!==family)
const hasStandardHours = step=>Number.isFinite(step.standardHours) && step.standardHours>0

export function planningCardNumber(batch) {
  return batch.cardNumber || (batch.flowCardNumber || 'PD'+batch.id).replace(/^Y/i,'PD')
}

export function routeSteps(batch) {
  const stages=['prep','dye','finish']
  const route=batch.route ?? stages.map((stage,index)=>({stage,standardHours:batch.durations[index]}))
  return route.map((step,index)=>({...step,id:batch.id+':'+(batch.route ? index : step.stage)})).filter(step=>!step.completed)
}

export function fitsProductionStep(resource,batch,step) {
  return resource?.stage===step.stage && (!step.equipment || resource.equipment===step.equipment) &&
    (step.stage!=='dye' || (batch.kg>=resource.minKg && batch.kg<=resource.maxKg))
}

function suggestOperation(batch, step, resource, ready, operations) {
  const previous=onResource(operations,resource.id).at(-1)
  const duration=step.standardHours
  const family=resource.stage==='dye' ? batch.family : undefined
  const previousFamily=previous?.family || resource.initialFamily
  const wash=family && needsWash(previousFamily,family) ? changeoverHours : 0
  if (!hasStandardHours(step)) return null
  const start=Math.max(ready-wash,previous?.end ?? 0,resource.availableFrom ?? 0)+wash
  return {id:step.id,batchId:batch.id,cardNumber:planningCardNumber(batch),stage:step.stage,equipment:step.equipment,resourceId:resource.id,
    code:step.code,name:step.name,standardHours:duration,family,start,end:start+duration}
}

function scheduleSteps(batch,steps,resources,ready,occupied) {
  const scheduled=[]
  for (const step of steps) {
    const candidates=resources.filter(resource=>fitsProductionStep(resource,batch,step))
    const operations=[...occupied,...scheduled]
    const task=candidates.map(resource=>suggestOperation(batch,step,resource,ready,operations))
      .filter(Boolean).sort(byStart)[0]
    if (!task) return null
    scheduled.push(task)
    ready=task.end
  }
  return scheduled
}

export function suggestPlan(batches,resources,cards=[]) {
  const plan=[]
  const occupied=issuedOperations(cards)
  for (const batch of [...batches].sort((a,b)=>a.due-b.due)) {
    const steps=routeSteps(batch)
    const dyeIndex=steps.findIndex(step=>step.stage==='dye')
    if (dyeIndex===-1) continue
    const dyeStep=steps[dyeIndex]
    const operations=[...occupied,...plan]
    const prep=scheduleSteps(batch,steps.slice(0,dyeIndex),resources,0,operations)
    if (!prep) continue
    const options=[]
    for (const vat of resources.filter(resource=>fitsProductionStep(resource,batch,dyeStep) &&
      (!batch.allocatedVatId || resource.id===batch.allocatedVatId))) {
      const dye=suggestOperation(batch,dyeStep,vat,Math.max(prep.at(-1)?.end ?? 0,batch.dyeReadyAt ?? 0),operations)
      if (!dye) continue
      const finish=scheduleSteps(batch,steps.slice(dyeIndex+1),resources,dye.end,[...operations,...prep,dye])
      if (!finish) continue
      const previous=onResource(operations,vat.id).at(-1)
      options.push({dye,finish,end:finish.at(-1)?.end ?? dye.end,sameFamily:(previous?.family || vat.initialFamily)===batch.family,
        timelyFirstVat:!!previous || dye.start<=maxFirstVatWaitHours})
    }
    options.sort((a,b)=>a.end-b.end || byStart(a.dye,b.dye))
    const timelyOptions=options.filter(option=>option.timelyFirstVat)
    const candidates=timelyOptions.length?timelyOptions:options
    const earliest=candidates[0]
    if (!earliest) continue
    // Reuse a color when it costs at most two hours and still meets the delivery date.
    const chosen=candidates.find(option=>option.sameFamily && option.end<=Math.min(batch.due,earliest.end+2)) || earliest
    plan.push(...prep,chosen.dye,...chosen.finish)
  }
  return plan
}

export function checkPlan(batches,resources,plan,cards=[]) {
  const errors=[], warnings=[], washes=[]
  const expected=new Map()
  const devices=new Map(resources.map(resource=>[resource.id,resource]))
  const locked=issuedOperations(cards)
  const draft=new Set(plan)
  const issued=new Set(cards.map(card=>card.batchId))
  const report=(kind,batchId,operationId,text)=>errors.push({kind,batchId,operationId,text})
  const label=batch=>batch.mark+' · '+batch.colorCode
  if (!batches.length) report('missing',null,null,'请选择待排订单')

  for (const batch of batches) {
    if (issued.has(batch.id)) report('issued',batch.id,null,label(batch)+' 已生成工卡')
    const steps=routeSteps(batch)
    if (steps.filter(step=>step.stage==='dye').length!==1) {
      report('missing',batch.id,null,label(batch)+' 的工艺路线需要且只能安排一次染色')
    }
    let prior
    for (const step of steps) {
      expected.set(step.id,batch.id)
      const name=step.name || step.equipment || productionStages.find(stage=>stage.id===step.stage)?.name || step.stage
      if (!hasStandardHours(step)) {
        report('duration',batch.id,null,label(batch)+' 的'+name+'需补齐标准用时')
        continue
      }
      const tasks=plan.filter(op=>op.batchId===batch.id && op.id===step.id)
      const op=tasks[0]
      if (tasks.length!==1) {
        report('missing',batch.id,op?.id,label(batch)+' 的'+name+'需要且只能安排一次')
        continue
      }
      const resource=devices.get(op.resourceId)
      if (op.stage!==step.stage || !fitsProductionStep(resource,batch,step)) {
        report('capacity',batch.id,op.id,label(batch)+' 的'+name+'设备与工序或缸重不匹配')
      }
      if (!validTimeRange(op.start,op.end) || op.end-op.start!==step.standardHours) {
        report('duration',batch.id,op.id,label(batch)+' 的'+name+'时间无效或与标准用时不符')
      }
      if (prior && op.start<prior.end) report('sequence',batch.id,op.id,label(batch)+' 的'+name+'早于上道工序完工')
      if (step.stage==='dye' && op.start<(batch.dyeReadyAt ?? 0)) {
        report('readiness',batch.id,op.id,label(batch)+' 早于可进缸时间')
      }
      if (step===steps.at(-1) && op.end>batch.due) report('late',batch.id,op.id,label(batch)+' 预计晚于客户交期')
      prior=op
    }
  }
  for (const op of plan) {
    if (expected.get(op.id)!==op.batchId) {
      report('unselected',op.batchId,op.id,'计划包含未选订单或未知工序，请重新生成建议')
    }
  }
  for (const resource of resources) {
    const tasks=onResource([...locked,...plan],resource.id)
    const firstDye=resource.stage==='dye' && tasks.find(op=>op.stage==='dye')
    if (firstDye && draft.has(firstDye) && firstDye.start>maxFirstVatWaitHours) {
      report('first-vat-wait',firstDye.batchId,firstDye.id,
        resource.name+' 首缸距排产起点 '+Number(firstDye.start.toFixed(2))+' 小时，须在 '+maxFirstVatWaitHours+' 小时内进缸，请调整前道或染缸安排')
    }
    let availability=resource.availableFrom ?? 0
    let previous, previousFamily=resource.initialFamily
    for (const op of tasks) {
      const affected=draft.has(op) ? op : draft.has(previous) ? previous : null
      if (affected && op.start<availability) report('overlap',affected.batchId,affected.id,resource.name+' 有时段重叠')
      if (resource.stage==='dye' && op.start>=availability && needsWash(previousFamily,op.family)) {
        const start=op.start-changeoverHours
        if (start>=availability && validTimeRange(start,op.end)) {
          const text=resource.name+' 有换色，已预留 '+changeoverHours+' 小时清洗'
          washes.push({operationId:op.id,resourceId:resource.id,start,end:op.start,text})
          if (affected) warnings.push({batchId:affected.batchId,operationId:affected.id,text})
        } else if (affected) {
          report('changeover',affected.batchId,affected.id,resource.name+' 换色需预留 '+changeoverHours+' 小时清洗')
        }
      }
      if (op.end>availability) {
        availability=op.end
        previous=op
        previousFamily=op.family
      }
    }
  }
  return {errors,warnings,washes}
}

function hoursInWindow(operation,firstDay,days) {
  const duration=operation.standardHours ?? (operation.end-operation.start)
  const standardEnd=operation.start+duration
  return Math.max(0,Math.min(standardEnd,(firstDay+days)*24)-Math.max(operation.start,firstDay*24))
}

export function equipmentCapacity(resources,operations,firstDay,days,dailyHours={}) {
  const dyeStarts=new Map(operations.filter(op=>op.stage==='dye').map(op=>[op.batchId,op.start]))
  const devices=new Map(resources.map(resource=>[resource.id,resource.equipment]))
  const groups=[
    ['酶退机','酶退机'],['退煮机','退煮机'],['染前定型','定型机'],['染后定型','定型机'],
  ]
  return groups.map(([name,equipment])=>{
    const availableHours=resources.filter(device=>device.equipment===equipment).length*days*shiftHours
    let standardHours=0
    const loads=dailyHours[name]
    if (loads?.length && availableHours) {
      for (let day=firstDay;day<firstDay+days;day++) standardHours+=loads[day%loads.length]
    }
    for (const op of operations) {
      if (devices.get(op.resourceId)!==equipment) continue
      if (equipment==='定型机') {
        const beforeDye=op.start<dyeStarts.get(op.batchId)
        if (beforeDye!==(name==='染前定型')) continue
      }
      standardHours+=hoursInWindow(op,firstDay,days)
    }
    const percent=availableHours ? Math.round(100*standardHours/availableHours) : 0
    return {name,standardHours,availableHours,percent}
  })
}

export function productionCapacity(resources,operations,firstDay,days) {
  const hoursByDevice=new Map()
  for (const operation of operations) {
    const id=operation.resourceId
    hoursByDevice.set(id,(hoursByDevice.get(id) ?? 0)+hoursInWindow(operation,firstDay,days))
  }
  const percent=(hours,available)=>available ? Math.round(100*hours/available) : 0
  return productionStages.map(stage=>{
    const groups=new Map()
    for (const device of resources.filter(resource=>resource.stage===stage.id)) {
      const equipment=device.equipment || stage.name
      const group=groups.get(equipment) ?? {equipment,standardHours:0,availableHours:0}
      group.standardHours+=hoursByDevice.get(device.id) ?? 0
      group.availableHours+=days*shiftHours
      groups.set(equipment,group)
    }
    const types=[...groups.values()]
    const standardHours=types.reduce((total,group)=>total+group.standardHours,0)
    const availableHours=types.reduce((total,group)=>total+group.availableHours,0)
    const highest=types.sort((a,b)=>b.standardHours*a.availableHours-a.standardHours*b.availableHours)[0]
    const bottleneck=highest?.standardHours>0
      ? {...highest,percent:percent(highest.standardHours,highest.availableHours)}
      : null
    return {...stage,standardHours,availableHours,percent:percent(standardHours,availableHours),bottleneck}
  })
}

export function createWorkCards(batches,resources,plan,cards=[]) {
  if (checkPlan(batches,resources,plan,cards).errors.length) throw new Error('排产检查未通过')
  const used=new Set([...cards.map(card=>card.number),...batches.map(batch=>batch.cardNumber).filter(Boolean)])
  return batches.map(batch=>{
    const base=planningCardNumber(batch).replace(/^PD/i,'Y')
    let number=base,sequence=1
    if (!batch.cardNumber) {
      while (used.has(number)) number=base+'-'+sequence++
    }
    used.add(number)
    const operations=routeSteps(batch).map(step=>({
      ...plan.find(op=>op.id===step.id),cardNumber:number,code:step.code,name:step.name,standardHours:step.standardHours,
    }))
    const dye=operations.find(op=>op.stage==='dye')
    const vat=resources.find(resource=>resource.id===dye.resourceId).name
    return {number,batchId:batch.id,orderId:batch.orderId,mark:batch.mark,colorCode:batch.colorCode,
      isFirstVat:batch.isFirstVat,bathRatio:batch.bathRatio,queuePosition:batch.queuePosition,
      kg:batch.kg,vat,due:batch.due,start:operations[0].start,end:operations.at(-1).end,operations}
  })
}

export function issuePlanningBatches(state,resources,batchIds) {
  const ids=new Set(batchIds)
  const batches=state.batches.filter(batch=>state.selectedBatchIds.includes(batch.id))
  if (!ids.size || [...ids].some(id=>!batches.some(batch=>batch.id===id) || state.cards.some(card=>card.batchId===id))) {
    throw new Error('请选择未开卡的计划')
  }
  // Check the complete schedule so a single-vat action cannot bypass another reservation.
  const created=createWorkCards(batches,resources,state.plan,state.cards).filter(card=>ids.has(card.batchId))
  return {
    selectedBatchIds:state.selectedBatchIds.filter(id=>!ids.has(id)),
    plan:state.plan.filter(op=>!ids.has(op.batchId)),
    cards:[...state.cards,...created],checked:false,
  }
}
