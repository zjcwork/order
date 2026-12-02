import React, { useState } from 'react'
import { AutoComplete, Button, Checkbox, Empty, Input, InputNumber, Modal, Select, Tooltip } from 'antd'
import { CheckOutlined, DeleteOutlined, HistoryOutlined, PlusOutlined } from '@ant-design/icons'
import { colorFields, orderColors } from './confirmation'
import { nextSampleCode, samples } from './data'
import { dyeOptions } from './workflow'
import './report-details.css'

const choices = list => list.map(value => ({ value, label: value }))
const matchesText = (search, option) => option.value.toLowerCase().includes(search.trim().toLowerCase())
const sampleOptions = samples.map(sample => ({
  value: sample.name,
  code: sample.code,
  label: <span className="report-sample-option"><i style={{ backgroundColor: sample.hex }}/>{sample.name}<small>{sample.code}</small></span>,
}))
const sampleTypes = choices(colorFields.find(field => field.key === 'sampleType').choices)
const dyeTypes = choices(dyeOptions)
const colorColumns = [
  ['序号', 42], ['全流程', 62], ['色号', 119], ['颜色', 100, true], ['总缸数', 76, true],
  ['匹数', 72, true], ['米数', 81, true], ['打样情况', 97], ['建议染料类型', 130], ['备注', 120], ['操作', 48],
]

function reportedColors(order) {
  return orderColors(order.original || order).filter(line => line.color || line.colorCode).map(line => ({
    colorCode: line.colorCode,
    color: line.color,
    fullProcess: line.fullProcess ?? true,
    colorVats: line.colorVats,
    reportedRolls: line.reportedRolls ?? (line.colorQtyUnit === '匹' ? line.colorRolls : undefined),
    reportedMeters: line.reportedMeters ?? (line.colorQtyUnit === '米' ? line.colorRolls : undefined),
    sampleType: line.sampleType,
    requestedDye: line.requestedDye,
    colorNote: line.colorNote,
  }))
}

