import React,{useState} from 'react'
import {Button,DatePicker,Form,Input,Modal,Select,Table,Tooltip} from 'antd'
import {ArrowLeftOutlined} from '@ant-design/icons'
import dayjs from 'dayjs'
import {filterProcessCards,filterProcessLibrary} from './process-library'

const joined=values=>values?.join(' / ') || '—'
const rate=value=>value==null?'—':Number(value.toFixed(1))+'%'
const emptyFilters={dates:null,mark:'',colorCode:'',fabric:undefined,color:undefined,cardType:undefined,cardId:'',processNo:''}

function ProcessLibraryQuery({groups,filters,fabric,onSearch,onCancel}) {
  const [form]=Form.useForm()
  const cards=groups.flatMap(group=>group.cards)
  const options=values=>[...new Set(values.filter(Boolean))].map(value=>({value,label:value}))
  const today=dayjs().startOf('day')
  const initialValues=filters ? {...filters,dates:filters.dates?.map(date=>dayjs(date))}
    : {dates:[today.subtract(2,'year'),today],fabric:fabric || undefined}

  return <Modal open centered title="查询" width={440} className="trial-library-query" onCancel={onCancel} footer={[
    <Button key="clear" onClick={()=>form.setFieldsValue(emptyFilters)}>清空</Button>,
    <Button key="search" type="primary" onClick={()=>form.submit()}>查询</Button>,
  ]}>
    <Form name="process-library-query" form={form} labelCol={{flex:'94px'}} wrapperCol={{flex:1}}
      initialValues={initialValues} onFinish={({dates,...fields})=>onSearch({
        ...fields,dates:dates?.map(date=>date.format('YYYY-MM-DD')),
      })}>
      <Form.Item label="创建时间" name="dates">
        <DatePicker.RangePicker placeholder={['开始日期','结束日期']}/>
      </Form.Item>
      <Form.Item label="订字" name="mark"><Input allowClear placeholder="请输入订字"/></Form.Item>
      <Form.Item label="色号" name="colorCode"><Input allowClear placeholder="请输入色号"/></Form.Item>
      <Form.Item label="品名" name="fabric">
        <Select allowClear showSearch placeholder="请选择品名" options={options(cards.map(card=>card.fabric))}/>
      </Form.Item>
      <Form.Item label="颜色" name="color">
        <Select allowClear showSearch placeholder="请选择颜色" options={options(cards.flatMap(card=>card.colorLines.map(line=>line.color)))}/>
      </Form.Item>
      <Form.Item label="工卡类型" name="cardType">
        <Select allowClear placeholder="请选择工卡类型" options={options(cards.map(card=>card.cardType))}/>
      </Form.Item>
      <Form.Item label="流程卡号" name="cardId"><Input allowClear placeholder="请输入流程卡号"/></Form.Item>
      <Form.Item label="工艺号" name="processNo"><Input allowClear placeholder="请输入工艺号"/></Form.Item>
    </Form>
  </Modal>
}

export default function TrialProcessLibrary({groups,marks,fabric,busy,cardColumns,onSelect,queryOpen,onQueryClose}) {
  const [selectedKey,setSelectedKey]=useState(null)
  const [cardQuery,setCardQuery]=useState('')
  const [filters,setFilters]=useState()
  const [page,setPage]=useState(1)
  const selected=groups.find(group=>group.key===selectedKey)
  const term=cardQuery.trim().toLowerCase()
  const matches=values=>values.some(value=>String(value || '').toLowerCase().includes(term))
  const rows=selected ? filterProcessCards(selected.cards,filters)
    .filter(row=>matches([row.cardId,row.mark,row.fabric,row.colorCode,row.orderId]))
    : filterProcessLibrary(groups,{scope:filters?'all':'marks',marks,filters})
  function selectGroup(key) {setSelectedKey(key);setPage(1)}
  const columns=[
    {title:'工艺号',key:'processNo',width:120,align:'center',render:(_,group)=><Button type="link" size="small" disabled={busy}
      aria-label={[group.processNo,group.version,group.standard && '标准'].filter(Boolean).join(' ')}
      className="trial-library-link trial-library-code" onClick={()=>selectGroup(group.key)}>
      <span>{group.processNo}</span><span className="trial-library-version">{group.version}
        {group.standard && <sup className="trial-library-standard">标准</sup>}</span>
    </Button>},
    {title:'订字',key:'marks',width:150,render:(_,group)=>joined(group.marks)},
    {title:'品名',key:'fabrics',width:135,render:(_,group)=>joined(group.fabrics)},
    {title:'色号',key:'colorCodes',width:105,render:(_,group)=>joined(group.colorCodes)},
    {title:'回修率',key:'reworkRate',width:80,render:(_,group)=><Tooltip
      title={'已登记回修 '+group.reworkCount+' 张 / 使用该工艺 '+group.cards.length+' 张流程卡'}>
      <span>{rate(group.reworkRate)}</span></Tooltip>},
    {title:'加料率',key:'additionRate',width:80,render:(_,group)=>group.additionRate==null
      ? <Tooltip title="当前尚无加料统计记录"><span className="trial-library-unavailable">—</span></Tooltip>
      : rate(group.additionRate)},
  ]
  return <section className="trial-process-library" aria-label={selected?'工艺使用流程卡':'工艺库列表'}>
    {selected && <header className="trial-library-navigation">
      <Button size="small" type="text" icon={<ArrowLeftOutlined/>} onClick={()=>selectGroup(null)}>返回工艺库</Button>
      <span>{selected.processNo} {selected.version} · 使用流程卡 <strong>{selected.cards.length}</strong> 张</span>
    </header>}
    {selected && <div className="trial-process-search"><Input aria-label="查询关联流程卡" allowClear value={cardQuery}
      onChange={event=>{setCardQuery(event.target.value);setPage(1)}} placeholder="搜索流程卡号、订字、品名或色号"/></div>}
    <Table aria-label={selected?'使用该工艺的流程卡':'工艺库'} bordered size="small" rowKey="key"
      columns={selected?cardColumns:columns} dataSource={rows}
      onRow={row=>({onClick:()=>{if(!busy){if(selected)onSelect(row);else selectGroup(row.key)}}})}
      scroll={{x:selected?985:670,y:410}} pagination={{current:page,pageSize:10,onChange:setPage,showSizeChanger:false,hideOnSinglePage:true}}
      locale={{emptyText:selected?'暂无符合条件的流程卡':filters?'暂无符合条件的工艺':'暂无同订字的工艺'}}/>
    {queryOpen && <ProcessLibraryQuery groups={groups} fabric={fabric} filters={filters}
      onCancel={onQueryClose} onSearch={values=>{
        setFilters(values)
        selectGroup(null)
        onSelect(null)
        onQueryClose()
      }}/>}
  </section>
}
