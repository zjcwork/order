import React from 'react'
import {EditOutlined,EyeOutlined} from '@ant-design/icons'

function RequirementSummary({group,values}) {
  const sections=[{key:'specs',title:'成品信息',fields:group.summaryFields},...group.sections]
    .map(section=>({...section,fields:section.fields.map(field=>({...field,
      value:field.formatValue?field.formatValue(values[field.key]):values[field.key],
    })).filter(field=>field.value!=null && String(field.value).trim()!=='')}))
    .filter(section=>section.fields.length)
  return <div className="finished-requirement-summary">
    {sections.map(section=><section className="finished-requirement-section" key={section.key} aria-label={section.title}>
        <h5>{section.title}</h5>
        <dl>{section.fields.map(field=><div key={field.key} className="requirement-value">
          <dt>{field.label}</dt><dd><span className="requirement-data-value">{field.value}</span></dd>
        </div>)}</dl>
    </section>)}
  </div>
}

export default function RequirementCards({groups,values,active,onSelect,readOnly,renderFields,children}) {
  return <div className="requirement-cards">{children}{groups.map(group=>{
    const expanded=group.key==='basic' && active===group.key
    const action=readOnly?'查看':'编辑'
    return <section className={'requirement-card requirement-'+group.key+(expanded?' expanded':'')} key={group.key} data-check-group={group.key} aria-label={group.title}>
      <header><h4>{group.title}</h4>{onSelect && group.key!=='basic' && <button type="button" aria-label={action+group.title} aria-haspopup="dialog" onClick={()=>onSelect(group.key)}>
        {readOnly?<EyeOutlined/>:<EditOutlined/>}{action}</button>}</header>
      {group.key==='basic'?renderFields(group):<RequirementSummary group={group} values={values}/>}
    </section>
  })}</div>
}
