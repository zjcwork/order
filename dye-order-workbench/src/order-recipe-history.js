import dayjs from 'dayjs'
import {orderColors} from './confirmation.js'
import {relatedPriorOrder,withFlowCardUsageRates} from './order-management.js'

const timestamp=value=>value && dayjs(value).isValid() ? dayjs(value).valueOf() : 0
const ratioPattern=/^\d+(?:\.\d+)?\s*[:：]\s*\d+(?:\.\d+)?$/

function recordedRatios(lines) {
  return lines.map(line=>[line.bathResult,line.bathRaw].map(value=>String(value ?? '').trim())
    .find(value=>ratioPattern.test(value))?.replace(/\s/g,'').replace('：',':')).filter(Boolean)
}

function examplesFor(row) {
  const {order}=row
  if (!order.trialDemoVersion || !order.id?.startsWith('DY-DEMO-TRIAL-')) return []
  const reported=dayjs(order.reportedAt || order.created || '')
  if (!reported.isValid()) return []
  const sequence=order.id.slice(-3)
  const issued=reported.subtract(10,'day')
  const base=row.issuedRecipe || 'C'+issued.format('YYMMDD')+sequence
  return [2,1].map(revision=>{
    const newest=revision===2
    const createdAt=issued.subtract(newest?0:1,'day')
    const confirmation={by:newest?'陈宁':'周岚',time:createdAt.hour(15).minute(30).toISOString()}
    const cardId='Y'+issued.add(1,'day').format('YYMMDD')+sequence
    const bath='1:7'
    const stages=[
      {processCode:'03',processName:'主染',ph:'4.0–4.8',materials:[['D101',newest?0.7:0.6,'布重','染料'],['D105',2.3,'布重','染料'],['D120',1.25,'布重','染料'],['A201',1.5,'水量','助剂']]},
      {processCode:'05',processName:'后洗',ph:'8.0–9.0',materials:[['A305',1.2,'水量','助剂'],['A310',2.0,'水量','助剂'],['A315',0.8,'水量','助剂']]},
      {processCode:'06',processName:'整理',materials:[['A402',0.4,'水量','助剂'],['A405',0.5,'水量','助剂']]},
    ]
    const recipeType=Number(sequence)%5===0?'回修':Number(sequence)%4===0?'抄样':'正常'
    return withFlowCardUsageRates({key:'demo-'+revision,number:base+' V'+revision,bathRatios:[bath],confirmation,demo:true,
      createdAt:createdAt.toISOString(),recipeType,available:newest,reason:newest?'小样调整':'初始配方',
      stages,uses:[{key:cardId,cardId,marks:row.marks.join(' / '),colors:row.colors.join(' / '),
        bathRatios:[bath],time:issued.add(1,'day').hour(newest?14:9).toISOString(),additionCount:newest?0:1}],
      changes:newest?[{key:'ratio-change',time:createdAt.toISOString(),by:'陈宁',content:'D101 比例 0.6 → 0.7'}]:[],
    })
  })
}

export function orderRecipeHistory(selected,rows) {
  const versions=new Map()
  function versionFor(number) {
    const key=number.toLowerCase()
    if (!versions.has(key)) versions.set(key,{key,number,bathRatios:new Set(),uses:new Map(),sortTime:0})
    return versions.get(key)
  }

  for (const row of [selected,...rows.filter(row=>relatedPriorOrder(selected,row))]) {
    const {order}=row
    const lines=orderColors(order)
    const currentNumbers=new Set(row.current.flatMap(route=>route.recipeNos).map(number=>number.toLowerCase()))
    if (row.issuedRecipe) {
      const version=versionFor(row.issuedRecipe)
      version.sortTime=Math.max(version.sortTime,row.reported)
      if (!currentNumbers.has(version.key)) {
        for (const ratio of recordedRatios(lines)) version.bathRatios.add(ratio)
      }
    }
    for (const route of [...row.current,...row.accepted,...row.archived]) {
      const current=row.current.includes(route)
      const ratios=current ? recordedRatios(route.colorIndex==null?lines:lines.filter((_,index)=>index===route.colorIndex)) : []
      for (const number of route.recipeNos) {
        const version=versionFor(number)
        for (const ratio of ratios) version.bathRatios.add(ratio)
        if (!route.cardId) continue
        const key=JSON.stringify([route.orderId,route.cardId])
        const use=version.uses.get(key) || {key,cardId:route.cardId,marks:row.marks.join(' / '),colors:new Set(),bathRatios:new Set()}
        for (const color of route.colorIndex==null?row.colors:[route.colorLabel]) use.colors.add(color)
        for (const ratio of ratios) use.bathRatios.add(ratio)
        use.reworked ||= Boolean(route.reworked)
        if (!use.time && !route.sourceAction) use.time=route.time
        version.sortTime=Math.max(version.sortTime,timestamp(use.time),timestamp(route.time))
        version.uses.set(key,use)
      }
    }
  }

  const recorded=[...versions.values()].sort((a,b)=>b.sortTime-a.sortTime).map(({key,number,bathRatios,uses,sortTime})=>{
    const usage=[...uses.values()].sort((a,b)=>timestamp(b.time)-timestamp(a.time)).map(use=>({
      ...use,colors:[...use.colors].join(' / '),bathRatios:[...use.bathRatios],
    }))
    return withFlowCardUsageRates({key,number,bathRatios:[...bathRatios],stages:[],uses:usage,changes:[],
      recordedAt:sortTime?new Date(sortTime).toISOString():undefined})
  })
  return recorded.some(version=>version.uses.length) ? recorded : [...examplesFor(selected),...recorded]
}
