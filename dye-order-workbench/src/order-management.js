import dayjs from 'dayjs'
import {orderColors} from './confirmation.js'
import {colorFlowGroups,summarizeFlowProgress,trialOperation} from './order-production-progress.js'
import {buildProcessLibrary,processPlanSignature} from './process-library.js'
import {editableProcessSteps,isRecipeMethod,usesRecipeProcess} from './process-parameters.js'
import {trialState} from './trial-cards.js'
import {currentInspection} from './trial-cycle.js'
import {trialCardViews} from './trial-card-context.js'
import {trialProcessSources} from './trial-processes.js'
import {canReviewWithoutTrial,labColorValues,stageOf,stages} from './workflow.js'

const unique=values=>[...new Set(values.filter(Boolean))]
const recipeNumber=value=>/^c\S+(?:\s+v\d+)?$/i.test(String(value || '').trim()) ? value.trim() : ''

function orderStatus(order) {
  const stage=stageOf(order)
  if (!stage) return '订单确认'
  if (stage==='lab') return '颜色审核'
  const inspection=currentInspection(order)
  if (stage==='approved' || (inspection?.confirmation==='通过' && !inspection.requiresProcessReview)) return '进行中'
  return '工艺审核'
}

export function orderProgress(order) {
  const stage=stageOf(order)
  if (!stage) return {label:order.status==='待补充'?'订单待补充':'订单待确认',role:'业务跟单员',color:'gold'}
  if (canReviewWithoutTrial(order)) {
    return {label:'颜色已审 · 无需带布',role:'',color:'green'}
  }
  if (order.card?.requiresAcceptance || order.trialNotice || order.card?.inspections?.length) {
    const state=trialState(order)
    if (state==='inspect') return {label:'带布待验收',role:'带布执行',color:'cyan'}
    if (state==='confirm') return {label:'验收待确认',role:'生产科',color:'purple'}
  }
  return stages[stage]
}

export function pendingProcessReview(order) {
  const stage=stageOf(order)
  if (!stage || order.review) return null
  if (stage==='lab') {
    return {method:'待判定',label:'待审核',color:stages.lab.color,detail:stages.lab.label}
  }
  const inspection=currentInspection(order)
  if (inspection?.confirmation==='通过') {
    return inspection.requiresProcessReview ? {method:'带布后审核',label:'待审核',color:'cyan'} : null
  }
  const requirements=orderColors(order).map((line,index)=>labColorValues(order,line,index).needsTrial)
  const {card}=order
  if (card || order.trialNotice || requirements.includes('是')) {
    const method='带布后审核'
    if (stage==='issue') return {method,label:'待开卡',color:'gold'}
    if (inspection) {
      return inspection.result==='不合格'
        ? {method,label:'待确认',color:'volcano',detail:'带布验收不合格'}
        : {method,label:'待确认',color:'purple'}
    }
    if (stage==='review') {
      const needsInspection=(card.requiresAcceptance || order.trialNotice || card.inspections?.length)
        && trialState(order)==='inspect'
      return {method,label:needsInspection?'待验收':'待审核',color:'cyan'}
    }
    return {method,label:'进行中',color:'processing',...(stage==='queued' && {detail:'待开始'})}
  }
  return canReviewWithoutTrial(order)
    ? {method:'直接审核',label:'待审核',color:'cyan'}
    : {method:'待判定',label:'待审核',color:'default',detail:'带布要求待确认'}
}

function trialProgress(order, colors) {
  const stage=stageOf(order)
  const state=trialState(order)
  const card=order.card
  if (card && (!card.orderId || card.orderId===order.id)) {
    const percent=card.finishedAt ? 100 : card.percent
    if (state==='done' || stage==='approved') return {label:'已完成',color:'green',percent}
    if (state==='confirm') return {label:'待工艺确认',color:'purple',percent}
    if (card.finishedAt) return {label:state==='inspect'?'待验收':'待工艺审核',color:'cyan',percent}
    if (!card.startedAt) return {label:'待开始',color:'blue',percent}
    return {label:'进行中',color:'processing',percent,detail:[card.id,trialOperation(card)].filter(Boolean).join(' · ')}
  }
  if (state==='notice') return {label:'待开卡',color:'gold'}
  if (order.lab?.decision==='通过' && colors.every(color=>color.needsTrial==='否')) return {label:'无需带布'}
  return {label:'未登记'}
}

