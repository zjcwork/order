import React from 'react'
import {Radio,Space} from 'antd'

export default function SampleTypeTabs({counts,value,onChange}) {
  return <div className="sample-type-filter">
    <span className="sample-type-label">打样类型</span>
    <Radio.Group className="sample-type-options" role="radiogroup" aria-label="按打样类型筛选"
      value={value} onChange={event=>onChange(event.target.value)}>
      {Object.entries(counts).map(([type,count])=>{
        const label=type==='不打不抄'?'不打样不抄样':type
        return <Radio.Button key={type} value={type} aria-label={label+'，'+count+' 个色号'} title={count+' 个色号'}>
          <Space size={4}>{label}{count}</Space>
        </Radio.Button>
      })}
    </Radio.Group>
  </div>
}
