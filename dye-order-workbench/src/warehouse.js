import dayjs from 'dayjs'
import {isCustomerLeftMark,selectedBlend} from './inbound-catalog.js'

export const warehouseKey = 'dyeflow.warehouse.v1'
export const units = ['件','匹','米','码']
export const receiptTypes = ['正常收货','试样布','外退回修','车间退回','外退改色','加工布']
const time = () => new Date().toISOString()
const rounded = value => Number(value.toFixed(4))
const positive = value => Number.isFinite(value) && value > 0 && rounded(value) === value
const present = value => typeof value === 'string' && value.trim().length > 0
export const wholeFabricWeight = value => Number.isFinite(value) ? Math.round(value) : value

export function gramsPerLinearMeter({width, widthUnit, weight, weightUnit}) {
  if (!positive(width) || !positive(weight) || weightUnit !== 'g/m²') return null
  const metersPerUnit = {cm: 0.01, '英寸': 0.0254}[widthUnit]
  return metersPerUnit ? rounded(width * metersPerUnit * weight) : null
}

export function readLots(storage = localStorage) {
  const raw = storage.getItem(warehouseKey)
  if (raw === null) return []
  const lots = JSON.parse(raw)
  if (!Array.isArray(lots)) throw new Error('无法读取白坯批次数据')
  return lots
}

export function validateReceiptHeader(header) {
  if (!present(header.client)) throw new Error('请填写客户')
  if (!isCustomerLeftMark(header.client)) throw new Error('请选择两字符的客户左订字')
  if (!receiptTypes.includes(header.type) || !present(header.sales) || !present(header.receiver) || !['甲','乙','丙'].includes(header.team))
    throw new Error('请填写收货类型、业务员、收货班组和收货员')
}

export function receive(lots, header, lines, at = time()) {
  validateReceiptHeader(header)
  if (!lines?.length || lines.some(line => !units.includes(line?.unit) || !positive(line.quantity)))
    throw new Error('请逐行填写实收数量和单位，数量须大于零，最多四位小数')
  const date = dayjs(at).format('YYMMDD')
  function next(prefix,key) {
    return Math.max(0,...lots.filter(lot=>lot[key]?.startsWith(prefix)).map(lot=>Number(lot[key].slice(prefix.length))||0))+1
  }
  const receipt = 'IA'+date+String(next('IA'+date,'receipt')).padStart(4,'0')
  const start = next('B'+date,'id')
  const rows = lines.map((line,index)=>({...header,...line,client:header.client.trim(),receipt,id:'B'+date+String(start+index).padStart(4,'0'),receivedAt:at,returns:[]}))
  return [...rows,...lots]
}

export function supplement(lot, fields) {
  if (lot.storedAt) throw new Error('该批次已经入库')
  if (Object.hasOwn(fields,'client') && !present(fields.client)) throw new Error('请填写客户')
  if (Object.hasOwn(fields,'client') && fields.client !== lot.client && !isCustomerLeftMark(fields.client))
    throw new Error('请选择两字符的客户左订字')
  const next = {...lot}
  for (const key of ['client','mark','fabric','weight','width','weightUnit','widthUnit','location','spec','composition','warp','weft',
    'sizing','edge','blend','warpComposition','weftComposition']) {
    if (Object.hasOwn(fields,key)) next[key] = typeof fields[key]==='string' ? fields[key].trim() : fields[key]
  }
  if (Object.hasOwn(fields,'weight')) next.weight=wholeFabricWeight(fields.weight)
  if (next.blend && ['blend','warpComposition','weftComposition'].some(key=>next[key]!==lot[key]))
    next.blend=selectedBlend(next)
  return next
}

export const readyToStore = lot => lot.receiptStatus!=='pending' && present(lot.client) && present(lot.fabric) && positive(lot.weight) && positive(lot.width)
export function putAway(lot) {
  if (lot.receiptStatus==='pending') throw new Error('请先确认收货，再办理入库')
  if (lot.storedAt) throw new Error('该批次已经入库')
  if (!readyToStore(lot)) throw new Error('请先确认客户、品名、白坯克重和门幅')
  return {...lot,storedAt:time()}
}

