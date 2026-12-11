import React,{useMemo,useRef,useState} from 'react'
import {Button,DatePicker,Empty,Input,Modal,Popconfirm,Select,Space,Table,Tag} from 'antd'
import {FileSearchOutlined,PlusOutlined,SearchOutlined} from '@ant-design/icons'
import dayjs from 'dayjs'
import {persistLots} from './data'
import {receiptTypes} from './warehouse'
import {deleteReceipt,receiptQuantity,receiptTotals,saveReceipt} from './receipts'
import ReceiptEditor from './ReceiptEditor'
import ReceiptQuery from './ReceiptQuery'

const textCol=(title,dataIndex,width)=>({title,dataIndex,width,render:value=>value||'—'})
const emptyFilter={term:'',range:null,type:undefined}
function groupReceipts(lots) {
  const grouped=new Map()
  for(const lot of lots) {
    if(!grouped.has(lot.receipt)) grouped.set(lot.receipt,[])
    grouped.get(lot.receipt).push(lot)
  }
  return Array.from(grouped,([id,lines])=>{
    const first=lines[0]
    return {...first,id,lines,pending:first.receiptStatus==='pending',locked:lines.some(l=>l.storedAt),
      client:[...new Set(lines.map(l=>l.client).filter(Boolean))].join('、'),at:first.receivedAt||first.createdAt}
  }).sort((a,b)=>String(b.at||'').localeCompare(String(a.at||''))||b.id.localeCompare(a.id))
}

function ReceiptLines({lines,onBatch}) {
  const columns=[{title:'坯布批次',width:135,render:(_,lot)=>lot.receiptStatus==='pending'?lot.id:<button className="order-code" onClick={()=>onBatch(lot.id)}>{lot.id}</button>},textCol('订字','mark',95),textCol('品名','fabric',115),
    {title:'收货数量',width:160,render:(_,l)=>receiptQuantity(l)},textCol('库位','location',85),textCol('包装方式','packaging',85),
    textCol('规格','spec',100),textCol('备注','note',120),
    {title:'入库状态',width:90,render:(_,l)=><Tag bordered={false} color={l.storedAt?'green':'default'}>{l.storedAt?'已入库':l.receiptStatus==='pending'?'待收货':'未入库'}</Tag>}]
  return <Table bordered size="small" rowKey="id" columns={columns} pagination={false} dataSource={lines} scroll={{x:985}}/>
}

