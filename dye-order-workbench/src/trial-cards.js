import {orderColors} from './confirmation.js'
import {orderSearchInfo} from './order-query.js'
import {completionIndex, currentInspection} from './trial-cycle.js'
import {act, labColorValues, makeSteps, resetSteps, stageOf} from './workflow.js'
import {trialCardDetailRows} from './trial-card-details.js'
import dayjs from 'dayjs'

export function isCardOpenOverDay(openedAt,now=dayjs()) {
  return Boolean(openedAt && dayjs(openedAt).isValid() && dayjs(now).diff(dayjs(openedAt))>86400000)
}

export const inspectionItems = ['工艺','pH','带色','浆料','小样','烘干','套色','弹力','手感']

export function trialState(order) {
  const stage = stageOf(order)
  if (stage === 'issue') {
    const needsTrial=order.trialNotice || order.lab?.colors?.some(line=>line?.needsTrial==='是') ||
      orderColors(order).some((line,index)=>labColorValues(order,line,index).needsTrial==='是')
    return needsTrial ? 'notice' : null
  }
  if (!order.card || order.card.orderId !== order.id) return null
  if (stage === 'queued' || stage === 'running') return 'running'
  if (stage !== 'review' && stage !== 'approved') return null
  const record = currentInspection(order)
  if (record?.confirmation === '通过') return 'done'
  if (stage === 'approved' && !record && !order.card.requiresAcceptance) return null
  return record ? 'confirm' : 'inspect'
}

function requiredText(value, label) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('请填写' + label)
  return value.trim()
}

function numberValue(value, label) {
  if (typeof value === 'string' && value.trim()) value = Number(value)
  if (!Number.isFinite(value)) throw new Error('请填写有效的' + label)
  return value
}

function saveEvent(order, event, change) {
  return {...order,...change,history:[...(order.history || []),event]}
}

function snapshot(order, fields) {
  const {card} = order
  const requestedMarks = Array.isArray(fields.marks) ? fields.marks : []
  const resolved = [...new Set(requestedMarks.map(value => String(value ?? '').trim()).filter(Boolean))]
  const marks = resolved.length ? resolved : orderSearchInfo(order,new Map()).marks
  return structuredClone({
    orderId:order.id, cardId:card.id, cardTime:card.time, client:order.client,
    mark:marks.join(' / '), marks, fabric:order.fabric, orderType:order.orderType,
    color:order.color, colorCode:order.colorCode, colors:orderColors(order),
    owner:card.owner, due:card.due, plannedProcess:card.plannedProcess,
    actualProcess:card.actualProcess, steps:card.steps, startedAt:card.startedAt,
    finishedAt:card.finishedAt, completionIndex:completionIndex(order), result:card.result,
    notice:order.trialNotice, cut:order.trialNotice?.cut ?? card.cut,
    widthUnit:fields.widthUnit?.trim() || 'cm', orderWidth:order.width, orderWidthUnit:order.widthUnit,
  })
}

function replaceInspection(order, record) {
  return {...order.card, inspections:order.card.inspections.map(row => row.id === record.id ? record : row)}
}

function inspect(order, fields, event) {
  const width = numberValue(fields.width,'实测门幅')
  const ph = numberValue(fields.ph,'实测 pH')
  if (width <= 0) throw new Error('实测门幅须大于零')
  if (ph < 0 || ph > 14) throw new Error('实测 pH 须在 0 至 14 之间')
  const meterSample = fields.meterSample===undefined ? null : requiredText(fields.meterSample,'米样')
  const checks = {}
  for (const item of inspectionItems) {
    const checked = fields.checks?.[item]
    if (checked != null && typeof checked !== 'boolean') throw new Error('请核对验收项' + item)
    checks[item] = checked ?? null
  }
  if (!['合格','不合格'].includes(fields.result)) throw new Error('请选择验收结果')
  const records = order.card.inspections || []
  const record = {
    id:order.card.id + '-YS-' + (records.length + 1), time:event.time, by:event.by,
    width, ph, meterSample, checks, result:fields.result, note:event.note,
    confirmedAt:null, confirmedBy:null, confirmation:null, confirmationNote:'', printedAt:null, printedBy:null,
    snapshot:snapshot(order,fields),
  }
  return saveEvent(order,{...event,action:'登记带布验收',recordId:record.id,result:record.result},
    {card:{...order.card,requiresAcceptance:true,inspections:[...records,record]}})
}

function retryCard(order, actor, event) {
  const card = order.card
  const archived = {
    ...event,action:'重新带布',percent:card.percent,operation:card.operation,finishedAt:card.finishedAt,
    actualProcess:card.actualProcess,result:card.result,plannedProcess:card.plannedProcess,
    ...(card.steps && {steps:structuredClone(card.steps)}),
    ...(order.review && {review:structuredClone(order.review)}),
  }
  let resetCard
  if (card.finishedAt) {
    resetCard = act({...order,review:undefined},'rework',{note:event.note},actor,event.time).card
  } else {
    const steps = card.steps && resetSteps(card.steps)
    resetCard = {...card,...(steps && {steps}),percent:0,operation:'待复做',
      finishedAt:null,actualProcess:'',result:'',reworkNote:event.note}
  }
  const pending = currentInspection(order)
  if (pending && !pending.confirmation) {
    resetCard.inspections = replaceInspection(order,{...pending,supersededAt:event.time,
      supersededBy:event.by,retryNote:event.note}).inspections
    archived.recordId = pending.id
  }
  const next = saveEvent(order,archived,{card:{...resetCard,requiresAcceptance:true}})
  delete next.review
  return next
}

