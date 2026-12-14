import React from 'react'
import {fabricRequirementGroups} from './ConfirmationChecklist'
import {FiberDirectionDiagram} from './FabricSpecimen'
import RequirementCards from './RequirementCards'
import './trial-card-details.css'
import './production-review.css'

export default function FlowCardSummary({card,values}) {
  const fields = [
    ['流程卡号',card.number], ['订字',card.mark],
    ['颜色信息',[card.colorType,card.color,card.colorCode].join(' · ')],
    ['预配 / 实配 / 米数',card.quantity || '—'],
  ]
  return <div className="trial-card-details-modal review-summary">
    <RequirementCards groups={fabricRequirementGroups} values={values} readOnly renderFields={()=>
      <FiberDirectionDiagram values={values} renderMissing={()=><span className="requirement-missing">未填写</span>}/>}>
      <section className="requirement-card review-flow" aria-label="流程卡信息">
        <header><h4>流程卡信息</h4></header>
        <div className="finished-requirement-section">
          <dl>{fields.map(([label,value])=><div className="requirement-value" key={label}>
            <dt>{label}</dt><dd><span className="requirement-data-value">{value}</span></dd>
          </div>)}</dl>
        </div>
      </section>
    </RequirementCards>
  </div>
}

