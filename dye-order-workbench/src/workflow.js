import { sampleTypeChoices, normalizeSampleType, colorOrderFields, orderColors, trialRequirementField, trialMetersField, validTrialMeters, requireTrialMeters } from './confirmation.js'
import { labDepths, labPalette } from './lab-palette.js'
import { currentInspection } from './trial-cycle.js'
import { owningOrder } from './trial-card-context.js'
import { canHandle } from './staff.js'
import dayjs from 'dayjs'

export const stages = {
  lab:      { label: '待化验室审核', role: '化验室', action: '审色', step: 0, color: 'purple' },
  issue:    { label: '待开带布卡', role: '生产科', action: '开卡', step: 1, color: 'gold' },
  queued:   { label: '带布待开始', role: '带布执行', action: '开始带布', step: 2, color: 'blue' },
  running:  { label: '带布进行中', role: '带布执行', action: '更新进度', step: 2, color: 'processing' },
  review:   { label: '待工艺审核', role: '生产科', action: '审工艺', step: 3, color: 'cyan' },
  approved: { label: '工艺已通过', role: '生产科', action: '查看', step: 4, color: 'green' },
}

export function stageOf(order) {
  if (order.status !== '已确认') return null
  if (order.lab?.decision !== '通过' && owningOrder(order)===order) return 'lab'
  if (!order.card) return order.review?.method==='直接审核' ? 'approved' : 'issue'
  if (order.review) return 'approved'
  if (order.card.finishedAt) return 'review'
  return order.card.startedAt ? 'running' : 'queued'
}

export function overdue(card, now = dayjs()) {
  return Boolean(card && !card.finishedAt && dayjs(card.due).endOf('day').isBefore(now))
}

const actions = {
  labEdit: ['lab', '暂存色号审核资料'],
  labPass: ['lab', '颜色与染料审核通过'],
  labReturn: ['lab', '审色退回补充'],
  issue: ['issue', '开立带布卡'],
  issueTrial: [Object.keys(stages), '开立带布卡', '生产科'],
  start: ['queued', '开始带布'],
  progress: ['running', '更新带布进度'],
  reportStep: ['running', '登记工序执行记录'],
  detailPlan: [['queued', 'running'], '补录旧卡工序明细', '生产科'],
  finish: ['running', '登记带布完工'],
  rework: ['review', '工艺审核退回原卡复做'],
  approve: ['review', '订单工艺审核通过'],
  approveDirect: ['issue', '订单工艺审核通过，转待排产'],
}

export const dyeOptions=['活性染料','分散染料','分散＋活性染料','酸性染料','直接染料','还原染料','硫化染料']
export const labFields=[
  {key:'shade',title:'颜色',width:130},
  {key:'depth',title:'深浅',width:100,options:labDepths},
  {key:'dye',title:'染料',width:146,options:dyeOptions},
  {key:'sampleType',title:'打样类型',width:108,options:sampleTypeChoices},
  {key:trialRequirementField.key,title:trialRequirementField.label,width:123,options:trialRequirementField.choices,control:'radio'},
  {key:'meterSample',title:'米样',width:164,options:['半米样','5米样'],control:'radio'},
]

export function labColorValues(order,line,index) {
  const passed=order.lab?.decision==='通过'
  const record=passed?order.lab.colors?.[index]:order.labDraft?.[index]
  const match=record && record.colorCode===line.colorCode && record.color===line.color ? record : {}
  const legacyDye=passed && !order.lab.colors && index===0 ? order.lab.dye : undefined
  const values={colorCode:line.colorCode,shade:line.shade,depth:line.depth,
    dye:legacyDye || line.requestedDye,...(line.needsTrial && {needsTrial:line.needsTrial}),
    ...(line.needsTrial==='是' && line.trialMeters!=null && {trialMeters:line.trialMeters}),
    ...match,color:match.paletteName || line.color,
    sampleType:normalizeSampleType(match.sampleType,normalizeSampleType(line.sampleType))}
  if(values.needsTrial!=='是') delete values.trialMeters
  return values
}

