import React,{useEffect,useState} from 'react'
import {Button,Form,InputNumber,Popconfirm,Table,Tooltip} from 'antd'
import {DeleteOutlined,PlusOutlined} from '@ant-design/icons'
import {colorFields,colorIssues,colorQuantityText,displayPlanBath,orderColors,plannedOrderColors} from './confirmation'
import {dependentVatFields} from './vat-planning'
import {Fields,fieldControl} from './ConfirmationFields'
import {samples} from './data'
import {balance} from './warehouse'
import './color-details.css'

const fields=Object.fromEntries(colorFields.map(field=>[field.key,field]))
const detailKeys=['colorCode','color','depth','colorNote','sampleType','colorVats','colorRolls','colorQtyUnit','vatWeight','bathRaw','bathResult','matchRef']
const stockMeasures=[['stockPacks','件'],['stockRolls','匹'],['stockMeters','米']]
const display=value=>value==null || value===''?'—':value
const prefixFor=index=>index===0?[]:['otherColors',index-1]

function RemainingStock({values,lots,orders}) {
  let quantities=stockMeasures.map(([key,unit])=>[unit,values[key]])
  let source='报单中登记的剩余库存'
  if(quantities.every(([,amount])=>amount==null) && values.allocations?.length) {
    const ids=new Set(values.allocations.map(line=>line?.lotId))
    const selected=lots.filter(lot=>ids.has(lot.id) && lot.storedAt)
    if(selected.length===ids.size) {
      const totals=new Map(stockMeasures.map(([,unit])=>[unit,0]))
      for(const lot of selected) totals.set(lot.unit,(totals.get(lot.unit)||0)+balance(lot,orders).available)
      quantities=[...totals]
      source='所选白坯批次的当前可用库存'
    }
  }
  return <Tooltip title={source}><span className="color-stock">剩余库存 <strong>{quantities.map(([unit,amount])=>
    (amount==null?'—':Number(amount).toLocaleString('zh-CN',{maximumFractionDigits:4}))+' '+unit).join(' / ')}</strong></span></Tooltip>
}

