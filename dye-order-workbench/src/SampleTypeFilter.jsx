import React from 'react'
import {Menu,Select} from 'antd'

function sampleTypeOptions(counts,allLabel='全部') {
  return Object.entries(counts).map(([type,count])=>({
    value:type, label:type==='不打不抄'?'不打样不抄样':type==='全部'?allLabel:type, count,
  }))
}

export function SampleTypeFilterMenu({counts,value,onChange}) {
  return <Menu aria-label="筛选打样类型" selectedKeys={[value]} onClick={({key})=>onChange(key)}
    items={sampleTypeOptions(counts).map(({value,label,count})=>({key:value,label:label+'（'+count+'）'}))}/>
}

export default function SampleTypeFilter({counts,value,onChange}) {
  const options=sampleTypeOptions(counts,'全部类型')
  return <label className="sample-type-filter">
    <span className="sample-type-label">打样类型</span>
    <Select aria-label="按打样类型筛选" value={value} options={options} onChange={onChange} popupMatchSelectWidth={180}
      optionRender={({data})=><span className="sample-type-option"><span>{data.label}</span><small>{data.count} 个色号</small></span>}/>
  </label>
}
