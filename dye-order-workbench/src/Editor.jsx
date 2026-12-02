import React,{useMemo,useRef,useState} from 'react'
import {Drawer,Form,Input,InputNumber,Select,Button,Tabs,Table,Alert,AutoComplete,Modal} from 'antd'
import {CheckOutlined,SaveOutlined,ClockCircleOutlined,EyeOutlined} from '@ant-design/icons'
import dayjs from 'dayjs'
import OrderFlow from './OrderFlow'
import StockAllocation from './StockAllocation'
import ReportSummary from './ReportSummary'
import ConfirmationChecklist from './ConfirmationChecklist'
import {checks,colorOrderFields,issuesFor,orderColors,reportColorKeys,reportedFabricSpecs,reportTime,referenceMarkField} from './confirmation'
import {clients,fieldRules,intakeColors,getFields} from './data'
import {orderSearchInfo,referenceMarksFor} from './order-query'

const opt = list => list.map(value=>({value,label:value}))
const [quantityRule]=fieldRules('qty','订单数量')
const validQuantity=value=>Number.isFinite(value) && value>=quantityRule.min && value<=quantityRule.max
const amendmentKeys=[...checks.flatMap(group=>group.fields.map(field=>field.key)),...reportColorKeys,referenceMarkField.key,'shade']
const cleanField=value=>typeof value==='string' ? value.trim() || null : value ?? null

function amendmentFields(initial, current) {
  const [oldFirst,...oldOthers]=orderColors(initial)
  const [newFirst,...newOthers]=orderColors(current)
  const before={...initial,...oldFirst},after={...current,...newFirst}
  const changes={}
  if(JSON.stringify(current.requirements || [])!==JSON.stringify(initial.requirements || [])) {
    changes.requirements=current.requirements || []
  }
  for(const key of amendmentKeys) {
    const value=cleanField(after[key])
    if(value!==cleanField(before[key])) changes[key]=value
  }
  // The color table supplies display units to old rows, even after an add followed by a delete.
  const sameOthers=oldOthers.length===newOthers.length && oldOthers.every((line,i)=>{
    const other=newOthers[i]
    return [...new Set([...Object.keys(line),...Object.keys(other)])].every(key=>cleanField(line[key])===cleanField(other[key]))
  })
  if(!sameOthers) changes.otherColors=(current.otherColors||[]).map(line=>
    Object.fromEntries(Object.entries(line).map(([key,value])=>[key,cleanField(value)])))
  return changes
}

function Original({order,orders,lots}){
  const original=order.original||order
  const [form]=Form.useForm()
  const values={...original,...reportedFabricSpecs(original)}
  return <Form name="original-report" className="order-form" layout="vertical" form={form} initialValues={values} disabled>
    <ConfirmationChecklist form={form} values={values} referenceMarks={referenceMarksFor({...original,id:order.id},orders,lots)} originalReport disabled/>
  </Form>
}

function ChangeHistory({history=[]}) {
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
  return <Table size="small" columns={columns} dataSource={records} pagination={false} scroll={{x:720}}
    locale={{emptyText:'暂无变更记录'}}/>
}

function MissingOrderInfo({initial,values,onApply,onClose}) {
  const [form]=Form.useForm()
  return <Modal open title="补齐订单资料" onCancel={onClose} onOk={()=>form.submit()} okText="确定" cancelText="取消">
    <Form form={form} layout="vertical" initialValues={{client:values.client,qty:values.qty,qtyUnit:values.qtyUnit}} onFinish={onApply}>
      {!initial.client?.trim() && <Form.Item name="client" label="客户名称" rules={fieldRules('client','客户名称')}>
        <AutoComplete options={opt(clients)} placeholder="选择或输入客户" filterOption={(v,o)=>o.value.includes(v)}/>
      </Form.Item>}
      {!validQuantity(initial.qty) && <>
        <Form.Item name="qty" label="订单数量" rules={[quantityRule]}><InputNumber min={quantityRule.min} max={quantityRule.max} precision={2}/></Form.Item>
        <Form.Item name="qtyUnit" label="订单数量单位"><Select options={opt(['kg','匹','米','件','码'])}/></Form.Item>
      </>}
    </Form>
  </Modal>
}

