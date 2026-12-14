import {planningCardNumber,routeSteps,suggestPlan} from './production-planning.js'

export function allocatePlanningRows(allBatches,selectedIds,plan,cards,items,rows,resources) {
  const total=items.reduce((sum,batch)=>sum+batch.kg,0)
  if (!rows.length || Math.abs(rows.reduce((sum,row)=>sum+row.kg,0)-total)>0.001) {
    throw new Error('预配数量合计须等于待排数量')
  }
  const source=items[0]
  const nextBatches=rows.map((row,index)=>{
    const vat=resources.find(resource=>resource.id===row.resourceId && resource.stage==='dye')
    if (!vat || !Number.isFinite(row.kg) || row.kg<vat.minKg || row.kg>vat.maxKg) {
      throw new Error('请按所选染缸的容量范围填写预配数量')
    }
    if (!Number.isInteger(row.position) || row.position<1 || !Number.isFinite(row.bathRatio) ||
      row.bathRatio<5 || row.bathRatio>9) throw new Error('请检查排缸位置和浴比（5–9）')
    const original=items[index]
    return {...source,...original,id:original?.id || source.id+'-split-'+(index+1),
      cardNumber:original?.cardNumber,
      flowCardNumber:original ? planningCardNumber(original) : planningCardNumber({...source,cardNumber:undefined})+'0'+(index+1),
      kg:row.kg,vatSequence:index+1,isFirstVat:row.isFirstVat,bathRatio:row.bathRatio,
      allocatedVatId:row.resourceId,queuePosition:row.position}
  })
  const replaced=new Set(items.map(batch=>batch.id))
  const batches=[...allBatches.filter(batch=>!replaced.has(batch.id)),...nextBatches]
  const selectedBatchIds=[...selectedIds.filter(id=>!replaced.has(id)),...nextBatches.map(batch=>batch.id)]
  const selected=new Set(selectedBatchIds)
  const byId=new Map(batches.map(batch=>[batch.id,batch]))
  const requests=plan.filter(op=>op.stage==='dye' && !replaced.has(op.batchId) && selected.has(op.batchId))
    .sort((a,b)=>a.start-b.start).map(op=>({batch:byId.get(op.batchId),resourceId:op.resourceId}))
  for (const batch of nextBatches) {
    const queue=requests.map((request,index)=>({...request,index})).filter(request=>request.resourceId===batch.allocatedVatId)
    if (batch.queuePosition>queue.length+1) throw new Error('排缸位置超出当前队列范围')
    const before=queue[batch.queuePosition-1]
    const index=before?.index ?? (queue.length ? queue.at(-1).index+1 : requests.length)
    requests.splice(index,0,{batch,resourceId:batch.allocatedVatId})
  }
  const scheduled=new Set(requests.map(request=>request.batch.id))
  for (const batch of batches.filter(batch=>selected.has(batch.id) && !scheduled.has(batch.id))) {
    requests.push({batch,resourceId:batch.allocatedVatId})
  }
  const nextPlan=[]
  for (const {batch,resourceId} of requests) {
    const devices=resources.filter(resource=>resource.stage!=='dye' || !resourceId || resource.id===resourceId)
    const operations=suggestPlan([batch],devices,[...cards,{operations:nextPlan}])
    if (operations.length!==routeSteps(batch).length) throw new Error('所选染缸无法完成该工艺的排程')
    nextPlan.push(...operations)
  }
  return {batches,selectedBatchIds,plan:nextPlan,checked:false}
}
