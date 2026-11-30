import React, {useMemo, useState} from 'react'
import {Alert, Button, Empty, Input, InputNumber, Modal, Table} from 'antd'
import {SearchOutlined} from '@ant-design/icons'
import dayjs from 'dayjs'
import {balance, validateAllocations} from './warehouse'
import {sameReportFabric} from './order-report'
import {receiptAmountField} from './receipts'
import './report-lot-picker.css'

const compatibilityMessage = '同一报单的批次须具有相同的品名、白坯克重和门幅，克重和门幅的单位也须一致。'

function unchangedLot(original, current) {
  return original && current && original.client === current.client && original.storedAt === current.storedAt &&
    original.unit === current.unit && sameReportFabric(original, current)
}

function measuredQuantity(lot, unit, quantity) {
  if (unit === lot.unit) return quantity ?? '—'
  // The receipt's secondary counts only describe the full original lot.
  const measured = lot[receiptAmountField[unit]]
  return quantity === lot.quantity && Number.isFinite(measured) && measured > 0 ? measured : '—'
}

export default function ReportLotPicker({client, lots, orders, allocations = [], onApply, onCancel}) {
  const inventory = useMemo(() => new Map(lots
    .filter(lot => client && lot.client === client && lot.storedAt)
    .map(lot => [lot.id, {...lot, available: balance(lot, orders).available}])), [client, lots, orders])
  const [draft, setDraft] = useState(() => new Map(allocations.map(line =>
    [line.lotId, {quantity: line.quantity, snapshot: inventory.get(line.lotId)}])))
  const [input, setInput] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [error, setError] = useState('')

  const staleIds = [...draft.keys()].filter(id => !unchangedLot(draft.get(id).snapshot, inventory.get(id)))
  const selectedLot = [...draft.keys()].map(id => inventory.get(id)).find(Boolean)
  const incompatible = lot => selectedLot && !sameReportFabric(lot, selectedLot)
  const availableRows = [...inventory.values()].filter(lot => lot.available > 0 || draft.has(lot.id))
  const rows = availableRows.filter(lot => [lot.id, lot.mark, lot.fabric]
    .some(value => String(value ?? '').toLowerCase().includes(search)))
  const units = ['匹', '米', '件']
  if (availableRows.some(lot => lot.unit === '码')) units.push('码')

  function updateSelection(lot, selected, quantity) {
    setDraft(current => {
      const next = new Map(current)
      if (selected) next.set(lot.id, {quantity, snapshot: lot})
      else next.delete(lot.id)
      return next
    })
    setError('')
  }

  function apply() {
    if (!draft.size) return setError('请先选择至少一个坯布批次，并填写指定数量。')
    if (staleIds.length) return setError('所选批次已发生变更，请移除失效批次后重新选择。')
    if ([...draft.keys()].some(id => incompatible(inventory.get(id)))) return setError(compatibilityMessage)
    const lines = [...draft].map(([lotId, line]) => ({lotId, quantity: line.quantity}))
    try {
      validateAllocations({client, fabric: selectedLot.fabric, allocations: lines}, lots, orders)
    } catch (cause) {
      setError(cause.message)
      return
    }
    onApply(lines)
  }

  function filter(value) {
    setInput(value)
    setSearch(value.trim().toLowerCase())
    setPage(1)
  }

  const amountColumns = units.flatMap(unit => [
    {title: '指定' + unit + '数', key: 'specified' + unit, width: 84, align: 'right', render: (_, lot) => {
      const quantity = draft.get(lot.id)?.quantity
      if (lot.unit !== unit) return measuredQuantity(lot, unit, quantity)
      return <InputNumber size="small" controls={false} aria-label={lot.id + ' 指定' + unit + '数'}
        value={quantity ?? null} placeholder="填写" step={1}
        disabled={lot.available <= 0 || Boolean(incompatible(lot)) || staleIds.includes(lot.id)}
        status={quantity != null && (quantity <= 0 || quantity > lot.available) ? 'error' : undefined}
        onChange={value => {if (value != null || draft.has(lot.id)) updateSelection(lot, true, value)}}/>
    }},
    {title: '可用' + unit + '数', key: 'available' + unit, width: 65, align: 'right',
      render: (_, lot) => <span className={lot.unit === unit ? 'report-lot-balance' : undefined}>{measuredQuantity(lot, unit, lot.available)}</span>},
  ])
  const columns = [
    {title: '订字 / 品名', key: 'description', width: 142, render: (_, lot) =>
      <div className="report-lot-description"><strong>{lot.mark || '—'}</strong><span>{lot.fabric || '—'}</span></div>},
    {title: '坯布批次', dataIndex: 'id', width: 128},
    ...amountColumns,
    {title: '每件匹数', dataIndex: 'rollsPerPack', width: 78, align: 'right', render: value => value ?? '—'},
    {title: '每匹米数', dataIndex: 'metersPerRoll', width: 78, align: 'right', render: value => value ?? '—'},
    {title: '白坯克重', key: 'weight', width: 100, render: (_, lot) => lot.weight ? lot.weight + ' ' + (lot.weightUnit || 'g/m²') : '—'},
    {title: '白坯门幅', key: 'width', width: 90, render: (_, lot) => lot.width ? lot.width + ' ' + (lot.widthUnit || 'cm') : '—'},
    {title: '收货类型', dataIndex: 'type', width: 87, render: value => value || '—'},
    {title: '入仓时间', dataIndex: 'storedAt', width: 135, render: value => dayjs(value).format('YYYY-MM-DD HH:mm')},
  ]
  const emptyText = !client ? '请返回上一步选择客户。' : availableRows.length ? '没有匹配的批次，请调整查询条件。' :
    '该客户暂无可领用的坯布。请核对白坯入库记录和已占用数量。'
  const pageSize = 10

  return <Modal open centered className="report-lot-picker" title="选择客户坯布" width="min(1600px, calc(100vw - 32px))"
    onCancel={onCancel} footer={<div className="report-lot-footer">
      <span aria-live="polite">已选 <b>{draft.size}</b> 个批次</span>
      <div><Button onClick={onCancel}>上一步</Button><Button type="primary" onClick={apply}>选定坯布</Button></div>
    </div>}>
    <div className="report-lot-toolbar">
      <div className="report-lot-customer"><span>客户</span><strong>{client || '未选择'}</strong></div>
      <Input allowClear prefix={<SearchOutlined/>} aria-label="查询订字、坯布批次或品名" placeholder="订字、坯布批次或品名"
        value={input} onChange={event => setInput(event.target.value)} onPressEnter={event => {event.preventDefault(); filter(input)}}/>
      <Button onClick={() => filter(input)}>查询</Button><Button onClick={() => filter('')}>重置</Button>
    </div>
    <p className="report-lot-note">按批次的主计量单位填写指定数量。{draft.size > 0 && '多选批次须为同品名、同克重、同门幅。'}</p>
    {staleIds.length > 0 && <Alert type="warning" showIcon message={'批次资料已变更或已失效：' + staleIds.join('、')}
      action={<Button size="small" onClick={() => {
        setDraft(current => new Map([...current].filter(([id]) => !staleIds.includes(id))))
        setError('')
      }}>移除失效批次</Button>}/>}
    {error && <Alert type="error" showIcon message={error}/>}
    <Table size="small" bordered rowKey="id" columns={columns} dataSource={rows}
      rowSelection={{selectedRowKeys: [...draft.keys()], hideSelectAll: true, columnWidth: 36,
        getCheckboxProps: lot => ({'aria-label': '选择批次 ' + lot.id, disabled: !draft.has(lot.id) && (lot.available <= 0 || Boolean(incompatible(lot))),
          title: incompatible(lot) ? compatibilityMessage : undefined}),
        onSelect: (lot, selected) => updateSelection(lot, selected, draft.get(lot.id)?.quantity)}}
      scroll={{x: 36 + columns.reduce((width, column) => width + column.width, 0), y: '45vh'}}
      pagination={{pageSize, current: Math.min(page, Math.max(1, Math.ceil(rows.length / pageSize))), hideOnSinglePage: true,
        showSizeChanger: false, onChange: setPage, showTotal: total => '共 ' + total + ' 个批次'}}
      locale={{emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={emptyText}/>}}/>
  </Modal>
}
