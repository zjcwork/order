import React,{useEffect,useMemo,useState} from 'react'
import {App,Button,Card,DatePicker,Descriptions,Form,Input,Modal,Pagination,Select,Table,Tag,Timeline} from 'antd'
import {PlusOutlined} from '@ant-design/icons'
import dayjs from 'dayjs'
import OrderStatusFilter from './OrderStatusFilter'
import ProductionTableTools from './ProductionTableTools'
import {WorkCardModal} from './WorkCardDetails'
import {workCards} from './work-cards.js'
import {readChanges} from './production-changes.js'
import {workbenchActor} from './staff.js'
import {createRepair,defaultRepairQuery,filterRepairs,processRepair,readRepairs,repairActions,repairStates,repairStorageKey} from './production-repairs.js'
import './production-repairs.css'

const fields=[
  ['流程卡号','number',108],['订字','mark',84],['品名','fabric',76],['色号','colorCode',68],
  ['不良','defect',75],['申请时间','createdAt',106],['发起人','initiator',58],['提交人','submitter',82],['处理进度','progress',79],
]
const colors={'处理中':'blue','已回修':'green','无需回修':'default'}
const formatTime=date=>dayjs(date).format('YY-MM-DD HH:mm')
const cardLabel=card=>[card.number,card.mark,card.fabric,card.colorCode].join(' · ')
const required=[{required:true,whitespace:true,message:'请填写此项'}]

function ApplyRepair({cards,onClose,onSave}){
  const [form]=Form.useForm()
  const selected=Form.useWatch('number',form)
  const card=cards.find(item=>item.number===selected)
  return <Modal title="申请回修" width={530} open onCancel={onClose} onOk={()=>form.submit()} okText="提交申请">
    <Form layout="vertical" form={form} initialValues={{initiator:workbenchActor.name}} onFinish={values=>onSave(card,values)}>
      <Form.Item name="number" label="流程卡号" rules={[{required:true,message:'请选择流程卡'}]}>
        <Select showSearch allowClear optionFilterProp="label" placeholder="按流程卡号、订字或色号搜索"
          options={cards.map(item=>({value:item.number,label:cardLabel(item)}))}/>
      </Form.Item>
      {card && <p className="repair-card-info">{card.mark}　{card.fabric}　{card.colorCode}　{card.current}</p>}
      <Form.Item name="initiator" label="发起人" rules={required}><Input maxLength={32}/></Form.Item>
      <Form.Item name="defect" label="不良" rules={required}>
        <Input.TextArea rows={3} maxLength={200} showCount placeholder="请填写不良情况"/>
      </Form.Item>
      <span className="repair-hint">提交人 {workbenchActor.name}　申请仅保存在当前浏览器的模拟数据中。</span>
    </Form>
  </Modal>
}

function RepairDialog({action,records,onSave,onClose}){
  const [form]=Form.useForm()
  const [kind,setKind]=useState(null)
  const [row]=records
  if(action==='去处理' && !kind) return <Modal open width={600} footer={null} onCancel={onClose}
    title={<span className="repair-kind-title">请选择换卡类型</span>}>
    <p>您正在处理流程卡 <strong>{row.card.number}</strong>，请选择下方的换卡类型以继续。</p>
    <p>点击右上角的关闭按钮，可退出本次操作。</p>
    <div className="repair-kind-options">
      {['回修','改染','拆卡','结案'].map(value=>
        <Button key={value} onClick={()=>setKind(value)}>{value}</Button>)}
    </div>
  </Modal>
  const multiple=records.length>1
  const view=action==='查看详情'
  const steps=[...new Set(row.card.steps.map(item=>item.name))]
  const title=multiple?('批量'+action+'（'+records.length+' 条）'):(kind || action)+' · '+row.card.number
  const description={复样:'确认后将记录复样任务，处理进度更新为「复样中」。',带布:'确认后将记录带布任务，处理进度更新为「带布中」。',
    结案:'确认结束本次回修申请？结案后可在「已回修」中查看。',
    无需回修:'确认将所选申请标为「无需回修」？',完成回修:'确认已完成回修？'}
  return <Modal open title={title} width={545} onCancel={onClose}
    footer={view?<Button onClick={onClose}>关闭</Button>:undefined}
    okText={action==='去处理'?'提交处理':'确认'+action} onOk={()=>form.submit()}>
    {multiple?<ul className="repair-batch">{records.map(item=><li key={item.id}>{item.card.number} · {item.card.mark} · {item.defect}</li>)}</ul>:
      <Descriptions size="small" bordered column={2} className="repair-info" items={[
        {key:'card',label:'订字 / 品名 / 色号',children:[row.card.mark,row.card.fabric,row.card.colorCode].join(' · '),span:2},
        {key:'defect',label:'不良',children:row.defect,span:2},
        {key:'initiator',label:'发起人',children:row.initiator},
        {key:'submitter',label:'提交人',children:row.submitter},
      ]}/>}
    {!multiple && <Timeline className="repair-history" items={[
      {children:formatTime(row.createdAt)+'　'+row.initiator+'　申请回修'},
      ...row.history.map(entry=>({children:<>{formatTime(entry.time)}　{entry.actor}　{entry.progress}
        {entry.note && <div className="repair-hint">{entry.note}</div>}</>})),
    ]}/>}
    {!view && <Form form={form} layout="vertical" onFinish={values=>onSave({...values,kind})}>
      {kind==='改染'?<Form.Item label="目标色号" name="target" rules={[{required:true,whitespace:true,message:'请填写目标色号'}]}>
        <Input maxLength={40}/></Form.Item>:
      kind==='拆卡'?<Form.Item label="拆卡要求" name="target" rules={[{required:true,whitespace:true,message:'请填写拆卡要求'}]}>
        <Input maxLength={100} placeholder="请填写拆分匹数或米数"/></Form.Item>:
      kind==='回修'?<Form.Item label="回修工序" name="step" rules={[{required:true,message:'请选择回修工序'}]}>
        <Select placeholder="选择工序" options={steps.map(value=>({value,label:value}))}/>
      </Form.Item>:<p>{description[kind || action]}</p>}
      <Form.Item label="处理说明" name="note"><Input.TextArea rows={2} placeholder="可填写处理要求或原因" maxLength={200}/></Form.Item>
    </Form>}
  </Modal>
}

