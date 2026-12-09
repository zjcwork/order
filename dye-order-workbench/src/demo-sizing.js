const sizingByFabric = {
  '纯棉精梳汗布':'无浆', '棉氨弹力罗纹':'无浆', '天丝斜纹布':'复合浆',
  '涤棉双面布':'PVA浆', '莫代尔汗布':'无浆', '全涤鸟眼布':'聚酯浆',
  '全涤提花纬弹':'聚酯浆', 'T/R纬弹':'PVA浆+聚酯浆', '阳粘纬弹':'复合浆',
  '全棉提花':'淀粉浆', '色织清洗纬弹':'PVA浆',
}

export function withDemoSizing(order) {
  const sizing=sizingByFabric[order.original?.fabric || order.fabric]
  if (!sizing || order.original?.sizing?.trim()) return order
  return {...order,
    ...(!Object.hasOwn(order,'sizing') && {sizing}),
    ...(order.original && {original:{...order.original,sizing}}),
  }
}
