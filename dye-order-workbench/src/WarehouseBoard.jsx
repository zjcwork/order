import React,{useEffect,useRef,useState} from 'react'
import {Alert,Button,DatePicker,Descriptions,Drawer,Empty,Form,Input,Modal,Popconfirm,Select,Space,Table,Timeline} from 'antd'
import {ContainerOutlined,DatabaseOutlined,InboxOutlined,CheckSquareOutlined,SearchOutlined,HistoryOutlined} from '@ant-design/icons'
import dayjs from 'dayjs'
import {balance,putAway,readLots,returnStock,supplement,wholeFabricWeight} from './warehouse'
import {persistLots,persistOrder,readOrders} from './data'
import {orderSearchInfo} from './order-query'
import {options,InboundFabricFields,ReturnFields,SupplementFields} from './WarehouseForms'
import ReceiptBoard from './ReceiptBoard'
import ReceiptEditor from './ReceiptEditor'
import {saveReceipt} from './receipts'
import InboundBoard from './InboundBoard'
import StockBoard from './StockBoard'
import StockDetail from './StockDetail'
import WriteoffBoard from './WriteoffBoard'
import {saveSettlement} from './writeoff'
import {demoWriteoffKey,openStockDemo,openWriteoffDemo} from './writeoff-demo'
import {customerLeftMarks,inboundFabricNames,isCustomerLeftMark,selectedBlend} from './inbound-catalog'
import './warehouse.css'

const warehouseModules = {receiving:'白坯收货',inbound:'白坯入库',stock:'库存管理',writeoff:'白坯销账'}
export const warehousePages = {'warehouse-home':'白坯仓库',...warehouseModules}
const icons=[InboxOutlined,ContainerOutlined,DatabaseOutlined,CheckSquareOutlined]
const fmt = date => date?dayjs(date).format('YYYY-MM-DD HH:mm'):'—'
const quantity = (lot,n) => n==null?'—':n+' '+lot.unit
const age = lot => dayjs().startOf('day').diff(dayjs(lot.storedAt).startOf('day'),'day')
const ageGroup = lot => age(lot)<75?'小于75天':age(lot)>85?'大于85天':'75–85天'
const field = (title,key,width=105) => ({title,dataIndex:key,width,render:value=>value??'—'})

function Detail({lot,orders,onClose}) {
  const stock=balance(lot,orders)
  const allocationEvents=orders.flatMap(o=>(o.allocations||[]).filter(l=>l.lotId===lot.id).map(line=>({
    time:line.settledAt||o.created,text:o.id+' · '+(line.settledAt?'已销账 '+quantity(lot,line.actual)+' · '+line.card:'已锁定 '+quantity(lot,line.quantity))
  })))
  const events=[{time:lot.receivedAt,text:'收货 '+quantity(lot,lot.quantity)+' · '+lot.receiver},
    ...(lot.storedAt?[{time:lot.storedAt,text:'确认入库'}]:[]),...allocationEvents,
    ...(lot.returns||[]).map(r=>({time:r.at,text:'退仓 '+quantity(lot,r.quantity)+' · '+r.reason}))].sort((a,b)=>b.time.localeCompare(a.time))
  const facts=[['收货编号',lot.receipt],['收货日期',fmt(lot.receivedAt)],['收货类型',lot.type],['客户',lot.client],['订字',lot.mark],['业务员',lot.sales],['收货员 / 班组',lot.receiver+' / '+lot.team],['驾驶员 / 车牌',[lot.driver,lot.plate].filter(Boolean).join(' / ')],
    ['品名',lot.fabric],['克重',lot.weight&&lot.weight+' '+(lot.weightUnit||'g/m²')],['门幅',lot.width&&lot.width+' '+(lot.widthUnit||'cm')],['规格',lot.spec],
    ['浆料',lot.sizing],['丙纶边',lot.edge],['总比例',lot.blend],['经向成分',lot.warpComposition],['纬向成分',lot.weftComposition],
    ['成分构成',lot.composition],['经纱 / 纬纱支数',[lot.warp,lot.weft].filter(Boolean).join(' / ')],
    ['库位',lot.location],['包装方式',lot.packaging],['单件长度',lot.length&&lot.length+' '+lot.lengthUnit],['估算匹数/件',lot.rollsPerPack],['估算米数/匹',lot.metersPerRoll],['备注',lot.note],
    ['实收数量',quantity(lot,lot.quantity)],...(lot.storedAt?[['在库数量',quantity(lot,stock.stock)],['已锁定',quantity(lot,stock.locked)],['可用数量',quantity(lot,stock.available)],['已出库',quantity(lot,stock.issued)],['已退仓',quantity(lot,stock.returned)]]:[])]
  return <Drawer title={'批次详情 · '+lot.id} open onClose={onClose} width={620}><Descriptions bordered size="small" column={2} items={facts.map(([label,value])=>({key:label,label,children:value||'—'}))}/>
    <h3 className="wh-subtitle">批次记录</h3><Timeline items={events.map(e=>({children:<><strong>{e.text}</strong><div className="muted">{fmt(e.time)}</div></>}))}/></Drawer>
}

