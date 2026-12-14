import {readReviews,reviewStorageKey,reviewChangeRows,resolveReview} from './production-review.js'
import React,{useState} from 'react'
import {App,Button,Card,DatePicker,Input,Modal,Select,Table,Pagination,Tag} from 'antd'
import ChangeCardDetails from './ChangeCardDetails'
import OrderStatusFilter from './OrderStatusFilter'
import dayjs from 'dayjs'
import {applicants,states,storageKey,readChanges,changeRows} from './production-changes.js'

function ProcessChanges({row}){
  if(row.review) return <div className="review-diffs">{[...new Set(row.items.map(item=>item.step))].map(step=>
    <ProcessChanges key={step} row={{step,items:row.items.filter(item=>item.step===step)}}/>)}</div>
  return <div className="process-change-group">
    <strong>{row.step}</strong>
    <div>{row.items.map(({parameter,before,after})=>
      <div className="process-change-values" key={parameter}>
        <span>{parameter}</span><span>{before || '—'}</span>→<strong>{after || '—'}</strong>
      </div>)}</div>
  </div>
}
const emptyQuery={mark:'',number:'',dates:null,applicant:undefined}

export default function ProductionChangeBoard(){
  const {message}=App.useApp()
  const [reviews,setReviews]=useState(()=>{try{return readReviews()}catch{return {}}})
  const [updates,setUpdates]=useState(()=>{try{return readChanges()}catch{return {}}})
  const [action,setAction]=useState(null)
  const [input,setInput]=useState(emptyQuery)
  const [query,setQuery]=useState(emptyQuery)
  const [status,setStatus]=useState(states[0])
  const [page,setPage]=useState(1)
  const [pageSize,setPageSize]=useState(10)
  const [selected,setSelected]=useState(null)
  const setField=(key,value)=>setInput(previous=>({...previous,[key]:value}))
  const apply=next=>{setQuery(next);setPage(1)}
  const matches=[...reviewChangeRows(reviews),...changeRows(updates)].filter(row=>
    row.mark.toLowerCase().includes(query.mark.trim().toLowerCase()) &&
    row.number.toLowerCase().includes(query.number.trim().toLowerCase()) &&
    (!query.applicant || row.applicant===query.applicant) &&
    (!query.dates || (!row.requestedAt.isBefore(query.dates[0],'day') && !row.requestedAt.isAfter(query.dates[1],'day')))
  )
  const pending=status==='待确认'
  const filtered=matches.filter(row=>row.state===status)
  function submitAction(){
    const {row,label}=action
    try {
      if(row.review){
        const latest=readReviews()
        const next=resolveReview(latest[row.number],row,label,new Date().toISOString())
        if(!next){
          setReviews(latest)
          setAction(null)
          message.warning('记录已更新，请重新核对')
          return
        }
        const saved={...latest,[row.number]:next}
        localStorage.setItem(reviewStorageKey,JSON.stringify(saved))
        setReviews(saved)
        setAction(null)
        setPage(1)
        message.success(next.request?'已生成模拟带布卡 '+next.request.trial:'已更新为'+next.history.at(-1).state)
        return
      }
      const latest=readChanges()
      const current={...row,...latest[row.id]}
      if(current.state!=='待确认' || current.trial!==row.trial){
        setUpdates(latest)
        setAction(null)
        message.warning('记录已更新，请重新核对')
        return
      }
      const patch=label==='带布开卡'
        ? {trial:'T'+dayjs().format('YYMMDD')+String(800+row.id)}
        : {state:label==='确认'?'已确认':'无需变更',confirmedBy:'周岚',items:row.items.map(item=>({...item,confirmed:label==='确认'?item.after:item.before}))}
      const next={...latest,[row.id]:{...latest[row.id],...patch}}
      localStorage.setItem(storageKey,JSON.stringify(next))
      setUpdates(next)
      if(patch.state && filtered.length===(page-1)*pageSize+1 && page>1)setPage(page-1)
      setAction(null)
      message.success(patch.trial?'已生成模拟带布卡 '+patch.trial:'已更新为'+patch.state)
    } catch { message.error('保存失败，请检查浏览器存储后重试') }
  }
  const columns=[
    {title:'序号',key:'index',width:64,align:'center',render:(_,row,index)=>(page-1)*pageSize+index+1},
    {title:'流程卡号 / 订字 / 色号',key:'card',width:210,render:(_,row)=>
      <div className="cell-stack">
        <Button type="link" size="small" style={{padding:0,height:'auto'}} onClick={()=>setSelected(row)}>{row.number}</Button>
        <div>{row.mark} · {row.color}</div>
      </div>},
    {title:'申请人 / 申请时间 / 等待时长',key:'application',width:207,render:(_,row)=>
      <div className="cell-stack">
        <div>{row.applicant}</div>
        <div style={{color:'#64748b',whiteSpace:'nowrap'}}>
          <time>{row.requestedAt.format('MM-DD HH:mm')}</time> · 等待 {row.wait}
        </div>
      </div>},
    {title:'工艺变更（变更前 → 变更后）',key:'processChange',width:308,render:(_,row)=><ProcessChanges row={row}/>},
    {title:'变更原因',dataIndex:'reason',width:155,render:(value,row)=>row.type?<div className="cell-stack"><strong>{row.type}</strong><div>{value}</div></div>:value},
    {title:'带布进度',dataIndex:'trial',width:115},
    ...(!pending?[{title:'确认人',dataIndex:'confirmedBy',width:85}]:[]),
    ...(pending?[{title:'操作',key:'actions',fixed:'right',align:'center',width:184,render:(_,row)=>
      <div style={{display:'flex',justifyContent:'center',gap:10}}>
        {['带布开卡','无需变更','确认'].map(label=>
          <Button type="link" key={label} size="small" style={{padding:0}} aria-label={label}
            onClick={()=>label==='带布开卡' && row.trial!=='—' ? setSelected(row) : setAction({row,label})}>{label}</Button>)}
      </div>}]:[]),
  ]
  return <>
    <form className="order-search order-filter-bar" role="search" aria-label="变更管理筛选" onSubmit={event=>{event.preventDefault();apply(input)}}>
      {[['订字','mark'],['流程卡号','number']].map(([label,key])=><label key={key} className="query-field">
        <span>{label}</span><Input allowClear placeholder={'请输入'+label} value={input[key]} onChange={event=>setField(key,event.target.value)}/>
      </label>)}
      <div className="query-field"><span>申请日期</span><DatePicker.RangePicker style={{width:260,maxWidth:'100%'}} value={input.dates}
        placeholder={['开始日期','结束日期']} onChange={dates=>setField('dates',dates)}/></div>
      <div className="query-field"><span>申请人</span><Select aria-label="申请人" allowClear placeholder="全部申请人"
        value={input.applicant} onChange={value=>setField('applicant',value)} options={[...applicants,'周岚'].map(value=>({value,label:value}))}/></div>
      <div className="query-actions"><Button type="primary" htmlType="submit">查询</Button>
        <Button onClick={()=>{setInput(emptyQuery);apply(emptyQuery)}}>重置</Button></div>
    </form>
    <Card className="list-card" aria-label="量产卡变更管理" styles={{body:{padding:0}}}>
      <header className="panel-head order-list-header">
        <div className="section-label"><span className="section-line"/><h2>变更管理</h2></div>
        <span className="toolbar-filter-label">状态</span>
        <OrderStatusFilter compact label="按变更状态筛选" value={status} onChange={value=>{setStatus(value);setPage(1)}}
          items={states.map(key=>({key,name:key,count:matches.filter(row=>row.state===key).length}))}/>
        <div className="head-buttons"><Tag>模拟数据</Tag></div>
      </header>
      <div className="table-wrap order-list-table">
        <Table bordered size="small" rowKey="id" columns={columns} dataSource={filtered.slice((page-1)*pageSize,page*pageSize)}
          scroll={{x:columns.reduce((sum,col)=>sum+col.width,0)}} locale={{emptyText:'暂无匹配的变更记录'}} pagination={false}/>
      </div>
      <footer className="list-footer">
        <span>当前：{status}　共 <b>{filtered.length}</b> 条变更记录</span>
        <div className="pager">
          <Pagination size="small" current={page} total={filtered.length} pageSize={pageSize} showSizeChanger={false}
            showQuickJumper showLessItems onChange={setPage}/>
          <Select size="small" aria-label="每页变更记录数" value={pageSize}
            options={[10,20,50].map(value=>({value,label:value+' 条/页'}))}
            onChange={size=>{setPageSize(size);setPage(1)}}/>
        </div>
      </footer>
    </Card>
    <Modal open={Boolean(action)} title={action?.label+' · 模拟数据'} onCancel={()=>setAction(null)}
      okText={action?.label==='带布开卡'?'确认开卡':'确定'} onOk={submitAction}>
      {action && <>
        <p>{action.row.number}　{action.row.mark}　{action.row.color}</p>
        <ProcessChanges row={action.row}/>
        <p>{action.label==='带布开卡'?'生成模拟带布卡号并更新带布进度，变更仍待确认。':
          action.label==='确认'?'确认采用变更后的工艺？':'保留原工艺并标记为无需变更？'}</p>
      </>}
    </Modal>
    {selected && <ChangeCardDetails row={selected} onClose={()=>setSelected(null)}/>}
  </>
}
