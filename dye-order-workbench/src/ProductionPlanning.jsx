import React,{useMemo,useState} from 'react'
import {workCards} from './work-cards.js'
import {readChanges} from './production-changes.js'
import {Alert,Button,Checkbox,DatePicker,Empty,Modal,Progress,Select,Space,Table,Tag} from 'antd'
import {LeftOutlined,RightOutlined} from '@ant-design/icons'
import ProductionGantt from './ProductionGantt'
import PlanningOrderQueue from './PlanningOrderQueue'
import {checkPlan,createWorkCards,issuePlanningBatches,fitsProductionStep,equipmentCapacity,productionStages,routeSteps,suggestPlan} from './production-planning.js'
import {demoDailyHours,demoBatches,demoOrders,demoResources,demoRunningCards,demoStart,demoVats,planningTime} from './production-planning-demo.js'
import {updatePlanningSelection} from './production-planning-queue.js'
import {allocatePlanningRows} from './planning-allocation.js'
import './production-planning.css'

const time=hour=>planningTime(hour).format('MM-DD HH:mm')
const formatHours=hours=>Number(hours.toFixed(2))
const resourceById=new Map(demoResources.map(resource=>[resource.id,resource]))
const demoSelection=demoOrders.filter(order=>order.defaultScheduled).map(order=>order.id)
const batchesForOrders=ids=>demoBatches.filter(batch=>ids.includes(batch.orderId) && !batch.cardNumber)
const initialBatches=batchesForOrders(demoSelection)
const initialPlanning={
  selectedBatchIds:initialBatches.map(batch=>batch.id),plan:suggestPlan(initialBatches,demoResources),cards:[],checked:false,
}
const operationName=operation=>operation.name || productionStages.find(stage=>stage.id===operation.stage).name

const cardColumns=[
  {title:'工卡号',dataIndex:'number',width:130},
  {title:'订字',dataIndex:'mark',width:150},
  {title:'色号',dataIndex:'colorCode',width:115},
  {title:'缸重',dataIndex:'kg',width:85,render:kg=>kg+' kg'},
  {title:'染缸',dataIndex:'vat',width:100},
  {title:'计划开始',dataIndex:'start',width:125,render:time},
  {title:'计划完工',dataIndex:'end',width:125,render:time},
  {title:'客户交期',dataIndex:'due',width:125,render:time},
]

