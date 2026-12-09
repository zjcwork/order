import React from 'react'
import {Button,InputNumber,Tag} from 'antd'
import {CheckOutlined,CloseOutlined} from '@ant-design/icons'
import {inspectionItems} from './trial-cards'

export function InlineMeasurement({row,field,inline,busy}) {
  const draft=inline.get(row),label=field==='width'?'门幅':'pH值'
  return <InputNumber size="small" className="trial-measure-input" controls={false}
    aria-label={row.cardId+' '+label} value={draft.fields[field]} disabled={busy || draft.stale}
    status={draft.errors[field]?'error':undefined} title={draft.errors[field] || label}
    min={field==='width'?0.0001:0} max={field==='ph'?14:undefined} precision={field==='width'?4:undefined}
    step={field==='ph'?0.1:1} addonAfter={field==='width'?'cm':undefined}
    onChange={value=>inline.update(row,field,value)}/>
}
export function InlineJudgement({row,item,inline,busy}) {
  const draft=inline.get(row),value=draft.fields.checks[item]
  return <div role="group" aria-label={row.cardId+' '+item+'判定'}
    className={'trial-inline-judgement'+(draft.errors.checks && value==null?' has-error':'')}>
    <Button size="small" type="text" icon={<CheckOutlined/>} disabled={busy || draft.stale}
      className={value===true?'is-pass':undefined} aria-label={row.cardId+' '+item+' 合格'}
      aria-pressed={value===true} title="合格，再次点击清除" onClick={()=>inline.update(row,'checks',{
        ...draft.fields.checks,[item]:value===true?null:true})}/>
    <Button size="small" type="text" icon={<CloseOutlined/>} disabled={busy || draft.stale}
      className={value===false?'is-fail':undefined} aria-label={row.cardId+' '+item+' 不合格'}
      aria-pressed={value===false} title="不合格，再次点击清除" onClick={()=>inline.update(row,'checks',{
        ...draft.fields.checks,[item]:value===false?null:false})}/>
  </div>
}
export function InlineInspectionActions({row,inline,busy}) {
  const draft=inline.get(row)
  const complete=inspectionItems.every(item=>typeof draft.fields.checks[item]==='boolean')
  const failed=inspectionItems.some(item=>draft.fields.checks[item]===false)
  return <div className="trial-inline-save">
    {complete && <Tag color={failed?'volcano':'green'} bordered={false}>{failed?'不合格':'合格'}</Tag>}
    <div className="trial-actions"><Button type="link" size="small" disabled={busy || draft.stale}
      aria-label={row.cardId+' 保存验收'} onClick={()=>inline.save(row)}>保存验收</Button>
      <Button type="link" size="small" disabled={busy} aria-label={row.cardId+' 重置验收'} onClick={()=>inline.reset(row)}>重置</Button></div>
    {Object.values(draft.errors).filter(Boolean).length>0 && <div role="alert" className="trial-inline-errors">
      {Object.values(draft.errors).filter(Boolean).map(message=><div key={message}>{message}</div>)}</div>}
  </div>
}
