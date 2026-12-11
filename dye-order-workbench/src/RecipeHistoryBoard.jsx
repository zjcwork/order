import React,{useMemo,useState} from 'react'
import {Button,DatePicker,Drawer,Empty,Input,Select,Table} from 'antd'
import {SearchOutlined} from '@ant-design/icons'
import {buildOrderTracking} from './order-management'
import {buildRecipeRegister,matchesRecipe,unique} from './recipe-register'
import RecipeVersionDetail,{joined,shown,stamp} from './RecipeVersionDetail'
import './recipe-history.css'

const blankQuery={term:'',type:undefined,dates:null}

export function RecipeRegister({rows,embedded=false}) {
  const groups=useMemo(()=>buildRecipeRegister(rows),[rows])
  const [inputs,setInputs]=useState(blankQuery)
  const [query,setQuery]=useState(blankQuery)
  const [selectedKey,setSelectedKey]=useState(null)
  const [page,setPage]=useState(1)
  const [pageSize,setPageSize]=useState(10)
  const selected=groups.find(group=>group.key===selectedKey)
  const filtered=groups.filter(group=>matchesRecipe(group,query))
  const types=unique(groups.flatMap(group=>group.versions.map(v=>v.recipeType)))
  function apply(values) {
    setQuery({...values,dates:values.dates?.map(date=>date.format('YYYY-MM-DD'))})
    setPage(1)
  }
  const columns=[
    {title:'配方号',dataIndex:'number',width:168,render:(number,group)=><button type="button" className="order-code recipe-number"
      onClick={()=>setSelectedKey(group.key)}>{number}</button>},
    {title:'最新版本',width:100,render:(_,group)=><div className="cell-stack"><strong>{group.versions[0].label}</strong>
      {group.versions.length>1 && <small>共 {group.versions.length} 个版本</small>}</div>},
    {title:'订字',dataIndex:'marks',width:150,render:joined},
    {title:'色号',dataIndex:'colors',width:122,render:joined},
    {title:'品名',dataIndex:'fabrics',width:128,render:joined},
    {title:'浴比',width:76,render:(_,group)=>joined(group.versions[0].bathRatios)},
    {title:'配方类型',width:92,render:(_,group)=>shown(group.versions[0].recipeType)},
    {title:'最近记录',dataIndex:'recordedAt',width:155,render:stamp},
    {title:'操作',width:92,render:(_,group)=><Button type="link" size="small" onClick={()=>setSelectedKey(group.key)}>查看履历</Button>},
  ]
  return <div className={'recipe-register'+(embedded?' embedded':'')}>
    {!embedded && <form className="order-search recipe-query" role="search" aria-label="配方履历查询" onSubmit={event=>{event.preventDefault();apply(inputs)}}>
      <label className="query-field recipe-keyword"><span>查询内容</span><Input aria-label="查询内容" allowClear prefix={<SearchOutlined/>}
        placeholder="订字、色号、品名、配方号、流程卡号或 DM 编号" value={inputs.term} onChange={event=>setInputs({...inputs,term:event.target.value})}/></label>
      <label className="query-field"><span>配方类型</span><Select aria-label="配方类型" allowClear placeholder="全部"
        value={inputs.type} onChange={type=>setInputs({...inputs,type})} options={types.map(value=>({value,label:value}))}/></label>
      <div className="query-field"><span>创建日期</span><DatePicker.RangePicker value={inputs.dates} onChange={dates=>setInputs({...inputs,dates})}
        placeholder={['开始日期','结束日期']}/></div>
      <div className="query-actions"><Button type="primary" htmlType="submit">查询</Button>
        <Button onClick={()=>{setInputs(blankQuery);apply(blankQuery)}}>重置</Button></div>
    </form>}
    <section className="list-card recipe-register-list" aria-label="配方履历列表">
      <header className="panel-head"><div className="section-label"><span className="section-line"/><h2>配方履历</h2></div>
        <span className="recipe-list-count">共 {filtered.length} 个配方号</span></header>
      <Table bordered size="middle" rowKey="key" columns={columns} dataSource={filtered} scroll={{x:1083}}
        onRow={group=>({onClick:()=>setSelectedKey(group.key)})}
        pagination={{current:Math.min(page,Math.max(1,Math.ceil(filtered.length/pageSize))),pageSize,showSizeChanger:true,
          pageSizeOptions:[10,20,50],hideOnSinglePage:true,onChange:(next,size)=>{setPage(size===pageSize?next:1);setPageSize(size)}}}
        locale={{emptyText:<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={groups.length?'没有匹配的配方':'暂无配方履历'}/>}}/>
    </section>
    <Drawer rootClassName="recipe-history-drawer" title={<span>配方履历 <b className="recipe-drawer-code">{selected?.number}</b></span>}
      width="min(1350px, 98vw)" open={Boolean(selected)} onClose={()=>setSelectedKey(null)}>
      {selected && <RecipeVersionDetail key={selected.key} group={selected}/>}
    </Drawer>
  </div>
}

export default function RecipeHistoryBoard({orders,searchInfo}) {
  const rows=useMemo(()=>buildOrderTracking(orders,searchInfo),[orders,searchInfo])
  return <RecipeRegister rows={rows}/>
}
