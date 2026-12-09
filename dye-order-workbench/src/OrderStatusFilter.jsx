import React from 'react'
import {Badge,Segmented,Space} from 'antd'

export default function OrderStatusFilter({label,items,value,onChange}) {
  return <div className="order-status-filter">
    <Segmented aria-label={label} value={value} onChange={onChange}
      options={items.map(({key,name,count})=>({
        value:key,
        title:name+'（'+count+'）',
        label:<Space size={5}>{name}<Badge size="small" count={count} showZero overflowCount={Number.MAX_SAFE_INTEGER}/></Space>,
      }))}/>
  </div>
}