export function canReviewWithoutTrial(order) {
  return stageOf(order)==='issue' && !order.trialNotice && !order.review &&
    orderColors(order).every((line,index)=>labColorValues(order,line,index).needsTrial==='否')
}

export function copySampleCodes(order) {
  if(!order) return []
  return [...new Set(orderColors(order).map(line=>line.colorCode?.trim()).filter(Boolean))]
}

function referenceCodes(orders,orderId,referenceId) {
  return referenceId && referenceId!==orderId
    ? copySampleCodes(orders.find(order=>order.id===referenceId)) : []
}

function required(value, label) {
  const result = typeof value === 'string' ? value.trim() : ''
  if (!result) throw new Error('请填写' + label)
  return result
}

function stepReport(percent, actual, minimum = 0) {
  if (!Number.isInteger(percent) || percent < minimum || percent > 100) {
    throw new Error('工序进度须为 ' + minimum + ' 至 100 的整数')
  }
  const text = actual?.trim() || ''
  if (percent === 100) required(text, '该工序的实际工艺')
  return {percent, actual: text}
}

export function makeSteps(plan, importing, by, time) {
  if (!Array.isArray(plan) || !plan.length) throw new Error('请至少填写一道工序')
  return plan.map((row, i) => {
    const name = required(row?.name, '第 ' + (i + 1) + ' 道工序名称')
    const planned = required(row.planned, name + '的拟用工艺')
    const report = importing ? stepReport(row.percent ?? 0, row.actual) : {percent: 0, actual: ''}
    const parameters=Array.isArray(row.parameters) ? row.parameters.map(item=>Object.fromEntries(
      ['label','setting','finishedItem','finishedSetting'].map(key=>[key,String(item?.[key] || '').trim()]))) : undefined
    return {id: 'step-' + (i + 1), name, planned, ...report,
      ...(parameters ? {parameters} : {}),
      ...(report.percent || report.actual ? {by, time} : {})}
  })
}

export function processText(steps, field) {
  return steps.map((s, i) => (i + 1) + '. ' + s.name + '：' + s[field]).join('\n')
}

export function stepsComplete(steps) {
  return Boolean(steps?.length && steps.every(step => step.percent === 100 && step.actual?.trim()))
}

export function resetSteps(steps) {
  return steps.map(({actual,percent,by,time,...plan})=>({...plan,percent:0,actual:''}))
}

function rollup(steps) {
  const active = steps.find(step => step.percent > 0 && step.percent < 100)
  const next = active || steps.find(step => step.percent < 100)
  return {
    percent: Math.floor(steps.reduce((sum, step) => sum + step.percent, 0) / steps.length),
    operation: next ? next.name : '待登记完工',
  }
}

function actualRoute(card) {
  if (!stepsComplete(card.steps)) throw new Error('请先逐道完成工序并登记实际工艺')
  return processText(card.steps, 'actual')
}