export default function ProductionRepairs({plan,edits}){
  const {message}=App.useApp()
  const [rows,setRows]=useState(()=>{try{return readRepairs()}catch{return null}})
  const [input,setInput]=useState(defaultRepairQuery)
  const [query,setQuery]=useState(input)
  const [state,setState]=useState(repairStates[0])
  const [page,setPage]=useState(1)
  const [size,setSize]=useState(20)
  const [checked,setChecked]=useState([])
  const [dialog,setDialog]=useState(null)
  const [hidden,setHidden]=useState([])
  const [expanded,setExpanded]=useState(false)
  const [roomy,setRoomy]=useState(false)
  const matches=useMemo(()=>filterRepairs(rows ?? [],query),[rows,query])
  const filtered=matches.filter(row=>row.state===state)
  const selected=filtered.filter(row=>checked.includes(row.id))
  const start=(page-1)*size
  useEffect(()=>{
    if(!expanded || dialog) return
    const close=event=>{if(event.key==='Escape')setExpanded(false)}
    window.addEventListener('keydown',close)
    return ()=>window.removeEventListener('keydown',close)
  },[expanded,dialog])
  const close=()=>setDialog(null)
  function show(status,filters=query){
    setPage(1)
    setChecked([])
    setState(status)
    setQuery(filters)
  }
  function refresh(){
    try{
      setRows(readRepairs())
      show(state)
      message.success('已刷新回修记录')
    }catch{message.error('无法读取回修记录，请检查浏览器存储')}
  }
  function openApplication(){
    try{
      setDialog({action:'申请回修',cards:workCards(plan,readChanges(),edits)})
    }catch{message.error('读取工卡失败，请检查浏览器存储')}
  }
  function save(card,values){
    try{
      const latest=readRepairs()
      let next,target
      if(card){
        const created=createRepair(card,values)
        next=[created,...latest]
        target=created.state
      }else{
        const {records,action}=dialog
        const updates=new Map(records.map(row=>{
          const current=latest.find(item=>item.id===row.id)
          if(!current || current.history.length!==row.history.length) throw new Error('回修记录已更新，请刷新后重试')
          return [row.id,processRepair(current,action,values)]
        }))
        next=latest.map(row=>updates.get(row.id) ?? row)
        target=updates.get(records[0].id).state
      }
      localStorage.setItem(repairStorageKey,JSON.stringify(next))
      setRows(next)
      const filters=card?defaultRepairQuery():query
      if(card)setInput(filters)
      show(target,filters)
      close()
      message.success(card?'已提交回修申请':'已更新处理进度')
    }catch(error){message.error(error.message.startsWith('回修记录')?error.message:'保存失败，请检查浏览器存储后重试')}
  }
  const columns=[
    {title:'序号',key:'index',width:42,align:'center',render:(_,row,index)=>start+index+1},
    ...fields.filter(([,key])=>!hidden.includes(key)).map(([title,key,width])=>({
      key,title,width,ellipsis:key!=='progress',
      render:(_,row)=>{
        if(key==='number') return <Button type="link" size="small" onClick={()=>setDialog({action:'工卡详情',card:row.card})}>{row.card.number}</Button>
        if(key==='progress') return row.history.length?<Tag color={colors[state]}>{row.history.at(-1).progress}</Tag>:<span className="repair-hint">—</span>
        if(key==='createdAt') return formatTime(row.createdAt)
        return row[key] ?? row.card[key]
      },
    })),
    {title:'操作',key:'actions',align:'center',fixed:'right',width:state==='未开始'?185:state==='处理中'?208:88,
      render:(_,row)=><div className="repair-actions">
        {[...repairActions[state],...(state==='未开始'?[]:['查看详情'])].map(action=>
          <Button type="link" size="small" key={action} onClick={()=>setDialog({action,records:[row]})}>{action}</Button>)}
      </div>},
  ]
  return <>
    <form className="order-search order-filter-bar repair-search" role="search" aria-label="回修管理筛选"
      onSubmit={event=>{event.preventDefault();show(state,input)}}>
      {[['订字/色号','keyword'],['流程卡号','number']].map(([label,key])=>
        <label className="query-field" key={key}><span>{label}</span>
          <Input allowClear placeholder={'请输入'+label} value={input[key]} onChange={event=>setInput({...input,[key]:event.target.value})}/>
        </label>)}
      <div className="query-field query-dates"><span>创建日期</span>
        <DatePicker.RangePicker value={input.dates} onChange={dates=>setInput({...input,dates})}/>
      </div>
      <div className="query-actions"><Button htmlType="submit" type="primary">查询</Button>
        <Button onClick={()=>{const next=defaultRepairQuery();setInput(next);show(state,next)}}>重置</Button>
      </div>
    </form>
    <Card className={'list-card repair-board'+(expanded?' repair-expanded':'')+(roomy?' repair-roomy':'')}
      aria-label="回修管理" styles={{body:{padding:0}}}>
      <header className="panel-head order-list-header">
        <div className="section-label"><span className="section-line"/><h2>回修管理</h2><Tag>模拟数据</Tag></div>
        <OrderStatusFilter compact label="按回修状态筛选" value={state} onChange={status=>show(status)}
          items={repairStates.map(key=>({key,name:key,count:matches.filter(item=>item.state===key).length}))}/>
        <div className="head-buttons">
          {!!selected.length && <span className="repair-hint">已选 {selected.length} 条</span>}
          {!!selected.length && state==='未开始' && <Button onClick={()=>setDialog({action:'无需回修',records:selected})}>批量无需回修</Button>}
          <Button type="primary" icon={<PlusOutlined/>} onClick={openApplication} disabled={!rows}>申请回修</Button>
          <ProductionTableTools fields={fields} expanded={expanded} onExpand={()=>setExpanded(!expanded)} onRefresh={refresh}
            roomy={roomy} onDensity={()=>setRoomy(!roomy)} hidden={hidden} onColumns={setHidden}/>
        </div>
      </header>
      <div className="table-wrap order-list-table">
        <Table size="small" bordered pagination={false} columns={columns} rowKey="id" dataSource={filtered.slice(start,start+size)}
          rowSelection={{selectedRowKeys:checked,onChange:setChecked,columnWidth:34,preserveSelectedRowKeys:true}}
          scroll={{x:columns.reduce((sum,col)=>sum+col.width,34)}}
          locale={{emptyText:rows?'暂无匹配的回修记录':'回修记录读取失败，请检查浏览器存储后刷新'}}/>
      </div>
      <footer className="list-footer">
        <span>当前 {state}　共 <b>{filtered.length}</b> 条回修记录</span>
        <div className="pager">
          <Pagination size="small" current={page} pageSize={size} total={filtered.length} showSizeChanger={false}
            showLessItems showQuickJumper onChange={setPage}/>
          <Select size="small" aria-label="每页回修记录数" value={size} options={[10,20,50].map(value=>({value,label:value+' 条/页'}))}
            onChange={value=>{setSize(value);setPage(1)}}/>
        </div>
      </footer>
    </Card>
    {dialog && (dialog.action==='工卡详情'?<WorkCardModal card={dialog.card} onClose={close}/>:
      dialog.action==='申请回修'?<ApplyRepair cards={dialog.cards} onSave={save} onClose={close}/>:
      <RepairDialog {...dialog} onSave={values=>save(null,values)} onClose={close}/>)}
  </>
}
