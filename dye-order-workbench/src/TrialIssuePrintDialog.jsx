import React from 'react'
import {createPortal} from 'react-dom'
import {Button,Modal} from 'antd'
import TrialIssueSummary from './TrialIssueSummary'
import {ProcessDetailTable} from './TrialProcessDetails'
import {currentInspection} from './trial-cycle'

export default function TrialIssuePrintDialog({order,markForOrder,onCancel}) {
  const confirmedSteps=currentInspection(order)?.confirmedSteps
  const sheet=<article><h2>带布工艺卡 {order.card.id}</h2>
    <TrialIssueSummary order={order} marks={markForOrder(order)}/>
    <p>带布负责人 {order.card.owner}　计划完成日期 {order.card.due}</p>
    <ProcessDetailTable recipe={{details:confirmedSteps || order.card.steps}} settingsOnly={Boolean(confirmedSteps)} print/>
  </article>
  return <Modal open title="打印带布工艺卡" width="min(1200px, 96vw)" onCancel={onCancel}
    footer={<><Button onClick={onCancel}>关闭</Button><Button type="primary" onClick={()=>window.print()}>打印</Button></>}>
    {sheet}
    {createPortal(<div className="trial-card-print">{sheet}</div>,document.body)}
  </Modal>
}
