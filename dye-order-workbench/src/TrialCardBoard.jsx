import React, {useEffect, useMemo, useState} from 'react'
import {Button, DatePicker, Empty, Input, Switch, Table, Tag} from 'antd'
import {CheckCircleFilled, CloseCircleFilled, PlusOutlined, PrinterOutlined, SearchOutlined} from '@ant-design/icons'
import dayjs from 'dayjs'
import {inspectionItems, trialState} from './trial-cards.js'
import {currentInspection} from './trial-cycle.js'
import {trialDifferenceRows} from './trial-differences.js'
import './trial-cards.css'

const tabs = {
  notice: {name:'带布通知', date:'通知日期', empty:'暂无待开卡的带布通知'},
  running: {name:'进行中', date:'开卡日期', empty:'暂无进行中的带布卡'},
  inspect: {name:'待验收', date:'开卡日期', empty:'暂无待验收的带布卡'},
  confirm: {name:'待确认', date:'验收日期', empty:'暂无待确认的验收单'},
  done: {name:'验收记录', date:'操作日期', empty:'暂无验收记录'},
}
const blankQuery = {term:'', range:null}
const dash = '—'
const display = value => value === '' || value == null ? dash : value
const stamp = value => value && dayjs(value).isValid() ? dayjs(value).format('YYYY-MM-DD HH:mm') : dash
const column = (title, width, cell, extra) => ({title, key:title, width, render:(_,row,index)=>cell(row,index), ...extra})
const asMarks = marks => (Array.isArray(marks) ? marks : [marks]).filter(Boolean)

function differences(source) {
  const steps = source.steps?.length ? source.steps : [{name:'整卡工艺', planned:source.plannedProcess, actual:source.actualProcess}]
  return steps.filter(step=>step.actual?.trim() && step.planned?.trim() && trialDifferenceRows(step).length)
}

function lastRecordAction(order,record) {
  if (record.confirmedAt) return {type:'确认',time:record.confirmedAt,by:record.confirmedBy}
  if (record.supersededAt) return {type:'重带',time:record.supersededAt,by:record.supersededBy}
  const history = order.history || []
  const registered = history.findIndex(event=>event.action === '登记带布验收' && event.recordId === record.id)
  const retry = registered >= 0 && history.slice(registered+1).find(event=>event.cardId === order.card.id &&
    ['工艺审核退回原卡复做','重新带布'].includes(event.action))
  return retry ? {type:'重带',time:retry.time,by:retry.by} : {type:'验收',time:record.time,by:record.by}
}

function buildRows(orders, markForOrder) {
  const groups = Object.fromEntries(Object.keys(tabs).map(key=>[key,[]]))
  const previousTrials = new Map()
  for (const order of orders) {
    const card = order.card
    const marks = asMarks(markForOrder(order))
    const started = card?.startedAt || card?.finishedAt
    if (started) {
      for (const mark of marks) {
        if (!previousTrials.has(mark)) previousTrials.set(mark,[])
        previousTrials.get(mark).push(started)
      }
    }
    const state = trialState(order)
    function add(key, record) {
      const snapshot = record?.snapshot
      const source = snapshot || card || {}
      const row = {
        key:record ? JSON.stringify([order.id,record.id]) : order.id, order, record, source,
        marks:snapshot ? asMarks(snapshot.marks ?? snapshot.mark) : marks,
        cardId:snapshot?.cardId ?? card?.id,
        cardTime:snapshot?.cardTime ?? card?.time,
        fabric:snapshot?.fabric ?? order.fabric,
        cut:snapshot ? snapshot.cut : order.trialNotice?.cut ?? card?.cut,
      }
      if (key === 'done') row.lastAction = lastRecordAction(order,record)
      row.date = {
        notice:order.trialNotice?.time || order.lab?.time, running:row.cardTime,
        inspect:row.cardTime, confirm:record?.time, done:row.lastAction?.time,
      }[key]
      if (['inspect','confirm','done'].includes(key)) row.differences = differences(source)
      groups[key].push(row)
    }
    const records = card?.inspections || []
    const current = currentInspection(order)
    if (state === 'confirm') add(state,current)
    else if (state && state !== 'done') add(state)
    for (const record of records) if (record.confirmedAt || record !== current) add('done', record)
  }
  for (const row of groups.notice) {
    for (const mark of row.marks) {
      for (const time of previousTrials.get(mark) || []) {
        if (row.date && dayjs(time).isBefore(row.date) && (!row.lastTrial || dayjs(time).isAfter(row.lastTrial))) row.lastTrial = time
      }
    }
  }
  for (const rows of Object.values(groups)) rows.sort((a,b)=>String(b.date || '').localeCompare(String(a.date || '')) || a.key.localeCompare(b.key))
  return groups
}

