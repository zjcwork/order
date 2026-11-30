import React, {useEffect, useState} from 'react'
import {Modal} from 'antd'
import TrialCardBoard from './TrialCardBoard'
import {TrialNoticeDialog, TrialInspectionDialog, TrialConfirmationDialog, TrialRetryDialog, TrialPrintDialog, TrialBatchDialog} from './TrialCardForms'
import {stageOf} from './workflow'
import {currentInspection} from './trial-cycle'

export default function TrialCards({orders, markForOrder, tab, onTabChange, busy, role, onRole, onOpen, onSave, onSaveBatch, onLab}) {
  const [dialog,setDialog] = useState(null)
  const candidates = orders.filter(order => stageOf(order)==='issue' && !order.trialNotice?.quantity)
  const close = () => setDialog(null)

  // Close outdated forms if the same card was updated in another tab.
  useEffect(() => {
    if (!dialog) return
    const selected = dialog.entries || (dialog.order ? [dialog] : [])
    if (selected.some(({order})=>{
      const latest=orders.find(item=>item.id===order.id)
      return order!==latest && JSON.stringify(order)!==JSON.stringify(latest)
    })) setDialog(null)
  }, [orders,dialog])

  async function save(action,order,fields) {
    const row = await onSave(action,order,fields)
    if (!row) return false
    close()
    if (action==='inspect') onTabChange('confirm')
    if (action==='confirm') onTabChange(fields.result==='通过'?'done':'running')
    if (action==='retry') onTabChange('running')
    return true
  }

  function command(action,order,record) {
    if (busy) return
    if (action==='open') return onOpen(order)
    if (action==='cut') return save('cut',order,{cut:!order.trialNotice?.cut})
    setDialog({action,order,record:record || (order && currentInspection(order))})
  }

  const {action,order,record,entries} = dialog || {}
  async function saveBatch(fields) {
    const kind = action==='pass' || action==='reject' ? 'confirm' : action
    if (!await onSaveBatch(kind,entries,fields)) return false
    close()
    if (action==='inspect') onTabChange('confirm')
    if (action==='pass') onTabChange('done')
    if (action==='reject') onTabChange('running')
    return true
  }
  const props = {busy,order,record,onCancel:close,onSubmit:fields=>save(action,order,fields)}
  const needsProduction = ['confirm','retry','pass','reject'].includes(action) && role!=='生产科'
  return <>
    <TrialCardBoard orders={orders} markForOrder={markForOrder} tab={tab} onTabChange={onTabChange}
      role={role} busy={busy} onCommand={command} onBatch={(kind,rows)=>setDialog({action:kind,entries:rows})}/>
    {action==='notice' && (candidates.length
      ? <TrialNoticeDialog {...props} orders={candidates} markForOrder={markForOrder} onSubmit={(selected,fields)=>save('notice',selected,fields)}/>
      : <Modal open title="新增带布通知" okText="查看颜色审核" onOk={onLab} cancelText="关闭" onCancel={close}>
          <p>当前没有可新增通知的订单。颜色审核通过后，可为尚未开卡的订单发起带布通知。</p></Modal>)}
    {needsProduction && <Modal open title={action==='retry'?'重新带布':'确认验收'} okText="切换至生产科"
      cancelText="取消" onCancel={close} onOk={()=>onRole('生产科')}><p>当前演示岗位为{role}，此项操作由生产科办理。</p></Modal>}
    {entries && action!=='print' && !needsProduction && <TrialBatchDialog {...props} entries={entries}
      action={action} markForOrder={markForOrder} onSubmit={saveBatch}/>}
    {action==='inspect' && !entries && <TrialInspectionDialog {...props}/>}
    {action==='confirm' && !needsProduction && <TrialConfirmationDialog {...props}/>}
    {action==='retry' && !needsProduction && <TrialRetryDialog {...props}/>}
    {action==='print' && <TrialPrintDialog {...props} entries={entries} markForOrder={markForOrder} onPrinted={()=>entries
      ? saveBatch(entries.map(entry=>({recordId:entry.record.id})))
      : save('print',order,{recordId:record.id})}/>}
  </>
}
