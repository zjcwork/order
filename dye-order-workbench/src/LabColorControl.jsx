import React,{useState} from 'react'
import {Button,Radio,Select} from 'antd'
import {DownOutlined} from '@ant-design/icons'
import {samples} from './data'
import {labPalette} from './lab-palette'
import {labColorValues,stageOf} from './workflow'
import TrialRequirementControl from './TrialRequirementControl'
import ReferenceOrderPicker from './ReferenceOrderPicker'
import ColorPaletteDialog from './ColorPaletteDialog'

const paletteOptions=labPalette.map(({name,shade,depth})=>({value:name,name,shade,description:depth}))

function PalettePicker({row,values,label,disabled,onSave}) {
  const [open,setOpen]=useState(false)
  const {order,line,index}=row
  const oldSample=samples.find(sample=>sample.hex===values.shade)?.name
  const name=values.paletteName || (values.shade===line.shade?line.color:oldSample || '自定义颜色')
  const context=[order.mark,line.colorCode].filter(Boolean).join(' · ')
  async function choose(value) {
    if(disabled) return
    if(await onSave(order,index,'paletteName',value)) setOpen(false)
  }
  return <>
    <Button className="lab-palette-trigger" size="small" aria-label={label} aria-haspopup="dialog" aria-expanded={open}
      disabled={disabled} onClick={()=>setOpen(true)}>
      <span className="color-palette-chip" style={{backgroundColor:values.shade}} aria-hidden="true"/>
      <span className="color-palette-name">{name || '选择颜色'}</span><DownOutlined/>
    </Button>
    {open && <ColorPaletteDialog title={context?'选择颜色 · '+context:'选择颜色'} options={paletteOptions}
      value={name} disabled={disabled} onChoose={choose} onClose={()=>setOpen(false)}/>}
  </>
}

function CopySampleFields({row,values,orders,disabled,onSave}) {
  const [selection,setSelection]=useState(null)
  const {order,index,line}=row
  const source=orders.find(other=>other.id===values.copyOrderId)
  const prefix=(line.colorCode || '第 '+(index+1)+' 色')+' · '
  const result=values.copyOrderId
    ? [source?.mark || values.copyOrderId,values.copyColorCode || '色号待选'].join(' · ') : '选择参照订单和色号'
  async function saveReference(copyOrderId,copyColorCode) {
    if(disabled || !selection) return
    const saved=await onSave(selection.order,index,'copySampleReference',{
      copyOrderId,copyColorCode,
    })
    if(saved) setSelection(null)
  }
  return <div className="copy-sample-fields">
    <Button type="link" size="small" className="copy-sample-trigger" disabled={disabled} aria-label={prefix+'选择抄样参照'}
      aria-haspopup="dialog" title={[source?.id,source?.mark,source?.fabric,values.copyColorCode].filter(Boolean).join(' · ')}
      onClick={()=>setSelection({order,copyOrderId:values.copyOrderId,copyColorCode:values.copyColorCode})}>{result}</Button>
    {selection && <ReferenceOrderPicker orderId={order.id} orders={orders} disabled={disabled}
      selectedOrderId={selection.copyOrderId} selectedColorCode={selection.copyColorCode}
      onChoose={row=>saveReference(row.order.id,row.colorCode)} onClose={()=>{if(!disabled)setSelection(null)}}/>}
  </div>
}

export default function LabColorControl({field,row,orders,busy,onSave}) {
  const {order,line,index}=row
  const values=labColorValues(order,line,index)
  const value=values[field.key]
  const hint=order.status!=='已确认'?'订单确认后可审色':stageOf(order)!=='lab'?'颜色已审核':undefined
  const disabled=Boolean(hint) || busy
  const label=(line.colorCode || '第 '+(index+1)+' 色')+' · '+field.title
  function change(next) {
    if(!disabled && next!==value) onSave(order,index,field.key,next)
  }
  let control
  if(field.key==='shade') {
    control=<PalettePicker row={row} values={values} label={label} disabled={disabled} onSave={onSave}/>
  } else if(field.key==='needsTrial') {
    control=<TrialRequirementControl row={row} values={values} disabled={busy} readOnly={Boolean(hint)} onSave={onSave}/>
  } else if(field.control==='radio') {
    control=<Radio.Group aria-label={label} size="small" value={value} disabled={disabled}
      options={field.options} onChange={event=>change(event.target.value)}/>
  } else {
    const choices=value && !field.options.includes(value)?[value,...field.options]:field.options
    control=<Select aria-label={label} size="small" value={value || undefined} disabled={disabled}
      placeholder={'选择'+field.title} options={choices.map(option=>({value:option}))} onChange={change}/>
  }
  return <div className="lab-color-control" title={hint}>{control}
    {field.key==='sampleType' && value==='抄样' && <CopySampleFields row={row} values={values} orders={orders} disabled={disabled} onSave={onSave}/>}
  </div>
}
