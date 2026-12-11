import React from 'react'
import {Button,Table} from 'antd'
import {DeleteOutlined} from '@ant-design/icons'
import {orderColors} from './confirmation'

const show=value=>value==null || value===''?'—':value
const measure=(value,unit)=>value==null?'—':value+' '+(unit||'')
const column=(title,dataIndex,width)=>({title,dataIndex,width,render:show})

export function ReportLotTable({rows,onRemove,emptyText}) {
  const columns=[
    column('订字','mark',110),column('品名','fabric',140),
    {title:'指定数量',key:'assigned',width:94,render:(_,lot)=><b>{measure(lot.quantity,lot.unit)}</b>},
    column('每件匹数','rollsPerPack',80),column('每匹米数','metersPerRoll',80),
    {title:'坯布克重',key:'weight',width:90,render:(_,lot)=>measure(lot.weight,lot.weightUnit||'g/m²')},
    {title:'坯布门幅',key:'width',width:86,render:(_,lot)=>measure(lot.width,lot.widthUnit||'cm')},
    column('收货类型','type',88),column('坯布批次','id',128),column('规格','spec',100),
  ]
  if(onRemove) columns.push({title:'操作',key:'action',width:65,render:(_,lot)=>
    <Button type="text" size="small" danger aria-label={'移除批次 '+lot.id} icon={<DeleteOutlined/>} onClick={()=>onRemove(lot.id)}/>})
  return <Table bordered aria-label="指定坯布库存" rowKey="id" size="small" columns={columns} dataSource={rows} pagination={false}
    scroll={{x:columns.reduce((total,col)=>total+col.width,0)}} locale={{emptyText:emptyText||'未指定坯布'}}/>
}

function SummaryFields({entries}) {
  return <dl className="report-summary-fields">{entries.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{show(value)}</dd></div>)}</dl>
}

export default function ReportSummary({report}) {
  const colors=orderColors(report).map((line,index)=>({...line,index}))
  const columns=[column('色号','colorCode',110),column('颜色','color',125),
    {title:'全流程',dataIndex:'fullProcess',width:74,render:value=>value?'是':'否'},
    column('总缸数','colorVats',70),column('匹数','reportedRolls',70),column('米数','reportedMeters',86),
    column('打样情况','sampleType',90),column('建议染料类型','requestedDye',118),column('备注','colorNote',150)]
  return <div className="report-summary">
    <section><h3>报色信息</h3><SummaryFields entries={[['订单类型',report.orderType],['业务员',report.sales],['客户',report.client],['报单数量',measure(report.qty,report.qtyUnit)],['报单时间',report.reportedAt]]}/></section>
    <section><h3>坯布信息</h3><ReportLotTable rows={report.reportLots||[]}/></section>
    <section><h3>交付要求</h3><SummaryFields entries={[['成品门幅',report.finishedWidth],['成品克重',report.finishedWeight],['期望交期',report.clientDue],['缩率（%）',report.shrinkage],['文字缩率',report.shrinkageText],['尺码（cm）',report.finishedSize]]}/></section>
    <section><h3>颜色信息</h3><Table bordered size="small" rowKey="index" dataSource={colors} columns={columns} pagination={false} scroll={{x:900}}/></section>
    {!!report.requirements?.length && <section><h3>加工要求</h3><Table bordered size="small" pagination={false} rowKey="index"
      dataSource={report.requirements.map((item,index)=>({...item,index}))} columns={[column('类别','category',120),column('要求指标','indicator',160),column('要求内容','content')]}/></section>}
  </div>
}
