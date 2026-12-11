import React, {useEffect, useMemo, useState} from 'react'
import {createPortal, flushSync} from 'react-dom'
import {Button, DatePicker, Empty, Input, Modal, Select, Space, Table} from 'antd'
import {PrinterOutlined, SearchOutlined} from '@ant-design/icons'
import dayjs from 'dayjs'
import {receiptQuantity} from './receipts'
import './receipt-query.css'

const periods = [[1, '近一月'], [3, '近三月'], [6, '近半年'], [12, '近一年']]
const statusOptions = ['全部', '已入库', '未入库'].map(value => ({value, label: value}))

function periodRange(months) {
  const end = dayjs().startOf('day')
  return [end.subtract(months, 'month'), end]
}

function initialFilters() {
  return {term: '', status: '全部', range: periodRange(3)}
}

function findReceipts(lots, {term, status, range}) {
  const search = term.trim().toLowerCase()
  const first = range?.[0].startOf('day').valueOf()
  const last = range?.[1].endOf('day').valueOf()
  return lots.filter(lot => {
    if (lot.receiptStatus === 'pending') return false
    if (status !== '全部' && Boolean(lot.storedAt) !== (status === '已入库')) return false
    if (range) {
      const date = lot.receivedAt && dayjs(lot.receivedAt)
      if (!date || !date.isValid() || date.valueOf() < first || date.valueOf() > last) return false
    }
    return !search || [lot.mark, lot.sales, lot.client, lot.id, lot.receipt]
      .some(value => String(value ?? '').toLowerCase().includes(search))
  }).sort((a, b) => (Date.parse(b.receivedAt) || 0) - (Date.parse(a.receivedAt) || 0))
}

const measure = (value, unit) => value == null || value === '' ? '—' : value + ' ' + unit
const columns = [
  {title: '订字', dataIndex: 'mark', width: 95},
  {title: '品名', dataIndex: 'fabric', width: 125},
  {title: '门幅', dataIndex: 'width', width: 85, render: (value, lot) => measure(value, lot.widthUnit || 'cm')},
  {title: '克重', dataIndex: 'weight', width: 95, render: (value, lot) => measure(value, lot.weightUnit || 'g/m²')},
  {title: '业务员', dataIndex: 'sales', width: 85},
  {title: '客户', dataIndex: 'client', width: 125},
  {title: '收货数量', dataIndex: 'quantity', width: 155, render: (_, lot) => receiptQuantity(lot)},
  {title: '规格', dataIndex: 'spec', width: 110},
  {title: '收货日期', dataIndex: 'receivedAt', width: 110, render: value => value && dayjs(value).isValid() ? dayjs(value).format('YYYY-MM-DD') : '—'},
  {title: '坯布批次', dataIndex: 'id', width: 145},
  {title: '收货类别', dataIndex: 'type', width: 100},
  {title: '备注', dataIndex: 'note', width: 150},
].map(column => ({render: value => value || '—', ...column}))

function PrintedReceipts({rows}) {
  return createPortal(<section className="receipt-query-print">
    <h1>收货查询</h1>
    <p>共 {rows.length} 条收货明细</p>
    <table>
      <colgroup>{columns.map(col => <col key={col.dataIndex} style={{width: col.width / tableWidth * 100 + '%'}}/>)}</colgroup>
      <thead><tr>{columns.map(col => <th key={col.dataIndex} scope="col">{col.title}</th>)}</tr></thead>
      <tbody>{rows.map(lot => <tr key={lot.id}>{columns.map(col =>
        <td key={col.dataIndex}>{col.render(lot[col.dataIndex], lot)}</td>
      )}</tr>)}</tbody>
    </table>
  </section>, document.body)
}

const tableWidth = columns.reduce((sum, column) => sum + column.width, 0)

export default function ReceiptQuery({lots, onClose}) {
  const [draft, setDraft] = useState(initialFilters)
  const [applied, setApplied] = useState(draft)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [printRows, setPrintRows] = useState(null)
  const rows = useMemo(() => findReceipts(lots, applied), [lots, applied])

  useEffect(() => {
    const afterPrint = () => setPrintRows(null)
    window.addEventListener('afterprint', afterPrint)
    return () => window.removeEventListener('afterprint', afterPrint)
  }, [])

  function apply(filters) {
    setDraft(filters)
    setApplied(filters)
    setPage(1)
  }

  function print() {
    flushSync(() => setPrintRows(rows))
    window.print()
  }

  return <Modal className="receipt-query" title="收货查询" width={1340} open onCancel={onClose} footer={<Button onClick={onClose}>关闭</Button>}>
    <form className="receipt-query-filters" onSubmit={event => {event.preventDefault(); apply(draft)}}>
      <div>
        <label htmlFor="receipt-query-term">查询内容</label>
        <Input id="receipt-query-term" allowClear prefix={<SearchOutlined/>} value={draft.term}
          onChange={event => setDraft({...draft, term: event.target.value})} placeholder="订字、业务员、客户、坯布批次或收货编号"/>
      </div>
      <div>
        <label htmlFor="receipt-query-status">入库状态</label>
        <Select id="receipt-query-status" options={statusOptions} value={draft.status} onChange={status => setDraft({...draft, status})}/>
      </div>
      <div>
        <label htmlFor="receipt-query-start">收货日期</label>
        <DatePicker.RangePicker id={{start: 'receipt-query-start', end: 'receipt-query-end'}} placeholder={['开始日期', '结束日期']}
          value={draft.range} onChange={range => setDraft({...draft, range})}/>
      </div>
      <Space className="receipt-query-actions" wrap>
        <Button type="primary" htmlType="submit" icon={<SearchOutlined/>}>查询</Button>
        <Button onClick={() => apply(initialFilters())}>重置</Button>
      </Space>
      <div className="receipt-query-periods" role="group" aria-label="快捷收货日期">
        {periods.map(([months, label]) => {
          const range = periodRange(months)
          const selected = draft.range?.every((date, index) => date.isSame(range[index], 'day'))
          return <Button key={months} size="small" type={selected ? 'primary' : 'default'} ghost={Boolean(selected)}
            aria-pressed={Boolean(selected)} onClick={() => apply({...draft, range})}>{label}</Button>
        })}
      </div>
    </form>
    <div className="receipt-query-results">
      <span aria-live="polite">共 <b>{rows.length}</b> 条收货明细</span>
      <Button icon={<PrinterOutlined/>} onClick={print} disabled={!rows.length}>打印</Button>
    </div>
    <Table bordered size="small" rowKey="id" columns={columns} dataSource={rows} scroll={{x: tableWidth}}
      pagination={{current:Math.min(page,Math.max(1,Math.ceil(rows.length/pageSize))),pageSize,showSizeChanger:true,showQuickJumper:true,
        pageSizeOptions:[10,20,50],onChange:(next,size)=>{setPage(size===pageSize?next:1);setPageSize(size)}}}
      locale={{emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有符合条件的收货明细"/>}}/>
    {printRows && <PrintedReceipts rows={printRows}/>}
  </Modal>
}
