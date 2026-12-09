import React from 'react'
import {Tag} from 'antd'

export default function OrderMarkCell({order,children}) {
  const type=order.orderType || order.original?.orderType
  return <div className="cell-stack">
    {children}
    {type && <Tag color="blue" bordered={false}>{type}</Tag>}
  </div>
}
