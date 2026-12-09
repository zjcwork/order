import dayjs from 'dayjs'
import {units, validateReceiptHeader} from './warehouse.js'

const headerKeys = ['type','sales','client','team','receiver','driver','plate']
const lineKeys = ['unit','quantity','packs','rolls','meters','yards','mark','location','packaging','spec','length','lengthUnit','rollsPerPack','metersPerRoll','note']
export const receiptAmountField = {件:'packs', 匹:'rolls', 米:'meters', 码:'yards'}
export const requiredReceiptUnits = {件:['件','米'], 匹:['匹','米'], 米:['米'], 码:['码']}
const present = value => typeof value === 'string' && value.trim().length > 0
const receiptSalesRoster = ['赵玉琴','朱建深','朱建军','项峰','高建海','陆建林','任建明','施建国']

export function receiptSalesNames(lots, existingNames) {
  const names = [...receiptSalesRoster, ...existingNames, ...lots.map(lot => lot.sales)]
  return [...new Set(names.filter(present).map(name => name.trim()))]
}

function selectedFields(source, keys) {
  return Object.fromEntries(keys.filter(key => Object.hasOwn(source, key)).map(key => {
    const value = source[key]
    return [key, typeof value === 'string' ? value.trim() : value]
  }))
}

function numeric(value) {
  if (value == null || (typeof value === 'string' && !value.trim())) return null
  return typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN
}

export function roundReceiptEntry(line) {
  const result = {...line}
  for (const field of ['rolls','meters','rollsPerPack','metersPerRoll']) {
    const value = numeric(line[field])
    if (Number.isFinite(value) && value >= 0) result[field] = Math.round(value)
  }
  return result
}

function measure(line, unit) {
  const key = receiptAmountField[unit]
  if (Object.hasOwn(line, key)) return numeric(line[key])
  return line.unit === unit ? numeric(line.quantity) : null
}

export function receiptTotals(lines) {
  const values = []
  for (const unit of units) {
    let total = 0
    for (const line of lines) {
      const amount = measure(line, unit)
      if (Number.isFinite(amount) && amount > 0) total += Math.round(amount * 10000)
    }
    if (total > 0) values.push(total / 10000 + ' ' + unit)
  }
  return values.join(' / ') || '—'
}

export function receiptQuantity(line) {
  return receiptTotals([line])
}

export function receiptNumbers(lots, at = new Date().toISOString()) {
  const date = dayjs(at).format('YYMMDD')
  const lotPrefix = 'B' + date
  const receiptPrefix = 'IA' + date
  function next(key, prefix) {
    let largest = 0
    for (const lot of lots) {
      if (!lot[key]?.startsWith(prefix)) continue
      const suffix = lot[key].slice(prefix.length)
      if (/^\d+$/.test(suffix)) largest = Math.max(largest, Number(suffix))
    }
    return largest + 1
  }
  return {receipt:receiptPrefix + String(next('receipt', receiptPrefix)).padStart(4,'0'), firstLotNumber:next('id',lotPrefix), lotPrefix}
}

function editableReceipt(lots, expectedLines) {
  const receipt = expectedLines?.[0]?.receipt
  const changed = () => new Error('收货单已更新或删除，请重新打开后办理')
  if (!receipt) throw changed()
  const current = lots.filter(row => row.receipt === receipt)
  const snapshots = new Map(expectedLines.map(row => [row.id,row]))
  if (current.length !== expectedLines.length || current.length !== snapshots.size ||
      current.some(row => JSON.stringify(row) !== JSON.stringify(snapshots.get(row.id)))) throw changed()
  if (current.some(row => row.storedAt)) throw new Error('收货单含已入库批次，无法修改或删除')
  return current
}

