import React,{useState} from 'react'
import {Button,Checkbox,DatePicker,Empty,Input,Modal,Popover,Radio,Select,Table,Tabs} from 'antd'
import {DownOutlined,LeftOutlined,RightOutlined,SearchOutlined} from '@ant-design/icons'
import dayjs from 'dayjs'
import {orderTypes} from './order-report.js'
import {colorFamilies,colorTypes,demoBatches,demoOrders,demoStart,planningTime} from './production-planning-demo.js'
import {findPlanningRows,planningDeadlineOptions,planningFacetCounts,planningProcessOptions} from './production-planning-queue.js'
import PlanningAllocation from './PlanningAllocation'

const time=hour=>planningTime(hour).format('MM-DD HH:mm')
const salespeople=[...new Set(demoOrders.map(order=>order.salesperson))]
const clients=[...new Set(demoOrders.map(order=>order.client))]
const colorSwatches=new Map(demoBatches.map(batch=>[batch.colorName,batch.swatch]))
const facetDefinitions=[
  {field:'client',label:'客户',values:clients},
  {field:'salesperson',label:'业务员',values:salespeople},
  {field:'colorType',label:'颜色深浅',values:colorTypes},
  {field:'colorName',label:'颜色',values:[...colorSwatches.keys()],swatches:colorSwatches},
]
const defaultFilters={
  keyword:'',salesperson:'',client:'',colorType:'',colorName:'',orderType:'',excludedProcesses:[],
  deadline:'all',dates:null,sort:'earliest',
}
const orderTypeOptions=[{value:'',label:'全部订单类型'},...orderTypes.map(value=>({value,label:value}))]
const sortOptions=[{value:'earliest',label:'由早到晚'},{value:'latest',label:'由晚到早'}]

function facetOptions(values,{total,byValue},swatches) {
  return [{value:'',label:'全部',count:total},...values.map(value=>({
    value,label:value,count:byValue.get(value) ?? 0,swatch:swatches?.get(value),
  }))]
}

function FilterChoices({label,items,value,onChange}) {
  return <Radio.Group aria-label={label} size="small" className="planning-filter-options"
    value={value} onChange={event=>onChange(event.target.value)}>
    {items.map(item=><Radio.Button key={item.value} value={item.value}>
      {item.swatch && <span className="planning-filter-swatch" aria-hidden="true" style={{background:item.swatch}}/>}
      {item.label}{item.count!==undefined && <span className="planning-filter-count">{item.count}</span>}
    </Radio.Button>)}
  </Radio.Group>
}

function FilterRow({label,htmlFor,children}) {
  return <div className="planning-filter-row">
    {htmlFor ? <label className="planning-filter-name" htmlFor={htmlFor}>{label}</label>
      : <span className="planning-filter-name">{label}</span>}
    <div className="planning-filter-controls">{children}</div>
  </div>
}

