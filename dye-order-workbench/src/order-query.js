import {orderColors,reportTime} from './confirmation.js'
import {labColorValues,stageOf} from './workflow.js'

export const emptyOrderQuery={term:'',start:'',end:'',sales:undefined,client:undefined}

export function groupColorReviews(orders) {
  const groups={'待审核':[],'已审核':[]}
  for(const order of orders) {
    if(stageOf(order)==='lab') groups['待审核'].push(order)
    else if(order.lab?.decision==='通过' || order.lab?.decision==='退回') groups['已审核'].push(order)
  }
  return groups
}

export function orderSearchInfo(order,lotsById) {
  const sourceLots=(order.allocations||[]).map(line=>lotsById.get(line.lotId)).filter(Boolean)
  const reportedLots=order.reportLots || order.original?.reportLots || []
  const snapshotMarks=new Map(reportedLots.map(lot=>[lot.id,String(lot.mark??'').trim()]))
  const marks=[...new Set([order.mark || order.original?.mark,...snapshotMarks.values(),
    ...sourceLots.filter(lot=>!snapshotMarks.get(lot.id)).map(lot=>lot.mark)]
    .map(value=>String(value??'').trim()).filter(Boolean))]
  const lotSales=sourceLots.map(lot=>lot.sales).filter(Boolean)
  const sales=order.sales ? [order.sales] : lotSales.length ? lotSales : [order.owner || order.history?.[0]?.by].filter(Boolean)
  const keywords=[...marks,order.id,order.reportNo,order.client,order.fabric,
    ...orderColors(order).flatMap(line=>[line.color,line.colorCode])]
  return {marks,sales,date:reportTime(order).slice(0,10),keywords:keywords.filter(Boolean).map(text=>String(text).toLowerCase())}
}

export function matchesOrderQuery(order,info,query) {
  const term=query.term.trim().toLowerCase()
  return (!query.client || order.client===query.client)
    && (!query.sales || info.sales.includes(query.sales))
    && (!query.start || info.date>=query.start)
    && (!query.end || (!!info.date && info.date<=query.end))
    && (!term || info.keywords.some(text=>text.includes(term)))
}

export function referenceMarksFor(order,orders=[],lots=[]) {
  const lotsById=new Map(lots.map(lot=>[lot.id,lot]))
  const marksByOrder=new Map(orders.filter(other=>other.id!==order.id)
    .map(other=>[other.id,orderSearchInfo(other,lotsById).marks]))
  const choices=new Set([...marksByOrder.values()].flat())
  const linked=orderColors(order).flatMap((line,index)=>{
    const reviewed=labColorValues(order,line,index)
    const references=[line.referenceOrder?.trim(),reviewed.sampleType==='抄样' && reviewed.copyOrderId]
    return references.flatMap(reference=>marksByOrder.get(reference) || (choices.has(reference)?[reference]:[]))
  })
  return {choices:[...choices],linked:[...new Set(linked)]}
}
