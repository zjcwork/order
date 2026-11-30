import { orderColors } from './confirmation.js'
const clean = value => String(value ?? '').trim()

export function colorKey(sample) {
  return JSON.stringify([clean(sample.color), clean(sample.colorCode)])
}

export function sampleKey(sample) {
  return JSON.stringify([clean(sample.fabric), clean(sample.color), clean(sample.colorCode), clean(sample.client)])
}

export function orderHasSample(order, key) {
  return orderColors(order).some(line=>sampleKey({...line,fabric:order.fabric,client:order.client})===key)
}

export function collectSamples(orders) {
  const entries = new Map()
  for (const order of orders) {
    const seen = new Set()
    for (const line of orderColors(order)) {
      const fabric=clean(order.fabric), client=clean(order.client), color=clean(line.color), colorCode=clean(line.colorCode)
      if (!color && !colorCode) continue
      const key=sampleKey({fabric,client,color,colorCode})
      if (seen.has(key)) continue
      seen.add(key)
      const entry=entries.get(key)
      if (entry) {
        entry.count+=1
        if (!entry.shade) entry.shade=line.shade
      } else entries.set(key,{key,fabric,client,color,colorCode,shade:line.shade,count:1})
    }
  }
  return [...entries.values()]
}

export function groupSamples(samples, {fabric, color, client, query = ''}) {
  const groups = new Map()
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  for (const sample of samples) {
    if (fabric !== undefined && fabric !== sample.fabric) continue
    if (client !== undefined && client !== sample.client) continue
    if (color !== undefined && color !== colorKey(sample)) continue
    const text = [sample.fabric, sample.color, sample.colorCode, sample.client].join(' ').toLowerCase()
    if (!terms.every(term => text.includes(term))) continue
    if (!groups.has(sample.fabric)) groups.set(sample.fabric, [])
    groups.get(sample.fabric).push(sample)
  }
  return Array.from(groups, ([fabric, matches]) => ({
    fabric,
    samples: matches.sort((a,b) => a.color.localeCompare(b.color,'zh-CN') ||
      a.colorCode.localeCompare(b.colorCode) || a.client.localeCompare(b.client,'zh-CN'))
  }))
}
