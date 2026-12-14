import React, {useEffect, useMemo, useState} from 'react'
import {Button, Card, DatePicker, Empty, Input, Pagination, Switch, Table, Tag} from 'antd'
import {CheckCircleFilled, CloseCircleFilled, PlusOutlined, PrinterOutlined, SearchOutlined} from '@ant-design/icons'
import dayjs from 'dayjs'
import {pendingProcessReview} from './order-management.js'
import {defaultOrderQuery,emptyOrderQuery,filterBySampleType,matchesOrderQuery,orderColorRows} from './order-query.js'
import SampleTypeFilter from './SampleTypeFilter'
import OrderStatusFilter from './OrderStatusFilter'
import {buildTrialIssueLibrary} from './process-library.js'
import {inspectionItems, trialState, isCardOpenOverDay} from './trial-cards.js'
import {currentInspection} from './trial-cycle.js'
import {trialCardViews} from './trial-card-context.js'
import {orderDetailRow} from './order-detail-row.js'
import OrderSearch from './OrderSearch'
import OrderFabricCell from './OrderFabricCell'
import OrderMarkCell from './OrderMarkCell'
import {trialDifferenceRows} from './trial-differences.js'
import useInlineInspections from './useInlineInspections'
import {InlineMeasurement,InlineJudgement,InlineInspectionActions} from './InlineTrialInspection'
import './trial-cards.css'

const tabs = {
  notice: {name:'带布通知', date:'通知日期', empty:'暂无待开卡的带布通知'},
  running: {name:'进行中', date:'开卡日期', empty:'暂无进行中的带布卡'},
  inspect: {name:'待验收', date:'开卡日期', empty:'暂无待验收的带布卡'},
  confirm: {name:'待确认', date:'验收日期', empty:'暂无待确认的验收单'},
  done: {name:'验收记录', date:'操作日期', empty:'暂无验收记录'},
}
const reviewTabs = {
  review: {name:'待审核',empty:'暂无工艺待审核的订单'},
  ...tabs,
  notice: {...tabs.notice,name:'待开卡'},
}
const blankQuery = {term:'', range:null}
const selectionWidth = 44
const dash = '—'
const display = value => value === '' || value == null ? dash : value
const stamp = value => value && dayjs(value).isValid() ? dayjs(value).format('YYYY-MM-DD HH:mm') : dash
const column = (title, width, cell, extra) => ({title, key:title, width, render:(_,row,index)=>cell(row,index), ...extra})
const orderCell = {onCell:row=>({rowSpan:row.rowSpan})}
const asMarks = marks => (Array.isArray(marks) ? marks : [marks]).filter(Boolean)

function differences(source) {
  const steps = source.steps?.length ? source.steps : [{name:'整卡工艺', planned:source.plannedProcess, actual:source.actualProcess}]
  return steps.filter(step=>step.actual?.trim() && step.planned?.trim() && trialDifferenceRows(step).length)
}

function lastRecordTime(order,record) {
  if (record.confirmedAt || record.supersededAt) return record.confirmedAt || record.supersededAt
  const history = order.history || []
  const registered = history.findIndex(event=>event.action === '登记带布验收' && event.recordId === record.id)
  const retry = registered >= 0 && history.slice(registered+1).find(event=>event.cardId === order.card.id &&
    ['工艺审核退回原卡复做','重新带布'].includes(event.action))
  return retry ? retry.time : record.time
}

