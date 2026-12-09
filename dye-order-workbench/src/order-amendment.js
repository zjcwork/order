import {checks, colorFields, colorIssues, colorOrderFields, issuesFor, normalizeSampleType, orderColors, plannedOrderColors,
  reportColorKeys, reportedFabricSpecs, reportTime, referenceMarkFields} from './confirmation.js'
import {getFields, intakeColors} from './data.js'
import {canHandle} from './staff.js'
import {processingFields,processingRequirements,orderProcessingRows} from './order-report.js'

const fixedFabric = new Set(['fabric','width','widthUnit','weight','weightUnit','composition'])
const groups = checks.filter(group => group.key !== 'color')
const rowKeys = [...colorFields.map(field => field.key),...reportColorKeys,'shade']
const editableColorFields = colorFields.filter(field => field.key !== 'planQtyUnit')
const text = value => value == null ? '' : String(value).trim()

function canonical(field,value) {
  if (value == null || (typeof value === 'string' && !value.trim())) return null
  if (field.type === 'number') {
    const amount = typeof value === 'string' ? Number(value) : value
    if (!Number.isFinite(amount)) throw new Error('请核对' + field.label)
    return amount
  }
  if (typeof value !== 'string') throw new Error('请核对' + field.label)
  return value.trim()
}

function displayed(field,value) {
  if (field.formatValue) return text(field.formatValue(value))
  if (field.type === 'number' && text(value) && Number.isFinite(Number(value))) return String(Number(value))
  return text(value)
}

function applyFields(target,baseline,input,fields,prefix,changes) {
  const modified = new Set()
  for (const field of fields) {
    const key = field.key
    if (!Object.hasOwn(input,key)) continue
    if (input[key] === baseline[key]) continue
    const value = canonical(field,input[key])
    const before = displayed(field,baseline[key])
    const after = displayed(field,value)
    if (before === after) continue
    target[key] = value
    modified.add(key)
    changes.push({label:prefix + field.label,before,after})
  }
  return modified
}

function validateIssues(fields,nextIssues,previousIssues,modified,strict,prefix = '') {
  const invalid = nextIssues.filter(key => strict || modified.has(key) || !previousIssues.includes(key))
  if (invalid.length) {
    const labels = fields.filter(field => invalid.includes(field.key)).map(field => field.label)
    throw new Error('请核对' + prefix + labels.join('、'))
  }
}

const sameIdentity = (a,b) => text(a.color) === text(b.color) && text(a.colorCode) === text(b.colorCode)
const sameNonempty = (a,b) => Boolean(text(a)) && text(a) === text(b)

// Older color rows have no row ID. Match survivors before pairing renamed rows by position.
function matchRows(before,submitted) {
  if (before.length === submitted.length && before.every((row,index) => sameIdentity(row,submitted[index]))) {
    return {matches:[...before.keys()],removed:new Set()}
  }
  const unused = new Set(before.keys())
  const matches = submitted.map(() => -1)
  const comparableKeys = [...colorFields.map(field => field.key),...reportColorKeys]
  const comparisons = [
    (a,b) => sameIdentity(a,b) && comparableKeys.every(key => text(a[key]) === text(b[key])),
    sameIdentity,
    (a,b) => sameNonempty(a.colorCode,b.colorCode) || sameNonempty(a.color,b.color),
  ]
  for (const compare of comparisons) {
    submitted.forEach((row,index) => {
      if (matches[index] !== -1) return
      for (const oldIndex of unused) {
        if (!compare(before[oldIndex],row)) continue
        matches[index] = oldIndex
        unused.delete(oldIndex)
        break
      }
    })
  }
  submitted.forEach((_,index) => {
    if (matches[index] !== -1 || !unused.size) return
    const oldIndex = unused.has(index) ? index : unused.values().next().value
    matches[index] = oldIndex
    unused.delete(oldIndex)
  })
  return {matches,removed:unused}
}

function describeRow(row) {
  return colorFields.filter(field => text(row[field.key])).map(field => field.label + ' ' + text(row[field.key])).join('、')
}

