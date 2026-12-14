const isSetting=step=>step.equipment==='定型机' || step.name?.includes('定型')

export const planningProcessOptions = [
  {value:'enzyme',label:'不含酶退工序',includes:route=>route.some(step=>step.equipment==='酶退机' || step.name?.includes('酶退'))},
  {value:'pre-setting',label:'不含染前定型工序',includes:(route,dye)=>dye>=0 && route.slice(0,dye).some(isSetting)},
  {value:'post-setting',label:'不含染后定型工序',includes:(route,dye)=>dye>=0 && route.slice(dye+1).some(isSetting)},
  {value:'steam',label:'不含罐蒸工序',includes:route=>route.some(step=>step.equipment==='罐蒸机' || step.name?.includes('罐蒸'))},
]

export function findPlanningRows(batches,cards,{
  mode='orders',keyword='',salesperson='',client='',colorType='',colorName='',orderType='',excludedProcesses=[],
  from=-Infinity,until=Infinity,sort='earliest',
}={}) {
  const scheduled=new Set(cards.map(card=>card.batchId))
  const terms=keyword.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const facets=Object.entries({salesperson,client,colorType,colorName,orderType}).filter(([,value])=>value)
  const exclusions=planningProcessOptions.filter(option=>excludedProcesses.includes(option.value))
  const rows=new Map()
  for (const batch of batches) {
    const isCard=Boolean(batch.cardNumber)
    if (isCard!==(mode==='cards') || scheduled.has(batch.id) || batch.due<from || batch.due>=until) continue
    if (facets.some(([field,value])=>batch[field]!==value)) continue
    if (exclusions.length) {
      const route=batch.route ?? []
      const dye=route.findIndex(step=>step.stage==='dye')
      if (exclusions.some(option=>option.includes(route,dye))) continue
    }
    const searchable=[batch.orderNumber,batch.mark,batch.client,batch.colorCode,batch.colorName,batch.cardNumber].join(' ').toLowerCase()
    if (!terms.every(term=>searchable.includes(term))) continue
    const id=isCard ? batch.id : batch.orderId
    const row=rows.get(id) ?? {
      id,title:isCard ? batch.cardNumber : batch.mark,due:batch.due,batches:[],
    }
    row.batches.push(batch)
    rows.set(id,row)
  }
  return [...rows.values()].sort((a,b)=>(sort==='latest'?b.due-a.due:a.due-b.due) || a.id.localeCompare(b.id))
}

export function planningFacetCounts(batches,cards,filters,field) {
  const matching=findPlanningRows(batches,cards,{...filters,[field]:undefined}).flatMap(row=>row.batches)
  const byValue=new Map()
  for (const batch of matching) {
    const value=batch[field]
    byValue.set(value,(byValue.get(value) ?? 0)+1)
  }
  return {total:matching.length,byValue}
}

export function planningDeadlineOptions(now) {
  const weekEnd=now+7*24
  const fortnightEnd=now+14*24
  return [
    {value:'all',label:'全部'},
    {value:'overdue',label:'超期',until:now},
    {value:'week',label:'7 天内',from:now,until:weekEnd},
    {value:'fortnight',label:'8–14 天',from:weekEnd,until:fortnightEnd},
    {value:'later',label:'14 天后',from:fortnightEnd},
  ]
}

export function updatePlanningSelection(selectedBatchIds,plan,ids,enabled) {
  const changed=new Set(ids)
  const next=enabled ? [...new Set([...selectedBatchIds,...ids])] : selectedBatchIds.filter(id=>!changed.has(id))
  const selected=new Set(next)
  return {selectedBatchIds:next,plan:plan.filter(operation=>selected.has(operation.batchId)),checked:false}
}