function buildRows(orders, markForOrder, visibleTabs) {
  const groups = Object.fromEntries(Object.keys(visibleTabs).map(key=>[key,[]]))
  const previousTrials = new Map()
  const libraryCards = new Map()
  if (groups.review) {
    for (const group of buildTrialIssueLibrary(orders,markForOrder)) {
      for (const mark of group.marks) {
        if (!libraryCards.has(mark)) libraryCards.set(mark,group.cards[0].cardId)
      }
    }
  }
  const reviewByOrder = new Map()
  for (const order of orders.flatMap(trialCardViews)) {
    const card = order.card
    const marks = asMarks(markForOrder(order))
    if (groups.review) {
      const review = pendingProcessReview(order)
      const listed=reviewByOrder.get(order.id)
      if (review && (!listed || (currentInspection(order)?.requiresProcessReview && !currentInspection(listed.order)?.requiresProcessReview))) {
        reviewByOrder.set(order.id,{
          key:order.id,order,marks,review,fabric:order.fabric,cardId:card?.id,
          referenceCardId:card?.id ? undefined : marks.map(mark=>libraryCards.get(mark.trim())).find(Boolean),
          date:order.created || order.reportedAt,
        })
      }
    }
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
        key:JSON.stringify([order.id,card?.id,record?.id]), order, record, source,
        marks:snapshot ? asMarks(snapshot.marks ?? snapshot.mark) : marks,
        cardId:snapshot?.cardId ?? card?.id,
        cardTime:snapshot?.cardTime ?? card?.time,
        fabric:snapshot?.fabric ?? order.fabric,
        cut:snapshot ? snapshot.cut : order.trialNotice?.cut ?? card?.cut,
      }
      row.date = key === 'done' ? lastRecordTime(order,record) : {
        notice:order.trialNotice?.time || order.lab?.time, running:row.cardTime,
        inspect:row.cardTime, confirm:record?.time,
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
  if (groups.review) groups.review=Array.from(reviewByOrder.values())
  for (const row of groups.notice) {
    for (const mark of row.marks) {
      for (const time of previousTrials.get(mark) || []) {
        if (row.date && dayjs(time).isBefore(row.date) && (!row.lastTrial || dayjs(time).isAfter(row.lastTrial))) row.lastTrial = time
      }
    }
  }
  for (const rows of Object.values(groups)) rows.sort((a,b)=>String(b.date || '').localeCompare(String(a.date || '')) || a.key.localeCompare(b.key))
  if(groups.review) {
    const confirmed=row=>Number(currentInspection(row.order)?.confirmation==='通过')
    groups.review.sort((a,b)=>confirmed(b)-confirmed(a))
  }
  return groups
}

function matches(row, query, reviewSearchInfo) {
  const cardKeywords=[...row.marks,row.cardId,row.referenceCardId]
  if (reviewSearchInfo) return matchesOrderQuery(row.order,reviewSearchInfo.get(row.order.id),query,
    [...cardKeywords,row.order.card?.owner])
  const {term,range}=query
  const text=term.trim().toLowerCase()
  if (text && ![...cardKeywords,row.order.id,row.order.reportNo].some(value=>String(value ?? '').toLowerCase().includes(text))) return false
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

const colorCodeColumn = column('色号',125,({line})=>display(line.colorCode))
const orderIdentityColumns = [
  column('订字',142,row=><OrderMarkCell order={row.order}><Marks row={row}/></OrderMarkCell>,{...orderCell,fixed:'left',className:'order-mark-column'}),
  column('面料品名',150,({order})=><OrderFabricCell order={order}/>,orderCell),
  colorCodeColumn,
]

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

function boardColumns(tab, {offset,now,busy,onCommand,inline,processReview}) {
  const act = (row,action,label,title) => <Action row={row} action={action} dispatch={onCommand} busy={busy} title={title}>{label}</Action>
  const issue = row=>processReview && act(row,'issueTrial','开卡','新增带布卡')
  if (tab === 'review') return [
    ...orderIdentityColumns,
    column('打样类型',115,({type})=>type),
    column('带布状态',147,({review,order})=><div className="cell-stack">
      <span><Tag color={review.color} bordered={false}>{currentInspection(order)?.confirmation==='通过'?'已确认':review.label}</Tag></span>
      {review.detail && <small>{review.detail}</small>}
    </div>,orderCell),
    column('交货日期',130,({order})=>display(order.factoryDue || order.due),orderCell),
    column('操作',140,row=><div className="trial-actions">
      {act(row,'processReview','工艺审核')}{issue(row)}
    </div>,{...orderCell,fixed:'right'}),
  ]
  const identity = column('流程卡号 / 订字 / 品名',['notice','running'].includes(tab)?238:176,row=><div className={'trial-card-identity'+(tab==='running'?' trial-card-detail-trigger':'')}
    role={tab==='running'?'button':undefined} tabIndex={tab==='running' && !busy?0:undefined}
    aria-label={tab==='running'?'查看流程卡 '+row.cardId+' 详情':undefined} aria-disabled={tab==='running'?busy:undefined}
    onClick={tab==='running'?event=>{event.stopPropagation();if(!busy)onCommand('cardDetails',row.order)}:undefined}
    onKeyDown={tab==='running'?event=>{if(event.key==='Enter' || event.key===' '){event.preventDefault();event.stopPropagation();if(!busy)onCommand('cardDetails',row.order)}}:undefined}>
    {row.cardId && (tab==='running'?<span className="trial-card-number">{row.cardId}</span>:<Button type="link" size="small" className="order-code" disabled={busy}
      onClick={event=>{
        if (!processReview) return onCommand('open',row.order)
        event.stopPropagation()
        onCommand(tab==='confirm'?'confirmCardDetails':'cardDetails',row.order,row.record)
      }} aria-label={processReview?'查看流程卡 '+row.cardId+' 详情':undefined}
      title="查看原流程卡">{row.cardId}</Button>)}
    {processReview
      ? <OrderMarkCell order={row.order}><Marks row={row}/></OrderMarkCell>
      : <Marks row={row}/>}
    <small>{display(row.fabric)}</small>
  </div>)
  const cardTime = column('开卡时间',tab==='running'?150:132,row=>{
    const opened=stamp(row.cardTime)
    if(tab!=='running' || opened===dash) return opened
    const duration=elapsed(row.cardTime,now)
    const overdue=isCardOpenOverDay(row.cardTime,now)
    return <div className={'cell-stack'+(overdue?' trial-card-open-overdue':'')} title={overdue?'开卡超过24小时':undefined}>
      <span>{opened}</span>{duration!==dash && <small>已开卡 {duration}</small>}</div>
  })
  const pinned = {fixed:'right'}
  const retry = row=>act(row,'retry','重带','登记重带原因')
  if (tab === 'notice') {
    const noticeColumn = (title,width,cell,extra) => column(title,width,cell,{...(processReview && orderCell),...extra})
    return [
      noticeColumn('序号',58,(row,index)=>offset+(row.groupIndex ?? index)+1,processReview?{fixed:'left'}:undefined),
      ...(processReview ? orderIdentityColumns : [identity]),
      noticeColumn('带布数量',98,({order})=>order.trialNotice?.quantity == null ? <span className="muted">待填写</span> :
        [order.trialNotice.quantity,order.trialNotice.unit].filter(value=>value != null).join(' ')),
      noticeColumn('备注',158,({order})=>display(order.trialNotice?.note)),
      ...(!processReview ? [column('订单类型',105,({order})=>display(order.orderType))] : []),
      noticeColumn('通知时间',150,row=>stamp(row.date)), noticeColumn('上次带布时间',150,row=>stamp(row.lastTrial)),
      noticeColumn('带布状态',98,()=> <Tag color="gold" bordered={false}>待开卡</Tag>),
      noticeColumn('发起人',82,({order})=>display(order.trialNotice?.by || order.lab?.by)),
      noticeColumn('切布',79,row=><Switch size="small" checked={Boolean(row.cut)} disabled={busy}
        aria-label={row.order.id+' 切布'} checkedChildren="是" unCheckedChildren="否" onChange={()=>onCommand('cut',row.order)}/>),
      ...(processReview ? [noticeColumn('开卡',72,issue,pinned)] : []),
    ]
  }
  if (tab === 'running') {
    const cardColumns = [
      cardTime,
      column('工序信息',242,({order:{card}})=><ProcessRoute card={card}/>),
      column('工序停留时长',146,({order})=>elapsed(operationStart(order),now)),
      column('操作',processReview?72:104,row=><div className="trial-actions">
        {!processReview && act(row,'open','登记','登记现场进度')}{retry(row)}
      </div>,pinned),
    ]
    if (processReview) return [
      {...identity,...orderCell,width:176,fixed:'left',className:'trial-running-identity'},
      colorCodeColumn,
      ...cardColumns.map(col=>({...col,...orderCell})),
    ]
    return [identity,column('类型',100,({order})=>display(order.orderType)),...cardColumns]
  }
  return [
    identity,
    column('异常工序',96,row=>row.differences.length ? <div className="trial-difference-names">
      {row.differences.map((step,index)=><span key={step.id || index}>{step.name}</span>)}</div> : '无异常'),
    {title:'异常内容',key:'differences',align:'center',children:[
      column('参数',96,row=><DifferenceContent items={row.differences}/>,{onCell:()=>({colSpan:3})}),
      column('设定',42,()=>null,{align:'center',onCell:()=>({colSpan:0})}),
      column('实际',42,()=>null,{align:'center',onCell:()=>({colSpan:0})}),
    ]}, ...(tab==='inspect'?[]:[cardTime]),
    {title:'检测数据',key:'measurements',align:'center',children:[
      column('门幅',tab==='inspect'?100:78,row=>tab==='inspect' ? <InlineMeasurement row={row} field="width" inline={inline} busy={busy}/> : row.record?.width == null ? dash :
        row.record.width+' '+(row.record.widthUnit || row.record.snapshot?.widthUnit || 'cm'),{align:'center'}),
      column('pH值',tab==='inspect'?64:54,row=>tab==='inspect' ? <InlineMeasurement row={row} field="ph" inline={inline} busy={busy}/> : display(row.record?.ph),{align:'center'}),
    ]},
    {title:'验收项目',key:'checks',align:'center',children:inspectionItems.map(item=>
      column(item,tab==='inspect'?58:38,row=>tab==='inspect' ? <InlineJudgement row={row} item={item} inline={inline} busy={busy}/> : checkCell(row.record?.checks?.[item]),{align:'center'}))},
    ...(tab === 'confirm' ? [
      column('备注',106,row=><div className="trial-notes">{display(row.record?.note)}{row.record?.confirmationNote && <small>确认意见 · {row.record.confirmationNote}</small>}
        {row.record?.retryNote && <small>重带原因 · {row.record.retryNote}</small>}</div>),
    ] : []),
    column('切布',54,row=>row.cut == null ? dash : row.cut?'已切':'未切'),
    ...(tab === 'inspect' ? [] : [
      column('验收人 / 时间',126,({record})=><div className="cell-stack"><span>{display(record.by)}</span><small>{stamp(record.time)}</small></div>),
      ...(tab==='done' && !processReview ? [column('验收状态',126,({record})=><dl className="trial-compact-facts">
        <div><dt>验收</dt><dd><Result value={record.result}/></dd></div>
        <div><dt>确认</dt><dd>{record.confirmation ? <Result value={record.confirmation}/> :
          <Tag color="default" bordered={false}>已重新带布</Tag>}</dd></div>
        <div><dt>打印</dt><dd title={record.printedAt ? stamp(record.printedAt) : undefined}>{record.printedAt?'已打印':'未打印'}</dd></div>
      </dl>)] : []),
      ...(tab === 'done' ? [column('确认人',86,({record})=>display(record.confirmedBy))] : []),
    ]),
    column('操作',tab==='inspect'?142:tab==='confirm'?112:76,row=>tab==='inspect' ? <>
      <InlineInspectionActions row={row} inline={inline} busy={busy}/>{retry(row)}</> : <div className="trial-actions">
      {tab === 'confirm' && (processReview ? act(row,'confirmCardDetails','确认工艺','查看 T 卡并确认本次工艺') : act(row,'confirm','工艺确认','确认本次工艺'))}
      {tab !== 'done' && retry(row)}
      {tab==='done' && row.record && act(row,'print','打印','打印本次验收记录')}
    </div>,pinned),
  ]
}

export default function TrialCardBoard({orders,markForOrder,reviewSearchInfo,busy:externalBusy,onCommand,onBatch,onInspect,onInspectBatch,tab='notice',onTabChange}) {
  const [query,setQuery] = useState(()=>reviewSearchInfo ? defaultOrderQuery() : blankQuery)
  const [inputs,setInputs] = useState(query)
  const [page,setPage] = useState(1)
  const [sampleType,setSampleType] = useState('全部')
  const [size,setSize] = useState(10)
  const [now,setNow] = useState(()=>dayjs())
  const [selection,setSelection] = useState({tab,keys:[]})
  useEffect(()=>{
    if (tab !== 'running') return
    setNow(dayjs())
    const timer = window.setInterval(()=>setNow(dayjs()),60000)
    return ()=>window.clearInterval(timer)
  },[tab])
  const visibleTabs = reviewSearchInfo ? reviewTabs : tabs
  const groups = useMemo(()=>buildRows(orders,markForOrder,visibleTabs),[orders,markForOrder,visibleTabs])
  const inline=useInlineInspections(groups.inspect,onInspect,onInspectBatch)
  const busy=externalBusy || inline.saving
  const filtered = useMemo(()=>Object.fromEntries(Object.entries(groups).map(([key,rows])=>[key,rows.filter(row=>matches(row,query,reviewSearchInfo))])),[groups,query,reviewSearchInfo])
  const samples=useMemo(()=>reviewSearchInfo?filterBySampleType(filtered[tab],sampleType,'process'):null,[reviewSearchInfo,filtered,tab,sampleType])
  const rows=samples?.groups ?? filtered[tab]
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
    columnWidth:selectionWidth, preserveSelectedRowKeys:true,
    selectedRowKeys:selectedRows.map(row=>row.key),
    onChange:keys=>setSelection({tab,keys}),
    getCheckboxProps:row=>({disabled:busy,'aria-label':'选择 '+(row.record?.id || row.cardId)}),
  } : undefined
  const batchDisabled = busy || !selectedRows.length || !(tab==='inspect'?onInspectBatch:onBatch)
  const hasUnqualified = selectedRows.some(row=>row.record?.result !== '合格')
  function batch(action) {
    if (batchDisabled || (action === 'pass' && hasUnqualified)) return
    onBatch(action,selectedRows.map(({order,record})=>({order,record})))
  }
  const current = Math.min(page,Math.max(1,Math.ceil(rows.length/size)))
  const offset = (current-1)*size
  const byColor = Boolean(reviewSearchInfo) && ['review','notice','running'].includes(tab)
  const tableRows = byColor ? orderColorRows(rows.slice(offset,offset+size)) : rows
  const pagination = {current,pageSize:size,total:rows.length,showSizeChanger:true,pageSizeOptions:[10,20,50],
    onChange:(p,s)=>{setPage(s===size?p:1);setSize(s)}}
  const rawColumns = boardColumns(tab,{offset,now,busy,onCommand,inline,processReview:Boolean(reviewSearchInfo)})
  const tableWidth = rawColumns.reduce((sum,col)=>sum+(col.width || col.children.reduce((n,child)=>n+child.width,0)),0)
  const columns = selectable || byColor ? rawColumns : rawColumns.map(item=>({
    ...item, fixed:undefined, width:item.width/tableWidth*100+'%',
    onCell:()=>({'data-label':item.title}),
  }))
  function apply(next) {setInputs(next); setQuery(next); setPage(1); setSelection({tab,keys:[]})}
  function changeTab(key) {
    if (key !== tab) {setSelection({tab:key,keys:[]}); setPage(1); onTabChange(key)}
  }
  const statusTabs=<OrderStatusFilter label={reviewSearchInfo?'工艺审核与带布状态':'带布卡状态'}
    compact={!!reviewSearchInfo} caption={reviewSearchInfo?'状态':undefined}
    items={Object.entries(visibleTabs).map(([key,{name}])=>({key,name,count:filtered[key].length}))}
    value={tab} onChange={changeTab}/>
  return <>
    {reviewSearchInfo ? <OrderSearch label="工艺审核查询" value={inputs}
        onChange={setInputs} onQuery={apply}
        onReset={()=>{setSampleType('全部');apply(emptyOrderQuery)}}>
      <SampleTypeFilter counts={samples.counts} value={sampleType} onChange={type=>{
        setSampleType(type);setPage(1);setSelection({tab,keys:[]})
      }}/>
    </OrderSearch> :
    <form className="filter-row board-search-panel trial-card-search" role="search" aria-label="带布卡查询" onSubmit={event=>{event.preventDefault();apply(inputs)}}>
      <Input allowClear className="search-box" prefix={<SearchOutlined/>} aria-label="搜索订字、卡号或订单号"
        placeholder="搜索订字、卡号或订单号" value={inputs.term} onChange={event=>setInputs({...inputs,term:event.target.value})}/>
      <div className="trial-date"><span>{tabs[tab].date}</span><DatePicker.RangePicker
        aria-label={tabs[tab].date} value={inputs.range} onChange={range=>setInputs({...inputs,range})}/></div>
      <Button type="primary" htmlType="submit">查询</Button><Button onClick={()=>apply(blankQuery)}>重置</Button>
    </form>}
    <Card className={'list-card trial-board'+(selectable ? ' trial-board-compact' : byColor ? '' : ' trial-card-layout')} styles={{body:{padding:0}}}>
      <header className={reviewSearchInfo?'panel-head order-list-header':'panel-head'}><div className="section-label"><span className="section-line"/><h2>{reviewSearchInfo?'工艺审核':tabs[tab].name+'（'+rows.length+'）'}</h2></div>
        {reviewSearchInfo && statusTabs}
        {reviewSearchInfo && <span className="board-summary">已确认订单 {orders.filter(order=>order.status==='已确认').length} 笔</span>}
        {!reviewSearchInfo && tab === 'notice' && <div className="head-buttons"><Button type="primary" icon={<PlusOutlined/>} disabled={busy} onClick={()=>onCommand('notice')}>新增通知</Button></div>}
        {selectable && <div className="head-buttons trial-batch-actions" role="group" aria-label="批量操作">
          <span className="trial-selection-count" aria-live="polite">已选 {selectedRows.length} 条</span>
          {tab === 'inspect' && <Button type="primary" disabled={batchDisabled} onClick={()=>inline.saveBatch(selectedRows)}>保存所选验收</Button>}
          {tab === 'confirm' && <>
            <Button type="primary" disabled={batchDisabled || hasUnqualified} title={hasUnqualified?'所选记录须全部验收合格才能通过':undefined} onClick={()=>batch('pass')}>通过</Button>
            <Button danger disabled={batchDisabled} onClick={()=>batch('reject')}>不通过</Button>
          </>}
          {tab === 'done' && <Button icon={<PrinterOutlined aria-hidden="true"/>} disabled={batchDisabled} onClick={()=>batch('print')}>打印</Button>}
        </div>}
      </header>
      <div className="table-wrap"><Table bordered key={tab} size={selectable?'small':'middle'} tableLayout="fixed" rowKey="key" columns={columns} dataSource={tableRows} rowSelection={rowSelection}
        onRow={reviewSearchInfo ? row=>orderDetailRow(()=>onCommand('details',row.order),busy) : undefined}
        scroll={selectable || byColor ? {x:tableWidth+(selectable?selectionWidth:0)} : undefined}
        pagination={byColor ? false : {...pagination,showTotal:count=>'共 '+count+' 条'}}
        locale={{emptyText:<Empty image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={Object.values(query).some(Boolean) || sampleType!=='全部' ? '没有符合查询条件的记录' : visibleTabs[tab].empty}/>}}/></div>
      {byColor && <footer className="list-footer"><span>共 <b>{rows.length}</b> {tab==='running'?'张带布卡':'笔订单'}</span><Pagination size="small" {...pagination}/></footer>}
    </Card>
  </>
}
