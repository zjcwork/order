import React,{useRef,useState} from 'react'
import {Drawer,Form,Input,InputNumber,Select,Button,Tabs,Timeline,Alert,AutoComplete} from 'antd'
import {CheckOutlined,SaveOutlined,ClockCircleOutlined,EyeOutlined} from '@ant-design/icons'
import dayjs from 'dayjs'
import OrderFlow from './OrderFlow'
import StockAllocation from './StockAllocation'
import ReportSummary from './ReportSummary'
import ConfirmationChecklist,{SourceFabricInputs} from './ConfirmationChecklist'
import {checks,colorOrderFields,issuesFor,orderColors,reportColorKeys,reportedFabricSpecs,reportTime} from './confirmation'
import {eventDetail} from './workflow'
import {clients,fieldRules,intakeColors,getFields} from './data'
import {orderSearchInfo} from './order-query'

const opt = list => list.map(value=>({value,label:value}))
const [quantityRule]=fieldRules('qty','订单数量')
const amendmentKeys=[...checks.flatMap(group=>group.fields.map(field=>field.key)),...reportColorKeys,'shade']
const cleanField=value=>typeof value==='string' ? value.trim() || null : value ?? null

function amendmentFields(initial, current) {
  const [oldFirst,...oldOthers]=orderColors(initial)
  const [newFirst,...newOthers]=orderColors(current)
  const before={...initial,...oldFirst},after={...current,...newFirst}
  const changes={}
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

function Original({order}){
  const original=order.original||order
  const [form]=Form.useForm()
  const values={...original,...reportedFabricSpecs(original)}
  return <Form name="original-report" className="order-form" layout="vertical" form={form} initialValues={values} disabled>
    <ConfirmationChecklist form={form} values={values} originalReport locked disabled/>
  </Form>
}

export default function Editor({order,onClose,onSave,onAmend,onAct,onTrialQueue,role,onRole,busy,references,lots,orders,amendment=false}){
  const locked=order.status==='已确认',amending=locked && amendment
  const showFlow=locked && !amending,canEdit=!showFlow && role==='业务跟单员'
  const [form]=Form.useForm(),[intakeForm]=Form.useForm()
  const [tab,setTab]=useState(showFlow?'flow':'form'),[error,setError]=useState(''),[attempts,setAttempts]=useState(0)
  const attempted=attempts>0
  const [active,setActive]=useState('overview')
  const sheetRef=useRef(null)
  const hasBatchEntry=!order.reportVersion && !!order.allocations?.length
  function showGroup(key) {
    if(key==='processing' || key==='quality') key='finished'
    setActive(key)
    if(key!=='overview') requestAnimationFrame(()=>sheetRef.current?.querySelector('[data-check-group="'+key+'"]')?.scrollIntoView({block:'start'}))
  }
  const source=reportedFabricSpecs(order)
  const initial={weightUnit:'g/m²',widthUnit:'cm',qtyUnit:'kg',priority:false,reportedAt:reportTime(order),...getFields(order),...source,...colorOrderFields(orderColors(order))}
  const values=Form.useWatch(v=>v,{form,preserve:true})||initial
  const needsSpecs=!source.fabric || !source.width || !source.weight
  const needsOrderInfo=!initial.client?.trim() || !Number.isFinite(initial.qty) || initial.qty<quantityRule.min || initial.qty>quantityRule.max
  const showIntakeTab=!locked && (needsOrderInfo || needsSpecs || hasBatchEntry)
  const intakeLocation=showIntakeTab?'intake':'form'
  const legacyDue=order?.original && !order.original.checkVersion?order.original.due:(!order?.checkVersion?order?.due:undefined)
  async function saveAmendment() {
    if(!amending || !canEdit || busy) return
    setTab('form')
    try { await form.validateFields(['changeReason']) }
    catch {
      requestAnimationFrame(()=>form.scrollToField('changeReason',{block:'center',focus:true}))
      return
    }
    const current=form.getFieldsValue(true)
    const changes=amendmentFields(initial,current)
    if(!Object.keys(changes).length) {
      setError('请先修改订单资料。')
      requestAnimationFrame(()=>form.scrollToField('changeReason',{block:'center'}))
      return
    }
    await onAmend(changes,current.changeReason.trim())
  }
  const save=async confirm=>{
    setTab('form')
    setAttempts(count=>confirm?count+1:0)
    const raw=form.getFieldsValue(true)
    const clean=Object.fromEntries(Object.entries(raw).map(([key,v])=>[key,typeof v==='string'?v.trim():v]))
    if((clean.allocations||[]).some(line=>!line?.lotId || !(line.quantity>0))) {
      setTab(intakeLocation);setError('请为每条领用明细选择坯布批次并填写报单用量。');return
    }
    const missing=checks.filter(group=>issuesFor(group,clean).length)
    if(!clean.fabric || (confirm && needsSpecs && issuesFor(checks[0],clean).some(key=>['fabric','width','weight','widthUnit','weightUnit'].includes(key)))) {
      setTab(intakeLocation)
      setError('请先录入缺少的白坯规格。')
      return
    }
    if(confirm && showIntakeTab) {
      try { await intakeForm.validateFields() }
      catch { setTab(intakeLocation); return }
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
  const history=(order?.history||[]).slice().reverse()
  const summary=tab==='original' ? order.original||order : values
  const summaryMarks=orderSearchInfo({...order,...summary},new Map((lots||[]).map(lot=>[lot.id,lot]))).marks
  const intakePanel=<Form form={intakeForm} layout="vertical" disabled={!canEdit||busy}
    initialValues={{client:initial.client,qty:initial.qty,qtyUnit:initial.qtyUnit,fabric:initial.fabric,width:initial.width,widthUnit:initial.widthUnit,weight:initial.weight,weightUnit:initial.weightUnit,allocations:initial.allocations}}
    onValuesChange={fields=>{
      const updated=Object.hasOwn(fields,'allocations')?{...fields,allocations:intakeForm.getFieldValue('allocations')}:fields
      form.setFieldsValue(updated);setError('')
    }}>
    {tab==='intake' && error && <Alert message={error} type="warning" showIcon/>}
    <div className="intake-basics">
      <Form.Item name="client" label="客户名称" rules={[{required:true,whitespace:true,message:'请填写客户名称'}]}><AutoComplete options={opt(clients)} placeholder="选择或输入客户" filterOption={(v,o)=>o.value.includes(v)}/></Form.Item>
      <Form.Item name="qty" label="订单数量" rules={[{...quantityRule,message:'请填写有效的订单数量'}]}><InputNumber min={quantityRule.min} max={quantityRule.max} precision={2} placeholder="输入数量"/></Form.Item>
      <Form.Item name="qtyUnit" label="订单数量单位"><Select options={opt(['kg','匹','米','件','码'])}/></Form.Item>
    </div>
    {hasBatchEntry && <StockAllocation values={values} lots={lots} orders={orders} order={order} disabled={!canEdit||busy}/>}
    {needsSpecs && <SourceFabricInputs source={source} values={values} attempted={attempted}/>}
  </Form>
  const editPanel=<Form form={form} layout="vertical" disabled={!canEdit || busy} initialValues={initial} onValuesChange={()=>setError('')} className="order-form">
    {!locked && order?.lab?.decision==='退回' && <Alert type="warning" showIcon message={'化验室退回 · '+order.lab.note}/>}
    {error&&<Alert message={error} type="warning" showIcon closable onClose={()=>setError('')}/>}
    {amending && <Form.Item name="changeReason" label="变更原因" rules={[{required:true,whitespace:true,message:'请填写变更原因'}]}>
      <Input.TextArea autoSize={{minRows:2,maxRows:4}} placeholder="填写本次修改的原因"/>
    </Form.Item>}
    <ConfirmationChecklist sheetRef={sheetRef} onColorChange={lines=>{form.setFieldsValue(colorOrderFields(lines));setError('')}} form={form} values={values} active={active} onSelect={showGroup} references={references} lots={lots} orders={orders} attempts={attempts}
      locked={locked} disabled={!canEdit||busy} legacyDue={legacyDue} onEnterFabric={showIntakeTab && canEdit && !busy && needsSpecs?()=>setTab('intake'):undefined}/>
  </Form>
  const savingAmendment=amending && busy
  return <Drawer open width={tab==='form'||tab==='original'?'min(1450px, 100vw)':980} className="order-drawer" onClose={onClose}
    keyboard={!savingAmendment} maskClosable={!savingAmendment} closable={!savingAmendment}
    title={<div className="drawer-order-title">
      <span>{amending?'修改已确认订单':locked?'订单详情':'订单确认'}</span>
      <dl className="drawer-order-facts">
        <div><dt>订字</dt><dd>{summaryMarks.join(' / ') || '未填写'}</dd></div>
        <div><dt>报单时间</dt><dd>{reportTime(summary) || '未填写'}</dd></div>
      </dl>
    </div>} footer={<div className="editor-footer">
      <Button onClick={onClose} disabled={savingAmendment}>{showFlow?'关闭':'取消'}</Button>
      {!showFlow && !canEdit && <Button type="primary" onClick={()=>onRole('业务跟单员')}>切换至跟单员办理</Button>}
      {canEdit && (amending ? <Button type="primary" loading={busy} icon={<SaveOutlined/>} onClick={saveAmendment}>保存修改</Button> :
        <div><Button disabled={busy} icon={<SaveOutlined/>} onClick={()=>save(false)}>{hasBatchEntry||values.stockExcluded?'保存报单':'暂存资料'}</Button><Button type="primary" loading={busy} icon={<CheckOutlined/>} onClick={()=>save(true)}>确认订单</Button></div>)}
    </div>}>
    <Tabs activeKey={tab} onChange={setTab} items={[
      ...(showFlow?[{key:'flow',label:'审核与带布',children:<OrderFlow order={order} onAct={onAct} onTrialQueue={onTrialQueue} role={role} onRole={onRole} busy={busy}/>}]:[]),
      {key:'form',label:locked?'订单资料':'资料核对',children:editPanel,forceRender:true},
      ...(showIntakeTab?[{key:'intake',label:'报单录入',children:intakePanel,forceRender:true}]:[]),
      {key:'original',label:<><EyeOutlined/> 原始报单</>,children:order.original?.reportVersion?<ReportSummary report={order.original}/>:<Original order={order}/>},{key:'history',label:<><ClockCircleOutlined/> 操作记录</>,children:history.length?<Timeline items={history.map(h=>({children:<div><b>{h.action}</b>{eventDetail(h)&&<div className="event-detail">{eventDetail(h)}</div>}<p>{dayjs(h.time).format('YYYY-MM-DD HH:mm')} · {h.department ? h.department+' / ' : ''}{h.by}</p></div>}))}/>:<p className="muted">暂无操作记录</p>},
    ]}/>
  </Drawer>
}