function amendColors(previous,next,input,changes) {
  const first = Object.fromEntries(rowKeys.filter(key => Object.hasOwn(previous,key)).map(key => [key,previous[key]]))
  const before = [first,...(previous.otherColors || [])]
  const others = Object.hasOwn(input,'otherColors') ? input.otherColors : before.slice(1)
  if (!Array.isArray(others) || others.some(row => !row || typeof row !== 'object' || Array.isArray(row))) {
    throw new Error('请核对颜色明细')
  }
  const submitted = [{...first,...input},...others].map(row=>({...row,sampleType:normalizeSampleType(row.sampleType)}))
  const {matches,removed} = matchRows(before,submitted)
  const start = changes.length
  const modifiedByRow=[]
  const rows = submitted.map((inputRow,index) => {
    const source = before[matches[index]]
    const row = {...source,sampleType:normalizeSampleType(source?.sampleType)}
    const prefix = '颜色明细第 ' + (index + 1) + ' 行 · '
    const baseline = source ? orderColors({...source,qtyUnit:previous.qtyUnit})[0] : {}
    const modified = applyFields(row,baseline,inputRow,editableColorFields,prefix,source ? changes : [])
    if (row.rolls!=null && source?.rolls==null) {
      row.planQtyUnit=orderColors({...row,rolls:null,qtyUnit:previous.qtyUnit})[0].planQtyUnit
    }
    modifiedByRow.push(modified)
    if (!source) changes.push({label:'新增第 ' + (index + 1) + ' 行颜色',before:'',after:describeRow(row)})
    return row
  })
  const beforePlan=plannedOrderColors(previous)
  const afterPlan=plannedOrderColors({...next,...colorOrderFields(rows)})
  afterPlan.forEach((line,index)=>{
    const old=beforePlan[matches[index]]
    validateIssues(colorFields,colorIssues(line),old ? colorIssues(old) : [],modifiedByRow[index],
      Boolean(previous.checkVersion) || !old,'颜色明细第 '+(index+1)+' 行 · ')
  })
  for (const index of removed) {
    changes.push({label:'删除第 ' + (index + 1) + ' 行颜色',before:describeRow(before[index]),after:''})
  }
  const survivors = matches.filter(index => index >= 0)
  if (survivors.some((value,index) => index && value < survivors[index-1])) {
    const sequence = lines => lines.map(row => [row.colorCode,row.color].filter(Boolean).join(' ')).join(' / ')
    changes.push({label:'颜色明细顺序',before:sequence(before),after:sequence(rows)})
  }
  if (changes.length === start) return false
  const normalized = orderColors(intakeColors(colorOrderFields(rows),previous))
  rows.forEach((row,index) => {
    const source = before[matches[index]]
    if (!source || !sameIdentity(source,row)) row.shade = normalized[index].shade
  })
  for (const key of rowKeys) {
    if (Object.hasOwn(rows[0],key)) next[key] = rows[0][key]
    else delete next[key]
  }
  next.otherColors = rows.slice(1)
  return before.length !== rows.length || rows.some((row,index) => !sameIdentity(row,before[index]))
}

export function amendConfirmedOrder(previous,fields,reason,actor) {
  if (!canHandle(actor,'业务跟单员')) throw new Error('仅生产科或业务跟单员可修改已确认订单')
  if (previous?.status !== '已确认') throw new Error('仅可修改已确认订单')
  if (typeof actor.name !== 'string' || !actor.name.trim()) throw new Error('请填写经办人')
  if (typeof reason !== 'string' || !reason.trim()) throw new Error('请填写修改原因')
  const processing=Object.hasOwn(fields || {},'requirements') ? processingRequirements(fields.requirements) : null
  const input = {...fields,...(processing && {
    ...Object.fromEntries(Object.values(processingFields).map(key=>[key,null])),...processing,
  })}
  const next = {...previous}
  const changes = []
  const baseline = {...previous,...reportedFabricSpecs(previous),reportedAt:reportTime(previous)}
  applyFields(next,baseline,input,referenceMarkFields,'',changes)
  for (const group of groups) {
    const editable = group.fields.filter(field => !fixedFabric.has(field.key))
    const modified = applyFields(next,baseline,input,editable,'',changes)
    const current = {...baseline,...Object.fromEntries([...modified].map(key => [key,next[key]]))}
    validateIssues(group.fields,issuesFor(group,current),issuesFor(group,baseline),modified,Boolean(previous.checkVersion))
    if (modified.has('factoryDue')) next.due = next.factoryDue.slice(0,10)
  }
  const changedIdentity = amendColors(previous,next,input,changes)
  if(processing && JSON.stringify(previous.requirements || [])!==JSON.stringify(processing.requirements)) {
    const describe=rows=>rows.map(row=>[row.category,row.indicator,row.content].filter(Boolean).join(' · ')).join('\n')
    changes.push({label:'加工要求',before:describe(orderProcessingRows(previous)),after:describe(processing.requirements)})
    next.requirements=processing.requirements
  }
  if (!changes.length) throw new Error('请实际修改订单资料后保存')
  if (input.warpEdited===true) next.warpEdited=true
  if (changedIdentity) delete next.labDraft
  if (!previous.original) next.original = structuredClone(getFields(previous))
  const event = {action:'修改已确认订单',note:reason.trim(),time:new Date().toISOString(),
    by:actor.name.trim(),department:actor.role,changes}
  if (changedIdentity && previous.lab?.decision === '通过') {
    event.previousLab = structuredClone(previous.lab)
    next.lab = null
    if (previous.review?.method==='直接审核') {
      event.previousReview=structuredClone(previous.review)
      delete next.review
    }
  }
  next.history = [...(previous.history || []),event]
  return next
}
