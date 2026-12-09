import dayjs from 'dayjs'
import {colorQuantityText,plannedOrderColors} from './confirmation.js'

export const isDateOnly=value=>typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
const date=value=>value && dayjs(value).isValid() ? dayjs(value) : null

export function trialOperation(card) {
  return card?.operation==='待复做' ? undefined : card?.operation
}

export function progressTiming(card, now) {
  const start=date(card.startedAt)
  const due=date(card.due)
  const deadline=isDateOnly(card.due) ? due?.endOf('day') : due
  const end=date(card.finishedAt) || dayjs(now)
  const duration=start && deadline ? deadline.diff(start) : 0
  const elapsed=start ? end.diff(start) : 0
  const percent=duration>0 ? Math.max(0,Math.min(100,Math.round(elapsed/duration*100))) : null
  const lateHours=deadline && (!start || end.isAfter(start)) ? Math.max(0,end.diff(deadline,'hour',true)) : 0
  return {percent,lateHours}
}

export function flowCardStatus(card) {
  if (card.finishedAt || card.label==='已完成') return ''
  if (card.lateHours>0 || card.label==='已超时') return '已超时'
  return card.label==='进行中' ? '进行中' : ''
}

function demoCards(order, color) {
  if (!order.trialDemoVersion || !order.id?.startsWith('DY-DEMO-TRIAL-')) return []
  const report=date(order.reportedAt || order.created)
  if (!report) return []
  const day=report.startOf('day')
  const suffix=order.id.slice(-3)
  const number=suffix+String(color.key+1)
  const time=(days,hour)=>day.add(days,'day').hour(hour).toISOString()
  const cards=[]
  if (color.sampleType!=='不打不抄') {
    const sample={key:'sample',number:'DM'+day.format('YYMMDD')+number,type:'打样',demo:true}
    if (suffix==='002') cards.push({...sample,label:'待分配'})
    else if (suffix==='005' || suffix==='008') cards.push({...sample,startedAt:report.toISOString(),due:time(2,12),
      shotCount:suffix==='005'?2:3,operation:'打样',owner:'陈宁',label:'进行中'})
    else cards.push({...sample,startedAt:time(0,14),due:time(1,12),finishedAt:time(1,10),
      shotCount:1,operation:'色样确认',owner:'陈宁',label:'已完成'})
  }
  if (order.orderType!=='预打样') cards.push(
    {key:'production-a',number:'Y'+day.add(1,'day').format('YYMMDD')+number+'1',type:'量产',demo:true,isFirstVat:true,
      startedAt:time(1,8),due:time(2,15),finishedAt:time(2,14),operation:'定型',owner:'沈悦',label:'已完成'},
    {key:'production-b',number:'Y'+day.add(2,'day').format('YYMMDD')+number+'2',type:'量产',demo:true,
      startedAt:time(2,8),due:time(4,18),operation:'染色',owner:'周岚',label:'进行中'},
    {key:'production-c',number:'Y'+day.add(3,'day').format('YYMMDD')+number+'3',type:'量产',demo:true,label:'未开工'},
  )
  return cards
}

function cardAt(card,now) {
  if (card.startedAt && dayjs(card.startedAt).isAfter(now)) {
    return {...card,label:'未开始',startedAt:null,finishedAt:null,operation:null,owner:null}
  }
  if (card.finishedAt && dayjs(card.finishedAt).isAfter(now)) {
    return {...card,label:'进行中',finishedAt:null,operation:card.type==='打样'?'打样':card.operation}
  }
  if (card.finishedAt) return {...card,label:'已完成'}
  if (card.startedAt) return {...card,label:'进行中'}
  if (!card.label) return {...card,label:card.type==='打样' && !card.owner?'待分配':'未开始'}
  return card
}

export function colorFlowGroups(order,colorStages) {
  const plans=plannedOrderColors(order)
  const directlyReviewed=order.review?.method==='直接审核'
  return colorStages.map(color=>{
    const plan=plans[color.key]
    const cards=Array.isArray(order.flowCards)
      ? order.flowCards.filter(card=>(card.colorIndex ?? 0)===color.key).map((card,i)=>({...card,key:card.number || i}))
      : directlyReviewed ? [] : demoCards(order,color)
    if (!cards.some(card=>card.type==='打样')) {
      const label=color.sampleType==='不打不抄'?'无需打样':order.lab?.decision==='通过'?'待分配':'未开始'
      cards.unshift({key:'sample',type:'打样',label})
    }
    const hasProduction=cards.some(card=>card.type==='量产')
    const sampleOnly=order.orderType==='预打样' && !color.scheduledVatNo && !hasProduction
    const plannedVats=!sampleOnly && Number.isInteger(plan.vats) ? plan.vats : 0
    if (!hasProduction && !sampleOnly) {
      cards.push({key:'production',type:'量产',placeholder:true,label:color.scheduledVatNo?'已排产':directlyReviewed?'待排产':'未登记'})
    }
    return {...color,planned:colorQuantityText(plan,true),plannedVats:Math.max(plannedVats,color.scheduledVatNo?1:0),cards}
  })
}

export function summarizeFlowProgress(groups,now) {
  const samples=[]
  const production={running:0,completed:0,notStarted:0}
  for (const group of groups) {
    let recordedVats=0
    for (const record of group.cards) {
      const card=cardAt(record,now)
      if (card.type==='打样' && card.label!=='无需打样') samples.push(card)
      if (card.type!=='量产' || card.placeholder) continue
      recordedVats++
      if (card.label==='进行中') production.running++
      else if (card.label==='已完成') production.completed++
      else production.notStarted++
    }
    production.notStarted+=Math.max(0,group.plannedVats-recordedVats)
  }
  const active=samples.filter(card=>card.label==='进行中')
  let sampling={label:'待分配',color:'gold'}
  if (active.length) {
    const known=active.every(card=>Number.isInteger(card.shotCount) && card.shotCount>=0)
    const owners=[...new Set(active.map(card=>card.owner?.trim()).filter(Boolean))]
    sampling={label:'进行中',color:'processing',owners,shotCount:known?active.reduce((n,card)=>n+card.shotCount,0):null}
  } else if (samples.length && samples.every(card=>card.label==='已完成')) sampling={label:'已完成',color:'green'}
  return {sampling,production}
}

export function productionProgress(row, now=dayjs()) {
  const {order,tracking}=row
  const activeCard=order.card && (!order.card.orderId || order.card.orderId===order.id) ? order.card : null
  const measured=card=>({...card,...progressTiming(card,now)})
  const entries=row.trialCards?.length ? row.trialCards : [{card:activeCard,progress:tracking.trial}]
  const trials=entries.map(({card,progress})=>measured({key:card?.id || 'trial',number:card?.id,colors:row.colors.join(' / '),
    label:progress.label,operation:trialOperation(card),owner:card?.owner,startedAt:card?.startedAt,due:card?.due,finishedAt:card?.finishedAt}))
  return {trial:trials[0],trials,groups:row.flowGroups.map(group=>({...group,
    cards:group.cards.map(card=>measured(cardAt(card,now)))}))}
}
