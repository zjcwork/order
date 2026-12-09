import React,{useMemo,useState} from 'react'
import {Button,Table,Tabs,Tag,Tooltip} from 'antd'
import dayjs from 'dayjs'
import {orderProcessHistory} from './order-process-history'
import {ProcessDetailTable} from './TrialProcessDetails'

const stamp=value=>value && dayjs(value).isValid() ? dayjs(value).format('YYYY-MM-DD HH:mm') : '—'
const display=value=>value || '—'
const rate=value=>Number.isFinite(value) ? value.toLocaleString('zh-CN',{maximumFractionDigits:1})+'%' : '—'
const comparison=value=>value ? <Tag color={value==='正常'?'green':'volcano'}>{value}</Tag> : '—'

const useColumns=[
  {title:'流程卡号',dataIndex:'cardId',width:120,render:display},
  {title:'使用时间',dataIndex:'time',width:142,render:stamp},
  {title:'加料次数',dataIndex:'additionCount',width:80,render:value=>Number.isInteger(value)?value+' 次':'—'},
  {title:'不良',dataIndex:'defect',width:104,render:display},
  {title:'染色对样',dataIndex:'dyeCheck',width:86,render:comparison},
  {title:'半检对样',dataIndex:'semiCheck',width:86,render:comparison},
  {title:'成品对样',dataIndex:'finishedCheck',width:86,render:comparison},
].map(column=>({...column,align:'center'}))
const changeColumns=[
  {title:'记录时间',dataIndex:'time',width:165,render:stamp},
  {title:'记录人',dataIndex:'by',width:100,render:display},
  {title:'变更事项',dataIndex:'action',width:180,render:display},
  {title:'变更内容 / 原因',dataIndex:'note',render:display},
]

export default function OrderProcessHistory({row,rows}) {
  const versions=useMemo(()=>orderProcessHistory(row,rows),[row,rows])
  const [versionKey,setVersionKey]=useState(null)
  const selected=versions.find(version=>version.key===versionKey) || versions[0]
  const versionColumns=[
    {title:'工艺版本',width:'30%',render:(_,version)=><div className="managed-version-name">
      <Button type="link" size="small" className="managed-order-link" aria-pressed={version.key===selected?.key}
        onClick={event=>{event.stopPropagation();setVersionKey(version.key)}}>{version.processVersion}</Button>
      {version.standard && <Tag color="blue">标准</Tag>}
    </div>},
    {title:'确认人',width:'15%',render:(_,version)=>version.confirmation?.by || (version.confirmation?.time?'—':'待确认')},
    {title:'确认时间',width:'25%',render:(_,version)=>stamp(version.confirmation?.time)},
    {title:'回修率',dataIndex:'reworkRate',width:'15%',align:'right',render:rate},
    {title:'加料率',dataIndex:'additionRate',width:'15%',align:'right',render:value=>value==null
      ? <Tooltip title="暂无加料统计记录"><span>—</span></Tooltip> : rate(value)},
  ]
  return <section className="managed-process-history" aria-label="工艺履历">
    <Table className="managed-version-list" aria-label="工艺版本" size="small" bordered tableLayout="fixed"
      rowKey="key" dataSource={versions} columns={versionColumns}
      pagination={versions.length>8?{pageSize:8,showSizeChanger:false}:false}
      locale={{emptyText:'暂无工艺版本'}}
      onRow={version=>({onClick:()=>setVersionKey(version.key)})}
      rowClassName={version=>version.key===selected?.key?'managed-version-selected':''}/>
    {selected && <section className="managed-version-detail" aria-label={selected.processVersion}>
      <Tabs size="small" defaultActiveKey="details" tabBarExtraContent={selected.demo?<Tag>演示数据</Tag>:null} items={[
        {key:'details',label:'工艺详情',children:<ProcessDetailTable recipe={selected.recipe} settingsOnly/>},
        {key:'uses',label:'使用记录',children:<Table className="managed-version-uses" size="small" bordered rowKey="key" pagination={false}
          columns={useColumns} dataSource={selected.uses} scroll={{x:704}} locale={{emptyText:'暂无使用记录'}}/>},
        {key:'changes',label:'变更记录',children:<Table size="small" bordered rowKey="key" pagination={false}
          columns={changeColumns} dataSource={selected.changes} scroll={{x:620}} locale={{emptyText:'暂无变更记录'}}/>},
      ]}/>
    </section>}
  </section>
}