function ColorHistory({ client, orders, onClose, onImport }) {
  const [selectedId, setSelectedId] = useState()
  const history = orders
    .filter(order => (order.original?.client || order.client || '').trim() === client.trim())
    .map(order => ({ order, lines: reportedColors(order) }))
    .filter(entry => entry.lines.length)
    .sort((left, right) => (right.order.created || '').localeCompare(left.order.created || ''))
  const selected = history.find(entry => entry.order.id === selectedId)
  return <Modal open title="历史报单" width={600} onCancel={onClose} cancelText="取消"
    okText={selected ? '追加 ' + selected.lines.length + ' 行颜色' : '追加颜色'} okButtonProps={{ disabled: !selected }}
    onOk={() => { if (selected) onImport(selected.lines.map(line=>({...line,referenceOrder:selected.order.id}))) }}>
    {history.length ? <div className="report-history-body">
      <label htmlFor="report-history-order">{client}的历史报单</label>
      <Select id="report-history-order" showSearch optionFilterProp="label" placeholder="选择订单编号或品名" value={selectedId}
        onChange={setSelectedId} options={history.map(({ order, lines }) => ({
          value: order.id, label: [order.id, order.original?.fabric || order.fabric, lines.length + ' 色'].filter(Boolean).join(' · '),
        }))}/>
      {selected && <div className="report-details-scroll"><table className="report-history-table">
        <thead><tr>{['色号', '颜色', '总缸数', '匹数', '米数'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{selected.lines.map((line, index) => <tr key={index}>
          {['colorCode', 'color', 'colorVats', 'reportedRolls', 'reportedMeters'].map(key => <td key={key}>{line[key] ?? '—'}</td>)}
        </tr>)}</tbody>
      </table></div>}
    </div> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="该客户暂无可引用颜色的历史报单"/>}
  </Modal>
}

export function ReportColors({ value = [], onChange, orders = [], client = '' }) {
  const [showHistory, setShowHistory] = useState(false)
  const clientName = client?.trim() || ''

  function updateLine(index, fields) {
    onChange(value.map((line, i) => i === index ? { ...line, ...fields } : line))
  }

  return <div className="report-color-entry">
    <div className="report-color-toolbar">
      <Tooltip title={clientName ? undefined : '请先选择客户'}>
        <span><Button icon={<HistoryOutlined/>} disabled={!clientName} onClick={() => setShowHistory(true)}>历史报单</Button></span>
      </Tooltip>
      <Button type="primary" ghost icon={<PlusOutlined/>} onClick={() => onChange([...value, { fullProcess: true }])}>新增颜色</Button>
    </div>
    <div className="report-details-scroll" role="region" aria-label="颜色明细" tabIndex={0}>
      <table className="report-colors-table">
        <colgroup>{colorColumns.map(([label, width]) => <col key={label} style={{ width }}/>)}</colgroup>
        <thead><tr>{colorColumns.map(([label, , required]) => <th key={label} scope="col">
          {required && <span className="report-required" aria-hidden="true">*</span>}{label}
        </th>)}</tr></thead>
        <tbody>{value.map((line, index) => {
          const rowLabel = '第 ' + (index + 1) + ' 行'
          return <tr key={index}>
            <td>{index + 1}</td>
            <td><Checkbox aria-label={rowLabel + '全流程'} checked={line.fullProcess ?? true}
              onChange={event => updateLine(index, { fullProcess: event.target.checked })}/></td>
            <td><Input aria-label={rowLabel + '色号'} value={line.colorCode ?? ''} placeholder="输入色号"
              onChange={event => updateLine(index, { colorCode: event.target.value })}/></td>
            <td><AutoComplete aria-label={rowLabel + '颜色'} aria-required="true" value={line.color ?? ''} options={sampleOptions}
              popupMatchSelectWidth={230} placeholder="选择或输入" filterOption={(search, option) => matchesText(search, option) || option.code.toLowerCase().includes(search.trim().toLowerCase())}
              onChange={color => updateLine(index, { color, colorCode: nextSampleCode(line.color, line.colorCode, color) })}/></td>
            {[['colorVats', '总缸数'], ['reportedRolls', '匹数'], ['reportedMeters', '米数']].map(([key, label]) => <td key={key}>
              <InputNumber aria-label={rowLabel + label} aria-required="true" value={line[key] ?? null} min={key === 'colorVats' ? 1 : 0.01}
                precision={key === 'colorVats' ? 0 : undefined} controls={false} placeholder="输入" onChange={amount => updateLine(index, { [key]: amount })}/>
            </td>)}
            <td><Select aria-label={rowLabel + '打样情况'} allowClear options={sampleTypes} value={line.sampleType || undefined}
              placeholder="请选择" onChange={sampleType => updateLine(index, { sampleType })}/></td>
            <td><AutoComplete aria-label={rowLabel + '建议染料类型'} value={line.requestedDye ?? ''} options={dyeTypes}
              filterOption={matchesText} popupMatchSelectWidth={176} placeholder="选择或输入"
              onChange={requestedDye => updateLine(index, { requestedDye })}/></td>
            <td><Input aria-label={rowLabel + '备注'} placeholder="填写备注" value={line.colorNote ?? ''}
              onChange={event => updateLine(index, { colorNote: event.target.value })}/></td>
            <td><Tooltip title="删除此行"><Button type="text" danger icon={<DeleteOutlined/>} aria-label={'删除' + rowLabel + '颜色'}
              onClick={() => onChange(value.filter((_, i) => i !== index))}/></Tooltip></td>
          </tr>
        })}
        {!value.length && <tr><td colSpan={colorColumns.length} className="report-details-empty">暂无颜色明细</td></tr>}</tbody>
      </table>
    </div>
    {showHistory && clientName && <ColorHistory client={clientName} orders={orders} onClose={() => setShowHistory(false)}
      onImport={rows => { onChange([...value, ...rows]); setShowHistory(false) }}/>}
  </div>
}

const requirements = {
  手感要求: ['手感按标样', '软', '硬', '手感一般', '比标样略软', '比标样略硬', '手感好', '客户提供品质样', '客户品质样与加工织物一致'],
  包装要求: ['卷装', '打短卷', '折叠装', '单匹包装', '打托', '贴唛'],
  烧毛要求: ['重烧毛', '单面烧毛', '双面烧毛'],
  丝光要求: ['常规丝光', '双丝光'],
  磨毛要求: ['单面磨毛', '双面磨毛', '轻磨毛'],
  拉毛要求: ['单面拉毛', '双面拉毛', '剪毛'],
  后整理要求: ['柔软定型', '预缩定型', '吸湿排汗', '防水整理', '常规定型'],
  前道要求: ['退浆', '煮练', '漂白'],
}

export function ReportProcessing({ value = [], onChange,disabled }) {
  const [category, setCategory] = useState('手感要求')
  const [custom, setCustom] = useState('')
  const isSelected = (group, indicator) => value.some(row => row.category === group && row.indicator === indicator)

  function toggle(group, indicator) {
    if(disabled) return
    if (isSelected(group, indicator)) onChange(value.filter(row => row.category !== group || row.indicator !== indicator))
    else onChange([...value, { category: group, indicator, content: '' }])
  }

  function addCustom() {
    if(disabled) return
    const name = custom.trim()
    if (!name || isSelected(category, name)) return
    onChange([...value, { category, indicator: name, content: '' }])
    setCustom('')
  }

  return <div className="report-processing-entry">
    <section className="report-process-panel report-process-picker" aria-label="常用加工要求">
      <nav className="report-process-categories" aria-label="加工要求类别">
        <h4>常用要求</h4>
        {Object.keys(requirements).map(name=><Button type="text" key={name} aria-pressed={category===name}
          onClick={()=>setCategory(name)} className={category===name?'is-active':''}>{name}</Button>)}
      </nav>
      <div className="report-process-indicators">
        <h4>{category}（多选）</h4>
        <div className="report-process-tags" role="group" aria-label={category}>
          {requirements[category].map(indicator=>{
            const selected=isSelected(category,indicator)
            return <Button key={indicator} size="small" disabled={disabled} className={'report-process-tag'+(selected?' is-selected':'')}
              icon={selected?<CheckOutlined/>:undefined} aria-pressed={selected} onClick={()=>toggle(category,indicator)}>{indicator}</Button>
          })}
        </div>
        <div className="report-custom-requirement">
          <Input aria-label="自定义指标名称" placeholder="输入其他要求" value={custom} disabled={disabled}
            onChange={event=>setCustom(event.target.value)} onPressEnter={event=>{event.preventDefault();addCustom()}}/>
          <Button icon={<PlusOutlined/>} disabled={disabled || !custom.trim() || isSelected(category,custom.trim())} onClick={addCustom}>添加</Button>
        </div>
      </div>
    </section>
    <section className="report-process-panel" aria-label="已选加工要求">
      <h4>要求指标填写</h4>
      {!value.length ? <div className="report-process-empty"><Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="尚未选择加工要求"/></div> :
        <table className="report-processing-table"><colgroup><col style={{width:38}}/><col style={{width:'24%'}}/><col style={{width:'20%'}}/><col/><col style={{width:58}}/></colgroup>
          <thead><tr>{['序号','要求指标','简要说明','要求内容','操作'].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{value.map((row,index)=><tr key={JSON.stringify([row.category,row.indicator])}>
            <td>{index+1}</td><td>{row.indicator}</td><td>{row.category}</td>
            <td><Input aria-label={row.indicator+'的具体要求'} disabled={disabled} placeholder="请输入" value={row.content ?? ''}
            onChange={event => onChange(value.map((item, i) => i === index ? { ...item, content: event.target.value } : item))}/>
            </td><td><Button type="text" size="small" danger disabled={disabled} aria-label={'移除'+row.category+'中的'+row.indicator}
              onClick={()=>onChange(value.filter((_,i)=>i!==index))}>删除</Button></td>
          </tr>)}</tbody>
        </table>}
    </section>
  </div>
}
