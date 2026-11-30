import React,{useEffect,useRef,useState} from 'react'
import {AutoComplete,Input,InputNumber,Modal,Radio} from 'antd'
import {planningFields} from './color-plan'
import {plannedOrderColors,trialRequirementField} from './confirmation'
import {labColorValues} from './workflow'
import './color-plan.css'

function PlanInput({row,field,role,busy,onSave}) {
  const {order,line,index}=row
  const original=line[field.key] ?? null
  const [value,setValue]=useState(original)
  const [reason,setReason]=useState(null)
  const pending=useRef(false)
  const expected=useRef(order)
  useEffect(()=>{setValue(original)},[original])
  const disabled=busy || role!=='业务跟单员'
  const label=(line.colorCode || '第 '+(index+1)+' 色')+' · '+field.label
  function reset() {
    setReason(null)
    setValue(original)
    pending.current=false
  }
  async function save(next,note='') {
    const saved=await onSave(expected.current,index,field.key,next,note)
    setValue(saved ? plannedOrderColors(saved)[index][field.key] ?? null : original)
    setReason(null)
    pending.current=false
  }
  function commit(next) {
    const clean=typeof next==='string'?next.trim() || null:next ?? null
    if(disabled || pending.current || clean===original) return
    pending.current=true
    if(order.status==='已确认') setReason({value:clean,note:''})
    else save(clean)
  }
  const props={size:'small',value,disabled,'aria-label':label,onChange:setValue,onBlur:()=>commit(value),
    onFocus:()=>{if(!pending.current) expected.current=order}}
  return <>
    {field.type==='number'
      ? <InputNumber {...props} min={field.min} precision={field.integer?0:undefined} controls={false}
          placeholder={field.key==='vats'?'缸数':field.key==='rolls'?'总量':'缸重'}
          onPressEnter={event=>event.currentTarget.blur()}/>
      : <AutoComplete {...props} placeholder="选择或输入" options={field.suggest.map(value=>({value}))}
          onSelect={next=>{setValue(next);commit(next)}} onKeyDown={event=>{if(event.key==='Enter') event.target.blur()}}/>}
    {reason && <Modal open title="填写变更原因" okText="保存修改" cancelText="取消"
      onCancel={reset} confirmLoading={busy} closable={!busy} maskClosable={!busy} keyboard={!busy}
      cancelButtonProps={{disabled:busy}} okButtonProps={{disabled:!reason.note.trim()}}
      onOk={()=>save(reason.value,reason.note)}>
      <p>{label}　{original ?? '未填写'} → {reason.value ?? '未填写'}</p>
      <Input.TextArea autoFocus value={reason.note} disabled={busy} rows={3} maxLength={1000}
        aria-label="变更原因" placeholder="填写本次修改的原因"
        onChange={event=>setReason({...reason,note:event.target.value})}/>
    </Modal>}
  </>
}

export default function ColorPlanControl({field,row,role,busy,onSave}) {
  if(field===trialRequirementField.key) {
    const {order,line,index}=row
    const value=labColorValues(order,line,index).needsTrial
    if(order.status==='已确认' || role!=='业务跟单员') return value || '—'
    return <Radio.Group size="small" className="order-trial-choice" value={value} disabled={busy}
      aria-label={(line.colorCode || '第 '+(index+1)+' 色')+' · '+trialRequirementField.label}
      options={trialRequirementField.choices} onChange={event=>onSave(order,index,field,event.target.value)}/>
  }
  const props={row,role,busy,onSave}
  const title=role!=='业务跟单员'?'切换至业务跟单员后可编辑':undefined
  if(field==='quantity') return <div className="order-plan-inputs" role="group" aria-label={(row.line.colorCode || '本色号')+'预排数量'} title={title}>
    <PlanInput {...props} field={planningFields.find(item=>item.key==='vats')}/><span>缸</span>
    <span>共</span><PlanInput {...props} field={planningFields.find(item=>item.key==='rolls')}/>
    <span>{row.line.planQtyUnit}</span>
  </div>
  return <div className="order-plan-field" title={title}>
    <PlanInput {...props} field={planningFields.find(item=>item.key===field)}/>
    {field==='vatWeight' && <span>kg</span>}
  </div>
}