function matches(row, {term,range}) {
  const text = term.trim().toLowerCase()
  if (text && ![...row.marks,row.cardId,row.order.id,row.order.reportNo].some(value=>String(value ?? '').toLowerCase().includes(text))) return false
  if (!range) return true
  return Boolean(row.date && !dayjs(row.date).isBefore(range[0],'day') && !dayjs(row.date).isAfter(range[1],'day'))
}

function elapsed(since, now) {
  if (!since) return dash
  const minutes = now.diff(dayjs(since),'minute')
  if (!Number.isFinite(minutes) || minutes < 0) return dash
  if (minutes < 60) return minutes+' 分钟'
  const hours = Math.floor(minutes/60)
  return hours < 24 ? hours+' 小时 '+(minutes%60)+' 分' : Math.floor(hours/24)+' 天 '+(hours%24)+' 小时'
}

// Reconstruct when the current operation began. Progress reports within the
// same operation do not restart its clock.
function operationStart(order) {
  const card = order.card
  if (!card.startedAt) return null
  const steps = (card.steps || []).map(step=>({id:step.id,name:step.name,percent:0}))
  let operation = steps[0]?.name || '已开始'
  let since = card.startedAt
  for (const event of order.history || []) {
    if (event.cardId !== card.id || event.time < card.startedAt) continue
    let next
    if (event.action === '更新带布进度') next = event.operation
    if (event.stepId) {
      const step = steps.find(item=>item.id === event.stepId)
      if (step) {
        step.percent = event.percent
        next = (steps.find(s=>s.percent > 0 && s.percent < 100) || steps.find(s=>s.percent < 100))?.name || '待登记完工'
      }
    }
    if (event.action === '工艺审核退回原卡复做' || event.action === '重新带布') {
      steps.forEach(step=>{step.percent=0})
      next = '待复做'
    }
    if (next && next !== operation) { operation = next; since = event.time }
  }
  return operation === card.operation ? since : null
}

function Marks({row}) {
  return row.marks.length ? <div className="order-marks">{row.marks.map(mark=><span key={mark}>{mark}</span>)}</div> : dash
}

function Action({action, row, dispatch, busy, children, title}) {
  return <Button size="small" type="link" disabled={busy} title={title}
    onClick={()=>dispatch(action,row.order,row.record)}>{children}</Button>
}

function DifferenceContent({items}) {
  if (!items.length) return '无异常'
  return items.map((step,index)=><div className="trial-difference-group" key={step.id || index}>
    {items.length>1 && <strong>{step.name}</strong>}
    {trialDifferenceRows(step).map(({label,planned,actual})=>{
      return <div key={label} className="trial-difference-grid trial-difference-value">
        <span>{label || '工艺说明'}</span>
        <span>{planned || '-'}</span>
        <span className="trial-difference-changed">{actual || '-'}</span>
      </div>
    })}
  </div>)
}

function Result({value}) {
  if (!value) return dash
  const color = ['合格','通过'].includes(value) ? 'green' : ['不合格','退回','重带','不通过'].includes(value) ? 'volcano' : 'default'
  return <Tag color={color} bordered={false}>{value}</Tag>
}

function ProcessRoute({card}) {
  if (!card.steps?.length) return display(card.plannedProcess)
  const current = card.steps.findIndex(step=>step.name === card.operation && step.percent < 100)
  return <div className="trial-route">{card.steps.map((step,index)=>{
    const status = step.percent === 100 ? '已完成' : index === current || step.percent > 0 ? '进行中' : '待进行'
    return <span key={step.id || index} className={status === '待进行' ? undefined : 'trial-route-progress'}
      title={step.name+' · '+status}>{index > 0 && '->'}{step.name}</span>
  })}</div>
}

