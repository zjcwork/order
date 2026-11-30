import { orderColors } from './confirmation'
import React, { useState } from 'react'
import { Checkbox, Empty, Input, Table, Tag } from 'antd'
import { SearchOutlined } from '@ant-design/icons'
import { CardProgress, StageBadge } from './OrderFlow'
import { stageOf, stages, overdue } from './workflow'
import { Swatch } from './Graphics'

const queues = [
  ['全部', null], ['化验室待审', ['lab']], ['待开卡', ['issue']],
  ['带布跟进', ['queued', 'running']], ['工艺待审', ['review']], ['已通过', ['approved']],
]
export default function ReviewBoard({ orders, onOpen }) {
  const [queue, setQueue] = useState(0)
  const [query, setQuery] = useState('')
  const [lateOnly, setLateOnly] = useState(false)
  const [current, setCurrent] = useState(1)
  const confirmed = orders.filter(o => o.status === '已确认')
  const inQueue = (o, index) => !queues[index][1] || queues[index][1].includes(stageOf(o))
  const rows = confirmed.filter(o => inQueue(o, queue)
    && (!lateOnly || overdue(o.card))
    && [o.id,o.client,o.card?.id,o.card?.owner,...orderColors(o).flatMap(c=>[c.color,c.colorCode])].some(value => value?.toLowerCase().includes(query.trim().toLowerCase())))
  const columns = [
    { title: '订单 / 客户', width: 152, render: (_,o) => <div className="cell-stack"><button className="order-code" onClick={() => onOpen(o)}>{o.id}</button><small>{o.client}</small></div> },
    { title: '色样 / 染料类型', width: 145, render: (_,o) => <div className="swatch-cell"><Swatch shade={o.shade}/><div className="cell-stack"><span>{o.color}{o.otherColors?.length?' 等 '+(o.otherColors.length+1)+' 色':''}</span><small>{o.lab?.dye || '待审染料'}</small></div></div> },
    { title: '当前环节', width: 112, render: (_,o) => <StageBadge order={o}/> },
    { title: '带布卡 / 负责人', width: 155, render: (_,o) => o.card ? <div className="cell-stack"><button className="order-code" onClick={() => onOpen(o)}>{o.card.id}</button><small>{o.card.owner}</small></div> : <span className="muted">尚未开卡</span> },
    { title: '带布进度', width: 145, render: (_,o) => o.card ? <CardProgress card={o.card}/> : '—' },
    { title: '计划完成', width: 120, render: (_,o) => <div className="cell-stack"><span>{o.card?.due || '—'}</span>{overdue(o.card) && <Tag color="volcano" bordered={false}>带布超期</Tag>}</div> },
    { title: '操作', width: 90, render: (_,o) => <button className="action-link" onClick={() => onOpen(o)}>{stages[stageOf(o)].action}</button> },
  ]
  return <section className="list-card review-board">
    <div className="panel-head"><div className="section-label"><span className="section-line"/><h2>审核与带布台账</h2></div><span className="board-summary">已确认订单 {confirmed.length} 笔</span></div>
    <nav className="order-tabs" aria-label="审核环节">{queues.map(([label],i) =>
      <button key={label} aria-pressed={queue === i} className={queue === i ? 'chosen' : ''} onClick={() => {setQueue(i);setCurrent(1)}}>{label}<em>{confirmed.filter(o => inQueue(o,i)).length}</em></button>
    )}</nav>
    <div className="filter-row">
      <Input className="board-search" prefix={<SearchOutlined/>} allowClear placeholder="搜索订单、卡号、客户或负责人" value={query} onChange={e => {setQuery(e.target.value);setCurrent(1)}}/>
      <Checkbox checked={lateOnly} onChange={e => {setLateOnly(e.target.checked);setCurrent(1)}}>仅看带布超期</Checkbox>
    </div>
    <div className="table-wrap"><Table rowKey="id" size="middle" scroll={{x:930}} columns={columns} dataSource={rows}
      pagination={{current:Math.min(current,Math.max(1,Math.ceil(rows.length/8))),onChange:setCurrent,pageSize:8,showSizeChanger:false,showTotal:n=>'共 '+n+' 笔订单'}}
      locale={{emptyText:<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="当前条件下没有订单"/>}}/></div>
  </section>
}
