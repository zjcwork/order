import dayjs from 'dayjs'
import {colorOrderFields, reportedFabricSpecs, timeFormat} from './confirmation.js'
import {validateAllocations} from './warehouse.js'

export const orderTypes = ['正常订单','试样单','厂外重修','厂外改染']

const fabricKeys = ['fabric','width','widthUnit','weight','weightUnit']
const lotKeys = ['id','unit','client','sales','mark','receipt','receivedAt','storedAt','type','receiver','team',
  'spec','composition','warp','weft','location','packaging','packs','rolls','meters','yards','length','lengthUnit',
  'rollsPerPack','metersPerRoll']
export const processingFields = {
  手感要求:'handle', 包装要求:'packagingRequirement', 烧毛要求:'pretreatment', 丝光要求:'pretreatment',
  磨毛要求:'finish', 拉毛要求:'finish', 后整理要求:'finish',前道要求:'pretreatment',
}
const text = value => typeof value === 'string' ? value.trim() : ''
const blank = value => value == null || (typeof value === 'string' && !value.trim())

function numeric(value) {
  if (typeof value === 'number') return value
  return typeof value === 'string' && value.trim() ? Number(value) : NaN
}

function requiredText(value,label) {
  const cleaned = text(value)
  if (!cleaned) throw new Error('请填写' + label)
  return cleaned
}

export function sameReportFabric(a,b) {
  const first = reportedFabricSpecs(a)
  const second = reportedFabricSpecs(b)
  return fabricKeys.every(key => first[key] != null && first[key] === second[key])
}

function reportStock(draft,lots,orders,client) {
  if (!Array.isArray(draft.allocations) || !draft.allocations.length) throw new Error('请至少选择一个已入库的坯布批次')
  const allocations = draft.allocations.map(line => ({lotId:text(line?.lotId), quantity:numeric(line?.quantity)}))
  const byId = new Map(lots.map(lot => [lot.id,lot]))
  const selected = allocations.map(line => byId.get(line.lotId))
  const first = selected[0]
  validateAllocations({client,fabric:first?.fabric,allocations},lots,orders)
  if (selected.some(lot => !sameReportFabric(first,lot))) throw new Error('所选批次的品名、白坯门幅和克重及其单位须一致')
  const specs = reportedFabricSpecs(first)
  const composition = text(first.composition)
  if (composition && selected.every(lot => text(lot.composition) === composition)) specs.composition = composition
  const reportLots = selected.map((lot,index) => ({
    ...Object.fromEntries(lotKeys.filter(key => lot[key] != null).map(key => [key,lot[key]])),
    ...reportedFabricSpecs(lot), receivedQuantity:lot.quantity, quantity:allocations[index].quantity,
  }))
  return {...specs,allocations,reportLots}
}

function colorLine(row,index) {
  const label = '第 ' + (index + 1) + ' 行'
  const color = requiredText(row?.color,label + '颜色')
  const colorVats = numeric(row.colorVats)
  const reportedRolls = numeric(row.reportedRolls)
  const reportedMeters = numeric(row.reportedMeters)
  if (!Number.isSafeInteger(colorVats) || colorVats < 1) throw new Error(label + '缸数须为正整数')
  for (const [amount,name] of [[reportedRolls,'匹数'],[reportedMeters,'米数']]) {
    if (!Number.isFinite(amount) || amount <= 0) throw new Error(label + name + '须大于零')
  }
  return {color,colorCode:text(row.colorCode), fullProcess:row.fullProcess !== false, requestedDye:text(row.requestedDye),
    ...(text(row.referenceOrder) && {referenceOrder:text(row.referenceOrder)}),
    sampleType:text(row.sampleType), colorNote:text(row.colorNote), colorVats,reportedRolls,reportedMeters,
    colorRolls:reportedMeters, colorQtyUnit:'米', vats:colorVats, rolls:reportedMeters, planQtyUnit:'米'}
}

