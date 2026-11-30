import React, { useRef, useState } from 'react'
import { Alert, AutoComplete, Button, Form, Input, InputNumber, Modal, Radio, Select, Space } from 'antd'
import { CheckOutlined, DeleteOutlined, PlusOutlined, SaveOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import { options } from './WarehouseForms'
import { receiptTypes } from './warehouse'
import { receiptAmountField, receiptNumbers, receiptSalesNames, requiredReceiptUnits } from './receipts'
import './receipt-editor.css'
import InboundSelect from './InboundSelect'
import {isCustomerLeftMark} from './inbound-catalog'

const standardUnits = ['件', '匹', '米']
const headerKeys = ['type', 'sales', 'client', 'team', 'receiver', 'driver', 'plate']
const lineKeys = ['id', 'packs', 'rolls', 'meters', 'yards', 'unit', 'location', 'packaging',
  'spec', 'length', 'lengthUnit', 'rollsPerPack', 'metersPerRoll', 'note']
const required = label => [{ required: true, whitespace: true, message: '请填写' + label }]

function initialLine(lot = {}) {
  const line = { unit: '匹', packaging: '匹装', lengthUnit: '米' }
  for (const key of lineKeys) {
    if (lot[key] != null) line[key] = lot[key]
  }
  const field = receiptAmountField[line.unit]
  if (field && !Object.hasOwn(lot, field) && lot.quantity != null) line[field] = lot.quantity
  if (Number.isFinite(line.meters)) line.meters = Math.round(line.meters)
  return line
}

function suggestions(lots, key, extras = []) {
  return options([...new Set([...extras, ...lots.map(lot => lot[key])].filter(Boolean))])
}

function TextField({ name, label, choices, needed }) {
  return <Form.Item name={name} label={label} rules={needed ? required(label) : undefined}>
    {choices ? <AutoComplete options={choices} allowClear filterOption={(input, item) =>
      item.value.toLowerCase().includes(input.trim().toLowerCase())}><Input maxLength={160} placeholder="选择或输入"/></AutoComplete> :
      <Input maxLength={160}/>}
  </Form.Item>
}

function Measure({ name, label, unit, needed, inactive, integer }) {
  return <Form.Item name={name} label={label} rules={needed ? [{
    required: true, type: integer ? 'integer' : 'number', min: integer ? 1 : 0.0001,
    message: '请填写大于零的' + label + (integer ? '（整数）' : ''),
  }] : undefined}>
    <InputNumber min={0} precision={integer ? 0 : 4} addonAfter={unit} disabled={inactive || undefined}
      placeholder={inactive ? '—' : needed || !unit ? '请输入' : undefined}/>
  </Form.Item>
}

function ReceiptLine({ field, index, unit, legacyYards, receipt, batch, removable, onRemove, locationChoices, table }) {
  const name = key => [field.name, key]
  const Cell = table ? 'td' : 'div'
  const choices = options(legacyYards ? [...standardUnits, '码'] : standardUnits)
  const form = Form.useFormInstance()
  const requiredUnits = requiredReceiptUnits[unit]
  const metersOnly = unit === '米'
  const piecesOnly = unit === '件'
  function changeUnit(nextUnit) {
    const clear = key => form.setFieldValue(['lines',field.name,key], undefined)
    for (const count of ['件','匹']) {
      if (count !== nextUnit) clear(receiptAmountField[count])
    }
    if (nextUnit !== '件') clear('length')
    if (nextUnit === '米') {
      for (const key of ['rollsPerPack','metersPerRoll']) clear(key)
    }
  }
  const unitLabel = table ? '主计量单位' : '主单位'
  const unitField = <Form.Item name={name('unit')} label={unitLabel} rules={required(unitLabel)}>
    {table ? <Radio.Group aria-label={unitLabel} options={choices} optionType="button" onChange={event=>changeUnit(event.target.value)}/> :
      <Select options={choices} onChange={changeUnit}/>}
  </Form.Item>
  const inputs = <>
    <Cell>{unitField}</Cell>
    {standardUnits.map(value=><Cell key={value}><Measure name={name(receiptAmountField[value])} label={value+'数'} unit={table?undefined:value}
      needed={requiredUnits.includes(value)} inactive={value!=='米' && value!==unit} integer={value==='米'}/></Cell>)}
    {legacyYards && <Cell><Measure name={name('yards')} label="实收码数" unit="码" needed={unit==='码'} inactive={unit!=='码'}/></Cell>}
    <Cell className="receipt-length-field">
      <Form.Item label="单件长度" htmlFor={'receipt-length-' + field.key}>
        <Space.Compact block>
          <Form.Item name={name('length')} noStyle><InputNumber id={'receipt-length-' + field.key} min={0} precision={4} disabled={!piecesOnly || undefined}/></Form.Item>
          <Form.Item name={name('lengthUnit')} noStyle><Select aria-label="单件长度单位" disabled={!piecesOnly || undefined} options={options(['米','码'])}/></Form.Item>
        </Space.Compact>
      </Form.Item>
    </Cell>
    <Cell><TextField name={name('location')} label="库位" choices={locationChoices}/></Cell>
    <Cell><Form.Item name={name('packaging')} label="包装方式">
      {table ? <Radio.Group aria-label="包装方式" options={options(['匹装','卷装'])} optionType="button"/> : <Select options={options(['匹装','卷装'])}/>}
    </Form.Item></Cell>
    <Cell><Measure name={name('rollsPerPack')} label="估算匹数/件" unit={table?undefined:'匹'} inactive={metersOnly}/></Cell>
    <Cell><Measure name={name('metersPerRoll')} label="估算米数/匹" unit={table?undefined:'米'} inactive={metersOnly}/></Cell>
    <Cell><TextField name={name('spec')} label="规格"/></Cell>
    <Cell><TextField name={name('note')} label="备注"/></Cell>
  </>
  const idField = <Form.Item hidden name={name('id')}><Input/></Form.Item>
  const remove = <Button type="text" size="small" danger={table} disabled={!removable}
    icon={table?undefined:<DeleteOutlined/>} aria-label={'删除明细 '+(index+1)} onClick={onRemove}>删除</Button>
  if (table) return <tr aria-label={'收货明细 '+(index+1)}>
    <td>{index+1}{idField}</td><td className="receipt-batch">{batch}</td>{inputs}<td>{remove}</td>
  </tr>
  return <section className="receipt-line" aria-label={'收货明细 '+(index+1)}>
    <header className="receipt-line-head"><div><h4>明细 {index+1}</h4><div className="receipt-line-codes">
      <span>收货单号 <b>{receipt}</b></span><span>坯布批次 <b>{batch}</b></span>
    </div></div>{removable && remove}</header>
    {idField}<div className="receipt-input-grid">{inputs}</div>
  </section>
}

const receiptColumns = [
  { label: '序号', width: 3 },
  { label: '坯布批次', width: 8 },
  { label: '收货计量', columns: [
    { label: '主计量单位', width: 8 }, { label: '件数', width: 6 }, { label: '匹数', width: 6 },
    { label: '米数', width: 6 }, { label: '单件长度', width: 9 },
  ] },
  { label: '存放与包装', columns: [{ label: '库位', width: 7 }, { label: '包装方式', width: 7.5 }] },
  { label: '数量估算', columns: [{ label: '每件匹数', width: 6 }, { label: '每匹米数', width: 6 }] },
  { label: '坯布资料', columns: [{ label: '规格', width: 10 }, { label: '备注', width: 13.5 }] },
  { label: '操作', width: 4 },
]

function DetailTable({children}) {
  return <div className="receipt-table-scroll" role="region" aria-label="收货明细表" tabIndex={0}>
    <table className="receipt-entry-table" aria-label="收货明细">
      {receiptColumns.map(group => <colgroup key={group.label}>
        {(group.columns || [group]).map(column => <col key={column.label} style={{width: column.width + '%'}}/>)}
      </colgroup>)}
      <thead>
        <tr>{receiptColumns.map(group => group.columns
          ? <th key={group.label} scope="colgroup" colSpan={group.columns.length}>{group.label}</th>
          : <th key={group.label} scope="col" rowSpan={2}>{group.label}</th>)}</tr>
        <tr>{receiptColumns.flatMap(group => group.columns || []).map(column =>
          <th key={column.label} scope="col">{column.label}</th>)}</tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  </div>
}

export default function ReceiptEditor({ rows, lots = [], customers = [], salesNames = [], actor, busy, onClose, onSave }) {
  const first = rows?.[0]
  const received = Boolean(first && first.receiptStatus !== 'pending')
  const [form] = Form.useForm()
  const [openedAt] = useState(() => new Date().toISOString())
  const [initial] = useState(() => {
    const header = first ? Object.fromEntries(headerKeys.map(key => [key, first[key]])) : { type: receiptTypes[0], receiver: actor }
    return { ...header, client:isCustomerLeftMark(header.client)?header.client.trim():undefined, lines: first ? rows.map(initialLine) : [initialLine()] }
  })
  const watched = Form.useWatch(values => values.lines?.map(line => ({ id: line?.id, unit: line?.unit })), form) || initial.lines
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const savingRef = useRef(false)
  const working = busy || saving
  const preview = receiptNumbers(lots, openedAt)
  const receipt = first?.receipt || preview.receipt
  const legacyIds = new Set(rows?.filter(row => row.unit === '码' || Object.hasOwn(row, 'yards')).map(row => row.id))
  const locations = suggestions(lots, 'location')

  async function save() {
    if (savingRef.current || busy) return
    savingRef.current = true
    setSaving(true)
    setError('')
    try {
      await form.validateFields()
      const { lines, ...header } = form.getFieldsValue()
      const result = lines.map(line => {
        const field = receiptAmountField[line.unit]
        const entry = { ...line }
        if (Number.isFinite(entry.meters)) entry.meters = Math.round(entry.meters)
        if (entry.unit !== '件') {
          entry.length = null
          entry.lengthUnit = null
        }
        return { ...entry, quantity: entry[field] }
      })
      await onSave(header, result, 'received')
    } catch (cause) {
      const field = cause?.errorFields?.[0]
      if (field) form.scrollToField(field.name, { block: 'center', focus: true })
      setError(field?.errors?.[0] || cause?.message || '保存收货单失败')
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const close = () => { if (!working) onClose() }
  return <Modal open centered onCancel={close} width={first ? 980 : 'min(1800px, calc(100vw - 32px))'}
    className={first?'receipt-editor':'receipt-editor new-receipt'} maskClosable={!working} keyboard={!working}
    closable={!working} title={first ? '修改白坯收货单' : '新增白坯收货单'}
    footer={<div className="receipt-editor-footer">
      {error && <Alert type="error" message={error} showIcon/>}
      <div className="receipt-editor-actions">
        <Button disabled={working} onClick={onClose}>取消</Button>
        <Button type="primary" disabled={busy} loading={saving}
          icon={received ? <SaveOutlined/> : <CheckOutlined/>} onClick={save}>{received ? '保存修改' : '确认收货'}</Button>
      </div>
    </div>}>
    <Form layout={first?'vertical':'horizontal'} name="warehouse-receipt" form={form} initialValues={initial} disabled={working} validateTrigger="onBlur">
      <h3>收货信息</h3>
      <dl className="receipt-document-meta">
      <div><dt>收货编号</dt><dd>{receipt}</dd></div>
      <div><dt>进仓时间</dt><dd>{first && !first.receivedAt ? '确认收货时自动记录' : dayjs(first?.receivedAt||openedAt).format('YYYY-MM-DD HH:mm')}</dd></div>
    </dl>
      <div className="receipt-header-grid">
        <Form.Item className="receipt-type" name="type" label="收货类型" rules={required('收货类型')}>
          <Radio.Group options={options(receiptTypes)} optionType={first?'button':'default'} buttonStyle="solid"/>
        </Form.Item>
        <TextField name="sales" label="业务员" needed choices={options(receiptSalesNames(lots, [...salesNames, actor, first?.sales]))}/>
        <Form.Item name="client" label="客户" rules={required('客户')}>
          <InboundSelect choices={customers} placeholder="请选择左订字"/>
        </Form.Item>
        <Form.Item name="team" label="收货班组" rules={required('收货班组')}>{first?<Select options={options(['甲','乙','丙'])} placeholder="选择班组"/>:<Radio.Group aria-label="收货班组" optionType="button" options={options(['甲','乙','丙'])}/>}</Form.Item>
        <TextField name="driver" label="驾驶员" choices={suggestions(lots, 'driver')}/>
        <TextField name="plate" label="送货车牌" choices={suggestions(lots, 'plate')}/>
        <TextField name="receiver" label="收货员" needed choices={suggestions(lots, 'receiver', [actor])}/>
      </div>
      <Form.List name="lines">{(fields, { add, remove }) => {
        let next = preview.firstLotNumber
        const lines = fields.map((field,index)=>{
          const line=watched[field.name]||{}
          const batch=line.id||preview.lotPrefix+String(next++).padStart(4,'0')
          return <ReceiptLine key={field.key} field={field} index={index} unit={line.unit||'匹'} table={!first}
            legacyYards={legacyIds.has(line.id)} receipt={receipt} batch={batch} removable={fields.length>1}
            onRemove={()=>remove(field.name)} locationChoices={locations}/>
        })
        return <><div className="receipt-detail-heading"><h3>收货明细</h3>
          {!first&&<Button type="primary" icon={<PlusOutlined/>} aria-label="新增收货明细" onClick={()=>add(initialLine())}>新增</Button>}
        </div>
          {first ? <>{lines}<Button type="dashed" block icon={<PlusOutlined/>} onClick={()=>add(initialLine())}>新增收货明细</Button></> : <DetailTable>{lines}</DetailTable>}
        </>
      }}</Form.List>
    </Form>
  </Modal>
}