function checkCell(value) {
  if (value == null) return <span className="muted" aria-label="未判定" title="未判定">{dash}</span>
  return value ? <span role="img" aria-label="合格" title="合格" className="trial-check-pass"><CheckCircleFilled/></span> :
    <span role="img" aria-label="不合格" title="不合格" className="trial-check-fail"><CloseCircleFilled/></span>
}

function boardColumns(tab, {offset,now,role,busy,onCommand}) {
  const act = (row,action,label,title) => <Action row={row} action={action} dispatch={onCommand} busy={busy} title={title}>{label}</Action>
  const marks = column('订字',142,row=><Marks row={row}/>)
  const fabric = column('品名',125,row=>display(row.fabric))
  const cardNumber = column(tab === 'running' ? '卡号' : '流程卡号',148,row=><button type="button" className="order-code"
    disabled={busy} onClick={()=>onCommand('open',row.order)} title="查看原流程卡">{row.cardId}</button>)
  const cardTime = column('开卡时间',150,row=>{
    const opened=stamp(row.cardTime)
    if(tab!=='running' || opened===dash) return opened
    const duration=elapsed(row.cardTime,now)
    return <div className="cell-stack"><span>{opened}</span>{duration!==dash && <small>已开卡 {duration}</small>}</div>
  })
  const pinned = {fixed:'right'}
  const retry = row=>act(row,'retry','重带',role === '生产科' ? '登记重带原因' : '由生产科办理重带')
  if (tab === 'notice') return [
    column('序号',58,(_row,index)=>offset+index+1), marks,
    column('带布数量',98,({order})=>order.trialNotice?.quantity == null ? <span className="muted">待填写</span> :
      [order.trialNotice.quantity,order.trialNotice.unit].filter(value=>value != null).join(' ')),
    column('备注',158,({order})=>display(order.trialNotice?.note)), fabric,
    column('订单类型',105,({order})=>display(order.orderType)),
    column('通知时间',150,row=>stamp(row.date)), column('上次带布时间',150,row=>stamp(row.lastTrial)),
    column('带布状态',98,()=> <Tag color="gold" bordered={false}>待开卡</Tag>),
    column('发起人',82,({order})=>display(order.trialNotice?.by || order.lab?.by)),
    column('切布',79,row=><Switch size="small" checked={Boolean(row.cut)} disabled={busy}
      aria-label={row.order.id+' 切布'} checkedChildren="是" unCheckedChildren="否" onChange={()=>onCommand('cut',row.order)}/>),
    column('开卡',72,row=>act(row,'open','开卡'),pinned),
  ]
  if (tab === 'running') return [
    cardNumber, marks, column('类型',100,({order})=>display(order.orderType)), cardTime,
    column('工序信息',242,({order:{card}})=><ProcessRoute card={card}/>),
    column('工序停留时长',146,({order})=>elapsed(operationStart(order),now)),
    column('操作',104,row=><div className="trial-actions">{act(row,'open','登记','登记现场进度')}{retry(row)}</div>,pinned),
  ]
  return [
    cardNumber, marks, fabric,
    column('异常工序',122,row=>row.differences.length ? <div className="trial-difference-names">
      {row.differences.map((step,index)=><span key={step.id || index}>{step.name}</span>)}</div> : '无异常'),
    {title:'异常内容',key:'differences',align:'center',children:[
      column('参数',136,row=><DifferenceContent items={row.differences}/>,{onCell:()=>({colSpan:3})}),
      column('设定',74,()=>null,{align:'center',onCell:()=>({colSpan:0})}),
      column('实际',74,()=>null,{align:'center',onCell:()=>({colSpan:0})}),
    ]}, cardTime,
    column('检测数据',112,({record})=><dl className="trial-compact-facts">
      <div><dt>门幅</dt><dd>{record?.width == null ? dash : record.width+' '+(record.widthUnit || record.snapshot?.widthUnit || 'cm')}</dd></div>
      <div><dt>pH值</dt><dd>{display(record?.ph)}</dd></div>
    </dl>),
    column('验收项目',180,({record})=><div className="trial-inspection-checks">{inspectionItems.map(item=>
      <span key={item}><span>{item}</span>{checkCell(record?.checks?.[item])}</span>)}</div>),
    column('备注',170,({record})=> <div className="trial-notes">{display(record?.note)}{record?.confirmationNote && <small>确认意见 · {record.confirmationNote}</small>}
      {record?.retryNote && <small>重带原因 · {record.retryNote}</small>}</div>),
    column('切布',70,row=>row.cut == null ? dash : row.cut?'已切':'未切'),
    ...(tab === 'inspect' ? [] : [
      column('验收人 / 时间',153,({record})=><div className="cell-stack"><span>{display(record.by)}</span><small>{stamp(record.time)}</small></div>),
      column('验收状态',126,({record})=><dl className="trial-compact-facts">
        <div><dt>验收</dt><dd><Result value={record.result}/></dd></div>
        <div><dt>确认</dt><dd>{record.confirmation ? <Result value={record.confirmation}/> :
          <Tag color={tab === 'done' ? 'default':'gold'} bordered={false}>{tab === 'done' ? '已重新带布':'待确认'}</Tag>}</dd></div>
        <div><dt>打印</dt><dd title={record.printedAt ? stamp(record.printedAt) : undefined}>{record.printedAt?'已打印':'未打印'}</dd></div>
      </dl>),
      ...(tab === 'done' ? [column('操作人 / 时间',153,({lastAction})=><div className="cell-stack"><span>{lastAction.type} · {display(lastAction.by)}</span><small>{stamp(lastAction.time)}</small></div>)] : []),
    ]),
    column('操作',tab === 'done' ? 76 : 122,row=><div className="trial-actions">
      {tab === 'inspect' && act(row,'inspect','登记验收')}
      {tab === 'confirm' && act(row,'confirm','确认验收',role === '生产科' ? '确认本次验收' : '由生产科确认验收')}
      {tab !== 'done' && retry(row)}
      {row.record && act(row,'print','打印','打印本次验收记录')}
    </div>,pinned),
  ]
}