export function balance(lot, orders) {
  let locked=0, issued=0
  for (const order of orders) {
    for (const line of order.allocations || []) {
      if (line.lotId!==lot.id) continue
      if (line.settledAt) issued+=line.actual
      else locked+=line.quantity
    }
  }
  const returned=rounded((lot.returns||[]).reduce((sum,line)=>sum+line.quantity,0))
  const stock=rounded((lot.storedAt?lot.quantity:0)-issued-returned)
  return {stock,locked:rounded(locked),available:rounded(stock-locked),issued:rounded(issued),returned}
}

export function stockMovements(lot, orders) {
  if (!lot.storedAt) return []
  const movements=[{at:lot.storedAt,type:'白坯入库',change:lot.quantity}]
  for (const order of orders) {
    for (const line of order.allocations || []) {
      if (line.lotId===lot.id && line.settledAt && line.actual>0)
        movements.push({at:line.settledAt,type:'销账出库',change:-line.actual})
    }
  }
  for (const entry of lot.returns || [])
    movements.push({at:entry.at,type:'退仓',change:-entry.quantity})
  movements.sort((a,b)=>Date.parse(a.at)-Date.parse(b.at))
  let remaining=0
  return movements.map((event,index)=>{
    remaining=rounded(remaining+event.change)
    return {...event,sequence:index+1,remaining}
  })
}

export function validateAllocations(order,lots,orders) {
  const previous=orders.find(row=>row.id===order.id)
  const lines=order.allocations || []
  if(order.reportVersion && !lines.length) throw new Error('报单必须指定坯布库存及用量')
  for (const saved of previous?.allocations || []) {
    if (saved.settledAt && !lines.some(line=>JSON.stringify(line)===JSON.stringify(saved))) throw new Error('已销账明细不能变更')
  }
  if (order.stockExcluded && lines.length) throw new Error('无需领布的报单不能占用库存')
  const others=orders.filter(o=>o.id!==order.id)
  const seen=new Set()
  for (const line of lines) {
    const lot=lots.find(row=>row.id===line?.lotId)
    if (!lot?.storedAt) throw new Error('请选择已入库的坯布批次')
    if (!present(order.client) || lot.client!==order.client || lot.fabric!==order.fabric) throw new Error('领用批次的客户、品名须与报单一致')
    if (seen.has(lot.id)) throw new Error('同一批次请合并填写')
    seen.add(lot.id)
    if (!positive(line.quantity)) throw new Error('请填写有效的报单用量')
    if (!line.settledAt && line.quantity>balance(lot,others).available) throw new Error(lot.id+' 可用库存不足')
  }
}

export function settlementAmount(unit,value) {
  return unit==='匹' && Number.isFinite(value) && value>=0 ? Math.round(value) : value
}

export function settle(order, lotId, fields, lots, orders) {
  const line=order.allocations?.find(item=>item.lotId===lotId),lot=lots.find(item=>item.id===lotId)
  if (!line || !lot?.storedAt || line.settledAt) throw new Error('该明细无法重复销账')
  const actual=settlementAmount(lot.unit,fields.actual)
  if (!present(fields.card) || !Number.isFinite(actual) || actual<0 || rounded(actual)!==actual) throw new Error('请填写流程卡号和有效的实配数量')
  if (actual>rounded(balance(lot,orders).available+line.quantity)) throw new Error('实配数量超过本批次可领用量')
  const settledAt=time()
  const result={...line,actual,card:fields.card.trim(),note:fields.note||'',settledAt}
  return {...order,allocations:order.allocations.map(item=>item===line?result:item),
    history:[...(order.history||[]),{action:'白坯销账',by:fields.by,department:'白坯仓库',time:settledAt,cardId:result.card,note:lotId+' · 实配 '+result.actual+' '+lot.unit}]}
}

export function returnStock(lot,fields,orders) {
  if (!lot.storedAt || !positive(fields.quantity) || fields.quantity>balance(lot,orders).available) throw new Error('退仓量须大于零且不能超过可用库存')
  if (!present(fields.reason)) throw new Error('请填写退仓原因')
  return {...lot,returns:[...(lot.returns||[]),{quantity:fields.quantity,reason:fields.reason.trim(),at:time(),by:fields.by}]}
}
