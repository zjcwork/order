import React,{useEffect,useMemo,useState} from 'react'
import {Button,Card,Drawer,Empty,Form,Input,Pagination,Select,Table,Tabs,Tag} from 'antd'
import {SearchOutlined} from '@ant-design/icons'
import OrderChangeHistory from './OrderChangeHistory'
import OrderFabricCell from './OrderFabricCell'
import OrderMarkCell from './OrderMarkCell'
import OrderProductionProgress from './OrderProductionProgress'
import OrderProcessHistory from './OrderProcessHistory'
import OrderRecipeHistory from './OrderRecipeHistory'
import OrderReviewInfo from './OrderReviewInfo'
import {reportTime} from './confirmation'
import {buildOrderTracking} from './order-management'
import {summarizeFlowProgress} from './order-production-progress'
import './order-management.css'

const joined=(values,empty='—')=>values.join(' / ') || empty
const progressTag=progress=><Tag color={progress.color} bordered={false}>{progress.label}</Tag>
const empty=description=><Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={description}/>
const orderMark=row=>joined(row.marks,'未填写订字')
const vatStages=[['notStarted','待开卡'],['running','进行中'],['completed','已完成']]
const emptySearch={term:'',stage:undefined}
const ordersPerPage=10
const sharedOrderCell=row=>({rowSpan:row.rowSpan})

function Info({label,children}) {
  return <div><dt>{label}</dt><dd>{children || '—'}</dd></div>
}

function ProgressCell({progress}) {
  return <div className="managed-stage">
    {progressTag(progress)}
    {progress.detail && <small>{progress.detail}</small>}
    {'shotCount' in progress && <small>
      {progress.shotCount==null?'枪数待登记':progress.shotCount+' 枪'}
      {progress.owners.length>0 && <span title={'打样员：'+progress.owners.join('、')}> · {progress.owners.join('、')}</span>}
    </small>}
  </div>
}

function OrderDetails({row,rows,orders,lots,now}) {
  return <Tabs defaultActiveKey="review" items={[
    {key:'review',label:'订单信息',children:<OrderReviewInfo order={row.order} orders={orders} lots={lots}/>},
    {key:'progress',label:'生产进度',children:<OrderProductionProgress row={row} now={now}/>},
    {key:'process-history',label:'工艺履历',children:<OrderProcessHistory row={row} rows={rows}/>},
    {key:'recipe-history',label:'配方履历',children:<OrderRecipeHistory row={row} rows={rows}/>},
    {key:'change-history',label:'变更记录',children:<OrderChangeHistory history={row.order.history}/>},
  ]}/>
}