function colorTracking(order, lines) {
  return lines.map((line,index)=>{
    // Prefer the audited choices for this color. A draft never counts as execution.
    const reviewed=order.lab?.decision==='通过' ? labColorValues(order,line,index) : line
    return {
      key:index, label:line.colorCode || line.color || '第 '+(index+1)+' 色',
      needsTrial:reviewed.needsTrial, sampleType:reviewed.sampleType,
      scheduledVatNo:String(line.scheduledVatNo ?? '').trim(),
    }
  })
}

const versionKey=source=>JSON.stringify([source.orderId,source.cardId,processPlanSignature({steps:source.details})])
const timestamp=value=>value && dayjs(value).isValid() ? dayjs(value).valueOf() : 0

function routeRecord(order,source,versions) {
  const recipeSteps=editableProcessSteps(source).filter(step=>usesRecipeProcess(step.name))
  const values=label=>recipeSteps.flatMap(step=>step.parameters.filter(item=>item.label===label).map(item=>item.setting))
  const version=versions.get(versionKey(source))
  return {...source,processVersion:version?.label || '',processKey:version?.key,reworked:version?.reworked,
    colorLabel:source.colorIndex!=null ? source.colorCode || source.color || '第 '+(source.colorIndex+1)+' 色'
      : unique(orderColors(order).map(line=>line.colorCode || line.color)).join(' / '),
    recipeNos:unique(values('配方').map(recipeNumber)),
    methods:unique(recipeSteps.flatMap(step=>step.parameters.filter(item=>isRecipeMethod(item.label)).map(item=>item.setting)))}
}

export function buildOrderTracking(orders,searchInfo,now=Date.now()) {
  const marksFor=order=>searchInfo.get(order.id)?.marks || []
  const sources=trialProcessSources(orders)
  const versions=new Map()
  for (const group of buildProcessLibrary(orders,marksFor,sources)) {
    for (const card of group.cards) versions.set(versionKey(card),{
      key:group.key,label:group.processNo+' '+group.version,reworked:card.reworked,
    })
  }
  const rows=orders.map(order=>{
    const issuedRecipe=recipeNumber(order.recipeNo)
    const colorLines=orderColors(order)
    const colorStages=colorTracking(order,colorLines)
    const flowGroups=colorFlowGroups(order,colorStages)
    const trialCards=trialCardViews(order).filter(view=>view.card && (!view.card.orderId || view.card.orderId===order.id))
      .map(view=>({card:view.card,progress:trialProgress(view,colorStages)}))
    const trial=trialCards.find(item=>!item.card.finishedAt)?.progress || trialCards[0]?.progress || trialProgress(order,colorStages)
    return {order,marks:marksFor(order),issuedRecipe,orderStatus:orderStatus(order),progress:orderProgress(order),colorStages,flowGroups,
      trialCards,tracking:{trial,...summarizeFlowProgress(flowGroups,now)},
      colors:unique(colorLines.map(line=>line.colorCode || line.color)),
      reported:timestamp(order.created || order.reportedAt),current:[],archived:[],accepted:[]}
  })
  const byId=new Map(rows.map(row=>[row.order.id,row]))
  for (const [key,records] of [['current',sources.cards],['archived',sources.history.filter(record=>record.sourceAction)],['accepted',sources.trials]]) {
    for (const source of records) {
      const row=byId.get(source.orderId)
      row[key].push(routeRecord(row.order,source,versions))
    }
  }
  for (const row of rows) {
    row.recipeNos=unique([row.issuedRecipe,...row.current.flatMap(route=>route.recipeNos)])
    row.keywords=[...(searchInfo.get(row.order.id)?.keywords || []),...row.recipeNos,
      ...row.current.flatMap(route=>[route.cardId,route.processVersion,...route.methods])]
      .filter(Boolean).map(value=>value.toLowerCase())
  }
  return rows
}

export function relatedPriorOrder(selected,row) {
  return row!==selected && row.marks.some(mark=>selected.marks.includes(mark)) &&
    (!selected.reported || !row.reported || row.reported<=selected.reported)
}

export function withFlowCardUsageRates(version) {
  const {uses}=version
  const reworkRate=uses.length ? uses.filter(use=>use.reworked).length/uses.length*100 : null
  const additionsRecorded=uses.length && uses.every(use=>Number.isInteger(use.additionCount) && use.additionCount>=0)
  const additionRate=additionsRecorded ? uses.filter(use=>use.additionCount>0).length/uses.length*100 : null
  return {...version,reworkRate,additionRate}
}
