import React from 'react'
import {Segmented,Tabs} from 'antd'

export default function OrderStatusFilter({label,items,value,onChange,compact=false,caption}) {
  if(compact) return <div className="order-status-filter order-status-buttons">
    {caption && <span className="toolbar-filter-label">{caption}</span>}
    <Segmented aria-label={label} value={value} onChange={onChange}
      options={items.map(({key,name,count})=>({value:key,label:name+'（'+count+'）'}))}/>
  </div>
  return <div className="order-status-filter">
    <Tabs aria-label={label} activeKey={value} onChange={onChange} size="small"
      items={items.map(({key,name,count})=>({
        key,
        label:<span>{name}<span className="status-tab-count">（{count}）</span></span>,
      }))}/>
  </div>
}
