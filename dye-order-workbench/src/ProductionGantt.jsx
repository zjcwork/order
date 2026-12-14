import React,{useLayoutEffect,useRef,useState} from 'react'
import PlanningFlowCard from './PlanningFlowCard'
import {Dropdown,Tag,Tooltip} from 'antd'
import {colorFamilies, demoBatches, demoResources, planningTime} from './production-planning-demo.js'
import {productionStages,maxFirstVatWaitHours} from './production-planning.js'
import {planningTaskStatuses,planningTaskStyles} from './production-gantt-status.js'
import {layoutGanttTasks,findDyeIdleIntervals} from './production-gantt-layout.js'

const weekdays=['周日','周一','周二','周三','周四','周五','周六']
const formatHour=hour=>planningTime(hour).format('HH:mm')

export default function ProductionGantt({plan, cards, batches=demoBatches, runningCards=[], conflicts, focusedOrder, onEdit, onInspect, onOpenCard, firstDay, days, showAllDevices}) {
  const [selectedTask,setSelectedTask]=useState(null)
  const batchesById=new Map(batches.map(batch=>[batch.id,batch]))
  const timelineRef=useRef(null)
  const [measuredWidth,setMeasuredWidth]=useState(0)
  useLayoutEffect(()=>{
    const timeline=timelineRef.current
    setMeasuredWidth(timeline.getBoundingClientRect().width)
    const observer=new ResizeObserver(([entry])=>setMeasuredWidth(entry.contentRect.width))
    observer.observe(timeline)
    return ()=>observer.disconnect()
  },[])

  // Keep a six-hour dye operation readable without stretching its time interval.
  const minTimelineWidth=days*720
  const timelineWidth=Math.max(minTimelineWidth,measuredWidth)
  const windowStart=firstDay*24
  const windowEnd=windowStart+days*24
  const dayOffsets=Array.from({length:days},(_,index)=>windowStart+index*24)
  const inView=op=>op.end>windowStart && op.start<windowEnd
  const issued=cards.flatMap(card=>card.operations.map(op=>({...op,locked:true,cardNumber:card.number})))
  const tasks=[...issued,...plan]
  const activeCards=runningCards.filter(card=>card.status==='进行中' && !card.finishedAt)
  const occupied=new Map(activeCards.map(card=>[card.resourceId,card.remainingHours || 0]))
  const emptyIntervals=findDyeIdleIntervals(tasks,occupied)
  const taskStatuses=planningTaskStatuses(tasks,batches,emptyIntervals)
  const dyeStarts=new Map(tasks.filter(op=>op.stage==='dye').map(op=>[op.batchId,op.start]))
  const visibleTasks=tasks.filter(inView)
  const busyDevices=new Set(visibleTasks.map(op=>op.resourceId))
  const activeDevices=new Set(activeCards.map(card=>card.resourceId))
  const visibleEmptyIntervals=findDyeIdleIntervals(tasks).filter(interval=>interval.start===0 && inView(interval))
  visibleEmptyIntervals.forEach(wash=>busyDevices.add(wash.resourceId))
  const position=hour=>100*(hour-windowStart)/(days*24)
  const range=(start,end)=>({left:position(Math.max(windowStart,start))+'%',
    width:(position(Math.min(windowEnd,end))-position(Math.max(windowStart,start)))+'%'})
  const dueInView=focusedOrder && focusedOrder.due>=windowStart && focusedOrder.due<windowEnd

  const header=<div className="planning-gantt-row planning-gantt-header">
    <div className="planning-lane-name">染缸</div>
    <div ref={timelineRef} className="planning-days" style={{gridTemplateColumns:'repeat('+days+', minmax(0, 1fr))'}}>
      {dayOffsets.map(day=><div key={day} className="planning-day">
        <strong>{planningTime(day).format('M月D日')} {weekdays[planningTime(day).day()]}</strong>
        <div>{[0,6,12,18].map(offset=><span key={offset}>{formatHour(day+offset)}</span>)}</div>
      </div>)}
    </div>
  </div>

  return <>
    {selectedTask && batchesById.has(selectedTask.batchId) && <PlanningFlowCard
      operation={selectedTask} batch={batchesById.get(selectedTask.batchId)}
      onClose={()=>setSelectedTask(null)} onEdit={onEdit}/>}
    <div className="planning-legend">
      {Object.entries(planningTaskStyles).map(([id,state])=><span key={id}>
        <i style={{background:state.fill,borderColor:state.ink}}/>{state.label}
      </span>)}
      <span><i className="planning-empty-vat-swatch"/>预计空缸</span>
      {focusedOrder && <span><i className="planning-due-swatch"/>{focusedOrder.mark}交期 {planningTime(focusedOrder.due).format('M/D HH:mm')}</span>}
    </div>
    <div className="planning-scroll" tabIndex={0} aria-label="按染缸分行的排产甘特图">
      <div className="planning-gantt" style={{minWidth:150+minTimelineWidth}}>
        {header}
        {productionStages.filter(stage=>stage.id==='dye').map(stage=>{
          const resources=demoResources.filter(resource=>resource.stage===stage.id)
          const scheduledResources=resources.filter(resource=>busyDevices.has(resource.id))
          const visibleResources=showAllDevices ? resources :
            resources.filter(resource=>busyDevices.has(resource.id) || activeDevices.has(resource.id))
          const unit=stage.id==='dye'?'只':'台'
          return <section key={stage.id} aria-label={stage.name}>
          <div className="planning-gantt-row planning-stage">
            <div className="planning-lane-name">
              {stage.name}<span>{resources.length} {unit}</span>
            </div>
            <div className="planning-stage-summary">有排程 {scheduledResources.length} {unit}</div>
          </div>
          {visibleResources.map(resource=>{
            const tasks=visibleTasks.filter(op=>op.resourceId===resource.id)
            const currentCards=activeCards.filter(card=>card.resourceId===resource.id)
            return <div key={resource.id} className="planning-gantt-row">
              <div className="planning-lane-name planning-resource">
                <strong className="planning-resource-title" aria-label={resource.name} title={resource.name}>
                  {resource.name.replace(/^染缸\s*/, '')}
                </strong>
                {currentCards.length ? currentCards.map(card=>
                  <div key={card.number} className={'planning-running-card'+(card.activeStep?.name==='加料'?' planning-running-card-feeding':'')} aria-label={resource.name+'工卡 '+card.number}
                    title={[card.number,card.mark,card.colorCode].join(' · ')}>
                    <strong>{card.number}</strong>
                    <span>{card.mark} | {card.colorCode}</span>
                    <span className="planning-running-remaining">
                      {card.activeStep ? card.activeStep.name+' 剩余'+card.activeStep.remainingHours+'小时' : Number.isFinite(card.remainingHours)?'剩余完成 '+card.remainingHours+' 小时':'剩余完成时间待补充'}
                    </span>
                  </div>
                ) : <span className="planning-resource-idle">暂无进行中工卡</span>}
              </div>
              <div className="planning-lane" style={{'--grid-step':100/(days*4)+'%'}}>
                {visibleEmptyIntervals.filter(wash=>wash.resourceId===resource.id).map(wash=>{
                  const emptyLabel=resource.name+' · 预计空缸 '+planningTime(wash.start).format('M/D HH:mm')+'–'+planningTime(wash.end).format('M/D HH:mm')
                  return <Tooltip key={wash.operationId+':'+wash.start} title={emptyLabel} trigger={['hover','focus']}>
                    <span className="planning-empty-vat" style={range(wash.start,wash.end)}
                      tabIndex={0} role="img" aria-label={emptyLabel}>
                      <span className="planning-empty-vat-label">预计空缸</span>
                    </span>
                  </Tooltip>
                })}
                {dueInView && <span className="planning-due-line" style={{left:position(focusedOrder.due)+'%'}}/>}
                {layoutGanttTasks(tasks,windowStart,windowEnd,timelineWidth).map((track,index)=><div key={index} className="planning-track">
                  {track.map(({op,left,width})=>{
                    const batch=batchesById.get(op.batchId)
                    const family=colorFamilies[batch.family]
                    const status=taskStatuses.get(op.id)
                    const state=planningTaskStyles[status]
                    const flagged=conflicts.has(op.id)
                    const cardNumber=op.cardNumber || batch.cardNumber || batch.flowCardNumber
                    const title=[cardNumber,batch.mark,batch.colorCode].join(' | ')
                    const dyeSequence=op.stage==='dye'?'减量 · 中和 · 染色':null
                    const dyeStart=dyeStarts.get(op.batchId)
                    const dyeText='进缸 '+(Number.isFinite(dyeStart)?planningTime(dyeStart).format('M/D HH:mm'):'待排')
                    const timing=planningTime(op.start).format('M/D HH:mm')+'–'+planningTime(op.end).format('M/D HH:mm')
                    const standardHours=op.standardHours ?? (op.end-op.start)
                    const label=['查看流程卡信息',title,'第'+batch.vatSequence+'缸',resource.name,dyeText,
                      dyeSequence,state.label,flagged?'有冲突':null].filter(Boolean).join(' · ')
                    return <Tooltip key={op.id} trigger={['hover','focus']} mouseEnterDelay={0.2} title={<>
                      <strong>{title}</strong>
                      <div>{state.label}</div>
                      <div>{resource.name} · {timing} · 标准用时 {standardHours} 小时</div>
                      <div>{dyeText}</div>
                      {dyeSequence && <div>{dyeSequence}</div>}
                    </>}>
                      <Dropdown trigger={['contextMenu']} menu={{
                        items:[{key:'open-card',label:op.locked?'查看工卡':'开卡'}],
                        onClick:()=>op.locked?onInspect(op):onOpenCard(op),
                      }}>
                      <button type="button"
                        style={{marginInlineStart:left,width,'--task-fill':state.fill,'--task-ink':state.ink,
                          '--task-swatch':batch.swatch || family.ink}}
                        className={'planning-task planning-task-'+status+(flagged?' planning-task-conflict':'')+
                          (focusedOrder?.id===batch.orderId?' planning-task-focused':'')}
                        onClick={()=>setSelectedTask(op)}
                        aria-label={label}>
                        <span className="planning-task-label">
                          <span className="planning-task-swatch" aria-hidden="true"/>
                          <span className="planning-task-info">
                            <strong>{title}</strong>
                            <span className="planning-task-detail">{dyeText}</span>
                            {dyeSequence && <span className="planning-task-route">{dyeSequence}</span>}
                          </span>
                          {flagged && <b aria-hidden="true">!</b>}
                        </span>
                      </button>
                      </Dropdown>
                    </Tooltip>
                  })}
                </div>)}
              </div>
            </div>
          })}
          </section>
        })}
      </div>
    </div>
    <div className="planning-gantt-footer"><Tag>24 小时连续生产</Tag><Tag>首缸 ≤ {maxFirstVatWaitHours} 小时进缸</Tag>点击甘特条查看流程卡信息，右键可开卡或查看工卡。</div>
  </>
}