export default function ReceiptBoard({lots,onLots,onBatch,customers,salesNames,actor,api}) {
  const [tab,setTab]=useState('received'),[inputs,setInputs]=useState(emptyFilter),[filter,setFilter]=useState(emptyFilter)
  const [page,setPage]=useState(1),[size,setSize]=useState(10),[detailId,setDetailId]=useState(null)
  const [editor,setEditor]=useState(null),[query,setQuery]=useState(false),[busy,setBusy]=useState(false)
  const locking=useRef(false)
  const groups=useMemo(()=>groupReceipts(lots),[lots])
  const detail=groups.find(row=>row.id===detailId)
  const matches=groups.filter(row=>{
    const term=filter.term.trim().toLowerCase(),range=filter.range
    return (!filter.type || row.type===filter.type) && (!range || row.at && dayjs(row.at).valueOf()>=range[0].startOf('day').valueOf() && dayjs(row.at).valueOf()<=range[1].endOf('day').valueOf()) &&
      (!term || [row.sales,row.client,row.id,...row.lines.flatMap(l=>[l.id,l.fabric,l.mark])].some(v=>String(v||'').toLowerCase().includes(term)))
  })
  const rows=matches.filter(r=>r.pending===(tab==='pending'))
  function apply(next){setInputs(next);setFilter(next);setPage(1)}
  async function save(header,lines,status) {
    if(locking.current) return
    locking.current=true;setBusy(true)
    try {
      const updated=await persistLots(live=>saveReceipt(live,editor.rows,header,lines,status))
      onLots(updated);setEditor(null);setTab(status);apply(emptyFilter)
      api.success(status==='pending'?'已暂存到待收货':editor.rows && editor.rows[0].receiptStatus!=='pending'?'收货资料已更新':'已确认收货，批次可办理入库')
    } finally {locking.current=false;setBusy(false)}
  }
  async function remove(row) {
    if(locking.current) return
    locking.current=true;setBusy(true)
    try {onLots(await persistLots(live=>deleteReceipt(live,row.lines)));api.success('收货单已删除')}
    catch(error){api.error(error.message||'删除失败')}
    finally {locking.current=false;setBusy(false)}
  }
  const current=Math.min(page,Math.max(1,Math.ceil(rows.length/size)))
  const cols=[
    {title:'序号',width:60,render:(_,r,i)=>(current-1)*size+i+1},
    {title:'收货编号',width:150,render:(_,r)=><button className="order-code" onClick={()=>setDetailId(r.id)}>{r.id}</button>},
    textCol('业务员','sales',92),textCol('客户','client',125),
    {title:'总数',width:160,render:(_,r)=><div className="cell-stack"><strong>{receiptTotals(r.lines)}</strong><small>{r.lines.length} 条批次明细</small></div>},
    textCol('收货类型','type',95),textCol('收货员','receiver',86),textCol('收货班组','team',85),
    {title:tab==='pending'?'登记日期':'收货日期',width:133,render:(_,r)=>r.at?dayjs(r.at).format('YYYY-MM-DD HH:mm'):'—'},
    {title:'操作',width:150,render:(_,r)=><Space size={4}>
      <Button size="small" type="link" disabled={busy||r.locked} onClick={()=>setEditor({rows:r.lines})}>{r.pending?'办理收货':'编辑'}</Button>
      <Popconfirm title={'删除收货单 '+r.id+' 及其明细？'} okText="删除" cancelText="取消" onConfirm={()=>remove(r)} disabled={busy||r.locked}><Button danger type="text" size="small" disabled={busy||r.locked}>删除</Button></Popconfirm>
    </Space>},
  ]
  return <>
    <form className="filter-row receipt-list-search" role="search" aria-label="收货单搜索与筛选" onSubmit={event=>{event.preventDefault();apply(inputs)}}>
      <Input allowClear className="search-box" prefix={<SearchOutlined/>} value={inputs.term}
        aria-label="搜索收货单" placeholder="业务员、客户、收货编号或批次" onChange={e=>setInputs({...inputs,term:e.target.value})}/>
      <Select aria-label="收货类型" className="client-select" allowClear placeholder="收货类型" options={receiptTypes.map(value=>({value,label:value}))} value={inputs.type} onChange={type=>setInputs({...inputs,type})}/>
      <DatePicker.RangePicker aria-label="收货查询日期" allowClear value={inputs.range} onChange={range=>setInputs({...inputs,range})}/>
      <Button onClick={()=>apply({...inputs,range:[dayjs().startOf('day'),dayjs().endOf('day')]})}>当天</Button>
      <Button type="primary" htmlType="submit">查询</Button><Button onClick={()=>apply(emptyFilter)}>重置</Button>
    </form>
    <section className="list-card wh-list"><header className="panel-head"><div className="section-label"><span className="section-line"/><h2>收货单列表</h2></div>
    <div className="head-buttons"><Button icon={<FileSearchOutlined/>} onClick={()=>setQuery(true)}>收货查询</Button>
      <Button type="primary" icon={<PlusOutlined/>} onClick={()=>setEditor({rows:null})}>新增收货</Button></div></header>
    <nav className="order-tabs" aria-label="按收货状态筛选">{[['pending','待收货'],['received','已收货']].map(([key,title])=>
      <button key={key} className={key===tab?'chosen':''} aria-pressed={key===tab} onClick={()=>{setTab(key);setPage(1)}}>{title}<em>{matches.filter(r=>r.pending===(key==='pending')).length}</em></button>)}</nav>
    <div className="table-wrap"><Table bordered size="middle" rowKey="id" columns={cols} dataSource={rows} scroll={{x:1180}}
      pagination={{current,pageSize:size,total:rows.length,showSizeChanger:true,showQuickJumper:true,pageSizeOptions:[10,20,50],showTotal:n=>'共 '+n+' 张收货单',
        onChange:(p,s)=>{setPage(s===size?p:1);setSize(s)}}}
      locale={{emptyText:<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={filter.term||filter.range||filter.type?'没有符合条件的收货单':tab==='pending'?'暂无待收货单':'暂无已收货单'}/>}}/></div>
    </section>
    {detail && <Modal open title={'收货单明细 · '+detail.id} width={1080} onCancel={()=>setDetailId(null)} footer={<Button onClick={()=>setDetailId(null)}>关闭</Button>}>
      <ReceiptLines lines={detail.lines} onBatch={id=>{setDetailId(null);onBatch(id)}}/>
    </Modal>}
    {editor && <ReceiptEditor rows={editor.rows} lots={lots} customers={customers} salesNames={salesNames} actor={actor} busy={busy} onClose={()=>{if(!busy)setEditor(null)}} onSave={save}/>}
    {query && <ReceiptQuery lots={lots} onClose={()=>setQuery(false)}/>}
  </>
}
