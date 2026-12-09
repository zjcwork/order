import dayjs from 'dayjs'
import {relatedPriorOrder,withFlowCardUsageRates} from './order-management.js'
import {processPlanSignature} from './process-library.js'

const timestamp=value=>value && dayjs(value).isValid() ? dayjs(value).valueOf() : 0
const latest=(a,b)=>timestamp(b.time)-timestamp(a.time)

function inspectionDefect(order,route) {
  const signature=processPlanSignature({steps:route.details})
  const record=order.card?.inspections?.findLast(item=>{
    const snapshot=item.snapshot
    if (item.result!=='不合格' || !snapshot || snapshot.cardId!==route.cardId) return false
    if (snapshot.orderId && snapshot.orderId!==route.orderId) return false
    const steps=snapshot.steps?.filter(step=>(step.colorIndex ?? null)===route.colorIndex)
    if (snapshot.steps?.length && !steps?.length) return false
    return processPlanSignature({...snapshot,steps})===signature
  })
  if (!record) return ''
  return record.note?.trim() || Object.keys(record.checks || {}).filter(key=>record.checks[key]===false).join('、') || '验收不合格'
}

function demoHistory(row) {
  const {order}=row
  if (!order.trialDemoVersion || !order.id?.startsWith('DY-DEMO-TRIAL-')) return []
  const reported=dayjs(order.reportedAt || order.created || '')
  if (!reported.isValid()) return []

  const versionDate=reported.subtract(1,'month')
  const sequence=order.id.slice(-3)
  const processNo='G'+versionDate.format('YYMMDD')+sequence
  return [2,1].map(version=>{
    const current=version===2
    const confirmed=versionDate.subtract(current?0:1,'month').hour(14).minute(30)
    const confirmation={by:current?'周岚':'沈悦',time:confirmed.toISOString()}
    const details=[
      {name:'白坯发货',planned:''},
      {name:'平蒸',planned:'温度：'+(current?'55':'52')+'℃，车速：30 m/min，落布门幅：153 cm'},
      {name:'生坯定型',planned:'温度：160℃，车速：22 m/min，落布门幅：155 cm'},
      {name:'染色',planned:'工艺：0210'},
      {name:'上油定型',planned:'温度：150℃，车速：20 m/min，落布门幅：152 cm'},
      {name:'成品收货',planned:''},
    ]
    return withFlowCardUsageRates({key:'demo-'+version,processVersion:processNo+' V'+version,standard:current,demo:true,
      confirmation,recipe:{details},uses:[{key:'demo-use-'+version,cardId:'T'+confirmed.format('YYMMDD')+sequence,
        time:confirmed.add(1,'day').toISOString(),additionCount:current?0:1,
        dyeCheck:'正常',semiCheck:'正常',finishedCheck:current?'正常':undefined}],
      changes:current?[{key:'demo-change',action:'调整平蒸设定',...confirmation,note:'温度 52°C → 55°C'}]:[],
    })
  })
}

export function orderProcessHistory(selected,rows) {
  const versions=new Map()
  const review=selected.order.review
  const directReviews=[review,...(selected.order.history || []).map(event=>event.previousReview)]
  for (const [index,record] of directReviews.entries()) {
    if(record?.method!=='直接审核')continue
    const key='direct-'+index
    versions.set(key,{key,processVersion:'直接审核',recipe:{details:record.steps},time:record.time,
      confirmations:[record],uses:new Map(),changes:new Map()})
  }
  for (const row of [selected,...rows.filter(row=>relatedPriorOrder(selected,row))]) {
    for (const route of [...row.current,...row.archived,...row.accepted]) {
      if (!route.processKey || !route.details.length) continue
      if (!versions.has(route.processKey)) versions.set(route.processKey,{
        key:route.processKey,processVersion:route.processVersion,recipe:route,time:route.time,
        uses:new Map(),changes:new Map(),confirmations:[],
      })
      const version=versions.get(route.processKey)
      const useKey=JSON.stringify([route.orderId,route.cardId])
      const use=version.uses.get(useKey) || {key:useKey,orderId:route.orderId,cardId:route.cardId,
        time:route.time,reworked:false}
      use.reworked ||= Boolean(route.reworked)
      if (!use.defect) use.defect=inspectionDefect(row.order,route)
      if (!use.time || (route.time && timestamp(route.time)<timestamp(use.time))) use.time=route.time
      version.uses.set(useKey,use)
      if (route.confirmation?.by || route.confirmation?.time) version.confirmations.push(route.confirmation)
      if (route.change) version.changes.set(route.change.key,route.change)
      if (timestamp(route.time)>timestamp(version.time)) version.time=route.time
    }
  }
  if (!versions.size) return demoHistory(selected)
  return [...versions.values()].map(({uses,changes,confirmations,...version})=>withFlowCardUsageRates({
    ...version,uses:[...uses.values()].sort(latest),changes:[...changes.values()].sort(latest),
    confirmation:confirmations.sort(latest)[0] || null,
  })).sort((a,b)=>latest(a.confirmation || a,b.confirmation || b) || latest(a,b))
}
