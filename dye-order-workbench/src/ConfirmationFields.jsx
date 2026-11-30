import React from 'react'
import {AutoComplete,Checkbox,DatePicker,Form,Input,InputNumber,Select} from 'antd'
import dayjs from 'dayjs'
import {timeFormat} from './confirmation'
import {finishes,samples,nextSampleCode} from './data'
import {dependentVatFields} from './vat-planning'
import InboundSelect from './InboundSelect'
import {sizingChoices} from './inbound-catalog'

const options=list=>list.map(value=>({value,label:value}))
const filter=(search,option)=>option.value.toLowerCase().includes(search.toLowerCase())

function Deadline({value,onChange,label,customer=false,disabled=false,id}) {
  const format=customer?'YYYY-MM-DD':timeFormat
  const unrestricted=customer && value==='无要求'
  return <div className="deadline-input">
    <DatePicker id={id} aria-label={label} showTime={customer?false:{format:'HH:mm'}} format={format}
      disabled={disabled || unrestricted} placeholder={customer?'选择期望日期':'选择日期和时间'}
      value={value && !unrestricted?dayjs(value):null} onChange={date=>onChange(date?.format(format))}/>
    {customer && <Checkbox disabled={disabled} checked={unrestricted} onChange={e=>onChange(e.target.checked?'无要求':undefined)}>无要求</Checkbox>}
  </div>
}

export function fieldControl(field,context,prefix=[]) {
  const {key,label,type,choices,min,unit,integer,suggest,hint}=field
  const {form,disabled,references}=context
  if(key==='sizing') return <InboundSelect aria-label={label} choices={sizingChoices} allowClear placeholder="请选择浆料"/>
  if(key==='edge') {
    const value=form.getFieldValue([...prefix,key])
    const choices=['是','否']
    const legacy=value && !choices.includes(value)
      ? [{value,label:({有:'是',无:'否'})[value] || value,disabled:true}] : []
    return <Select aria-label={label} placeholder="请选择" options={[...options(choices),...legacy]}/>
  }
  if(type==='choice') return <Select aria-label={label} options={options(choices)} placeholder="请选择"
    onChange={key==='colorQtyUnit'?value=>{
      if(form.getFieldValue([...prefix,'rolls'])==null) form.setFieldValue([...prefix,'planQtyUnit'],value)
    }:undefined}/>
  if(type==='number') return <InputNumber aria-label={label} min={min} precision={integer?0:undefined} addonAfter={unit} placeholder="请输入"
    onChange={key==='vatWeight'?()=>{for(const dependent of dependentVatFields(key)) form.setFieldValue([...prefix,dependent],null)}:undefined}/>
  if(type==='datetime' || type==='expectation') return <Deadline label={label} customer={type==='expectation'} disabled={disabled}/>
  if(suggest || key==='finish' || key==='color' || key==='referenceOrder') {
    const items=suggest || (key==='finish'?finishes:key==='referenceOrder'?references:samples.map(s=>s.name))
    return <AutoComplete aria-label={label} options={options(items)} filterOption={filter} placeholder={hint||'选择或输入'} onSelect={value=>{
      const codePath=[...prefix,'colorCode']
      if(key==='color') {
        const current=form.getFieldValue(codePath)
        const code=nextSampleCode(context.line?.color,current,value)
        if(code!==current) form.setFieldValue(codePath,code)
      }
    }}/>
  }
  return <Input aria-label={label} placeholder={hint||('填写'+label)} maxLength={240}/>
}

const pairedFields={
  width:{second:'widthUnit',label:'白坯门幅'},weight:{second:'weightUnit',label:'白坯克重'},
}
const pairedSeconds=new Set(Object.values(pairedFields).map(pair=>pair.second))

export function Fields({fields,missing,context,prefix=[]}) {
  const name=key=>[...prefix,key]
  return <div className="check-fields">{fields.filter(f=>!pairedSeconds.has(f.key)).map(field=>{
    const pair=pairedFields[field.key]
    if(pair) {
      const second=fields.find(f=>f.key===pair.second)
      const invalid=context.attempted && (missing.includes(field.key)||missing.includes(pair.second))
      return <Form.Item key={field.key} label={pair.label} validateStatus={invalid?'error':undefined} help={invalid?'请核对'+pair.label+'的数值和单位':undefined}>
        <div className="paired-values measure-pair" role="group" aria-label={pair.label}>
          <Form.Item name={name(field.key)} noStyle>{fieldControl(field,context,prefix)}</Form.Item>
          <Form.Item name={name(second.key)} noStyle>{fieldControl(second,context,prefix)}</Form.Item>
        </div>
      </Form.Item>
    }
    const invalid=context.attempted && missing.includes(field.key)
    return <Form.Item key={field.key} name={name(field.key)} label={field.label} validateStatus={invalid?'error':undefined}
      getValueProps={field.formatValue?value=>({value:field.formatValue(value)}):field.key==='colorQtyUnit'?value=>({value:value??'匹'}):
        ['vatWeight','bathRaw'].includes(field.key)?value=>({value:value ?? context.line?.[field.key]}):undefined}
      help={invalid?(field.key==='bathResult'?'请注明核实后的比例或原值含义':'请补充或核对'+field.label):undefined}>
      {fieldControl(field,context,prefix)}
    </Form.Item>
  })}</div>
}
