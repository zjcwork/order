import React,{useMemo,useState} from 'react'
import {Button,Input,Modal,Select,Table,Tag} from 'antd'
import {copySampleCodes} from './workflow'
import {reportedFabricSpecs,reportTime} from './confirmation'
import {orderSearchInfo} from './order-query'

const emptyQuery={mark:'',colorCode:undefined,fabric:undefined}
const noLots=[]
const display=value=>value==null || value===''?'—':value
const measure=(value,unit)=>value>0 ? value+' '+unit : '—'
const rowKey=(orderId,colorCode,mark)=>JSON.stringify([orderId,colorCode || '',mark || ''])

export default function ReferenceOrderPicker({orderId,orders=[],lots=noLots,selectedOrderId,selectedColorCode,selectedMark,requireMark=false,disabled,onChoose,onClose}) {
  const [inputs,setInputs]=useState(emptyQuery)
  const [query,setQuery]=useState(emptyQuery)
  const [current,setCurrent]=useState(1)
  const [pageSize,setPageSize]=useState(10)
  const [selected,setSelected]=useState(rowKey(selectedOrderId,selectedColorCode,selectedMark))
  const rows=useMemo(()=>{
    const lotsById=new Map(lots.map(lot=>[lot.id,lot]))
    const candidates=orders.filter(source=>source.id!==orderId).flatMap(source=>{
      const specs=reportedFabricSpecs(source)
      const marks=orderSearchInfo(source,lotsById).marks
      const codes=copySampleCodes(source)
      const selectableMarks=requireMark?marks:[marks.join(' / ')]
      const selectableCodes=requireMark && !codes.length?['']:codes
      return selectableMarks.flatMap(mark=>selectableCodes.map(colorCode=>({
        key:rowKey(source.id,colorCode,requireMark?mark:''),order:source,mark,fabric:specs.fabric,colorCode,
        weight:measure(specs.weight,specs.weightUnit),width:measure(specs.width,specs.widthUnit),
        finishedWeight:source.finishedWeight || source.original?.finishedWeight,
        finishedWidth:source.finishedWidth || source.original?.finishedWidth,
        reportedAt:reportTime(source) || reportTime(source.original || {}),
      })))
    })
    return requireMark?candidates.sort((a,b)=>b.reportedAt.localeCompare(a.reportedAt)):candidates
  },[orders,orderId,lots,requireMark])
  const filtered=rows.filter(row=>row.mark.toLowerCase().includes(query.mark.trim().toLowerCase())
    && (!query.colorCode || row.colorCode===query.colorCode)
    && (!query.fabric || row.fabric===query.fabric))
  const options=key=>[...new Set(rows.map(row=>row[key]).filter(Boolean))].map(value=>({value,label:value}))
  function search(next) {
    setQuery(next)
    setCurrent(1)
  }
  const columns=[
    {title:'序号',key:'sequence',width:46,render:(_,row,index)=>(current-1)*pageSize+index+1},
    {title:'订字',dataIndex:'mark',width:130,render:display},
    {title:'订单类型',key:'type',width:100,render:(_,row)=><Tag color="blue">{row.order.orderType || row.order.original?.orderType || '—'}</Tag>},
    ...(requireMark?[{title:'订单状态',key:'status',width:100,render:(_,row)=><Tag>{display(row.order.status)}</Tag>}]:[]),
    {title:'品名',dataIndex:'fabric',width:140,render:display},
    {title:'色号',dataIndex:'colorCode',width:100,render:display},
    {title:'白坯克重',dataIndex:'weight',width:94},
    {title:'白坯门幅',dataIndex:'width',width:94},
    {title:'成品克重',dataIndex:'finishedWeight',width:106,render:display},
    {title:'成品门幅',dataIndex:'finishedWidth',width:106,render:display},
    {title:'报单时间',dataIndex:'reportedAt',width:150,render:display},
    {title:'操作',key:'action',width:130,fixed:'right',render:(_,row)=>
      <Button type="link" size="small" disabled={disabled} onClick={event=>{
        event.stopPropagation()
        onChoose(row)
      }}>{row.colorCode?'关联订字色号':'关联订字'}</Button>},
  ]
  return <Modal open centered title="参考订单" width="min(1650px, calc(100vw - 32px))" footer={null}
    className="copy-sample-picker" onCancel={onClose} closable={!disabled} maskClosable={!disabled} keyboard={!disabled}>
    <div className="copy-sample-search" role="search" aria-label="参考订单查询">
      <label><span>订字</span><Input aria-label="参考订字" placeholder="请输入" value={inputs.mark} disabled={disabled}
        onChange={event=>setInputs({...inputs,mark:event.target.value})} onPressEnter={()=>search(inputs)}/></label>
      <label><span>色号</span><Select aria-label="参考色号" showSearch allowClear placeholder="请选择" disabled={disabled}
        value={inputs.colorCode} options={options('colorCode')} onChange={colorCode=>setInputs({...inputs,colorCode})}/></label>
      <label><span>品名</span><Select aria-label="参考品名" showSearch allowClear placeholder="请选择" disabled={disabled}
        value={inputs.fabric} options={options('fabric')} onChange={fabric=>setInputs({...inputs,fabric})}/></label>
      <div className="copy-sample-search-actions">
        <Button type="primary" disabled={disabled} onClick={()=>search(inputs)}>查询</Button>
        <Button disabled={disabled} onClick={()=>{setInputs(emptyQuery);search(emptyQuery)}}>重置</Button>
      </div>
    </div>
    <Table bordered size="small" tableLayout="fixed" rowKey="key" columns={columns} dataSource={filtered}
      rowClassName={row=>row.key===selected?'copy-sample-selected':''} onRow={row=>({onClick:()=>setSelected(row.key)})}
      scroll={{x:columns.reduce((sum,column)=>sum+column.width,0),y:440}}
      pagination={{current,pageSize,showSizeChanger:true,pageSizeOptions:[10,20,50],showQuickJumper:true,
        showTotal:total=>'共 '+total+' 条',onChange:(page,size)=>{setCurrent(page);setPageSize(size)}}}
      locale={{emptyText:'没有符合条件的参考订单'}}/>
  </Modal>
}