export default function OrderManagement({orders,lots,searchInfo}) {
  const [inputs,setInputs]=useState(emptySearch)
  const [query,setQuery]=useState(emptySearch)
  const [page,setPage]=useState(1)
  const [selectedId,setSelectedId]=useState(null)
  const [now,setNow]=useState(Date.now)
  useEffect(()=>{
    const timer=window.setInterval(()=>setNow(Date.now()),60000)
    return ()=>window.clearInterval(timer)
  },[])
  const rows=useMemo(()=>buildOrderTracking(orders,searchInfo,now),[orders,searchInfo,now])
  const selected=rows.find(row=>row.order.id===selectedId)
  const closeDetails=()=>setSelectedId(null)
  const stages=[...new Set(rows.map(row=>row.progress.label))]
  const term=query.term.trim().toLowerCase()
  const filtered=rows.filter(row=>(!query.stage || row.progress.label===query.stage) && (!term || row.keywords.some(word=>word.includes(term))))
  const visiblePage=Math.min(page,Math.max(1,Math.ceil(filtered.length/ordersPerPage)))
  const firstOrder=(visiblePage-1)*ordersPerPage
  const colorRows=filtered.slice(firstOrder,firstOrder+ordersPerPage).flatMap(row=>
    row.flowGroups.map((group,index)=>({
      ...row,key:row.order.id+'-'+group.key,colorLabel:group.label,
      rowSpan:index===0?row.flowGroups.length:0,
      ...summarizeFlowProgress([group],now),
    }))
  )
  function applySearch(value) {
    setQuery(value)
    setPage(1)
  }
  function resetSearch() {
    setInputs(emptySearch)
    applySearch(emptySearch)
  }
  const columns=[
    {title:'订字',width:120,fixed:'left',className:'order-mark-column',onCell:sharedOrderCell,render:(_,row)=><OrderMarkCell order={row.order}>
      <Button type="link" size="small" className="managed-order-link" title="查看订单详情" onClick={()=>setSelectedId(row.order.id)}>
        <span className="order-marks">{row.marks.length?row.marks.map(mark=><span key={mark}>{mark}</span>):<span className="muted">未填写订字</span>}</span>
      </Button>
    </OrderMarkCell>},
    {title:'面料品名',key:'fabric',width:137,onCell:sharedOrderCell,render:(_,{order})=><OrderFabricCell order={order}/>},
    {title:'色号',dataIndex:'colorLabel',width:100},
    {title:'订单状态',dataIndex:'orderStatus',width:88,onCell:sharedOrderCell},
    {title:'带布进度',key:'trial',width:157,onCell:sharedOrderCell,render:(_,row)=><ProgressCell progress={row.tracking.trial}/>},
    {title:'打样进度',key:'sampling',width:100,render:(_,row)=><ProgressCell progress={row.sampling}/>},
    {title:<div className="managed-vat-heading">量产进度（缸）
      <div className="managed-vats">{vatStages.map(([key,label])=><span key={key}>{label}</span>)}</div>
    </div>,key:'production',width:145,render:(_,{production})=><div className="managed-vats">
      {vatStages.map(([key,label])=><span key={key} title={label+' '+production[key]+' 缸'}>{production[key]}</span>)}
    </div>},
    {title:'交货日期',width:110,onCell:sharedOrderCell,render:(_,{order})=>order.factoryDue || order.due || '—'},
  ]
  return <>
    <Form className="order-search order-management-search" role="search" aria-label="订单查询"
      onFinish={()=>applySearch(inputs)}>
      <label className="query-field"><span>查询内容</span>
        <Input allowClear prefix={<SearchOutlined aria-hidden="true"/>} aria-label="查询内容" placeholder="搜索订单号、订字、色号或配方号"
          value={inputs.term} onChange={event=>setInputs({...inputs,term:event.target.value})}/>
      </label>
      <label className="query-field"><span>流程状态</span>
        <Select allowClear aria-label="流程状态" placeholder="全部流程状态" value={inputs.stage}
          options={stages.map(label=>({value:label,label}))} onChange={stage=>setInputs({...inputs,stage})}/>
      </label>
      <div className="query-actions"><Button type="primary" htmlType="submit">查询</Button><Button onClick={resetSearch}>重置</Button></div>
    </Form>
    <Card className="list-card order-management" styles={{body:{padding:0}}}>
      <div className="panel-head"><div className="section-label"><span className="section-line"/><h2>订单查询</h2></div></div>
      <div className="table-wrap order-list-table">
        <Table size="middle" rowKey="key" columns={columns} dataSource={colorRows} tableLayout="fixed"
          scroll={{x:columns.reduce((width,column)=>width+column.width,0)}} locale={{emptyText:empty('没有符合条件的订单')}} pagination={false}/>
      </div>
      <footer className="list-footer"><span>共 <b>{filtered.length}</b> 笔订单</span>
        <Pagination size="small" current={visiblePage} total={filtered.length} pageSize={ordersPerPage} showSizeChanger={false} onChange={setPage}/>
      </footer>
      <Drawer width="clamp(760px, 88vw, 1240px)" open={Boolean(selected)} onClose={closeDetails} rootClassName="order-management-drawer"
        title={<div className="drawer-order-title">
          <span>订单详情</span>
          {selected && <dl className="drawer-order-facts">
            <Info label="订字">{orderMark(selected)}</Info>
            <Info label="报单时间">{reportTime(selected.order)}</Info>
          </dl>}
        </div>}
        footer={<div className="editor-footer"><Button onClick={closeDetails}>关闭</Button></div>}>
        {selected && <OrderDetails key={selected.order.id} row={selected} rows={rows} orders={orders} lots={lots} now={now}/>}
      </Drawer>
    </Card>
  </>
}
