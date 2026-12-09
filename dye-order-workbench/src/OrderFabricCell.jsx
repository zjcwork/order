import React from 'react'
import {Tag} from 'antd'

export default function OrderFabricCell({order}) {
  const composition=order.composition?.trim() || [order.warp,order.weft].filter(Boolean).join(' / ')
  const includesRatio=/\d\s*(?:%|[:/比]\s*\d)/.test(composition.normalize('NFKC'))
  const blend=String(order.blend ?? '').trim()
  const detail=includesRatio ? composition : [composition,blend].filter(Boolean).join(' · ')
  return <div className="cell-stack">
    <span>{order.fabric}</span>
    {detail && <small>{detail}</small>}
    {!includesRatio && !blend && <Tag color="gold" bordered={false}>比例未填写</Tag>}
  </div>
}
