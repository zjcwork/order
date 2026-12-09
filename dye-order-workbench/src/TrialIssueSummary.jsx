import React from 'react'
import {checks,fiberNames,orderColors,reportedFabricSpecs,reportTime} from './confirmation'
import {orderProcessingRows} from './order-report'
import {FiberDirectionDiagram} from './FabricSpecimen'

const show=value=>value==null || value===''?'未填写':value
const measure=(value,unit)=>value>0?value+' '+unit:'未填写'
function SummaryFields({items,className=''}) {
  return <dl className={'trial-summary-fields '+className}>{items.map(([label,value],index)=>
    <div key={index}><dt>{label}</dt><dd className={value==null || value===''?'is-empty':undefined}>{show(value)}</dd></div>)}</dl>
}
export default function TrialIssueSummary({order,marks,minimalHeader=false}) {
  const specs=reportedFabricSpecs(order)
  const colors=orderColors(order)
  const values={...order,...specs}
  const processing=orderProcessingRows(order)
  const finished=checks.find(group=>group.key==='finished')
  const finishedFields=finished.fields.filter(field=>['finishedWidth','finishedWeight','shrinkage'].includes(field.key) ||
    String(values[field.key] ?? '').trim())
  const specimen={...values,blend:values.blend || values.composition,warpComposition:fiberNames(values.warp),weftComposition:fiberNames(values.weft)}
  return <section className="trial-issue-summary" aria-label="订单确认信息">
    <div className="trial-issue-meta"><strong>{marks?.join(' / ') || order.mark || order.id}</strong>
      {!minimalHeader && <>
      <span>客户 {show(order.client)}</span><span>报单时间 {show(reportTime(order))}</span>
      <span>色号 {show(colors.map(line=>line.colorCode).filter(Boolean).join(' / '))}</span>
      <span>颜色 {show(colors.map(line=>line.color).filter(Boolean).join(' / '))}</span>
      <span>带布数量 {measure(order.trialNotice?.quantity,order.trialNotice?.unit || '米')}</span>
      <span>{order.trialNotice?.cut?'已切布':'未切布'}</span></>}
    </div>
    <section className="trial-merged-information" aria-label="白坯信息、加工要求与成品要求">
      <section className="trial-information-column trial-information-fabric" aria-label="白坯信息">
        <h4>白坯信息</h4>
        <FiberDirectionDiagram values={specimen} renderMissing={()=>
          <span className="requirement-missing">未填写</span>}/>
      </section>
      <section className="trial-information-column" aria-label="加工要求"><h4>加工要求</h4>
        <SummaryFields items={processing.length ? processing.map(row=>[row.category || '加工要求',
          [row.indicator,row.content].filter(Boolean).join(' · ')]) : [['加工要求',null]]}/>
      </section>
      <section className="trial-information-column" aria-label="成品要求"><h4>成品要求</h4>
        <SummaryFields items={finishedFields.map(field=>[field.label,values[field.key]])}/>
      </section>
    </section>
    {order.note && <div className="trial-issue-requirements"><strong>备注</strong><span>{order.note}</span></div>}
    {!minimalHeader && order.trialNotice?.note && <div className="trial-issue-requirements"><strong>带布要求</strong><span>{order.trialNotice.note}</span></div>}
  </section>
}
