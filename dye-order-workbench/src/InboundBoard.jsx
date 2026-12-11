import React, { useState } from 'react'
import { Button, DatePicker, Empty, Input, InputNumber, Popconfirm, Select, Space, Table, Tag } from 'antd'
import { PlusOutlined, SearchOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import { receiptQuantity } from './receipts'
import { readyToStore } from './warehouse'
import { options } from './WarehouseForms'
import InboundSelect from './InboundSelect'

const blankFilters = { term: '', client: undefined, sales: undefined, status: undefined, dates: null }
const statusOf = lot => readyToStore(lot) ? '可入库' : '待确认'
const requiredTitle = title => <span><span className="wh-required-mark" aria-hidden="true">*</span>{title}</span>

export default function InboundBoard({ lots, customers, fabrics, busy, onFabric, onEdit, onStore, onDetail, onReceive, onNewReceipt }) {
  const [inputs, setInputs] = useState(blankFilters)
  const [filter, setFilter] = useState(blankFilters)
  const [page, setPage] = useState(1)
  const [size, setSize] = useState(20)
  const [editing, setEditing] = useState(null)
  const [activeField, setActiveField] = useState(null)
  const [draft, setDraft] = useState({})
  const [error, setError] = useState('')
  const pending = lots.filter(lot => !lot.storedAt && lot.receiptStatus !== 'pending')
  const term = filter.term.trim().toLowerCase()
  const rows = pending.filter(lot => {
    const date = lot.receivedAt && dayjs(lot.receivedAt)
    const withinDates = !filter.dates || (date && !date.isBefore(filter.dates[0],'day') && !date.isAfter(filter.dates[1],'day'))
    return withinDates && (!filter.client || lot.client === filter.client) && (!filter.sales || lot.sales === filter.sales)
      && (!filter.status || statusOf(lot) === filter.status)
      && [lot.mark, lot.id, lot.receipt, lot.fabric].some(value => String(value || '').toLowerCase().includes(term))
  })
  const visiblePage = Math.min(page, Math.max(1, Math.ceil(rows.length / size)))
  const pageRows = rows.slice((visiblePage - 1) * size, visiblePage * size)
  const hasFilter = Object.values(filter).some(Boolean)
  function input(key, value) { setInputs(current => ({...current, [key]: value})) }
  function apply(values) { setFilter(values); setInputs(values); setPage(1) }
  function begin(lot, field = null) {
    setError('')
    setEditing(lot)
    setActiveField(field)
    const keys = field ? [field] : ['client','mark','fabric','width','weight','spec']
    setDraft(Object.fromEntries(keys.map(key => [key,lot[key]])))
  }
  function change(key, value) { setError(''); setDraft(current => ({...current, [key]:value})) }
  async function save() {
    if (!editing || busy) return
    const fields = {...draft}
    if (activeField==='width' || activeField==='weight') {
      const label=activeField==='width'?'门幅':'克重'
      const value=draft[activeField]
      if (!Number.isFinite(value) || value<=0 || value>999999999) {
        setError('请填写大于零且不超过999999999的'+label)
        return
      }
      fields[activeField+'Unit']=editing[activeField+'Unit'] || (activeField==='width'?'cm':'g/m²')
    }
    if (await onEdit(editing,fields)) setEditing(null)
  }
  function editable(title,key,width) {
    const quickMark = key === 'mark'
    return {title,width,onCell:lot => quickMark && !editing && !busy ? {
      title:'双击编辑订字', tabIndex:0, className:'inbound-mark-cell',
      onDoubleClick:()=>begin(lot,key),
      onKeyDown:event=>{if(event.key==='Enter'){event.preventDefault();begin(lot,key)}},
    } : {}, render:(_,lot) => {
      if (editing?.id !== lot.id || (activeField && activeField !== key)) {
        if (key === 'client') return <button type="button" className="inbound-cell-action" disabled={!!editing||busy}
          aria-label="选择客户左订字" onClick={()=>begin(lot,key)}>{lot.client || '补录客户'}</button>
        return lot[key] || '—'
      }
      if (key === 'client') return <InboundSelect aria-label={title} autoFocus={activeField===key} defaultOpen={activeField===key}
        placeholder="选择左订字" choices={customers} value={customers.includes(draft.client)?draft.client:undefined} onChange={v=>change(key,v)}/>
      return <Input aria-label={title} autoFocus={activeField===key} maxLength={160} value={draft[key]||''} onChange={e=>change(key,e.target.value)}
        onKeyDown={event=>{
          if (!quickMark || event.nativeEvent.isComposing || busy) return
          if (event.key==='Enter') { event.preventDefault(); save() }
          if (event.key==='Escape') setEditing(null)
        }}/>
    }}
  }
  function measureColumn(title,key,width,defaultUnit,min,precision) {
    return {title:requiredTitle(title),dataIndex:key,width,onCell:lot=>!editing && !busy ? {
      title:'双击编辑'+title, tabIndex:0, className:'inbound-mark-cell',
      onDoubleClick:()=>begin(lot,key),
      onKeyDown:event=>{if(event.key==='Enter'){event.preventDefault();begin(lot,key)}},
    } : {},render:(value,lot)=>{
      const unit=lot[key+'Unit'] || defaultUnit
      if (editing?.id===lot.id && (!activeField || activeField===key)) return <div>
        <InputNumber aria-label={title} autoFocus disabled={busy} status={error?'error':undefined}
          aria-invalid={Boolean(error)} aria-describedby={error?'inbound-'+lot.id+'-'+key+'-error':undefined}
          value={draft[key]} min={min} max={999999999} precision={precision} addonAfter={unit} onChange={v=>change(key,v)}
          onKeyDown={event=>{
            if(event.nativeEvent.isComposing || busy)return
            if(event.key==='Enter'){event.preventDefault();save()}
            if(event.key==='Escape')setEditing(null)
          }}/>
        {error && <div className="inbound-field-error" id={'inbound-'+lot.id+'-'+key+'-error'} role="alert">{error}</div>}
      </div>
      return value==null ? '—' : value+' '+unit
    }}
  }
  const field = (title,key,width) => ({title,width,dataIndex:key,render:value=>value||'—'})
  const sales = [...new Set(pending.map(l=>l.sales).filter(Boolean))]
  const columns = [
    {title:'序号',width:52,render:(_,lot,i)=>(visiblePage-1)*size+i+1}, field('业务员','sales',85),
    editable('客户','client',130), editable('订字','mark',125),
    {title:requiredTitle('品名'),dataIndex:'fabric',width:130,render:(name,lot)=>editing?.id===lot.id && !activeField
      ? <InboundSelect aria-label="品名" placeholder="选择品名" choices={fabrics} allowNew value={draft.fabric} onChange={v=>change('fabric',v)}/>
      : <button type="button" className="inbound-cell-action" disabled={!!editing||busy}
          aria-label="补充白坯信息" onClick={()=>onFabric(lot)}>{name || '补充品名'}</button>},
    measureColumn('门幅','width',115,'cm',0.0001,4), measureColumn('克重','weight',115,'g/m²',1,0),
    {title:'收货数量',width:125,render:(_,lot)=>receiptQuantity(lot)},
    editable('规格','spec',115), {title:'收货日期',width:145,render:(_,lot)=>lot.receivedAt?dayjs(lot.receivedAt).format('YYYY-MM-DD HH:mm'):'—'},
    field('收货类型','type',95), {title:'坯布批次',width:142,render:(_,lot)=><button className="order-code" onClick={()=>onDetail(lot.id)}>{lot.id}</button>},
    {title:'操作',width:editing?140:92,fixed:'right',render:(_,lot)=>editing?.id===lot.id
      ? <Space size={4}><Button size="small" type="primary" loading={busy} onClick={save}>保存</Button><Button size="small" disabled={busy} onClick={()=>setEditing(null)}>取消</Button></Space>
      : <Space size={6}>
          <Popconfirm title={'确认将 '+lot.id+' 入库？'} disabled={!readyToStore(lot)||!!editing||busy} onConfirm={()=>onStore(lot)}>
            <Button type="link" size="small" disabled={!readyToStore(lot)||!!editing||busy}>入库</Button>
          </Popconfirm></Space>}
  ]
  return <>
    <form className="filter-row inbound-list-search" role="search" aria-label="白坯入库搜索与筛选" onSubmit={event=>{event.preventDefault();if(!editing)apply(inputs)}}>
      <Input className="search-box" allowClear disabled={!!editing} value={inputs.term} aria-label="查询订字或批次" prefix={<SearchOutlined/>}
      placeholder="搜索订字、品名或批次" onChange={e=>input('term',e.target.value)}/>
      <DatePicker.RangePicker disabled={!!editing} aria-label="收货日期" value={inputs.dates} onChange={dates=>input('dates',dates)}/>
      <Select disabled={!!editing} className="client-select" aria-label="筛选业务员" placeholder="全部业务员" allowClear showSearch options={options(sales)} value={inputs.sales} onChange={v=>input('sales',v)}/>
      <Select disabled={!!editing} className="client-select" aria-label="筛选客户" placeholder="全部客户" allowClear showSearch options={options(customers)} value={inputs.client} onChange={v=>input('client',v)}/>
      <Select disabled={!!editing} className="client-select" aria-label="入库状态" placeholder="全部状态" allowClear options={options(['待确认','可入库'])} value={inputs.status} onChange={v=>input('status',v)}/>
      <Button disabled={!!editing} onClick={()=>apply({...inputs,dates:[dayjs(),dayjs()]})}>当天</Button>
      <Button type="primary" htmlType="submit" disabled={!!editing}>查询</Button><Button type="link" disabled={!!editing} onClick={()=>apply(blankFilters)}>重置</Button>
    </form>
    <section className="list-card wh-list inbound-list">
    <header className="panel-head"><div className="section-label"><span className="section-line"/><h2>白坯入库</h2><Tag color="blue" bordered={false}>可入库 {rows.filter(readyToStore).length}</Tag></div>
      <Button type="primary" icon={<PlusOutlined/>} aria-label="收货" disabled={busy} onClick={onNewReceipt}>收货</Button>
    </header>
    <div className="table-wrap"><Table bordered rowKey="id" columns={columns} dataSource={pageRows} size="middle" scroll={{x:columns.reduce((n,c)=>n+c.width,0)}}
      locale={{emptyText:<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={hasFilter?'没有符合条件的批次':'暂无待入库批次'}>
        <Button onClick={()=>hasFilter?apply(blankFilters):onReceive()}>{hasFilter?'清除筛选':'前往白坯收货'}</Button></Empty>}}
      pagination={{current:visiblePage,pageSize:size,total:rows.length,disabled:!!editing,showSizeChanger:true,pageSizeOptions:[10,20,50,100],showTotal:n=>'共 '+n+' 条批次',
        onChange:(p,s)=>{setPage(s===size?p:1);setSize(s)}}}/></div>
    </section>
  </>
}
