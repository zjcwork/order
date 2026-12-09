import React,{useMemo,useState} from 'react'
import {Button} from 'antd'
import {CloseOutlined,SearchOutlined} from '@ant-design/icons'
import {reportTime} from './confirmation'
import {referenceMarksFor,referenceOrderFor,referenceReportInterval} from './order-query'
import ReferenceOrderPicker from './ReferenceOrderPicker'

export default function OrderReferenceMark({order,values,form,orders,lots,disabled}) {
  const [open,setOpen]=useState(false)
  const {referenceMark,referenceMarkOrderId,referenceMarkColorCode}=values
  const {linked}=useMemo(()=>referenceMarksFor(order,orders,lots),[order,orders,lots])
  const source=useMemo(()=>referenceOrderFor(order.id,{referenceMark,referenceMarkOrderId},orders,lots),
    [order.id,referenceMark,referenceMarkOrderId,orders,lots])
  const currentTime=reportTime({...order,...values}) || reportTime(order.original || {})
  const sourceTime=source && (reportTime(source) || reportTime(source.original || {}))
  const interval=referenceReportInterval(currentTime,sourceTime)
  const label=referenceMark?[referenceMark,referenceMarkColorCode].filter(Boolean).join(' · '):linked.join(' / ')

  function updateReference(row) {
    form.setFieldsValue({
      referenceMark:row?.mark || null,
      referenceMarkOrderId:row?.order.id || null,
      referenceMarkColorCode:row?.colorCode || null,
    })
    setOpen(false)
  }

  return <div className="color-reference-mark">
    <span>参考订字</span>
    {disabled ? <strong>{label || '—'}</strong> : <>
      <Button size="small" icon={<SearchOutlined/>} aria-label="选择参考订字" aria-haspopup="dialog"
        onClick={()=>setOpen(true)}>{label || '选择参考订字'}</Button>
      {referenceMark && <Button size="small" type="text" icon={<CloseOutlined/>}
        aria-label="清除参考订字" title="清除参考订字" onClick={()=>updateReference(null)}/>}
    </>}
    {referenceMark && <span className={interval?.overSixMonths?'reference-interval is-overdue':'reference-interval'}
      title={sourceTime?'参考报单时间 '+sourceTime:undefined}>{interval?'间隔 '+interval.text:'间隔未知'}</span>}
    {open && <ReferenceOrderPicker orderId={order.id} orders={orders} lots={lots} requireMark disabled={disabled}
      selectedOrderId={referenceMarkOrderId} selectedColorCode={referenceMarkColorCode} selectedMark={referenceMark}
      onChoose={updateReference} onClose={()=>setOpen(false)}/>}
  </div>
}
