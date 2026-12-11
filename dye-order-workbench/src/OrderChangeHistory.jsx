import React from 'react'
import {Table} from 'antd'
import dayjs from 'dayjs'

export default function OrderChangeHistory({history=[]}) {
  const records=history.filter(entry=>entry.changes?.length || entry.action==='修改已确认订单')
    .map((entry,index)=>({...entry,key:index})).reverse()
  const columns=[
    {title:'变更时间',dataIndex:'time',width:165,render:value=>value?dayjs(value).format('YYYY-MM-DD HH:mm:ss'):'—'},
    {title:'变更人',dataIndex:'by',width:90},
    {title:'变更原因',dataIndex:'note',width:200},
    {title:'变更内容',render:(_,entry)=>entry.changes?.length
      ? <ul className="order-change-details">{entry.changes.map((change,i)=><li key={i}>
          <strong>{change.label}</strong> {change.before || '未填写'} → {change.after || '未填写'}
        </li>)}</ul> : entry.operation || '未记录'},
  ]
  return <Table bordered size="small" columns={columns} dataSource={records} pagination={false} scroll={{x:720}}
    locale={{emptyText:'暂无变更记录'}}/>
}