function WorkCardTable({cards,onOpen}) {
  const action={title:'操作',key:'details',width:80,
    render:(_,card)=><Button type="link" size="small" onClick={()=>onOpen(card)}>查看</Button>}
  return <Table bordered size="small" rowKey="number" dataSource={cards} pagination={false}
    columns={onOpen?[...cardColumns,action]:cardColumns} scroll={{x:1035}}
    locale={{emptyText:<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无已转工卡"/>}}/>
}

function CardDetails({card,onClose}) {
  return <Modal open title={card.number+' · '+card.mark} onCancel={onClose} footer={<Button onClick={onClose}>关闭</Button>} width={860}>
    <p>{card.colorCode} · {card.kg} kg · 客户交期 {time(card.due)}</p>
    <Table bordered size="small" rowKey="id" pagination={false} dataSource={card.operations} scroll={{x:720}} columns={[
      {title:'工序编号',dataIndex:'code',width:90,render:code=>code || '—'},
      {title:'工序名称',key:'name',render:(_,operation)=>operationName(operation)},
      {title:'设备',dataIndex:'resourceId',render:id=>resourceById.get(id)?.name || id},
      {title:'标准用时（小时）',dataIndex:'standardHours',width:130,align:'right',
        render:(hours,operation)=>formatHours(hours ?? operation.end-operation.start)},
      {title:'计划开始',dataIndex:'start',width:125,render:time},
      {title:'计划完工',dataIndex:'end',width:125,render:time},
    ]}/>
  </Modal>
}

function OperationEditor({operation,batches,onSave,onClose}) {
  const [resource,setResource]=useState(operation.resourceId)
  const [start,setStart]=useState(planningTime(operation.start))
  const batch=batches.find(batch=>batch.id===operation.batchId)
  const step=routeSteps(batch).find(item=>item.id===operation.id) || operation
  const duration=step.standardHours ?? operation.end-operation.start
  const hour=start?.diff(demoStart,'minute')/60
  const valid=Number.isFinite(hour) && hour>=0 && hour<24*14
  const devices=demoResources.filter(item=>fitsProductionStep(item,batch,step)).map(item=>({
    value:item.id,label:item.name+(item.stage==='dye'?' · '+item.minKg+'–'+item.maxKg+' kg':''),
  }))
  return <Modal open width={500} title={'调整'+operationName(step)+'工序'} onCancel={onClose}
    okText="保存调整" cancelText="取消" okButtonProps={{disabled:!valid}}
    onOk={()=>valid&&onSave({...operation,resourceId:resource,start:hour,end:hour+duration})}>
    <div className="planning-edit">
      <strong>{batch.mark} · {batch.colorCode} · 第 {batch.vatSequence} 缸</strong>
      <label>设备<Select aria-label="设备" value={resource} options={devices} onChange={setResource}
        showSearch={step.stage==='dye'} optionFilterProp="label"/></label>
      <label>计划开始<DatePicker aria-label="计划开始" value={start} onChange={setStart} allowClear={false}
        showTime={{format:'HH:mm',minuteStep:30}} format="YYYY-MM-DD HH:mm"
        disabledDate={day=>day.isBefore(demoStart,'day') || !day.isBefore(demoStart.add(14,'day'),'day')}/></label>
      <span>标准用时 {formatHours(duration)} 小时 · 预计结束 {valid?time(hour+duration):'—'} · 交期 {time(batch.due)}</span>
    </div>
  </Modal>
}

function ChecksPanel({runningCards,issues,checked,hasSelection,approvalAction,plan,issued,firstDay,days,onIssue}) {
  const operations=[...plan,...issued]
  const timeoutCounts=new Map()
  for (const {timeoutStage,timeoutVatCount=1,status,finishedAt} of runningCards) {
    if (timeoutStage && status==='进行中' && !finishedAt) {
      timeoutCounts.set(timeoutStage,(timeoutCounts.get(timeoutStage) ?? 0)+timeoutVatCount)
    }
  }
  const errors=hasSelection ? issues.errors : []
  const metrics=equipmentCapacity(demoResources,operations,firstDay,days,demoDailyHours)
  const highest=Math.max(...metrics.map(device=>device.percent))
  return <aside className="planning-panel planning-checks" aria-label="产能与排产检查">
    <header><h3>设备产能</h3><span>所选时段</span></header>
    <div className="planning-capacity">
      {metrics.map(device=>{
        const overloaded=device.standardHours>device.availableHours
        const peak=highest>0 && device.percent===highest
        return <div key={device.name}>
          <div className="planning-capacity-label"><strong>{device.name}</strong>
            <span style={overloaded?{color:'#cf1322',fontWeight:600}:undefined}>{formatHours(device.standardHours)} / {device.availableHours} 小时（{device.percent}%）</span>
          </div>
          <Progress percent={Math.min(device.percent,100)} showInfo={false} size="small" status={overloaded?'exception':'normal'} strokeColor={overloaded?'#cf1322':peak?'#d28b26':'#2563eb'}/>
        </div>
      })}
    </div>
    <header><h3>排产检查</h3>{errors.length>0 && <Tag color="error" bordered={false}>{errors.length} 项待处理</Tag>}</header>
    <div className="planning-issues" aria-live="polite">
      {errors.length===0 && <Alert showIcon type={checked?'success':'info'}
        message={hasSelection ? (checked?'检查通过，可以'+approvalAction:'草案无阻塞项') : '请选择待排订单或工卡'}/>}
      {errors.map((item,index)=><button key={'error-'+index} className="planning-issue-error" type="button"
        disabled={!item.batchId} onClick={()=>onIssue(item)}>{item.text}</button>)}
      {[...timeoutCounts].map(([stage,count])=>
        <Alert key={stage} type="error" message={count+' 缸布'+stage+'超时'}/>
      )}
    </div>
  </aside>
}

export default function ProductionPlanning({value,onChange,edits}) {
  const state=value || initialPlanning
  const {plan,cards,checked}=state
  const currentByCard=useMemo(()=>new Map(workCards(state,readChanges(),edits)
    .map(card=>[card.number,card.current])),[state,edits])
  const runningCards=state.runningCards ?? demoRunningCards
  const availableBatches=state.batches ?? demoBatches
  const batchById=new Map(availableBatches.map(batch=>[batch.id,batch]))
  const selected=state.selectedBatchIds ?? batchesForOrders(state.selected).map(batch=>batch.id)
  const [focus,setFocus]=useState(demoSelection[0])
  const [firstDay,setFirstDay]=useState(0)
  const [days,setDays]=useState(3)
  const [showAllDevices,setShowAllDevices]=useState(false)
  const [editing,setEditing]=useState(null)
  const [preview,setPreview]=useState(null)
  const [openingError,setOpeningError]=useState(null)
  const [openedCard,setOpenedCard]=useState(null)

  const batches=availableBatches.filter(batch=>selected.includes(batch.id))
  const existingCount=batches.filter(batch=>batch.cardNumber).length
  const newCount=batches.length-existingCount
  const approvalAction=existingCount ? (newCount ? '确认排程并转工卡' : '确认工卡排程') : '转工卡'
  const issued=cards.flatMap(card=>card.operations)
  const issues=checkPlan(batches,demoResources,plan,cards)
  const conflicts=new Set(issues.errors.map(item=>item.operationId))
  const focusedOrder=demoOrders.find(order=>order.id===focus)
  const update=patch=>onChange({...state,...patch})

  const previewExistingCount=preview?.filter(card=>batchById.get(card.batchId)?.cardNumber).length ?? 0
  const showIssue=item=>{
    const batch=batchById.get(item.batchId)
    if (batch) setFocus(batch.orderId)
    const task=plan.find(op=>op.id===item.operationId)
    if (task) {
      setFirstDay(Math.floor(task.start/24))
      setEditing(task)
    }
  }

  function selectBatches(ids,enabled) {
    update(updatePlanningSelection(selected,plan,ids,enabled))
    if (enabled && ids.length) setFocus(batchById.get(ids[0]).orderId)
  }
  function edit(operation) {
    setFocus(batchById.get(operation.batchId).orderId)
    setEditing(operation)
  }
  function saveEdit(operation) {
    update({plan:plan.map(op=>op.id===operation.id?operation:op),checked:false,
      batches:availableBatches.map(batch=>operation.stage==='dye' && batch.id===operation.batchId
        ? {...batch,allocatedVatId:operation.resourceId} : batch)})
    setFirstDay(Math.floor(operation.start/24))
    setEditing(null)
  }
  function previewCards(batchIds) {
    update({checked:true})
    try {
      const ids=new Set(batchIds)
      setPreview(createWorkCards(batches,demoResources,plan,cards).filter(card=>ids.has(card.batchId)))
    } catch (error) {
      setOpeningError(error.message)
    }
  }
  function confirmCards() {
    if (!preview?.length) return
    try {
      update(issuePlanningBatches({...state,batches:availableBatches,selectedBatchIds:selected},demoResources,preview.map(card=>card.batchId)))
      setPreview(null)
    } catch (error) {
      setPreview(null)
      setOpeningError(error.message)
    }
  }
  function allocate(items,rows) {
    const result=allocatePlanningRows(availableBatches,selected,plan,cards,items,rows,demoResources)
    update(result)
    const first=result.plan.find(op=>op.stage==='dye' && op.batchId===items[0].id)
    if (first) setFirstDay(Math.floor(first.start/24))
  }

  return <section className="list-card planning-page" aria-label="排产计划">
    <header className="panel-head planning-header">
      <div className="section-label"><span className="section-line"/><h2>排产计划</h2><Tag bordered={false}>模拟数据</Tag></div>
    </header>
    <div className="planning-layout">
        <PlanningOrderQueue batches={batches} availableBatches={availableBatches} plan={plan} cards={cards} focus={focus}
          onSelect={selectBatches} onFocus={setFocus} onAllocate={allocate}/>
        <section className="planning-panel planning-timeline" aria-label="染缸排程">
          <header><h3>染缸排程</h3><Space size={6} wrap>
            <Checkbox checked={showAllDevices} onChange={event=>setShowAllDevices(event.target.checked)}>
              显示全部染缸（{demoVats.length}）
            </Checkbox>
            <Button size="small" aria-label="前一天" icon={<LeftOutlined/>} disabled={!firstDay} onClick={()=>setFirstDay(day=>day-1)}/>
            <strong>{planningTime(firstDay*24).format('M月D日')}
              {days>1?'–'+planningTime((firstDay+days-1)*24).format('M月D日'):''}
            </strong>
            <Button size="small" aria-label="后一天" icon={<RightOutlined/>} disabled={firstDay>=13} onClick={()=>setFirstDay(day=>day+1)}/>
            <Select aria-label="显示天数" size="small" value={days} onChange={setDays}
              options={[1,2,3,7].map(value=>({value,label:value+' 天'}))}/>
          </Space></header>
          <ProductionGantt currentByCard={currentByCard} plan={plan} cards={cards} batches={availableBatches} runningCards={runningCards}
            conflicts={conflicts}
            focusedOrder={focusedOrder} onEdit={edit} onInspect={operation=>setOpenedCard(cards.find(card=>card.batchId===operation.batchId))}
            onOpenCard={operation=>{setFocus(batchById.get(operation.batchId).orderId);previewCards([operation.batchId])}}
            firstDay={firstDay} days={days} showAllDevices={showAllDevices}/>
        </section>
        <ChecksPanel runningCards={runningCards} issues={issues} checked={checked} hasSelection={!!selected.length} approvalAction={approvalAction}
          plan={plan} issued={issued} firstDay={firstDay} days={days} onIssue={showIssue}/>
    </div>
    {editing && <OperationEditor operation={editing} batches={availableBatches} onClose={()=>setEditing(null)} onSave={saveEdit}/>}
    {preview && <Modal open title={previewExistingCount?'确认工卡排程':'确认生成 '+preview.length+' 张工卡'} width={1080} onCancel={()=>setPreview(null)}
      onOk={confirmCards} okText={previewExistingCount?'确认排程':'确认生成工卡'} cancelText="返回计划">
      {previewExistingCount>0 && <p>已有工卡 {previewExistingCount} 张{preview.length>previewExistingCount?' · 新转工卡 '+(preview.length-previewExistingCount)+' 张':''}</p>}
      <WorkCardTable cards={preview}/>
    </Modal>}
    {openingError && <Modal open title="暂不能开卡" onCancel={()=>setOpeningError(null)}
      footer={<Button type="primary" onClick={()=>setOpeningError(null)}>返回调整</Button>}>
      <Alert type="error" showIcon message={openingError}/>
      {issues.errors.map((item,index)=><p key={index}>{item.text}</p>)}
    </Modal>}
    {openedCard && <CardDetails card={openedCard} onClose={()=>setOpenedCard(null)}/>}
  </section>
}
