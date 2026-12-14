import dayjs from 'dayjs'
import {orderRecipeHistory} from './order-recipe-history.js'
import {withFlowCardUsageRates} from './order-management.js'

export const unique=values=>[...new Set(values.filter(value=>value!=null && value!==''))]
const latest=values=>values.filter(Boolean).sort().at(-1)
const timeOf=version=>latest([version.createdAt,version.confirmation?.time,version.recordedAt,...version.uses.map(use=>use.time)])

function mergeVersion(existing,incoming) {
  if (!existing) return {...incoming,contexts:[]}
  const versions=[existing,incoming]
  const uses=new Map()
  for (const use of versions.flatMap(version=>version.uses)) {
    const previous=uses.get(use.key)
    uses.set(use.key,previous?{...previous,reworked:previous.reworked || use.reworked,
      bathRatios:unique([...previous.bathRatios,...use.bathRatios])}:use)
  }
  const changes=new Map(versions.flatMap(version=>version.changes).map(change=>[JSON.stringify([change.time,change.by,change.content]),change]))
  return withFlowCardUsageRates({...existing,...(incoming.stages.length && !existing.stages.length?incoming:{}),
    contexts:existing.contexts,bathRatios:unique(versions.flatMap(version=>version.bathRatios)),
    recordedAt:latest(versions.map(timeOf)),uses:[...uses.values()],changes:[...changes.values()]})
}

const contextTerms=context=>[...context.marks,...context.colors,context.order.fabric,...context.dmNumbers]

export function buildRecipeRegister(rows) {
  const groups=new Map()
  for (const row of rows) {
    // Collect each order once. Related orders are already present in the register's input.
    for (const entry of orderRecipeHistory(row,[])) {
      const number=entry.number.trim()
      const suffix=number.match(/^(.+?)\s*V(\d+)$/i)
      const base=(suffix?.[1] || number).trim()
      const key=base.toUpperCase()
      const revision=suffix?Number(suffix[2]):null
      if (!groups.has(key)) groups.set(key,{key,number:base,revisions:new Map()})
      const group=groups.get(key)
      const version=mergeVersion(group.revisions.get(revision),entry)
      const usedColors=unique(entry.uses.flatMap(use=>(use.colors || '').split(' / ')))
      const colors=usedColors.length?usedColors:row.colors
      version.contexts.push({order:row.order,marks:row.marks,colors,
        dmNumbers:unique(row.flowGroups.filter(group=>!colors.length || colors.includes(group.label))
          .flatMap(group=>group.cards.filter(card=>card.type==='打样').map(card=>card.number)))})
      group.revisions.set(revision,version)
    }
  }
  return [...groups.values()].map(({revisions,...group})=>{
    const contexts=[...revisions.values()].flatMap(version=>version.contexts)
    const versions=[...revisions].filter(([revision,version])=>revision!==null || revisions.size===1 || version.uses.length || version.stages.length)
      .sort(([a],[b])=>(b??-1)-(a??-1))
      .map(([revision,version])=>({...version,revision,label:revision==null?'版本未登记':'V'+revision}))
    const unspecified=revisions.get(null)
    const unassigned=unspecified && !versions.some(version=>version.revision===null)?unspecified.contexts:[]
    return {...group,versions,unassigned,marks:unique(contexts.flatMap(context=>context.marks)),
      fabrics:unique(contexts.map(context=>context.order.fabric)),colors:unique(contexts.flatMap(context=>context.colors)),
      recordedAt:latest(versions.map(timeOf))}
  }).sort((a,b)=>(b.recordedAt || '').localeCompare(a.recordedAt || '') || a.number.localeCompare(b.number))
}

export function matchesRecipe(group,{term='',type,dates}={}) {
  const text=term.trim().toLowerCase()
  const inDates=value=>{
    if (!dates?.length) return true
    if (!value) return false
    const date=dayjs(value).format('YYYY-MM-DD')
    return (!dates[0] || date>=dates[0]) && (!dates[1] || date<=dates[1])
  }
  return group.versions.some(version=>(!type || version.recipeType===type) && inDates(version.createdAt) &&
    (!text || version.number.toLowerCase().replace(/\s+/g,'').includes(text.replace(/\s+/g,'')) ||
      [group.number,...version.uses.map(use=>use.cardId),
      ...version.contexts.flatMap(contextTerms),...group.unassigned.flatMap(contextTerms)]
      .some(value=>String(value || '').toLowerCase().includes(text))))
}

export function findRecipeDetails(groups,number) {
  const normalized=String(number || '').replace(/\s+/g,'').toUpperCase()
  const versioned=normalized.match(/^(.+?)V\d+$/)
  const group=groups.find(group=>group.number.replace(/\s+/g,'').toUpperCase()===(versioned?.[1] || normalized))
  const version=group?.versions.find(version=>version.number.replace(/\s+/g,'').toUpperCase()===normalized)
  return {group,versionKey:version?.key}
}

export function materialRows(stage) {
  return stage.materials.map(([code,ratio,algorithm='布重',category],index)=>({
    key:index,code,ratio,algorithm,category,unit:algorithm==='水量'?'克/升':'克/千克',
  }))
}

export function recipeDifferences(previous,current) {
  if (!previous || !previous.stages.length || !current.stages.length) return []
  const changes=[]
  function compare(item,field,before,after) {
    if (String(before??'')!==String(after??'')) changes.push({key:changes.length,item,field,before,after})
  }
  compare('配方','浴比',previous.bathRatios.join(' / '),current.bathRatios.join(' / '))
  for (let i=0;i<Math.max(previous.stages.length,current.stages.length);i++) {
    const first=previous.stages[i],second=current.stages[i],stage='阶段 '+(i+1)
    for (const [field,label] of [['processCode','工艺代码'],['processName','工艺名称'],['ph','pH 值']]) {
      compare(stage,label,first?.[field],second?.[field])
    }
    const before=first?materialRows(first):[],after=second?materialRows(second):[]
    for (const code of unique([...before,...after].map(row=>row.code))) {
      const left=before.filter(row=>row.code===code),right=after.filter(row=>row.code===code)
      for (let j=0;j<Math.max(left.length,right.length);j++) {
        const a=left[j],b=right[j],item=stage+' · '+code
        const amount=row=>row && row.ratio+' '+row.unit
        compare(item,a && b?'比例':a?'移除用料':'新增用料',amount(a),amount(b))
        if (a && b) {
          compare(item,'计算依据',a.algorithm,b.algorithm)
          compare(item,'类别',a.category,b.category)
        }
      }
    }
  }
  return changes
}
