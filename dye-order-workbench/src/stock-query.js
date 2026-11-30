import dayjs from 'dayjs'

export const stockAgeGroups = ['全部','<75天','75–85天','>85天']

export function stockAgeDays(arrived,today=dayjs()) {
  return Math.max(1,today.startOf('day').diff(dayjs(arrived).startOf('day'),'day')+1)
}

export function queryStock(storedLots, query, today = dayjs()) {
  const term = query.term.trim().toLowerCase()
  const [start,end] = query.range || []
  const rows = []
  for (const lot of storedLots) {
    if (query.client && lot.client !== query.client || query.sales && lot.sales !== query.sales ||
        query.type && lot.type !== query.type) continue
    if (term && ![lot.mark,lot.id,lot.fabric,lot.receipt].some(value=>String(value || '').toLowerCase().includes(term))) continue
    const arrived = dayjs(lot.receivedAt || lot.storedAt)
    if (start && arrived.isBefore(start,'day') || end && arrived.isAfter(end,'day')) continue
    const days = stockAgeDays(arrived,today)
    rows.push({lot,arrived,days,group:days<75?stockAgeGroups[1]:days<=85?stockAgeGroups[2]:stockAgeGroups[3]})
  }
  return rows.sort((a,b)=>b.arrived.valueOf()-a.arrived.valueOf() || a.lot.id.localeCompare(b.lot.id))
}
