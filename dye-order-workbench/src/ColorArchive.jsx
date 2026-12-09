import React, {useMemo, useState} from 'react'
import {Button, Empty, Input, Select} from 'antd'
import {DownOutlined, RightOutlined, SearchOutlined, SkinOutlined, TeamOutlined} from '@ant-design/icons'
import ColorPaletteDialog from './ColorPaletteDialog'
import {Swatch} from './Graphics'
import {collectSamples, colorKey, groupSamples} from './color-archive'
import './color-archive.css'

export default function ColorArchive({orders, onRelated}) {
  const [filters, setFilters] = useState({})
  const [colorOpen, setColorOpen] = useState(false)
  const samples = useMemo(() => collectSamples(orders), [orders])
  const groups = useMemo(() => groupSamples(samples, filters), [samples, filters])
  const choices = useMemo(() => {
    const fabrics = new Set(), clients = new Set(), colors = new Map()
    for (const sample of samples) {
      fabrics.add(sample.fabric)
      clients.add(sample.client)
      const key=colorKey(sample)
      if (!colors.has(key) || (!colors.get(key).shade && sample.shade)) {
        colors.set(key,{value:key,name:sample.color || '颜色待补充',description:sample.colorCode || '色号待补充',
          label:[sample.color,sample.colorCode].filter(Boolean).join(' · '),shade:sample.shade})
      }
    }
    function options(values, missing) {
      return Array.from(values, value => ({value, label: value || missing}))
    }
    return {
      fabric: options(fabrics, '品名待补充'), client: options(clients, '客户待补充'),
      color: [...colors.values()],
    }
  }, [samples])
  const set = (field,value) => setFilters(current => ({...current,[field]:value}))
  const selectedColor=choices.color.find(option=>option.value===filters.color)
  const filterSelect=(field,label)=><Select aria-label={'筛选色样'+label} placeholder={'全部'+label}
    allowClear showSearch optionFilterProp="label" value={filters[field]} onChange={value=>set(field,value)} options={choices[field]}/>
  const active = Object.values(filters).some(value => value !== undefined && value !== '')
  return <section className="list-card archive color-archive">
    <div className="panel-head">
      <div className="section-label"><span className="section-line"/><h2>色样列表</h2></div>
      <Input prefix={<SearchOutlined/>} allowClear value={filters.query ?? ''} onChange={e=>set('query',e.target.value)} placeholder="搜索品名、颜色、色号或客户" aria-label="搜索色样"/>
    </div>
    <div className="sample-filters">
      {filterSelect('fabric','品名')}
      <Button className="sample-color-trigger" aria-label="筛选色样颜色" aria-haspopup="dialog" aria-expanded={colorOpen}
        onClick={()=>setColorOpen(true)}>
        {selectedColor && <span className="color-palette-chip" style={{backgroundColor:selectedColor.shade || '#9ca2ac'}} aria-hidden="true"/>}
        <span className="color-palette-name">{selectedColor?.label || '全部颜色'}</span><DownOutlined/>
      </Button>
      {filterSelect('client','客户')}
      {active && <Button type="link" onClick={()=>setFilters({})}>重置</Button>}
    </div>
    {colorOpen && <ColorPaletteDialog options={choices.color} value={filters.color} allowClear onClose={()=>setColorOpen(false)}
      onChoose={value=>{set('color',value);setColorOpen(false)}}/>}
    {groups.length ? groups.map(group =>
      <section key={group.fabric} className="sample-group">
        <div className="sample-group-head"><h3><SkinOutlined/>{group.fabric || '品名待补充'}</h3><span>{group.samples.length} 个色样</span></div>
        <div className="sample-grid">{group.samples.map(sample =>
          <button className="sample-card" key={sample.key} onClick={()=>onRelated(sample)}
            aria-label={[group.fabric,sample.color,sample.colorCode,sample.client,sample.count+' 笔订单'].filter(Boolean).join(' · ')}>
            <div className="sample-identity"><Swatch shade={sample.shade} large/><div><strong>{sample.color || '颜色待补充'}</strong><small>{sample.colorCode || '色号待补充'}</small></div></div>
            <div className="sample-links"><span><TeamOutlined/>{sample.client || '客户待补充'}</span><b>{sample.count} 笔订单 <RightOutlined/></b></div>
          </button>
        )}</div>
      </section>
    ) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={samples.length?'没有匹配的色样':'暂无已登记的订单色样'}/>}
  </section>
}