function EditDialog({dialog,customers,fabrics,busy,onCancel,onSave}) {
  const [form]=Form.useForm()
  const [error,setError]=useState('')
  const {kind,lot}=dialog
  const inbound=kind==='edit'||kind==='fabric'
  const titles={edit:'补充入库信息',fabric:'白坯信息',return:'白坯退仓'}
  const initial=inbound?{widthUnit:'cm',weightUnit:'g/m²',...lot}:{}
  if (inbound) initial.weight=wholeFabricWeight(lot.weight)
  if (kind==='fabric') {
    if (initial.sizing==='未上浆') initial.sizing='无浆'
    if (initial.edge==='有') initial.edge='是'
    if (initial.edge==='无') initial.edge='否'
  }
  if (kind==='edit' && !isCustomerLeftMark(initial.client)) initial.client=undefined
  async function submit(values) {
    setError('')
    try { await onSave(values) } catch(err){setError(err.message)}
  }
  function syncBlend(changed,values) {
    if (!values.blend || !('warpComposition' in changed || 'weftComposition' in changed)) return
    const blend=selectedBlend(values)
    if (blend!==values.blend) form.setFieldValue('blend',blend)
  }
  return <Modal open centered={inbound} width={kind==='edit'?1040:kind==='fabric'?980:640} className={inbound?'fabric-supplement-dialog':undefined} title={titles[kind]} okText={inbound?'保存资料':titles[kind]} cancelText="取消"
    onCancel={onCancel} confirmLoading={busy} onOk={()=>form.submit()} maskClosable={!busy}>
    {error&&<Alert type="error" showIcon message={error}/>}
    {inbound&&<div className="wh-facts"><span>坯布批次 <b>{lot.id}</b></span><span>实收 <b>{quantity(lot,lot.quantity)}</b></span></div>}
    <Form className="wh-form" layout="vertical" form={form} initialValues={initial} onFinish={submit}
      onValuesChange={kind==='fabric'?syncBlend:undefined}>
      {kind==='fabric'&&<InboundFabricFields fabrics={fabrics}/>}
      {kind==='edit'&&<SupplementFields customers={customers} fabrics={fabrics}/>}
      {kind==='return'&&<ReturnFields lot={lot} available={dialog.available}/>}
    </Form>
  </Modal>
}