export function act(order, action, fields, actor, time = new Date().toISOString(), orders = []) {
  const stage = stageOf(order)
  const [allowed, title, overrideRole] = actions[action] || []
  if (!stage || !(Array.isArray(allowed) ? allowed.includes(stage) : allowed === stage)) throw new Error('当前环节无法办理此操作，请查看最新订单进度。')
  const department = overrideRole || stages[stage].role
  if (!canHandle(actor,department)) throw new Error('当前岗位无法办理，请联系' + department)
  const by = required(actor.name, '经办人')
  const note = fields.note?.trim() || ''
  const event = { time, by, department: actor.role, action: title, note }
  const next = { ...order, history: [...(order.history || []), event] }
  const card = order.card
  if (card && card.orderId !== order.id) throw new Error('带布卡与订单不匹配')
  if (card) event.cardId = card.id

  switch (action) {
    case 'labEdit': {
      const {index,key,value}=fields
      const line=orderColors(order)[index]
      const named=key==='paletteName'
      const detailTitle={trialMeters:trialMetersField.label,copyOrderId:'参照订单',copyColorCode:'参照色号',copySampleReference:'抄样参照'}[key]
      const field=detailTitle?{title:detailTitle}:labFields.find(item=>item.key===(named?'shade':key))
      if(!Number.isInteger(index) || !line || !field) throw new Error('请核对色号和审核字段')
      const previous=labColorValues(order,line,index)
      let update={[key]:value}
      let before=previous[key],after=value
      if(named) {
        const card=labPalette.find(option=>option.name===value)
        if(!card) throw new Error('请选择已有色卡')
        if(previous.paletteName===value && previous.depth===card.depth && previous.shade===card.shade) return order
        update={paletteName:card.name,shade:card.shade,depth:card.depth}
        before=[previous.color,previous.depth].filter(Boolean).join(' / ')
        after=card.name+' / '+card.depth
      } else if(key==='copySampleReference') {
        if(previous.sampleType!=='抄样') throw new Error('请先选择抄样')
        const copyOrderId=required(value?.copyOrderId,'参照订单')
        const copyColorCode=required(value?.copyColorCode,'参照色号')
        const codes=referenceCodes(orders,order.id,copyOrderId)
        if(!codes.length) throw new Error('请选择有色号的其他参照订单')
        if(!codes.includes(copyColorCode)) throw new Error('请选择该参照订单的色号')
        if(previous.copyOrderId===copyOrderId && previous.copyColorCode===copyColorCode) return order
        update={copyOrderId,copyColorCode}
        before=[previous.copyOrderId,previous.copyColorCode].filter(Boolean).join(' · ')
        after=[copyOrderId,copyColorCode].join(' · ')
      } else if(key==='copyOrderId' || key==='copyColorCode') {
        if(previous.sampleType!=='抄样') throw new Error('请先选择抄样')
        const codes=referenceCodes(orders,order.id,key==='copyOrderId'?value:previous.copyOrderId)
        if(key==='copyOrderId' && !codes.length) throw new Error('请选择有色号的其他参照订单')
        if(key==='copyColorCode' && !codes.includes(value)) throw new Error('请选择该参照订单的色号')
        if(before===value) return order
        if(key==='copyOrderId') update.copyColorCode=null
      } else if(key==='trialMeters') {
        if(previous.needsTrial!=='是') throw new Error('请先选择需要带布')
        if(value!==null && !validTrialMeters(value)) throw new Error('带布米数须大于零')
        if((before ?? null)===value) return order
      } else {
        if(key==='shade' ? !/^#[0-9a-f]{6}$/i.test(value) : !field.options.includes(value)) throw new Error('请核对'+field.title)
        if(before===value) return order
        if(key==='needsTrial' && value==='否') update.trialMeters=null
        if(key==='sampleType' && before==='抄样') Object.assign(update,{copyOrderId:null,copyColorCode:null})
      }
      const drafts=[...(order.labDraft||[])]
      const current=drafts[index]
      drafts[index]={...(current?.color===line.color && current?.colorCode===line.colorCode?current:{}),
        color:line.color,colorCode:line.colorCode,...update}
      if(key==='shade') delete drafts[index].paletteName
      next.labDraft=drafts
      event.note=[line.colorCode || '第 '+(index+1)+' 色',field.title,(before || '未填写')+' → '+(after ?? '未填写')].join(' · ')
      break
    }
    case 'labPass': {
      const lines=orderColors(order)
      const colors=lines.map((line,i)=>({
        ...labColorValues(order,line,i),
        dye:required(lines.length>1?fields.dyes?.[i]:fields.dye,'染料类型'),
      }))
      requireTrialMeters(colors)
      colors.forEach((line,index)=>{
        if(line.sampleType==='抄样' && !referenceCodes(orders,order.id,line.copyOrderId).includes(line.copyColorCode)) {
          throw new Error('请为'+(line.colorCode || '第 '+(index+1)+' 色')+'选择抄样的参照订单和色号')
        }
      })
      if(order.labDraft) {
        const updated=lines.map((line,i)=>({...line,color:colors[i].color,shade:colors[i].shade,depth:colors[i].depth,sampleType:colors[i].sampleType}))
        Object.assign(next,colorOrderFields(updated))
        delete next.labDraft
      }
      const dye=[...new Set(colors.map(line=>line.dye))].join(' / ')
      next.lab = {decision:'通过',dye,color:next.color,colorCode:next.colorCode,colors,note,time,by}
      event.dye=dye
      break
    }
    case 'labReturn':
      required(note, '退回原因')
      delete next.labDraft
      next.lab = { decision: '退回', note, time, by }
      next.status = '待补充'
      break
    case 'issue':
    case 'issueTrial': {
      if (action==='issue' && card) throw new Error('此订单已有带布卡')
      const due = required(fields.due, '计划完成日期')
      if (!dayjs(due).isValid() || dayjs(due).format('YYYY-MM-DD') !== due) throw new Error('计划完成日期无效')
      let steps = fields.colorPlans===undefined && fields.steps!==undefined ? makeSteps(fields.steps, false, by, time) : null
      if (fields.colorPlans !== undefined) {
        const colors=orderColors(order)
        if (!Array.isArray(fields.colorPlans) || fields.colorPlans.length!==colors.length)
          throw new Error('请为每个色号分别选择工艺')
        steps=colors.flatMap((line,index)=>{
          const plan=fields.colorPlans[index]
          if (plan?.colorIndex!==index || plan.colorCode!==(line.colorCode || '') || plan.color!==(line.color || ''))
            throw new Error('色号资料已变化，请重新选择工艺')
          return makeSteps(plan.steps,false,by,time).map(step=>({...step,processName:step.name,
            name:(line.colorCode || '第 '+(index+1)+' 色')+' · '+step.name,
            colorIndex:index,colorCode:line.colorCode || '',color:line.color || ''}))
        }).map((step,index)=>({...step,id:'step-'+(index+1)}))
      }
      if(Array.isArray(fields.scheduledVats)) {
        const lines=orderColors(order).map((line,i)=>Object.hasOwn(fields.scheduledVats,i)
          ? {...line,scheduledVatNo:fields.scheduledVats[i]?.trim() || null} : line)
        Object.assign(next,colorOrderFields(lines))
      }
      let id = 'DB-' + order.id.replace(/^DY-/, '')
      if (action==='issueTrial') {
        const prefix='T'+dayjs(time).format('YYMMDD')
        const issued=new Set([...orders,order].flatMap(row=>[row.card?.id,...(row.additionalTrials || []).map(entry=>entry.card.id)]))
        let sequence=1
        while (issued.has(prefix+String(sequence).padStart(3,'0'))) sequence++
        id=prefix+String(sequence).padStart(3,'0')
      }
      const issuedCard = {
        id, orderId: order.id, time, by,
        owner: required(fields.owner, '带布负责人'), due,
        plannedProcess: steps ? processText(steps, 'planned') : required(fields.plannedProcess, '拟用工艺'),
        ...((fields.requiresAcceptance || order.trialNotice || order.lab?.colors?.some(line=>line.needsTrial==='是')) && {requiresAcceptance:true}),
        ...(steps ? {steps} : {}), percent: 0, operation: '待开始',
      }
      if (action==='issueTrial' && (card || order.review)) {
        next.additionalTrials=[...(order.additionalTrials || []),{card:issuedCard}]
      } else next.card=issuedCard
      event.cardId=id
      break
    }
    case 'detailPlan': {
      if (card.steps) throw new Error('此卡已登记工序计划')
      const steps = makeSteps(fields.steps, stage === 'running', by, time)
      const legacy = {plannedProcess: card.plannedProcess, operation: card.operation, percent: card.percent}
      next.card = {...card, legacy, steps, plannedProcess: processText(steps, 'planned')}
      if (stage === 'running') Object.assign(next.card, rollup(steps))
      event.steps = steps.map(step => ({...step}))
      break
    }
    case 'start':
      next.card = { ...card, startedAt: time, operation: card.steps?.[0]?.name || '已开始' }
      break
    case 'reportStep': {
      const index = card.steps?.findIndex(step => step.id === fields.stepId) ?? -1
      if (index < 0) throw new Error('找不到本卡上的工序')
      const step = card.steps[index]
      const report = stepReport(fields.percent, fields.actual, step.percent)
      const steps = card.steps.map((s, i) => i === index ? {...s, ...report, by, time} : s)
      next.card = {...card, steps, ...rollup(steps)}
      Object.assign(event, {stepId: step.id, operation: (index + 1) + '. ' + step.name,
        percent: report.percent, actualProcess: report.actual})
      break
    }
    case 'progress': {
      if (card.steps) throw new Error('请按工序登记进度')
      const percent = fields.percent
      if (!Number.isInteger(percent) || percent < card.percent || percent > 99) {
        throw new Error('进行中的进度须为 ' + card.percent + ' 至 99 的整数，完工后自动计为 100%')
      }
      const operation = required(fields.operation, '当前工序')
      next.card = { ...card, percent, operation }
      Object.assign(event, { percent, operation })
      break
    }
    case 'finish': {
      const actualProcess = card.steps ? actualRoute(card) : required(fields.actualProcess, '带布实际工艺')
      const result = required(fields.result, '带布结果')
      next.card = { ...card, percent: 100, operation: '已完工', finishedAt: time, actualProcess, result }
      Object.assign(event, { actualProcess, result })
      break
    }
    case 'rework': {
      required(note, '复做原因')
      Object.assign(event, { actualProcess: card.actualProcess, result: card.result })
      if (card.steps) event.steps = card.steps.map(step => ({...step}))
      next.card = { ...card,
        ...(card.steps ? {steps: resetSteps(card.steps)} : {}),
        percent: 0, operation: '待复做', finishedAt: null, actualProcess: '', result: '', reworkNote: note }
      const inspection = currentInspection(order)
      if (inspection && !inspection.confirmation) {
        next.card.inspections = card.inspections.map(record=>record.id===inspection.id
          ? {...record,supersededAt:time,supersededBy:by,retryNote:note} : record)
      }
      break
    }
    case 'approve': {
      const record=currentInspection(order)
      const confirmedSteps=record?.confirmation==='通过' && record.confirmedSteps
      const steps=confirmedSteps || card.steps
      const process=confirmedSteps ? processText(confirmedSteps,'planned') :
        card.steps ? actualRoute(card) : required(card.actualProcess,'完工卡上的实际工艺')
      next.review={cardId:card.id,process,...(steps && {steps:structuredClone(steps)}),time,by,note}
      if (confirmedSteps) event.plannedProcess=process
      else event.actualProcess=process
      break
    }
    case 'approveDirect': {
      if (!canReviewWithoutTrial(order)) throw new Error('请先确认订单的所有色号均无需带布')
      const steps=makeSteps(fields.steps,false,by,time)
      next.review={method:'直接审核',process:processText(steps,'planned'),steps,time,by,note}
      event.plannedProcess=next.review.process
      break
    }
  }
  return next
}

export function eventDetail(event) {
  if(event.changes?.length) {
    return ['变更原因：'+event.note,...event.changes.map(change=>
      change.label+'：'+(change.before || '未填写')+' → '+(change.after || '未填写'))].join('\n')
  }
  return [
    event.cardId, event.dye, event.operation,
    Number.isInteger(event.percent) ? event.percent + '%' : '',
    event.actualProcess || event.plannedProcess, event.result, event.note,
  ].filter(Boolean).join(' · ')
}
