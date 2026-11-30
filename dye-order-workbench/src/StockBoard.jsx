import React,{useState} from 'react'
import {Button,Checkbox,DatePicker,Dropdown,Empty,Input,Popover,Select,Space,Table,Tag} from 'antd'
import {AppstoreOutlined,ColumnHeightOutlined,FullscreenExitOutlined,FullscreenOutlined,ReloadOutlined,SettingOutlined,UnorderedListOutlined} from '@ant-design/icons'
import dayjs from 'dayjs'
import {receiptQuantity} from './receipts'
import {receiptTypes} from './warehouse'
import {options} from './WarehouseForms'
import {queryStock,stockAgeGroups} from './stock-query'

const blankQuery = {term:'',range:null,sales:undefined,client:undefined,type:undefined}
function stockQuantity(lot,amount) {
  return amount===lot.quantity ? receiptQuantity(lot) : amount+' '+lot.unit
}
const textColumn=(title,key,width)=>({title,dataIndex:['lot',key],width,render:value=>value || '—'})

export default function StockBoard({lots,balances,demo,busy,onDetail,onReturn,onInbound,onRefresh}) {
  const [inputs,setInputs]=useState(()=>{
    const now=dayjs()
    return {...blankQuery,range:[now.subtract(3,'month').startOf('day'),now.endOf('day')]}
  })
  const [query,setQuery]=useState(inputs)
  const [group,setGroup]=useState(stockAgeGroups[0])
  const [page,setPage]=useState(1),[size,setSize]=useState(20)
  const [cards,setCards]=useState(false),[expanded,setExpanded]=useState(false)
  const [density,setDensity]=useState('middle'),[hidden,setHidden]=useState([])
  const matched=queryStock(lots,query)
  const rows=group===stockAgeGroups[0]?matched:matched.filter(row=>row.group===group)
  const current=Math.min(page,Math.max(1,Math.ceil(rows.length/size)))
  function apply(next) { setInputs(next);setQuery(next);setPage(1) }
  function reset() { apply(blankQuery);setGroup(stockAgeGroups[0]) }
  function choices(label,key,values) {
    return <label className="query-field"><span>{label}</span><Select aria-label={label} placeholder="全部" allowClear showSearch
      value={inputs[key]} options={options(values)} onChange={value=>setInputs({...inputs,[key]:value})}/></label>
  }
  const columns=[
    {title:'序号',width:58,render:(_,row,index)=>(current-1)*size+index+1},
    {...textColumn('订字','mark',115),sorter:(a,b)=>(a.lot.mark||'').localeCompare(b.lot.mark||'','zh-CN')},
    textColumn('品名','fabric',130),textColumn('业务员','sales',85),
    {...textColumn('客户','client',85),sorter:(a,b)=>(a.lot.client||'').localeCompare(b.lot.client||'','zh-CN')},
    {title:'收货数量',width:125,render:(_,{lot})=>receiptQuantity(lot)},
    {title:'库存数量',width:125,render:(_,{lot})=>stockQuantity(lot,balances.get(lot.id).stock)},
    {title:'可用数量',width:125,render:(_,{lot})=>{
      const {available}=balances.get(lot.id)
      return available===0?'无可用数量':stockQuantity(lot,available)
    }},
    textColumn('收货类型','type',104),textColumn('规格','spec',100),
    {title:'在库天数',dataIndex:'days',width:82,sorter:(a,b)=>a.days-b.days},
    {title:'进仓日期',width:162,sorter:(a,b)=>a.arrived.valueOf()-b.arrived.valueOf(),render:(_,row)=>row.arrived.format('YYYY-MM-DD HH:mm:ss')},
    textColumn('坯布批次','id',135),
    {title:'操作',width:104,fixed:'right',render:(_,{lot})=><Space size={4}>
      <Button type="link" size="small" onClick={()=>onDetail(lot.id)}>详情</Button>
      <Button type="link" size="small" disabled={busy || balances.get(lot.id).available<=0} onClick={()=>onReturn(lot)}>退仓</Button>
    </Space>}
  ]
  const visibleColumns=columns.filter(c=>!hidden.includes(c.title)).map(c=>({...c,key:c.title,onCell:()=>({'data-stock-label':c.title})}))
  const optionalColumns=columns.map(c=>c.title).filter(title=>!['坯布批次','操作'].includes(title))
  return <>
    <form className="order-search stock-search" role="search" aria-label="库存查询" onSubmit={event=>{event.preventDefault();apply(inputs)}}>
      <Input aria-label="订字、品名或批次" placeholder="订字、品名或批次" allowClear value={inputs.term} onChange={event=>setInputs({...inputs,term:event.target.value})}/>
      <div className="query-field query-dates"><span>进仓日期</span><DatePicker.RangePicker aria-label="进仓日期" value={inputs.range}
        onChange={range=>setInputs({...inputs,range})}/></div>
      {choices('业务员','sales',[...new Set(lots.map(lot=>lot.sales).filter(Boolean))])}
      {choices('客户','client',[...new Set(lots.map(lot=>lot.client).filter(Boolean))])}
      {choices('收货类型','type',receiptTypes)}
      <div className="query-actions"><Button type="primary" htmlType="submit">查询</Button><Button onClick={reset}>重置</Button></div>
    </form>
    <section className={'list-card wh-list stock-list'+(cards?' stock-cards':'')+(expanded?' stock-expanded':'')} aria-label="库存管理"
      onKeyDown={event=>{if(expanded && event.key==='Escape')setExpanded(false)}}>
      <header className="stock-toolbar">
      <nav className="order-tabs" aria-label="按在库天数筛选">{stockAgeGroups.map((label,index)=>
        <button key={label} className={group===label?'chosen':''} aria-pressed={group===label} onClick={()=>{setGroup(label);setPage(1)}}>
          {label}<em>{index===0?matched.length:matched.filter(row=>row.group===label).length}</em>
        </button>)}</nav>
      <div className="stock-tools">
        {demo && <Tag color="blue" bordered={false}>模拟数据</Tag>}
        <Space.Compact>
          <Button aria-label="列表视图" title="列表视图" aria-pressed={!cards} type={!cards?'primary':'default'} icon={<UnorderedListOutlined/>} onClick={()=>setCards(false)}/>
          <Button aria-label="卡片视图" title="卡片视图" aria-pressed={cards} type={cards?'primary':'default'} icon={<AppstoreOutlined/>} onClick={()=>setCards(true)}/>
        </Space.Compact>
        <Button type="text" aria-label={expanded?'退出全屏':'全屏'} title={expanded?'退出全屏':'全屏'} icon={expanded?<FullscreenExitOutlined/>:<FullscreenOutlined/>} onClick={()=>setExpanded(!expanded)}/>
        <Button type="text" aria-label="刷新库存" title="刷新库存" icon={<ReloadOutlined/>} onClick={onRefresh}/>
        <Dropdown trigger={['click']} menu={{selectable:true,selectedKeys:[density],onClick:({key})=>setDensity(key),
          items:[{key:'small',label:'紧凑'},{key:'middle',label:'标准'},{key:'large',label:'宽松'}]}}>
          <Button type="text" aria-label="行高" title="行高" icon={<ColumnHeightOutlined/>}/>
        </Dropdown>
        <Popover trigger="click" placement="bottomRight" title="显示列" content={<Checkbox.Group className="stock-column-options"
          options={optionalColumns} value={optionalColumns.filter(title=>!hidden.includes(title))}
          onChange={checked=>setHidden(optionalColumns.filter(title=>!checked.includes(title)))}/>}>
          <Button type="text" aria-label="列设置" title="列设置" icon={<SettingOutlined/>}/>
        </Popover>
      </div></header>
      <div className="table-wrap"><Table rowKey={row=>row.lot.id} columns={visibleColumns} dataSource={rows} size={density}
        scroll={cards?undefined:{x:visibleColumns.reduce((sum,c)=>sum+c.width,0)}}
        pagination={{current,pageSize:size,total:rows.length,showSizeChanger:true,pageSizeOptions:[10,20,50,100],showTotal:n=>'共 '+n+' 个批次',
          onChange:(p,s)=>{setPage(s===size?p:1);setSize(s)}}}
        locale={{emptyText:<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={lots.length?'没有符合条件的库存批次':'暂无已入库的白坯'}>
          {lots.length?<Button onClick={reset}>清除筛选</Button>:<Button onClick={onInbound}>前往白坯入库</Button>}
        </Empty>}}/></div>
    </section>
  </>
}