export default function Editor({order,onClose,onSave,onAmend,onAct,onTrialQueue,role,onRole,busy,references,lots,orders,amendment=false}){
  const locked=order.status==='已确认',amending=locked && amendment
  const showFlow=locked && !amending,canEdit=!showFlow && role==='业务跟单员'
  const [form]=Form.useForm()
  const [editingBasics,setEditingBasics]=useState(false)
  const [amendmentDraft,setAmendmentDraft]=useState(null)
  const [tab,setTab]=useState(showFlow?'flow':'form'),[error,setError]=useState(''),[attempts,setAttempts]=useState(0)
  const [active,setActive]=useState('overview')
  const sheetRef=useRef(null)
  const hasBatchEntry=!order.reportVersion && !!order.allocations?.length
  function showGroup(key) {
    if(key==='processing') key='finished'
    setActive(key)
    if(key!=='overview') requestAnimationFrame(()=>sheetRef.current?.querySelector('[data-check-group="'+key+'"]')?.scrollIntoView({block:'start'}))
  }
  const source=reportedFabricSpecs(order)
  const referenceMarks=useMemo(()=>referenceMarksFor(order,orders,lots),[order,orders,lots])
  const initial={weightUnit:'g/m²',widthUnit:'cm',qtyUnit:'kg',priority:false,reportedAt:reportTime(order),referenceMark:order.original?.referenceMark,...getFields(order),...source,...colorOrderFields(orderColors(order))}
  const values=Form.useWatch(v=>v,{form,preserve:true})||initial
  const needsOrderInfo=!initial.client?.trim() || !validQuantity(initial.qty)
  const legacyDue=order?.original && !order.original.checkVersion?order.original.due:(!order?.checkVersion?order?.due:undefined)
  function prepareAmendment() {
    if(!amending || !canEdit || busy) return
    setTab('form')
    const current=form.getFieldsValue(true)
    const changes=amendmentFields(initial,current)
    if(!Object.keys(changes).length) {
      setError('请先修改订单资料。')
      return
    }
    setError('')
    setAmendmentDraft({changes,reason:''})
  }
  const save=async confirm=>{
    setTab('form')
    setAttempts(count=>confirm?count+1:0)
    const raw=form.getFieldsValue(true)
    const clean=Object.fromEntries(Object.entries(raw).map(([key,v])=>[key,typeof v==='string'?v.trim():v]))
    if((clean.allocations||[]).some(line=>!line?.lotId || !(line.quantity>0))) {
      setError('请为每条领用明细选择坯布批次并填写报单用量。');return
    }
    const missing=checks.filter(group=>issuesFor(group,clean).length)
    if(!clean.fabric || (confirm && !source.width && issuesFor(checks[0],clean).some(key=>['width','widthUnit'].includes(key)))) {
      showGroup('basic')
      setError('请先录入缺少的白坯规格。')
      return
    }
    if(confirm && !source.weight) {
      showGroup('basic')
      setError('原报单缺少白坯克重，请先核实报单资料。')
      return
    }
    if(confirm && (!clean.client || !validQuantity(clean.qty))) {
      setEditingBasics(true)
      return
    }
    if(confirm && missing.length) {
      setError('请补齐后确认：'+missing.map(group=>group.title).join('、'))
      showGroup(missing[0].key)
      return
    }
    const status=confirm?'已确认':missing.length || !clean.client || !clean.qty?'待补充':'待确认'
    const due=clean.factoryDue?.slice(0,10)||legacyDue||''
    onSave({...intakeColors(clean,order),checkVersion:1,due},status)
  }
  const summary=tab==='original' ? order.original||order : showFlow ? order : values
  const summaryMarks=orderSearchInfo({...order,...summary},new Map((lots||[]).map(lot=>[lot.id,lot]))).marks
  const editPanel=<Form form={form} layout="vertical" disabled={!canEdit || busy} initialValues={initial} onValuesChange={()=>setError('')} className="order-form">
    {!locked && order?.lab?.decision==='退回' && <Alert type="warning" showIcon message={'化验室退回 · '+order.lab.note}/>}
    {error&&<Alert message={error} type="warning" showIcon closable onClose={()=>setError('')}/>}
    <ConfirmationChecklist sheetRef={sheetRef} onColorChange={lines=>{form.setFieldsValue(colorOrderFields(lines));setError('')}} form={form} values={values} active={active} onSelect={showGroup} references={references} referenceMarks={referenceMarks} lots={lots} orders={orders} attempts={attempts}
      disabled={!canEdit||busy} legacyDue={legacyDue} fabricSource={!locked && canEdit ? source : undefined}/>
    {!locked && hasBatchEntry && <StockAllocation values={values} lots={lots} orders={orders} order={order} disabled={!canEdit||busy}/>}
  </Form>
  const savingAmendment=amending && busy
  return <Drawer open width={tab==='form'||tab==='original'?'min(1450px, 100vw)':980} className="order-drawer" onClose={onClose}
    styles={{body:{paddingTop:0}}}
    keyboard={!savingAmendment} maskClosable={!savingAmendment} closable={!savingAmendment}
    title={<div className="drawer-order-title">
      <span>{amending?'修改已确认订单':locked?'订单详情':'订单确认'}</span>
      <dl className="drawer-order-facts">
        <div><dt>订字</dt><dd>{summaryMarks.join(' / ') || '未填写'}</dd></div>
        <div><dt>报单时间</dt><dd>{reportTime(summary) || '未填写'}</dd></div>
      </dl>
      {tab==='form' && !locked && canEdit && needsOrderInfo && <Button size="small" disabled={busy} onClick={()=>setEditingBasics(true)}>补齐订单资料</Button>}
    </div>} footer={<div className="editor-footer">
      <Button onClick={onClose} disabled={savingAmendment}>{showFlow?'关闭':'取消'}</Button>
      {!showFlow && !canEdit && <Button type="primary" onClick={()=>onRole('业务跟单员')}>切换至跟单员办理</Button>}
      {canEdit && (amending ? <Button type="primary" loading={busy} icon={<SaveOutlined/>} onClick={prepareAmendment}>保存修改</Button> :
        <div><Button disabled={busy} icon={<SaveOutlined/>} onClick={()=>save(false)}>{hasBatchEntry||values.stockExcluded?'保存报单':'暂存资料'}</Button><Button type="primary" loading={busy} icon={<CheckOutlined/>} onClick={()=>save(true)}>确认订单</Button></div>)}
    </div>}>
    <Tabs activeKey={tab} onChange={setTab} items={[
      showFlow
        ? {key:'flow',label:'审核与带布',children:<OrderFlow order={order} onAct={onAct} onTrialQueue={onTrialQueue} role={role} onRole={onRole} busy={busy}/>}
        : {key:'form',label:locked?'订单资料':'资料核对',children:editPanel,forceRender:true},
      {key:'original',label:<><EyeOutlined/> 原始报单</>,children:order.original?.reportVersion?<ReportSummary report={order.original}/>:<Original order={order} orders={orders} lots={lots}/>},
      {key:'history',label:<><ClockCircleOutlined/> 变更记录</>,children:<ChangeHistory history={order.history}/>},
    ]}/>
    {amendmentDraft && <Modal open title="填写变更原因" okText="确认保存" cancelText="取消"
      confirmLoading={busy} closable={!busy} keyboard={!busy} maskClosable={false} cancelButtonProps={{disabled:busy}}
      okButtonProps={{disabled:!amendmentDraft.reason.trim()}} onCancel={()=>setAmendmentDraft(null)}
      onOk={()=>onAmend(amendmentDraft.changes,amendmentDraft.reason.trim())}>
      <Input.TextArea autoFocus required aria-label="变更原因" placeholder="填写本次修改的原因" rows={3}
        value={amendmentDraft.reason} disabled={busy} onChange={event=>setAmendmentDraft({...amendmentDraft,reason:event.target.value})}/>
    </Modal>}
    {editingBasics && <MissingOrderInfo initial={initial} values={values} onClose={()=>setEditingBasics(false)}
      onApply={fields=>{form.setFieldsValue(fields);setError('');setEditingBasics(false)}}/>}
  </Drawer>
}