export function applyTrialAction(order, action, fields = {}, actor, time = new Date().toISOString(), orders = []) {
  const by = requiredText(actor?.name,'经办人')
  const card = order.card
  if (card && card.orderId !== order.id) throw new Error('带布卡与订单不匹配')
  const state = trialState(order)
  const note = fields.note?.trim() || ''
  const event = {time,by,department:actor.role,note,...(card && {cardId:card.id})}
  if (['retry','confirm','confirmProcess','saveConfirmationValues'].includes(action) && actor.role !== '生产科') throw new Error('此操作由生产科办理')
  switch (action) {
    case 'issueTrial':
      return act(order,action,{...fields,requiresAcceptance:true},actor,time,orders)
    case 'issue':
      if (state==='notice') return act(order,'issue',{...fields,requiresAcceptance:true},actor,time,orders)
      break
    case 'approveDirect':
      return act(order,action,fields,actor,time)
    case 'approve':
      if (state==='done' || !(card?.requiresAcceptance || order.trialNotice || card?.inspections?.length)) return act(order,action,fields,actor,time)
      break
    case 'notice': {
      if (stageOf(order) !== 'issue') break
      const quantity = numberValue(fields.quantity,'带布数量')
      if (quantity <= 0) throw new Error('带布数量须大于零')
      const unit = requiredText(fields.unit,'数量单位')
      const prev = order.trialNotice
      const cut = fields.cut ?? prev?.cut ?? false
      if (typeof cut !== 'boolean') throw new Error('请选择切布状态')
      if (prev?.quantity === quantity && prev.unit === unit && prev.cut === cut && prev.note === note) return order
      return saveEvent(order,{...event,action:prev ? '更新带布通知' : '新增带布通知',quantity,unit,cut},
        {trialNotice:{quantity,unit,cut,note,by,time}})
    }
    case 'cut': {
      if (state !== 'notice') break
      if (typeof fields.cut !== 'boolean') throw new Error('请选择切布状态')
      const notice = order.trialNotice || {quantity:null,unit:'',note:'',by:order.lab.by || by,time:order.lab.time || time}
      if ((notice.cut ?? false) === fields.cut) return order
      return saveEvent(order,{...event,action:fields.cut ? '登记已切布' : '撤销已切布'},
        {trialNotice:{...notice,cut:fields.cut}})
    }
    case 'inspect':
      if (state === 'inspect') return inspect(order,fields,event)
      break
    case 'saveConfirmationValues': {
      const inspection=currentInspection(order)
      if (state!=='confirm' || inspection?.id!==fields.recordId) break
      const values=fields.values
      const keys=new Set(trialCardDetailRows(inspection.snapshot || card).map(row=>row.key))
      if (!values || typeof values!=='object' || Array.isArray(values) ||
        Object.entries(values).some(([key,value])=>!keys.has(key) || typeof value!=='string')) {
        throw new Error('请核对工艺确认值')
      }
      const record={...inspection,confirmationValues:Object.fromEntries(
        Object.entries(values).map(([key,value])=>[key,value.trim()]))}
      return saveEvent(order,{...event,action:'保存工艺确认值',recordId:record.id},
        {card:replaceInspection(order,record)})
    }
    case 'confirm':
    case 'confirmProcess': {
      if (state !== 'confirm') break
      if (action!=='confirm' && fields.result!=='通过') throw new Error('请先通过本次工艺确认')
      if (!['通过','不通过'].includes(fields.result)) throw new Error('请选择确认结果')
      const inspection = currentInspection(order)
      const failed = fields.result === '不通过'
      if (!failed && inspection.result !== '合格') throw new Error('验收不合格，请退回重新带布')
      if (failed) requiredText(note,'退回原因')
      const record = {...inspection,confirmation:fields.result,confirmationNote:note,
        confirmedBy:by,confirmedAt:time}
      if (action!=='confirm') record.requiresProcessReview=true
      if (!failed && fields.steps!==undefined) record.confirmedSteps=makeSteps(fields.steps,false,by,time)
      const confirmed = saveEvent(order,{...event,action:'确认带布验收',recordId:record.id,result:record.confirmation},
        {card:replaceInspection(order,record)})
      return failed ? retryCard(confirmed,actor,event) : confirmed
    }
    case 'retry':
      if (!['running','inspect','confirm'].includes(state)) break
      requiredText(note,'重新带布原因')
      if (card.operation === '待复做' && card.percent === 0 && card.reworkNote === note) return order
      return retryCard(order,actor,event)
    case 'print': {
      const record = card?.inspections?.find(row => row.id === fields.recordId)
      if (!record) throw new Error('找不到本卡的验收记录')
      if (record.printedAt) return order
      return saveEvent(order,{...event,action:'打印带布验收记录',recordId:record.id},
        {card:replaceInspection(order,{...record,printedAt:time,printedBy:by})})
    }
  }
  throw new Error('当前环节无法办理此操作，请查看最新带布进度。')
}