export default function ColorDetailsTable({values,context,onChange,lots=[],orders=[],validationAttempt=0,originalReport=false}) {
  const lines=originalReport ? orderColors(values) : plannedOrderColors(values)
  const rows=lines.map((line,index)=>({...line,index}))
  const {form,disabled,attempted}=context
  const [expanded,setExpanded]=useState([])
  useEffect(()=>{
    if(!validationAttempt) return
    const first=plannedOrderColors(form.getFieldsValue(true)).findIndex(line=>colorIssues(line).length)
    if(first>=0) setExpanded(current=>current.includes(first)?current:[...current,first])
  },[validationAttempt,form])

  function addAt(index) {
    const next=orderColors(form.getFieldsValue(true))
    const anchor=next[Math.max(0,index-1)]
    const unit=anchor.colorQtyUnit==='米'?'米':'匹'
    next.splice(index,0,{colorQtyUnit:unit,planQtyUnit:unit})
    onChange(next)
    setExpanded([index])
  }
  function removeAt(index) {
    const next=orderColors(form.getFieldsValue(true))
    if(next.length===1) return
    next.splice(index,1)
    onChange(next)
    setExpanded(current=>current.filter(i=>i!==index).map(i=>i>index?i-1:i))
  }
  function control(row,key,element) {
    const input=element || fieldControl(fields[key],{...context,line:row},prefixFor(row.index))
    const prefix=prefixFor(row.index)
    return <Form.Item noStyle name={[...prefix,key]} getValueProps={value=>({value:value ?? row[key]})}>
      {React.cloneElement(input,{status:attempted && colorIssues(row).includes(key)?'error':undefined,
        onChange:value=>{
          input.props.onChange?.(value)
          for(const dependent of dependentVatFields(key)) form.setFieldValue([...prefix,dependent],null)
        }})}
    </Form.Item>
  }
  function expandedRow(row) {
    if(disabled) return <dl className="color-readonly-detail">{['matchRef','bathResult'].map(key=><div key={key}>
      <dt>{fields[key].label}</dt><dd>{display(row[key])}</dd></div>)}</dl>
    return <div className="color-line-detail">
      <h5>{row.colorCode || '色号明细'}</h5>
      <Fields fields={detailKeys.map(key=>fields[key])} missing={colorIssues(row)} context={{...context,line:row}} prefix={prefixFor(row.index)}/>
    </div>
  }
  function toggleRow(index) {
    setExpanded(current=>current.includes(index)?current.filter(i=>i!==index):[...current,index])
  }
  const reportedColumns=[
    {title:'色号',dataIndex:'colorCode',width:112,fixed:'left',render:value=><b className="color-line-code">{display(value)}</b>},
    {title:'颜色',dataIndex:'color',width:100,render:(value,row)=>{
      const sample=samples.find(item=>item.name===value)
      return <span className="color-line-name">{(sample || row.shade) && value && <i style={{background:sample?.hex||row.shade}}/>}{display(value)}</span>
    }},
    {title:'深浅',dataIndex:'depth',width:65,render:display},
    {title:'备注',dataIndex:'colorNote',width:96,render:display},
    {title:'打样类型',dataIndex:'sampleType',width:80,render:display},
    {title:'颜色数量',key:'quantity',width:134,render:(_,row)=>colorQuantityText(row)},
  ]
  const columns=originalReport ? reportedColumns : [
    ...reportedColumns,
    {title:'预排数量',key:'plan',width:175,render:(_,row)=>disabled?colorQuantityText(row,true):<div className="color-plan-inputs" role="group" aria-label={(row.colorCode||'本色号')+'预排数量'}>
      {control(row,'vats',<InputNumber size="small" min={1} precision={0} controls={false} aria-label="预排缸数" placeholder="缸数"/>)}<span>缸</span>
      <span>共</span>{control(row,'rolls',<InputNumber size="small" min={0.01} controls={false} aria-label="预排总量" placeholder="总量"/>)}
      <span aria-label="预排数量单位">{row.planQtyUnit}</span>
    </div>},
    {title:'排缸类型',key:'vatType',width:104,render:(_,row)=>disabled?display(row.vatType):control(row,'vatType')},
    {title:'预估缸重',dataIndex:'vatWeight',width:85,render:value=>value==null?'—':value+' kg'},
    {title:'浴比',key:'bathRatio',width:84,render:(_,row)=>display(displayPlanBath(row))},
    {title:'操作',key:'actions',width:disabled?65:112,fixed:'right',render:(_,row)=><div className="color-row-actions">
      <Button type="link" size="small" disabled={false} onClick={()=>toggleRow(row.index)} aria-expanded={expanded.includes(row.index)}>
        {expanded.includes(row.index)?'收起':disabled?'查看':'编辑'}</Button>
      {!disabled && <><Tooltip title="在下方增加色号"><Button size="small" type="text" icon={<PlusOutlined/>} aria-label="在下方增加色号" onClick={()=>addAt(row.index+1)}/></Tooltip>
        <Popconfirm title={'删除'+(row.colorCode||'此色号')+'的明细？'} okText="删除" cancelText="取消" onConfirm={()=>removeAt(row.index)}>
          <Button size="small" type="text" danger disabled={lines.length===1} aria-label="删除此色号" icon={<DeleteOutlined/>}/>
        </Popconfirm></>}
    </div>},
  ]
  return <div className="color-details">
    <div className="color-table-toolbar"><span>色号明细 <b>{lines.length}</b></span>
      <RemainingStock values={values} lots={lots} orders={orders}/>
    </div>
    <Table size="small" bordered pagination={false} rowKey="index" dataSource={rows} columns={columns}
      scroll={{x:columns.reduce((width,column)=>width+column.width,0)}}
      expandable={originalReport ? undefined : {showExpandColumn:false,expandedRowKeys:expanded,expandedRowRender:expandedRow}}/>
  </div>
}
