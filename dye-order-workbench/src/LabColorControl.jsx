import React,{useState} from 'react'
import {Button,Modal,Radio,Select} from 'antd'
import {DownOutlined} from '@ant-design/icons'
import {samples} from './data'
import {labPalette} from './lab-palette'
import {labColorValues,stageOf} from './workflow'

function PalettePicker({row,values,label,disabled,onSave}) {
  const [open,setOpen]=useState(false)
  const {order,line,index}=row
  const oldSample=samples.find(sample=>sample.hex===values.shade)?.name
  const name=values.paletteName || (values.shade===line.shade?line.color:oldSample || '自定义颜色')
  const context=[order.mark,line.colorCode].filter(Boolean).join(' · ')
  async function choose(card) {
    if(disabled) return
    if(await onSave(order,index,'paletteName',card.name)) setOpen(false)
  }
  return <>
    <Button className="lab-palette-trigger" size="small" aria-label={label} aria-haspopup="dialog" aria-expanded={open}
      disabled={disabled} onClick={()=>setOpen(true)}>
      <span className="lab-color-chip" style={{backgroundColor:values.shade}} aria-hidden="true"/>
      <span className="lab-palette-name">{name || '选择颜色'}</span><DownOutlined/>
    </Button>
    {open && <Modal open centered width={820} footer={null} title={context?'选择颜色 · '+context:'选择颜色'}
      onCancel={()=>setOpen(false)} className="lab-palette-modal">
      <div className="lab-palette-grid">{labPalette.map(card=>
        <button type="button" key={card.name} className="lab-palette-card" disabled={disabled}
          aria-pressed={name===card.name} onClick={()=>choose(card)}>
          <span className="lab-color-chip" style={{backgroundColor:card.shade}} aria-hidden="true"/>
          <span><strong>{card.name}</strong><small>{card.depth}</small></span>
        </button>)}</div>
    </Modal>}
  </>
}

export default function LabColorControl({field,row,role,busy,onSave}) {
  const {order,line,index}=row
  const values=labColorValues(order,line,index)
  const value=values[field.key]
  const hint=order.status!=='已确认'?'订单确认后可审色':stageOf(order)!=='lab'?'颜色已审核':
    role!=='化验室'?'切换至化验室后可填写':undefined
  const disabled=Boolean(hint) || busy
  const label=(line.colorCode || '第 '+(index+1)+' 色')+' · '+field.title
  function change(next) {
    if(!disabled && next!==value) onSave(order,index,field.key,next)
  }
  let control
  if(field.key==='shade') {
    control=<PalettePicker row={row} values={values} label={label} disabled={disabled} onSave={onSave}/>
  } else if(field.control==='radio') {
    control=<Radio.Group aria-label={label} size="small" value={value} disabled={disabled}
      options={field.options} onChange={event=>change(event.target.value)}/>
  } else {
    const choices=value && !field.options.includes(value)?[value,...field.options]:field.options
    control=<Select aria-label={label} size="small" value={value || undefined} disabled={disabled}
      placeholder={'选择'+field.title} options={choices.map(option=>({value:option}))} onChange={change}/>
  }
  return <div className="lab-color-control" title={hint}>{control}</div>
}
