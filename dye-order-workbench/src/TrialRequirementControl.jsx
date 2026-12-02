import React,{useState} from 'react'
import {Input,Radio} from 'antd'
import {trialRequirementField,validTrialMeters} from './confirmation'

export default function TrialRequirementControl({row,values,disabled,readOnly,onSave}) {
  const {order,line,index}=row
  const {needsTrial,trialMeters}=values
  const [draft,setDraft]=useState(null)
  const color=line.colorCode || '第 '+(index+1)+' 色'
  const amount=draft?.text ?? trialMeters ?? ''
  const valid=validTrialMeters(Number(amount))

  function saveMeters(event) {
    const expected=draft?.order
    const number=Number(event.currentTarget.value)
    const next=validTrialMeters(number)?number:null
    setDraft(null)
    if(expected && next!==(trialMeters ?? null)) onSave(expected,index,'trialMeters',next)
  }

  if(readOnly) return needsTrial==='是'
    ? '是 · '+(validTrialMeters(trialMeters)?trialMeters+' 米':'米数待填') : needsTrial || '—'
  return <div className="trial-requirement-control">
    <Radio.Group size="small" className="order-trial-choice" value={needsTrial} disabled={disabled}
      aria-label={color+' · '+trialRequirementField.label} options={trialRequirementField.choices}
      onChange={event=>onSave(order,index,'needsTrial',event.target.value)}/>
    {needsTrial==='是' && <Input type="number" size="small" value={amount} suffix="米" step="any" min={0}
      required aria-label={color+' · 带布米数'} aria-invalid={!valid} disabled={disabled}
      status={valid?undefined:'error'} placeholder="带布米数"
      onFocus={()=>setDraft({order,text:String(trialMeters ?? '')})}
      onChange={event=>setDraft({order:draft?.order ?? order,text:event.target.value})}
      onPressEnter={event=>event.currentTarget.blur()} onBlur={saveMeters}/>}
  </div>
}