export default function TrialCardBoard({orders,markForOrder,role,busy,onCommand,onBatch,tab='notice',onTabChange}) {
  const [inputs,setInputs] = useState(blankQuery)
  const [query,setQuery] = useState(blankQuery)
  const [page,setPage] = useState(1)
  const [size,setSize] = useState(10)
  const [now,setNow] = useState(()=>dayjs())
  const [selection,setSelection] = useState({tab,keys:[]})
  useEffect(()=>{
    if (tab !== 'running') return
    setNow(dayjs())
    const timer = window.setInterval(()=>setNow(dayjs()),60000)
    return ()=>window.clearInterval(timer)
  },[tab])
  const groups = useMemo(()=>buildRows(orders,markForOrder),[orders,markForOrder])
  const filtered = useMemo(()=>Object.fromEntries(Object.entries(groups).map(([key,rows])=>[key,rows.filter(row=>matches(row,query))])),[groups,query])
  const rows = filtered[tab]
  const selectable = ['inspect','confirm','done'].includes(tab)
  const selected = new Set(selection.tab === tab ? selection.keys : [])
  const selectedRows = rows.filter(row=>selected.has(row.key))
  useEffect(()=>{
    const available = new Set(rows.map(row=>row.key))
    setSelection(previous=>{
      if (previous.tab !== tab) return {tab,keys:[]}
      const keys = previous.keys.filter(key=>available.has(key))
      return keys.length === previous.keys.length ? previous : {tab,keys}
    })
  },[tab,rows])
  const rowSelection = selectable ? {
    columnWidth:'3%', preserveSelectedRowKeys:true,
    selectedRowKeys:selectedRows.map(row=>row.key),
    onChange:keys=>setSelection({tab,keys}),
    getCheckboxProps:row=>({disabled:busy,'aria-label':'选择 '+(row.record?.id || row.cardId)}),
  } : undefined
  const batchDisabled = busy || !selectedRows.length || !onBatch
  const hasUnqualified = selectedRows.some(row=>row.record?.result !== '合格')
  function batch(action) {
    if (batchDisabled || (action === 'pass' && hasUnqualified)) return
    onBatch(action,selectedRows.map(({order,record})=>({order,record})))
  }
  const current = Math.min(page,Math.max(1,Math.ceil(rows.length/size)))
  const rawColumns = boardColumns(tab,{offset:(current-1)*size,now,role,busy,onCommand})
  const tableWidth = rawColumns.reduce((sum,col)=>sum+(col.width || col.children.reduce((n,child)=>n+child.width,0)),0)
  function fitColumns(items) {
    return items.map(item=>{
      const fitted={...item,width:item.width ? item.width/tableWidth*(selectable?97:100)+'%' : undefined,
        onCell:row=>({...item.onCell?.(row),'data-label':item.key==='参数'?'异常内容':item.title})}
      delete fitted.fixed
      if(item.children) fitted.children=fitColumns(item.children)
      return fitted
    })
  }
  const columns=fitColumns(rawColumns)
  function apply(next) {setInputs(next); setQuery(next); setPage(1); setSelection({tab,keys:[]})}
  function changeTab(key) {
    if (key !== tab) {setSelection({tab:key,keys:[]}); setPage(1); onTabChange(key)}
  }
  return <section className="list-card trial-board">
    <header className="panel-head"><div className="section-label"><span className="section-line"/><h2>带布卡</h2></div>
      {tab === 'notice' && <div className="head-buttons"><Button type="primary" icon={<PlusOutlined/>} disabled={busy} onClick={()=>onCommand('notice')}>新增通知</Button></div>}
      {selectable && <div className="head-buttons trial-batch-actions" role="group" aria-label="批量操作">
        <span className="trial-selection-count" aria-live="polite">已选 {selectedRows.length} 条</span>
        {tab === 'inspect' && <Button type="primary" disabled={batchDisabled} onClick={()=>batch('inspect')}>批量验收</Button>}
        {tab === 'confirm' && <>
          <Button type="primary" disabled={batchDisabled || hasUnqualified} title={hasUnqualified?'所选记录须全部验收合格才能通过':undefined} onClick={()=>batch('pass')}>通过</Button>
          <Button danger disabled={batchDisabled} onClick={()=>batch('reject')}>不通过</Button>
        </>}
        {tab !== 'inspect' && <Button icon={<PrinterOutlined aria-hidden="true"/>} disabled={batchDisabled} onClick={()=>batch('print')}>打印</Button>}
      </div>}
    </header>
    <nav className="order-tabs" aria-label="带布卡状态">{Object.entries(tabs).map(([key,{name}])=>
      <button type="button" key={key} className={tab===key?'chosen':''} aria-pressed={tab===key} onClick={()=>changeTab(key)}>{name}<em>{filtered[key].length}</em></button>)}</nav>
    <form className="filter-row" role="search" aria-label="带布卡查询" onSubmit={event=>{event.preventDefault();apply(inputs)}}>
      <Input allowClear className="search-box" prefix={<SearchOutlined/>} aria-label="搜索订字、卡号或订单号"
        placeholder="搜索订字、卡号或订单号" value={inputs.term} onChange={event=>setInputs({...inputs,term:event.target.value})}/>
      <div className="trial-date"><span>{tabs[tab].date}</span><DatePicker.RangePicker
        aria-label={tabs[tab].date} value={inputs.range} onChange={range=>setInputs({...inputs,range})}/></div>
      <Button type="primary" htmlType="submit">查询</Button><Button onClick={()=>apply(blankQuery)}>重置</Button>
    </form>
    <div className="table-wrap"><Table key={tab} size="middle" tableLayout="fixed" rowKey="key" columns={columns} dataSource={rows} rowSelection={rowSelection}
      pagination={{current,pageSize:size,total:rows.length,showSizeChanger:true,pageSizeOptions:[10,20,50],
        showTotal:count=>'共 '+count+' 条',onChange:(p,s)=>{setPage(s===size?p:1);setSize(s)}}}
      locale={{emptyText:<Empty image={Empty.PRESENTED_IMAGE_SIMPLE}
        description={query.term.trim() || query.range ? '没有符合查询条件的记录' : tabs[tab].empty}/>}}/></div>
  </section>
}