function finishedRange(draft,name,label,units) {
  const minimumKey = name + 'Min'
  const maximumKey = name + 'Max'
  const field = name === 'width' ? 'finishedWidth' : 'finishedWeight'
  const unitKey = field + 'Unit'
  const lower = blank(draft[minimumKey]) ? null : numeric(draft[minimumKey])
  const upper = blank(draft[maximumKey]) ? null : numeric(draft[maximumKey])
  if (lower == null && upper == null) return {}
  if ([lower,upper].some(value => value != null && (!Number.isFinite(value) || value < 0))) {
    throw new Error(label + '范围须为非负数')
  }
  if (lower != null && upper != null && lower > upper) throw new Error(label + '下限不能超过上限')
  const unit = text(draft[unitKey]) || units[0]
  if (!units.includes(unit)) throw new Error('请选择有效的' + label + '单位')
  let range
  if (lower == null) range = '≤ ' + upper
  else if (upper == null) range = '≥ ' + lower
  else range = lower === upper ? String(lower) : lower + '–' + upper
  return {...(lower != null && {[minimumKey]:lower}), ...(upper != null && {[maximumKey]:upper}),
    [unitKey]:unit, [field]:range + ' ' + unit}
}

export function processingRequirements(rows = []) {
  if(!Array.isArray(rows)) throw new Error('请核对加工要求')
  const requirements = rows.map(row => ({
    category:requiredText(row?.category,'要求类别'), indicator:requiredText(row?.indicator,'要求指标'), content:text(row?.content),
  }))
  const groups = new Map()
  for (const row of requirements) {
    if (!Object.hasOwn(processingFields,row.category)) continue
    const field = processingFields[row.category]
    if (!groups.has(field)) groups.set(field,[])
    groups.get(field).push([row.indicator,row.content].filter(Boolean).join('：'))
  }
  const processing = Object.fromEntries(Array.from(groups,([field,lines]) => [field,lines.join('；')]))
  return {...processing,requirements}
}

export function orderProcessingRows(values) {
  const rows=(values.requirements || []).map(row=>({...row}))
  const represented=new Set(rows.map(row=>processingFields[row.category]))
  for(const [key,category] of [['handle','手感要求'],['packagingRequirement','包装要求'],['pretreatment','前道要求'],['finish','后整理要求']]) {
    if(!represented.has(key) && text(values[key])) rows.push({category,indicator:text(values[key]),content:''})
  }
  return rows
}

export function buildOrderReport(draft,lots,orders) {
  if (!orderTypes.includes(draft.orderType)) throw new Error('请选择订单类型')
  const sales = requiredText(draft.sales,'业务员')
  const client = requiredText(draft.client,'客户')
  const stock = reportStock(draft,lots,orders,client)
  if (!Array.isArray(draft.colors) || !draft.colors.length) throw new Error('请至少填写一行颜色明细')
  const colors = draft.colors.map(colorLine)
  const quantity = Number(colors.reduce((sum,row) => sum + row.reportedMeters,0).toPrecision(15))
  if (!Number.isFinite(quantity) || quantity < 0.01 || quantity > 99999999) {
    throw new Error('各颜色米数合计的订单数量须在 0.01 到 99999999 米之间')
  }
  const clientDue = text(draft.clientDue)
  if (!blank(draft.clientDue) && (!/^\d{4}-\d{2}-\d{2}$/.test(clientDue) || dayjs(clientDue).format('YYYY-MM-DD') !== clientDue)) {
    throw new Error('请填写有效的期望交期日期')
  }
  return {reportVersion:1,checkVersion:1,orderType:draft.orderType,sales,client,reportedAt:dayjs().format(timeFormat),
    ...stock, ...finishedRange(draft,'width','成品门幅',['cm','英寸','全幅','半幅']),
    ...finishedRange(draft,'weight','成品克重',['g/m²','g/m']),
    shrinkage:blank(draft.shrinkage) ? '' : String(draft.shrinkage).trim(),
    shrinkageText:text(draft.shrinkageText),finishedSize:text(draft.finishedSize), ...(clientDue && {clientDue}),
    ...colorOrderFields(colors), qty:quantity,qtyUnit:'米', ...processingRequirements(draft.requirements)}
}
