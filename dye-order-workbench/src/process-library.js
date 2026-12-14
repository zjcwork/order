import {orderColors} from './confirmation.js'
import {trialLibraryDemoCards} from './trial-card-demo.js'
import {trialProcessSources} from './trial-processes.js'
import dayjs from 'dayjs'

const reworkActions=new Set(['重新带布','工艺审核退回原卡复做'])
export function processPlanSignature(source) {
  const steps=source.steps?.length ? source.steps : [{name:'整卡工艺',planned:source.plannedProcess || ''}]
  return JSON.stringify(steps.map(step=>({name:String(step.processName || step.name || '').trim(),
    planned:String(step.planned || '').trim(),
    ...(step.parameters?.length ? {parameters:step.parameters.map(item=>
      ['label','setting','finishedItem','finishedSetting'].map(key=>String(item[key] || '').trim()))} : {}),
  })))
}
const unique=items=>[...new Set(items.filter(Boolean))]
const searchText=value=>String(value ?? '').trim().toLowerCase()
const includesText=(value,term)=>searchText(value).includes(term)

export function filterProcessCards(cards,{dates,colorCode,fabric,color,cardType,cardId}={}) {
  const [start,end]=dates || []
  const code=searchText(colorCode)
  const number=searchText(cardId)
  return cards.filter(card=>{
    if (fabric && card.fabric!==fabric) return false
    if (cardType && card.cardType!==cardType) return false
    if (number && !includesText(card.cardId,number)) return false
    if (start || end) {
      const created=card.createdAt && dayjs(card.createdAt)
      if (!created || !created.isValid()) return false
      const date=created.format('YYYY-MM-DD')
      if ((start && date<start) || (end && date>end)) return false
    }
    return (!code && !color) || (card.colorLines || [card]).some(line=>
      (!code || includesText(line.colorCode,code)) && (!color || line.color===color))
  })
}

export function filterProcessLibrary(groups,{scope='marks',marks=[],fabric,query='',filters}={}) {
  const term=searchText(query)
  const mark=searchText(filters?.mark)
  const processNo=searchText(filters?.processNo)
  const currentMarks=new Set(marks.map(mark=>mark.trim()).filter(Boolean))
  return groups.filter(group=>{
    if (scope==='marks' && !group.marks.some(mark=>currentMarks.has(mark))) return false
    if (scope==='similar' && !group.fabrics.includes(fabric)) return false
    if (mark && !group.marks.some(value=>includesText(value,mark))) return false
    if (processNo && ![group.processNo,group.processNo+group.version,group.processNo+' '+group.version]
      .some(value=>includesText(value,processNo))) return false
    if (filters && !filterProcessCards(group.cards,filters).length) return false
    if (!term) return true
    return [group.processNo,group.processNo+group.version,group.processNo+' '+group.version,
      ...group.marks,...group.fabrics,...group.colorCodes,...group.cards.map(card=>card.cardId)]
      .some(value=>String(value || '').toLowerCase().includes(term))
  })
}

const firstUse=entry=>[...entry.cards].sort((a,b)=>String(a.time || '').localeCompare(String(b.time || '')) ||
  String(a.cardId).localeCompare(String(b.cardId)))[0]
function numberEntries(entries) {
  const families=new Map()
  for(const entry of entries) {
    if(!families.has(entry.markKey))families.set(entry.markKey,[])
    families.get(entry.markKey).push(entry)
  }
  const ordered=[...families.values()].map(versions=>{
    versions.sort((a,b)=>String(firstUse(a).time || '').localeCompare(String(firstUse(b).time || '')) || a.key.localeCompare(b.key))
    const first=firstUse(versions[0])
    const match=String(first.cardId).match(/^T(\d{6})(\d{3})$/)
    const date=match?.[1] || (first.time && dayjs(first.time).isValid()?dayjs(first.time).format('YYMMDD'):null)
    return {versions,first,date,preferred:match?'G'+match[1]+match[2]:null}
  }).sort((a,b)=>String(a.first.time || '').localeCompare(String(b.first.time || '')) ||
    a.versions[0].markKey.localeCompare(b.versions[0].markKey))
  // Legacy card IDs have no date sequence; allocate in first-use order without taking an existing flow-card number.
  const reserved=new Set(ordered.map(family=>family.preferred).filter(Boolean))
  const used=new Set()
  const daily=new Map()
  for(const family of ordered) {
    let number=family.preferred
    if(!number || used.has(number)) {
      if(family.date) {
        let sequence=daily.get(family.date) || 0
        do {number='G'+family.date+String(++sequence).padStart(3,'0')} while(reserved.has(number) || used.has(number))
        daily.set(family.date,sequence)
      } else number='—'
    }
    used.add(number)
    family.versions.forEach((entry,index)=>Object.assign(entry,{processNo:number,version:'V'+(index+1)}))
  }
  return entries
}