function DemoWarehouse(props) {
  const openDemo=props.page==='stock'?openStockDemo:openWriteoffDemo
  const [demo,setDemo]=useState(()=>openDemo())
  useEffect(()=>{
    const sync=event=>{if(event.key===demoWriteoffKey || event.key===null) setDemo(openDemo())}
    window.addEventListener('storage',sync)
    return ()=>window.removeEventListener('storage',sync)
  },[openDemo])
  return <WarehousePage {...props} lots={demo.lots} orders={demo.orders} demoStorage={demo.storage}
    onLots={lots=>setDemo(current=>({...current,lots}))}
    onOrders={orders=>setDemo(current=>({...current,orders}))}/>
}

export default function Warehouse(props) {
  if(props.page==='stock' && !props.lots.some(lot=>lot.storedAt && lot.receiptStatus!=='pending')) return <DemoWarehouse {...props}/>
  if(props.page==='writeoff') {
    const storedIds=new Set(props.lots.filter(lot=>lot.storedAt && lot.receiptStatus!=='pending').map(lot=>lot.id))
    const hasRecords=props.orders.some(order=>order.allocations?.some(line=>storedIds.has(line.lotId)))
    if(!hasRecords) return <DemoWarehouse {...props}/>
  }
  return <WarehousePage {...props}/>
}