function normalizeAmounts(row, status, old) {
  if (!units.includes(row.unit)) throw new Error('请选择实收单位')
  const amounts = Object.fromEntries(units.map(unit => [unit, measure(row,unit)]))
  for (const unit of units) {
    const key = receiptAmountField[unit]
    if ((unit === '件' || unit === '匹') && unit !== row.unit) {
      // Keep previously recorded secondary counts on an unchanged, confirmed historical receipt.
      if (old?.unit === row.unit && old.receiptStatus !== 'pending' && old[key] != null) row[key] = old[key]
      else delete row[key]
      continue
    }
    const amount = amounts[unit]
    if (amount == null) continue
    if (!Number.isFinite(amount) || amount < 0 || Number(amount.toFixed(4)) !== amount)
      throw new Error('请填写有效的数量，最多四位小数')
    row[key] = amount
  }
  row.quantity = amounts[row.unit]
  if (status === 'received' && !(row.quantity > 0))
    throw new Error('请逐行填写所选实收单位对应的数量，数量须大于零')
  if (status === 'received' && requiredReceiptUnits[row.unit].includes('米') && !(amounts['米'] > 0))
    throw new Error('请逐行填写大于零的实收米数')
}

export function saveReceipt(lots, expectedLines, header, lines, status, at = new Date().toISOString()) {
  if (!['pending','received'].includes(status)) throw new Error('请选择有效的收货状态')
  const previous = expectedLines === null ? [] : editableReceipt(lots, expectedLines)
  const first = previous[0]
  if (status === 'pending' && previous.some(row => row.receiptStatus !== 'pending'))
    throw new Error('已收货的单据无法改为待收货')
  const fields = selectedFields(header, headerKeys)
  const receiptHeader = {...selectedFields(first || {},headerKeys), ...fields}
  if (status === 'received') validateReceiptHeader(receiptHeader)
  if (!Array.isArray(lines) || (!lines.length && (status === 'received' || first)))
    throw new Error('请至少保留一行收货明细')

  const numbers = receiptNumbers(lots, at)
  let nextLot = numbers.firstLotNumber
  const receipt = first?.receipt || numbers.receipt
  const remaining = new Map(previous.map(row => [row.id,row]))
  const receivedAt = status === 'pending' ? null : first?.receivedAt || at
  const rows = (lines.length ? lines : [{}]).map(line => {
    const old = remaining.get(line.id)
    if (line.id && !old) throw new Error('批次重复或不属于此收货单，请重新打开后办理')
    if (old) remaining.delete(old.id)
    const edited = selectedFields(line,lineKeys)
    const row = {...old, ...receiptHeader, ...edited}
    // Inbound staff can correct the customer per batch. Keep those corrections on an unrelated receipt edit.
    if (old && receiptHeader.client === first.client && present(old.client)) row.client = old.client.trim()
    if (old && edited.unit && edited.unit !== old.unit) {
      const oldField = receiptAmountField[old.unit]
      if (oldField && !Object.hasOwn(row,oldField)) row[oldField] = old.quantity
      row.quantity = null
    }
    // Legacy yard forms edit quantity directly. On a unit switch it may still hold the previous unit's amount.
    if (old && row.unit === '码' && Object.hasOwn(edited,'quantity')) {
      const updatedYards = Object.hasOwn(edited,'yards') && numeric(edited.yards) !== measure(old,'码')
      const updatedQuantity = numeric(edited.quantity) !== numeric(old.quantity)
      if (!updatedYards && updatedQuantity && (old.unit === '码' || numeric(edited.quantity) != null))
        row.yards = edited.quantity
    }
    if (row.unit == null && status === 'pending') row.unit = '匹'
    normalizeAmounts(row,status,old)
    return {...row, id:old?.id || numbers.lotPrefix + String(nextLot++).padStart(4,'0'), receipt,
      receiptStatus:status, createdAt:old?.createdAt || first?.createdAt || first?.receivedAt || at,
      receivedAt:status === 'received' ? old?.receivedAt || receivedAt : null, returns:old?.returns || []}
  })
  if (status === 'pending' && !['sales','client','driver','plate'].some(key => present(receiptHeader[key])) &&
      !rows.some(row => ['mark','location','spec','note'].some(key => present(row[key])) || units.some(unit => measure(row,unit) > 0)))
    throw new Error('请填写业务员、客户或收货明细后保存待收货单')
  return [...rows, ...lots.filter(row => row.receipt !== receipt)]
}

export function deleteReceipt(lots, expectedLines) {
  const [first] = editableReceipt(lots, expectedLines)
  return lots.filter(row => row.receipt !== first.receipt)
}
