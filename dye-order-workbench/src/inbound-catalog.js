const leftMarks = ['芹李','芹王','芹仑','阿建','阿尔','阿通','阿联','JS','阿华','阿良','阿伟']
const fabricCatalog = ['阳粘衬经弹','T/R裤料','涤棉裤料','全棉布','胜毛','毛感胜毛','T/R四面弹','T/R纬弹']
export const sizingChoices = ['无浆','淀粉浆','PVA浆','复合浆','聚酯浆','聚丙烯浆','PVA浆+聚酯浆','淀粉浆+PVA浆']

export function inboundFabricNames(lots, orders) {
  return [...new Set([...fabricCatalog, ...lots.map(lot=>lot.fabric), ...orders.map(order=>order.fabric)]
    .map(name=>name?.trim()).filter(Boolean))]
}

export function isCustomerLeftMark(value) {
  return typeof value === 'string' && /^[\p{L}\p{N}]{2}$/u.test(value.trim())
}

export function customerLeftMarks(names) {
  return [...new Set([...leftMarks,...names.filter(isCustomerLeftMark).map(name=>name.trim())])]
}

export function selectedFibers({warpComposition,weftComposition}) {
  return [...new Set([warpComposition,weftComposition].flatMap(text=>(text || '').split('、'))
    .map(name=>name.trim()).filter(Boolean))]
}

// A legacy free-text ratio such as "65/35" has no reliable mapping to fiber names.
export function readFiberPercentages(blend) {
  const percentages=new Map()
  if (!blend) return percentages
  for (const part of blend.split('、')) {
    const match=part.trim().match(/^(.+)\s+(\d+(?:\.\d+)?)%$/)
    if (!match || Number(match[2])>100) return null
    percentages.set(match[1].trim(),Number(match[2]))
  }
  return percentages
}

export function formatFiberPercentages(fibers,percentages) {
  return fibers.filter(name=>percentages.has(name)).map(name=>name+' '+percentages.get(name)+'%').join('、')
}

export function selectedBlend(values) {
  const percentages=readFiberPercentages(values.blend)
  return percentages ? formatFiberPercentages(selectedFibers(values),percentages) : values.blend
}
