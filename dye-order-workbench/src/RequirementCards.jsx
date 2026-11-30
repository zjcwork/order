import React from 'react'
import {EditOutlined,EyeOutlined,ShrinkOutlined,UpOutlined} from '@ant-design/icons'
import {SwatchCanvases} from './FabricSpecimen'

function SummaryValue({field,values,missing}) {
  const value=field.formatValue?field.formatValue(values[field.key]):values[field.key]
  if(value==null || String(value).trim()==='') {
    return missing?<span className="requirement-missing">未填写</span>:<span className="requirement-empty">未填写</span>
  }
  return value
}

function FinishedRequirementsDiagram({fields,values,missing}) {
  function labeledValue(key) {
    const field=fields.find(item=>item.key===key)
    return <><span className="fiber-value-label">{field.label}：</span>
      <SummaryValue field={field} values={values} missing={missing.includes(key)}/></>
  }
  return <figure className="fiber-directions" aria-label="成品要求示意图">
    <div className="fiber-direction-stage">
      <div className="fiber-preview-values">
        <ul><li>{labeledValue('finishedWeight')}</li><li>{labeledValue('finishedSize')}</li></ul>
        <ul><li>{labeledValue('shrinkageText')}</li></ul>
      </div>
      <div className="fiber-direction-swatch finished-swatch">
        <SwatchCanvases warpPitch={4.5} weftPitch={6}/>
        <div className="finished-shrinkage">
          <div className="fiber-annotation"><ShrinkOutlined/><span>{labeledValue('shrinkage')}</span></div>
        </div>
        <div className="width-ruler fiber-width"><i/><span>{labeledValue('finishedWidth')}</span><i/></div>
      </div>
    </div>
  </figure>
}

function RequirementSummary({group,values,missing}) {
  if(group.key==='finished') return <div className="finished-requirement-summary">
    <FinishedRequirementsDiagram fields={group.fields} values={values} missing={missing}/>
    <div className="finished-requirement-details">
      {group.sections.map(section=><section className="finished-requirement-section" key={section.key} aria-label={section.title}>
        <h5>{section.title}</h5>
        <RequirementSummary group={section} values={values} missing={missing}/>
      </section>)}
    </div>
  </div>
  return <dl>{group.fields.map(field=><div key={field.key} className={'requirement-value value-'+field.key}>
    <dt>{field.label}</dt>
    <dd><SummaryValue field={field} values={values} missing={missing.includes(field.key)}/></dd>
  </div>)}</dl>
}

export default function RequirementCards({groups,values,issues,active,onSelect,readOnly,renderFields}) {
  return <div className="requirement-cards">{groups.map(group=>{
    const expanded=active===group.key
    const action=expanded?'收起':readOnly?'查看':'编辑'
    return <section className={'requirement-card requirement-'+group.key+(expanded?' expanded':'')} key={group.key} data-check-group={group.key} aria-label={group.title}>
      <header><h4>{group.title}</h4>{onSelect && group.key!=='basic' && <button type="button" aria-label={action+group.title} aria-expanded={expanded} onClick={()=>onSelect(expanded?'overview':group.key)}>
        {expanded?<UpOutlined/>:readOnly?<EyeOutlined/>:<EditOutlined/>}{action}</button>}</header>
      {expanded || group.key==='basic'?renderFields(group):<RequirementSummary group={group} values={values} missing={issues[group.key]}/>}
    </section>
  })}</div>
}
