import React, {useEffect, useState} from 'react'
import {Modal} from 'antd'
import TrialCardBoard from './TrialCardBoard'
import {TrialNoticeDialog, TrialInspectionDialog, TrialConfirmationDialog, TrialRetryDialog, TrialPrintDialog, TrialBatchDialog} from './TrialCardForms'
import {stageOf} from './workflow'
import {trialState} from './trial-cards'
import {currentInspection} from './trial-cycle'
import {owningOrder} from './trial-card-context'
import {pendingProcessReview} from './order-management'
import TrialIssueDialog from './TrialIssueDialog'
import TrialIssuePrintDialog from './TrialIssuePrintDialog'
import TrialCardDetailsDialog from './TrialCardDetailsDialog'

export default function TrialCards({orders, markForOrder, reviewSearchInfo, tab, onTabChange, busy, onOpen, onSave, onSaveBatch, onLab}) {
  const [dialog,setDialog] = useState(null)
  const [printOrder,setPrintOrder] = useState(null)
  const candidates = orders.filter(order => stageOf(order)==='issue' && !order.trialNotice?.quantity)
  const close = () => setDialog(null)

  // Close outdated forms if the same card was updated in another tab.
  useEffect(() => {
    if (!dialog) return
    const selected = dialog.entries || (dialog.order ? [dialog] : [])
    if (selected.some(({order})=>{
      const latest=orders.find(item=>item.id===order.id)
      const original=owningOrder(order)
      return original!==latest && JSON.stringify(original)!==JSON.stringify(latest)
    })) setDialog(null)
  }, [orders,dialog])

  async function save(action,order,fields) {
    const row = await onSave(action,order,fields)
    if (!row) return false
    close()
    if (action==='inspect') onTabChange('confirm')
    if (action==='confirm') onTabChange(fields.result==='通过'?'done':'running')
    if (action==='confirmProcess') onTabChange(row.review?'done':'review')
    if (action==='retry') onTabChange('running')
    if (action==='issue' || action==='issueTrial') onTabChange('running')
    return row
  }

  function command(action,order,record) {
    if (busy) return
    if (action==='details') return onOpen(owningOrder(order),{confirmationDetails:true})
    if (action==='issueTrial') order=owningOrder(order)
    if (action==='open' && trialState(order)!=='notice') return onOpen(order)
    if (action==='open') action='issue'
    if (action==='cut') return save('cut',order,{cut:!order.trialNotice?.cut})
    setDialog({action,order,record:action==='cardDetails' ? record : record || (order && currentInspection(order))})
  }

  const {action,order,record,entries} = dialog || {}
  const reviewing=action==='processReview'
  const confirmingProcess=action==='confirmProcess'
  const review=reviewing ? pendingProcessReview(order) : null
  const processAction=reviewing
    ? trialState(order)==='notice' ? 'issue'
      : review?.method==='直接审核' ? 'approveDirect'
      : review?.label==='待审核' && order.card?.finishedAt ? 'approve' : 'preview'
    : action==='issueTrial' ? 'issue' : action
  async function saveBatch(fields) {
    const kind = action==='pass' || action==='reject' ? 'confirm' : action
    if (!await onSaveBatch(kind,entries,fields)) return false
    close()
    if (action==='inspect') onTabChange('confirm')
    if (action==='pass') onTabChange('done')
    if (action==='reject') onTabChange('running')
    return true
  }
  async function saveConfirmationValues(values, proceed) {
    const saved=await onSave('saveConfirmationValues',order,{recordId:record.id,values})
    if (!saved) return false
    setDialog({action:proceed?'confirmProcess':'confirmCardDetails',order:saved,record:currentInspection(saved)})
    return true
  }
  const props = {busy,order,record,onCancel:close,onSubmit:fields=>save(action,order,fields)}
  return <>
    <TrialCardBoard orders={orders} markForOrder={markForOrder} reviewSearchInfo={reviewSearchInfo} tab={tab} onTabChange={onTabChange}
      onInspect={(order,fields)=>save('inspect',order,fields)} onInspectBatch={async(rows,fields)=>{
        if(!await onSaveBatch('inspect',rows,fields))return false
        onTabChange('confirm')
        return true
      }}
      busy={busy} onCommand={command} onBatch={(kind,rows)=>setDialog({action:kind,entries:rows})}/>
    {action==='notice' && (candidates.length
      ? <TrialNoticeDialog {...props} orders={candidates} markForOrder={markForOrder} onSubmit={(selected,fields)=>save('notice',selected,fields)}/>
      : <Modal open title="新增带布通知" okText="查看颜色审核" onOk={onLab} cancelText="关闭" onCancel={close}>
          <p>当前没有可新增通知的订单。颜色审核通过后，可为尚未开卡的订单发起带布通知。</p></Modal>)}
    {(reviewing || confirmingProcess || processAction==='issue') && <TrialIssueDialog {...props} orders={orders} markForOrder={markForOrder}
      mode={processAction} reviewing={reviewing} reviewStatus={review?.detail || review?.label}
      onSubmit={async(fields,options)=>{
        const saved=await save(action==='issueTrial' ? action : processAction,order,fields)
        if(saved && options?.print)setPrintOrder(saved)
        return saved
      }}/>}
    {printOrder && <TrialIssuePrintDialog order={printOrder} markForOrder={markForOrder} onCancel={()=>setPrintOrder(null)}/>}
    {(action==='cardDetails' || action==='confirmCardDetails') && <TrialCardDetailsDialog
      order={order} record={record} busy={busy} orders={orders} markForOrder={markForOrder} onCancel={close}
      onSaveValues={action==='confirmCardDetails' ? saveConfirmationValues : undefined}
      onConfirm={action==='confirmCardDetails' ? ()=>command('confirmProcess',order,record) : undefined}/>}
    {entries && action!=='print' && <TrialBatchDialog {...props} entries={entries}
      action={action} markForOrder={markForOrder} onSubmit={saveBatch}/>}
    {action==='inspect' && !entries && <TrialInspectionDialog {...props}/>}
    {action==='confirm' && !confirmingProcess && <TrialConfirmationDialog {...props}/>}
    {action==='retry' && <TrialRetryDialog {...props}/>}
    {action==='print' && <TrialPrintDialog {...props} entries={entries} markForOrder={markForOrder} onPrinted={()=>entries
      ? saveBatch(entries.map(entry=>({recordId:entry.record.id})))
      : save('print',order,{recordId:record.id})}/>}
  </>
}
