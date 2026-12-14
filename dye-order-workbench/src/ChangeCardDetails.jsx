import {ReviewSummary} from './ProductionReview'
import React from 'react'
import {Modal,Table,Tabs,Tag} from 'antd'
import FlowCardSummary from './FlowCardSummary'
import {planningTime} from './production-planning-demo'
import {demoFabricRequirements} from './trial-card-demo'
import {processRows} from './production-process.js'
import './change-card-details.css'

const show=value=>value || '—'
const column=(title,dataIndex,width,group=false)=>({title,dataIndex,key:dataIndex,width,align:'center',render:show,
  onCell:group?record=>({rowSpan:record.span}):undefined})
const valueColumn=(title,key,width,field)=>({
  ...column(title,key,width),
  render:(value,item)=>!item[field]?null:key==='change' && item.focus
    ? <strong className="change-value">{show(value)}</strong>:show(value),
})
const columns=[
  {...column('序号','index',44,true),className:'change-index'},
  column('工序','name',84,true),
  {...column('工艺 / 完成品','label',206),render:value=>value},
  valueColumn('设定','setting',108,'label'),
  valueColumn('变更','change',108,'label'),
  valueColumn('确认值','confirmed',94,'label'),
  valueColumn('实际','actual',94,'label'),
  column('来料/完成品','material',105,true),
  column('车号','machine',78,true),
  column('班组/操作工','operator',104,true),
  column('开始时间/结束时间','time',144,true),
  {...column('备注','remark',130,true),render:value=>value},
]
const tableWidth=columns.reduce((sum,col)=>sum+col.width,0)

export default function ChangeCardDetails({row,onClose}){
  if(row.review) return <Modal open title={'流程卡详情 · '+row.number+' · '+row.state}
    width="calc(100vw - 48px)" footer={null} onCancel={onClose}>
    <ReviewSummary card={row.review}/>
    <p>{row.type} · {row.reason}</p>
    <Table size="small" rowKey="id" pagination={false} bordered dataSource={row.items}
      columns={[['工序','step'],['工艺 / 完成品','parameter'],['变更前','before'],['变更后','after'],['确认值','confirmed']]
        .map(([title,dataIndex])=>({title,dataIndex,render:value=>dataIndex==='after'?<strong style={{color:'#bf281e'}}>{value || '—'}</strong>:value || '—'}))}/>
  </Modal>
  const {batch}=row
  const spec=demoFabricRequirements(batch.fabric)
  const card={
    number:row.number,mark:row.mark,colorType:batch.colorType,color:batch.colorName,colorCode:row.color,
    quantity:'预配 '+Math.round(batch.kg*100000/spec.width/spec.weight)+' 米 · 实配 —',
  }
  return <Modal open className="change-card-details" width="calc(100vw - 48px)" style={{top:24}} footer={null}
    title={<>流程卡详情 · {row.number}　<span className="change-order">{batch.orderNumber}</span>　<Tag color="blue">{row.state}</Tag><Tag>模拟数据</Tag></>}
    onCancel={onClose} styles={{body:{maxHeight:'calc(100vh - 140px)',overflow:'auto'}}}>
    <FlowCardSummary card={card} values={spec}/>
    <Tabs size="small" tabBarExtraContent={<span className="change-due">计划进仓时间 {planningTime(batch.internalDue).format('MM-DD HH:mm')}　等待时长 {row.wait}</span>}
      items={[
        {key:'details',label:'工艺详情',children:<Table size="small" bordered pagination={false} rowKey="id"
          className="change-process" columns={columns} dataSource={processRows(row,spec)}
          scroll={{x:tableWidth,y:'max(260px, calc(100vh - 380px))'}}/>},
        {key:'history',label:'工艺记录',children:<Table size="small" bordered pagination={false} rowKey="parameter" dataSource={row.items.map(item=>({...row,...item}))}
          columns={[{...column('申请时间','requestedAt',145),render:value=>value.format('MM-DD HH:mm')},
            column('申请人','applicant',100),column('工序','step',90),column('工艺','parameter',90),
            column('变更前','before',95),column('变更后','after',95),column('确认工艺','confirmed',100),column('变更原因','reason',130),
            column('带布进度','trial',115),column('状态','state',85),column('确认人','confirmedBy',80)]} scroll={{x:1125}}/>},
      ]}/>
  </Modal>
}
