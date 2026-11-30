import dayjs from 'dayjs'
import {balance,settle,settlementAmount,units} from './warehouse.js'

function totalByUnit(rows,field) {
  const totals=new Map()
  for(const {lot,line} of rows) {
    const value=field==='actual' && !line.settledAt?settlementAmount(lot.unit,line[field]):line[field]
    if(value!=null) totals.set(lot.unit,(totals.get(lot.unit) || 0)+Math.round(value*10000))
  }
  return units.filter(unit=>totals.has(unit)).map(unit=>totals.get(unit)/10000+' '+unit).join(' / ') || '—'
}

export function settlementCards(orders,lots) {
  const lotsById=new Map(lots.map(lot=>[lot.id,lot]))
  const balances=new Map()
  const groups=new Map()
  for(const order of orders) {
    for(const line of order.allocations || []) {
      const lot=lotsById.get(line.lotId)
      if(!lot?.storedAt) continue
      const settled=Boolean(line.settledAt)
      const number=line.card || order.card?.id || ''
      const key=JSON.stringify([order.id,number,settled])
      if(!groups.has(key)) groups.set(key,{key,order,number,settled,time:order.card?.time,rows:[]})
      if(!balances.has(lot.id)) balances.set(lot.id,balance(lot,orders))
      groups.get(key).rows.push({lot,line,stock:balances.get(lot.id).stock,mark:lot.mark || order.mark})
    }
  }
  return [...groups.values()].map(card=>{
    const marks=[...new Set([card.order.mark,...card.rows.map(row=>row.mark)].filter(Boolean))]
    return {...card,mark:marks.join(' / '),date:card.time || card.rows[0].line.settledAt || card.order.created,
      planned:totalByUnit(card.rows,'quantity'),actual:totalByUnit(card.rows,'actual')}
  }).sort((a,b)=>(Date.parse(b.date)||0)-(Date.parse(a.date)||0) || a.order.id.localeCompare(b.order.id))
}

export function findSettlementCards(cards,{term='',range=null}) {
  const search=term.trim().toLowerCase()
  return cards.filter(card=>{
    if(range) {
      const date=card.date && dayjs(card.date).format('YYYY-MM-DD')
      if(!date || date<range[0] || date>range[1]) return false
    }
    return [card.number,card.order.id,card.mark].some(text=>text?.toLowerCase().includes(search))
  })
}

export function saveSettlement(order,card,rows,lots,orders,by) {
  if(!rows.length) throw new Error('请选择待销账批次')
  // persistOrder commits only after every selected lot has passed settlement validation.
  return rows.reduce((updated,row)=>settle(updated,row.lotId,{card,actual:row.actual,note:row.note,by},lots,orders),order)
}
