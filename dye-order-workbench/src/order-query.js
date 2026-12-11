import dayjs from 'dayjs'
import {normalizeSampleType,orderColors,plannedOrderColors,reportTime,sampleTypeChoices} from './confirmation.js'
import {labColorValues,stageOf} from './workflow.js'

export const emptyOrderQuery={term:'',start:'',end:'',sales:undefined,client:undefined}

export function defaultOrderQuery() {
  const end=dayjs()
  return {...emptyOrderQuery,start:end.subtract(1,'month').format('YYYY-MM-DD'),end:end.format('YYYY-MM-DD')}
}

export function filterBySampleType(rows,selectedType,source) {
  const counts=Object.fromEntries(['全部',...sampleTypeChoices].map(type=>[type,0]))
  const groups=[]
  const colorsForOrder=source==='process'?orderColors:plannedOrderColors
  for(const row of rows) {
    const {order}=row
    const snapshotColors=source==='process' && row.record?.snapshot?.colors
    const lines=snapshotColors?.length?snapshotColors:colorsForOrder(order)
    const useLabType=source==='lab' || (source==='process' && !snapshotColors?.length && order.lab?.decision==='通过')
    const colors=[]
    lines.forEach((line,index)=>{
      const type=useLabType?labColorValues(order,line,index).sampleType:normalizeSampleType(line.sampleType)
      counts['全部']++
      counts[type]++
      if(selectedType==='全部' || selectedType===type) colors.push({line,index,type})
    })
    if(colors.length) groups.push({...row,colors})
  }
  return {counts,groups}
}

export function orderColorRows(groups) {
  return groups.flatMap(({colors,...row},groupIndex)=>colors.map((color,position)=>({
    ...row,...color,groupIndex,key:(row.key ?? row.order.id)+'-'+color.index,rowSpan:position===0?colors.length:0,
  })))
}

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

export function matchesOrderQuery(order,info,query,extraKeywords=[]) {
  const term=query.term.trim().toLowerCase()
  return (!query.client || order.client===query.client)
    && (!query.sales || info.sales.includes(query.sales))
    && (!query.start || info.date>=query.start)
    && (!query.end || (!!info.date && info.date<=query.end))
    && (!term || info.keywords.some(text=>text.includes(term)) ||
      extraKeywords.some(value=>String(value ?? '').toLowerCase().includes(term)))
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

export function referenceOrderFor(orderId,values,orders=[],lots=[]) {
  const {referenceMark,referenceMarkOrderId}=values
  if(!referenceMark) return
  const candidates=orders.filter(other=>other.id!==orderId)
  if(referenceMarkOrderId) return candidates.find(other=>other.id===referenceMarkOrderId)
  const lotsById=new Map(lots.map(lot=>[lot.id,lot]))
  const matches=candidates.filter(other=>orderSearchInfo(other,lotsById).marks.includes(referenceMark))
  if(matches.length===1) return matches[0]
}

export function referenceReportInterval(currentTime,referenceTime) {
  if(!currentTime || !referenceTime) return null
  const current=dayjs(currentTime),reference=dayjs(referenceTime)
  if(!current.isValid() || !reference.isValid()) return null
  const [earlier,later]=current.isBefore(reference)?[current,reference]:[reference,current]
  let months=(later.year()-earlier.year())*12+later.month()-earlier.month()
  if(earlier.add(months,'month').isAfter(later)) months--
  const anniversary=earlier.add(months,'month')
  const days=later.diff(anniversary,'day')
  const hours=later.diff(anniversary,'hour')
  const minutes=later.diff(anniversary,'minute')
  const monthsText=months?months+' 个月':''
  const remainder=days?days+' 天':hours?hours+' 小时':minutes?minutes+' 分钟':''
  return {text:[monthsText,remainder].filter(Boolean).join(' ') || '不足 1 分钟',
    overSixMonths:later.isAfter(earlier.add(6,'month'))}
}