function SelectionModal({open,cards,availableBatches,plan,selected,onSelect,onAllocate,onClose}) {
  const [mode,setMode]=useState('orders')
  const [filters,setFilters]=useState(defaultFilters)
  const [filtersExpanded,setFiltersExpanded]=useState(true)
  const [collapsed,setCollapsed]=useState(false)
  const [allocating,setAllocating]=useState(null)
  const close=()=>{setAllocating(null);onClose()}
  const changeFilter=(key,value)=>setFilters(previous=>({...previous,[key]:value}))
  const deadlines=planningDeadlineOptions(dayjs().diff(demoStart,'minute')/60)
  const preset=deadlines.find(item=>item.value===filters.deadline)
  const bounds=filters.dates ? {
    from:filters.dates[0].startOf('day').diff(demoStart,'minute')/60,
    until:filters.dates[1].add(1,'day').startOf('day').diff(demoStart,'minute')/60,
  } : {from:preset.from,until:preset.until}
  const criteria={...filters,mode,...bounds}
  const matchingOrders=findPlanningRows(availableBatches,cards,criteria)
  const rows=matchingOrders.flatMap(row=>{
    const colors=new Map()
    for (const batch of row.batches) {
      const key=batch.cardNumber || batch.colorCode
      const items=colors.get(key) ?? []
      items.push(batch)
      colors.set(key,items)
    }
    return [...colors.values()].map((batches,index)=>({...row,id:row.id+'-'+index,batches}))
  })
  const deadlineBatches=findPlanningRows(availableBatches,cards,{...criteria,from:undefined,until:undefined}).flatMap(row=>row.batches)
  const deadlineChoices=deadlines.map(item=>({...item,count:deadlineBatches.filter(batch=>
    batch.due>=(item.from ?? -Infinity) && batch.due<(item.until ?? Infinity)).length}))
  const processChoices=planningProcessOptions.map(option=>{
    const pressed=filters.excludedProcesses.includes(option.value)
    const matching=findPlanningRows(availableBatches,cards,{
      ...criteria,excludedProcesses:pressed ? filters.excludedProcesses : [...filters.excludedProcesses,option.value],
    })
    return {...option,pressed,count:matching.reduce((total,row)=>total+row.batches.length,0)}
  })
  const ids=rows.flatMap(row=>row.batches.map(batch=>batch.id))
  const matchedSelected=ids.filter(id=>selected.has(id)).length
  const isCard=mode==='cards'
  const columns=[
    {title:'序号',key:'sequence',width:55,align:'center',render:(_,row,index)=>index+1},
    {title:'可用数量',key:'quantity',width:105,align:'right',render:(_,row)=>row.batches.reduce((sum,batch)=>sum+batch.kg,0)+' kg'},
    {title:'剩余缸数',key:'count',width:90,align:'center',render:(_,row)=>row.batches.length+'缸'},
    ...(isCard?[{title:'工卡号',key:'card',width:128,render:(_,row)=><strong>{row.title}</strong>}]:[]),
    {title:'订字',key:'mark',width:175,render:(_,row)=>row.batches[0].mark},
    {title:'品名',key:'fabric',width:115,render:(_,row)=>row.batches[0].fabric || '—'},
    {title:'色号',key:'colorCode',width:120,render:(_,row)=>row.batches[0].colorCode},
    {title:'颜色',key:'colorName',width:95,render:(_,row)=><span className="planning-table-color">
      <i aria-hidden="true" style={{background:row.batches[0].swatch}}/>{row.batches[0].colorName || '—'}
    </span>},
    {title:'颜色深浅',key:'colorType',width:95,render:(_,row)=>row.batches[0].colorType},
    {title:'浴比',key:'bathRatio',width:70,align:'center',render:(_,row)=>row.batches[0].bathRatio==null?'—':'1:'+row.batches[0].bathRatio},
    {title:'订单日期',key:'orderDate',width:120,render:(_,row)=>row.batches[0].orderDate || '—'},
    {title:'内部交期',key:'internalDue',width:140,render:(_,row)=><span title={time(row.batches[0].internalDue ?? row.due)}>
      {planningTime(row.batches[0].internalDue ?? row.due).format('YYYY-MM-DD')}
    </span>},
    {title:'业务员',key:'salesperson',width:90,render:(_,row)=>row.batches[0].salesperson},
    {title:'操作',key:'action',width:75,fixed:'right',render:(_,row)=><Popover trigger={[]} placement="leftTop"
      open={allocating===row.id} destroyOnHidden content={<div onClick={event=>event.stopPropagation()}>
        <PlanningAllocation items={row.batches} availableBatches={availableBatches} plan={plan} cards={cards}
          onSave={allocations=>onAllocate(row.batches,allocations)} onClose={()=>setAllocating(null)}/>
      </div>}>
      <Button size="small" type="link" aria-label={row.batches[0].mark+' '+row.batches[0].colorCode+'排单'}
        onClick={event=>{event.stopPropagation();setAllocating(row.id)}}>排单</Button>
    </Popover>},
  ]
  return <Modal open={open} centered onCancel={close} width="min(1760px, calc(100vw - 32px))"
    title="选择待排订单或工卡" className="planning-selection-modal" footer={
      <div className="planning-selection-footer">
        <span aria-live="polite">共选 <strong>{selected.size}</strong> 缸</span>
        <Button type="primary" onClick={close}>完成选择</Button>
      </div>
    }>
    <details className="planning-selection-filters" open={filtersExpanded}
      onToggle={event=>setFiltersExpanded(event.currentTarget.open)}>
      <summary className="planning-filter-heading">
        订单筛选<DownOutlined aria-hidden="true"/>
      </summary>
      <div role="search" aria-label="筛选待排任务">
        <FilterRow label="交期">
          <FilterChoices label="客户交期快捷筛选" items={deadlineChoices} value={filters.dates?'custom':filters.deadline}
            onChange={deadline=>setFilters(previous=>({...previous,deadline,dates:null}))}/>
          <DatePicker.RangePicker size="small" className="planning-selection-date" aria-label="自定义交期范围"
            id={{start:'planning-due-start',end:'planning-due-end'}} value={filters.dates}
            onChange={dates=>setFilters(previous=>({...previous,deadline:'all',dates}))}
            placeholder={['开始交期','结束交期']}/>
        </FilterRow>
        {facetDefinitions.map(({field,label,values,swatches})=><FilterRow key={field} label={label}>
          <FilterChoices label={label} value={filters[field]} onChange={value=>changeFilter(field,value)}
            items={facetOptions(values,planningFacetCounts(availableBatches,cards,criteria,field),swatches)}/>
        </FilterRow>)}
        <FilterRow label="工序">
          <div className="planning-filter-options" role="group" aria-label="排除工序">
            {processChoices.map(({value,label,count,pressed})=><button key={value} type="button"
              className="planning-filter-choice" aria-pressed={pressed}
              onClick={()=>changeFilter('excludedProcesses',pressed
                ? filters.excludedProcesses.filter(item=>item!==value)
                : [...filters.excludedProcesses,value])}>
              {label}<span className="planning-filter-count">{count}</span>
            </button>)}
          </div>
        </FilterRow>
        <FilterRow label="筛选条件" htmlFor="planning-keyword">
          <Input id="planning-keyword" className="planning-selection-keyword" size="small" prefix={<SearchOutlined/>} allowClear
            aria-label="关键词" value={filters.keyword} onChange={event=>changeFilter('keyword',event.target.value)}
            placeholder="搜索订字、订单号、工卡号、色号或客户"/>
          <Select aria-label="订单类型" className="planning-filter-order-type" size="small" options={orderTypeOptions}
            value={filters.orderType} onChange={value=>changeFilter('orderType',value)}/>
          <div className="planning-filter-sort">
            <span>交期排序</span>
            <FilterChoices label="交期排序" items={sortOptions} value={filters.sort} onChange={value=>changeFilter('sort',value)}/>
          </div>
          <Button size="small" type="link" onClick={()=>setFilters(defaultFilters)}>重置</Button>
        </FilterRow>
      </div>
    </details>
    <div className="planning-selection-results-header">
      <span aria-live="polite">{isCard?'可排工卡':'可排订单'}
        <strong className="planning-filter-results-count">{ids.length} 缸</strong> · {matchingOrders.length} {isCard?'张':'单'}
      </span>
      <Checkbox disabled={!ids.length} checked={ids.length>0 && matchedSelected===ids.length}
        indeterminate={matchedSelected>0 && matchedSelected<ids.length}
        onChange={event=>onSelect(ids,event.target.checked)}>全选当前结果</Checkbox>
    </div>
    <Tabs size="small" activeKey={mode} onChange={mode=>{setAllocating(null);setMode(mode)}} items={[
      {key:'orders',label:'订单排产'},
      {key:'cards',label:'工卡排产'},
    ]}/>
    <section className="planning-selection-results" aria-label={isCard?'待排工卡结果':'待排订单结果'}>
      <Table bordered size="small" rowKey="id" pagination={false} columns={columns} dataSource={rows}
        scroll={{x:isCard?1575:1445,y:filtersExpanded?'clamp(124px, calc(100dvh - 548px), 380px)':'min(52dvh, 540px)'}}
        onRow={row=>{
          const enabled=row.batches.every(batch=>selected.has(batch.id))
          const toggle=()=>onSelect(row.batches.map(batch=>batch.id),!enabled)
          return {tabIndex:0,'aria-selected':enabled,onClick:toggle,
            onKeyDown:event=>{if(event.target===event.currentTarget && (event.key==='Enter' || event.key===' ')){event.preventDefault();toggle()}}}
        }}
        rowClassName={row=>row.batches.some(batch=>selected.has(batch.id))?'planning-selection-row-selected':''}
        locale={{emptyText:<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有符合条件的待排任务"/>}}/>
    </section>
  </Modal>
}

export default function PlanningOrderQueue({batches,availableBatches,plan,cards,focus,onSelect,onFocus,onAllocate}) {
  const [open,setOpen]=useState(false)
  const [collapsed,setCollapsed]=useState(false)
  const [allocating,setAllocating]=useState(null)
  const selected=new Set(batches.map(batch=>batch.id))
  const orders=demoOrders.filter(order=>batches.some(batch=>batch.orderId===order.id))
  return <aside className="planning-panel planning-queue" data-collapsed={collapsed} aria-label="待排订单">
    <header>
      <h3><button type="button" className="planning-queue-toggle" aria-expanded={!collapsed}
        aria-label={collapsed?'展开待排订单':'收起待排订单'} onClick={()=>setCollapsed(value=>!value)}>
        {collapsed?<RightOutlined/>:<LeftOutlined/>}<span>待排订单</span>
      </button></h3>
      {!collapsed && <Button size="small" icon={<SearchOutlined/>} onClick={()=>setOpen(true)}>筛选选单</Button>}
    </header>
    <div className="planning-queue-count" hidden={collapsed}>已选 <strong>{orders.length}</strong> 笔 · <strong>{selected.size}</strong> 缸</div>
    <div className="planning-queue-list" hidden={collapsed}>
      {orders.length===0 && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="请选择待排订单或工卡"/>}
      {orders.flatMap(order=>{
        const colors=new Map()
        for (const batch of batches.filter(item=>item.orderId===order.id)) {
          const key=batch.cardNumber || batch.colorCode
          const items=colors.get(key) ?? []
          items.push(batch)
          colors.set(key,items)
        }
        return [...colors.entries()].map(([key,items])=>{
        const color=items[0]
        const cardNumbers=items.map(batch=>batch.cardNumber).filter(Boolean)
        return <div key={order.id+'-'+key} className={'planning-order'+(focus===order.id?' planning-order-focused':'')}>
          <div className="planning-order-heading">
            <span className="planning-queue-swatch" style={{background:color.swatch || colorFamilies[color.family].ink}} aria-hidden="true"/>
            <span className="planning-queue-order-type">{order.orderType}</span>
            <button type="button" onClick={()=>onFocus(order.id)} aria-pressed={focus===order.id} title={order.mark}>{order.mark}</button>
          </div>
          <div className="planning-queue-color"><strong title={color.colorCode}>{color.colorCode}</strong>
            <span className="planning-queue-dates">待排 {items.length} 缸</span>
            <Popover trigger={[]} placement="rightTop" open={allocating===order.id+'-'+key} destroyOnHidden
              content={<PlanningAllocation items={items} availableBatches={availableBatches} plan={plan} cards={cards}
                onSave={rows=>onAllocate(items,rows)} onClose={()=>setAllocating(null)}/>}>
              <Button type="primary" size="small" aria-label={order.mark+' '+color.colorCode+'排产'}
                onClick={()=>setAllocating(order.id+'-'+key)}>排产</Button>
            </Popover>
          </div>
          {!!cardNumbers.length && <p className="planning-order-card-numbers">{cardNumbers.join('、')}</p>}
        </div>
        })
      })}
    </div>
    <SelectionModal open={open} cards={cards} availableBatches={availableBatches} plan={plan} onAllocate={onAllocate}
      selected={selected} onSelect={onSelect} onClose={()=>setOpen(false)}/>
  </aside>
}