export function buildProcessLibrary(orders,markForOrder,sources=trialProcessSources(orders)) {
  const byOrder=new Map(orders.map(order=>[order.id,order]))
  const groups=new Map()
  // Current cards take precedence over duplicate inspection snapshots of the same card.
  for(const row of [...sources.cards,...sources.history,...sources.trials]) {
    if(!row.cardId)continue
    const order=byOrder.get(row.orderId)
    const planKey=processPlanSignature({steps:row.details || row.steps})
    const resolved=markForOrder?.(order)
    const marks=unique((Array.isArray(resolved)?resolved:[resolved || order.mark])
      .map(value=>String(value || '').trim()))
    const markKey=JSON.stringify(marks.length?[...marks].sort():['order:'+row.orderId])
    const key=JSON.stringify([markKey,planKey])
    if(!groups.has(key))groups.set(key,{key,markKey,cards:new Map(),marks:[],fabrics:[],colorCodes:[]})
    const group=groups.get(key)
    const cardKey=JSON.stringify([row.orderId,row.cardId])
    const colorLines=(row.colorIndex==null?orderColors(order):[row]).map(({colorCode,color})=>({colorCode,color}))
    const reworked=reworkActions.has(row.sourceAction) || (order.history || []).some(event=>
      event.cardId===row.cardId && reworkActions.has(event.action) &&
      (!(event.steps?.length || event.plannedProcess) || processPlanSignature(event)===planKey))
    const existing=group.cards.get(cardKey)
    if(existing) {
      existing.reworked ||= reworked
      for(const line of colorLines) {
        if(!existing.colorLines.some(color=>color.colorCode===line.colorCode && color.color===line.color)) existing.colorLines.push(line)
      }
    } else group.cards.set(cardKey,{...row,key:cardKey,reworked,colorLines})
    group.marks.push(...marks)
    group.fabrics.push(row.fabric)
    group.colorCodes.push(...colorLines.map(line=>line.colorCode))
  }
  return numberEntries([...groups.values()].map(group=>{
    const cards=[...group.cards.values()].sort((a,b)=>String(b.time || '').localeCompare(String(a.time || '')))
    const reworkCount=cards.filter(card=>card.reworked).length
    const additionsRecorded=cards.every(card=>Number.isInteger(card.additionCount) && card.additionCount>=0)
    const additionRate=additionsRecorded ? cards.filter(card=>card.additionCount>0).length/cards.length*100 : null
    return {key:group.key,markKey:group.markKey,marks:unique(group.marks),fabrics:unique(group.fabrics),colorCodes:unique(group.colorCodes),
      cards,standard:cards.some(card=>card.standard===true),reworkCount,reworkRate:reworkCount/cards.length*100,additionRate,time:cards[0].time}
  })).sort((a,b)=>String(b.time || '').localeCompare(String(a.time || '')))
}

function libraryCardNumber(sourceId) {
  const id=String(sourceId).trim()
  if (/^y/i.test(id)) return 'Y'+id.slice(1)
  if (/^t\d/i.test(id)) return 'Y'+id.slice(1)
  return /^\d/.test(id) ? 'Y'+id : 'Y-'+id
}

export function buildTrialIssueLibrary(orders,markForOrder) {
  const library=buildProcessLibrary(orders,markForOrder).filter(group=>
    !(group.processNo==='G261129029' && group.version==='V1' &&
      group.cards.every(card=>card.orderId==='DY-DEMO-TRIAL-008')))
  const demo=buildProcessLibrary(orders,markForOrder,{cards:[],history:trialLibraryDemoCards(orders),trials:[]})
  return [...library,...demo.map(group=>({...group,key:'demo:'+group.key}))].map(group=>({
    ...group,cards:group.cards.map(card=>({...card,cardId:libraryCardNumber(card.cardId)})),
  }))
}