function WarehousePage({page,go,lots:allLots,orders,onLots,onOrders,customers,actor,api,onReport,demoStorage}) {
  const [term,setTerm]=useState(''),[filter,setFilter]=useState(),[client,setClient]=useState(),[range,setRange]=useState(null)
  const [dialog,setDialog]=useState(null),[detail,setDetail]=useState(null),[history,setHistory]=useState(false)
  const [busy,setBusy]=useState(false),submitting=useRef(false)
  const lots=allLots.filter(l=>l.receiptStatus!=='pending')
  const leftMarks=customerLeftMarks(customers)
  const fabrics=inboundFabricNames(allLots,orders)
  const inbound=page==='inbound',home=page==='warehouse-home',ledger=page==='writeoff'
  const stored=lots.filter(l=>l.storedAt)
  const byId=new Map(lots.map(l=>[l.id,l]))
  const receiptSales=()=>orders.flatMap(order=>orderSearchInfo(order,byId).sales)
  const balances=new Map(lots.map(l=>[l.id,balance(l,orders)]))
  const pendingAllocations=orders.reduce((count,order)=>count+(order.allocations || []).filter(line=>!line.settledAt && byId.has(line.lotId)).length,0)
  const counts=[new Set(allLots.map(l=>l.receipt)).size,lots.length-stored.length,stored.length,pendingAllocations]
  const captions=['收货单','待入库批次','入库批次','待销明细']
  const opts=['小于75天','75–85天','大于85天']
  function matches(lot,stamp) {
    const search=term.trim().toLowerCase()
    return (!client||lot.client===client)&&(!range||(dayjs(stamp).valueOf()>=range[0].startOf('day').valueOf()&&dayjs(stamp).valueOf()<=range[1].endOf('day').valueOf()))&&
      [lot.receipt,lot.id,lot.mark,lot.fabric,lot.client,lot.sales].some(v=>String(v||'').toLowerCase().includes(search))
  }
  const rows=stored.filter(l=>matches(l,l.storedAt)&&(!filter||ageGroup(l)===filter))
  function reset(){setTerm('');setFilter(undefined);setClient(undefined);setRange(null)}
  function refreshStock() {
    try {
      const liveLots=readLots(demoStorage),liveOrders=readOrders(demoStorage)
      onLots(liveLots);onOrders(liveOrders)
    } catch(error) {api.error(error.message)}
  }
  async function perform(fn) {
    if(submitting.current)return
    submitting.current=true
    setBusy(true)
    try {return await fn()}finally{submitting.current=false;setBusy(false)}
  }
  async function changeLot(expected,change) {
    const updated=await persistLots((live,liveOrders)=>{
      const current=live.find(l=>l.id===expected.id)
      if(!current||JSON.stringify(current)!==JSON.stringify(expected)) throw new Error('批次已更新，请关闭并按最新资料重新办理')
      return live.map(l=>l===current?change(l,liveOrders):l)
    },demoStorage)
    onLots(updated)
  }
  function storeLot(lot) {
    perform(async()=>{await changeLot(lot,putAway);api.success('批次 '+lot.id+' 已入库')}).catch(err=>api.error(err.message))
  }
  async function receive(header,lines,status) {
    await perform(async()=>{
      onLots(await persistLots(live=>saveReceipt(live,null,header,lines,status)))
      setDialog(null)
      api.success('已确认收货，批次可办理入库')
    })
  }
  async function saveInline(lot,fields) {
    try {
      return await perform(async()=>{
        await changeLot(lot,current=>supplement(current,fields))
        api.success('入库资料已保存')
        return true
      })
    } catch(error) {api.error(error.message);return false}
  }
  async function save(values) {
    await perform(async()=>{
      const returning=dialog.kind==='return'
      await changeLot(dialog.lot,(lot,live)=>returning?returnStock(lot,{...values,by:actor},live):supplement(lot,values))
      api.success(returning?'退仓已登记':'入库资料已保存')
      setDialog(null)
    })
  }
  async function writeOff(expected,number,lines) {
    await perform(async()=>{
      try {
        const result=await persistOrder(expected,(current,live)=>saveSettlement(current,number,lines,readLots(demoStorage),live,actor),demoStorage)
        onOrders(result.records)
        api.success('已销账 '+lines.length+' 个批次')
      } catch(error) {
        if(error.name==='OrderConflict') onOrders(readOrders(demoStorage))
        throw error
      }
    })
  }
  const batchCol={title:'坯布批次',width:145,render:(_,l)=><button className="order-code" onClick={()=>setDetail(l.id)}>{l.id}</button>}
  const clientCol={title:'客户 / 订字',width:130,render:(_,l)=><div className="cell-stack"><span>{l.client||'待确认'}</span><small>{l.mark||'—'}</small></div>}
  const receivedCol={title:'实收数量',width:90,render:(_,l)=>quantity(l,l.quantity)}
  const fabricCol={title:'品名',width:115,render:(_,l)=>l.fabric||'待确认'}
  const dateCol=(title,key)=>({title,width:145,render:(_,l)=>fmt(l[key])})
  const stockCol=(title,key)=>({title,width:95,render:(_,l)=>quantity(l,balances.get(l.id)[key])})
  const stockCols=[batchCol,clientCol,fabricCol,receivedCol,stockCol('库存数量','stock'),stockCol('锁定数量','locked'),stockCol('可用数量','available'),field('库位','location',85),{title:'在库天数',width:80,render:(_,l)=>age(l)+' 天'},dateCol('入库时间','storedAt'),{title:'操作',width:125,render:(_,l)=><Space>
    <Button type="link" size="small" disabled={balances.get(l.id).available<=0} onClick={()=>onReport(l)}>报单</Button><Button type="link" size="small" disabled={balances.get(l.id).available<=0} onClick={()=>setDialog({kind:'return',lot:l,available:balances.get(l.id).available})}>退仓</Button></Space>}]
  const returns=stored.flatMap(l=>(l.returns||[]).map((r,i)=>({...r,id:l.id+'/'+i,batch:l.id,unit:l.unit}))).sort((a,b)=>b.at.localeCompare(a.at))
  const filtered=term||filter||range||client
  return <>
    {home && <nav className="wh-nav" aria-label="白坯仓库页面">{Object.entries(warehouseModules).map(([key,title],i)=>{
      const Icon=icons[i]
      return <button key={key} className={key===page?'current':''} aria-current={key===page?'page':undefined} onClick={()=>go(key)}><Icon/><span><strong>{title}</strong><small>{counts[i]} {captions[i]}</small></span></button>
    })}</nav>}
    {page==='stock'?<StockBoard lots={stored} balances={balances} demo={Boolean(demoStorage)} busy={busy} onDetail={setDetail} onRefresh={refreshStock} onInbound={()=>go('inbound')}
      onReturn={lot=>setDialog({kind:'return',lot,available:balances.get(lot.id).available})}/>:ledger?<WriteoffBoard orders={orders} lots={lots} demo={Boolean(demoStorage)} busy={busy} onSave={writeOff} onBatch={setDetail} onStock={()=>go('stock')}/>:page==='receiving'?<ReceiptBoard lots={allLots} onLots={onLots} onBatch={setDetail} customers={leftMarks}
      salesNames={receiptSales()} actor={actor} api={api}/>:inbound?<InboundBoard lots={lots} customers={leftMarks} fabrics={fabrics} busy={busy} onEdit={saveInline} onStore={storeLot} onNewReceipt={()=>setDialog({kind:'receipt'})}
      onFabric={lot=>setDialog({kind:'fabric',lot})} onSupplement={lot=>setDialog({kind:'edit',lot})} onDetail={setDetail} onReceive={()=>go('receiving')}/>:<section className="list-card wh-list"><header className="panel-head"><div className="section-label"><span className="section-line"/><h2>库存概览</h2></div>
      <Button icon={<HistoryOutlined/>} onClick={()=>setHistory(true)}>退仓历史</Button></header>
      <div className="filter-row"><Input allowClear className="search-box" prefix={<SearchOutlined/>} aria-label="搜索仓库记录" value={term} onChange={e=>setTerm(e.target.value)} placeholder="搜索收货编号、批次、订字或品名"/>
        <Select aria-label="筛选客户" className="client-select" allowClear showSearch placeholder="全部客户" options={options(customers)} value={client} onChange={setClient}/>
        <Select aria-label="仓库筛选条件" className="client-select" allowClear placeholder="在库天数" options={options(opts)} value={filter} onChange={setFilter}/>
        <DatePicker.RangePicker aria-label="查询日期" value={range} onChange={setRange}/>{filtered&&<Button type="link" onClick={reset}>重置</Button>}
      </div>
      <div className="table-wrap"><Table rowKey="id" columns={stockCols} size="middle" dataSource={rows} scroll={{x:stockCols.reduce((total,c)=>total+c.width,0)}} pagination={{pageSize:10,showSizeChanger:false,hideOnSinglePage:true}}
        locale={{emptyText:<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={filtered?'没有符合条件的记录':'暂无已入库的白坯'}>
          {filtered?<Button onClick={reset}>清除筛选</Button>:<Button onClick={()=>go('inbound')}>前往白坯入库</Button>}
        </Empty>}}/></div>
      <footer className="list-footer"><span>共 <b>{rows.length}</b> 条明细</span></footer>
    </section>}
    {dialog?.kind==='receipt'?<ReceiptEditor rows={null} lots={allLots} customers={leftMarks} salesNames={receiptSales()} actor={actor}
      busy={busy} onClose={()=>setDialog(null)} onSave={receive}/>:dialog&&<EditDialog dialog={dialog} customers={leftMarks} fabrics={fabrics} busy={busy} onSave={save} onCancel={()=>!busy&&setDialog(null)}/>}
    {detail&&byId.has(detail)&&(page==='stock'
      ? <StockDetail lot={byId.get(detail)} orders={orders} onClose={()=>setDetail(null)}/>
      : <Detail lot={byId.get(detail)} orders={orders} onClose={()=>setDetail(null)}/>)}
    <Drawer title="退仓历史" width={680} open={history} onClose={()=>setHistory(false)}><Table size="small" rowKey="id" dataSource={returns} scroll={{x:610}} columns={[field('坯布批次','batch',145),{title:'退仓数量',render:(_,r)=>r.quantity+' '+r.unit},field('原因','reason'),field('经办人','by',80),dateCol('退仓时间','at')]} locale={{emptyText:'暂无退仓记录'}}/></Drawer>
  </>
}
