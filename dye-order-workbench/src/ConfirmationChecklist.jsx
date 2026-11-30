import React from 'react'
import {Button,Form,Tag} from 'antd'
import {checks,fiberNames,issuesFor} from './confirmation'
import {FiberDirectionDiagram} from './FabricSpecimen'
import {FiberField,BlendInputs} from './WarehouseForms'
import {selectedFibers} from './inbound-catalog'
import {Fields} from './ConfirmationFields'
import ColorDetailsTable from './ColorDetailsTable'
import RequirementCards from './RequirementCards'
import './confirmation.css'

const finishedGroups=checks.filter(group=>['finished','processing','quality'].includes(group.key))
const cardGroups=[
  checks.find(group=>group.key==='basic'),
  {...finishedGroups[0],fields:finishedGroups.flatMap(group=>group.fields),sections:finishedGroups.slice(1)},
]
const colorGroup=checks.find(group=>group.key==='color')
const deliveryGroup=checks.find(group=>group.key==='delivery')

export function SourceFabricInputs({source,values,attempted}) {
  const group=checks[0]
  const sourceKeys=['fabric','width','widthUnit','weight','weightUnit']
  const fields=group.fields.filter(f=>sourceKeys.includes(f.key) && !source[f.key.replace(/Unit$/,'')])
  return <><h3>初录白坯规格</h3><Fields fields={fields} missing={issuesFor(group,values)} context={{attempted}}/></>
}

function FabricFields({group,context,missing,values,onEnterFabric}) {
  const fieldsFor=(...keys)=>keys.map(key=>group.fields.find(f=>f.key===key))
  const incomplete=missing.some(key=>['fabric','width','weight'].includes(key))
  const specimen={...values,warpComposition:fiberNames(values.warp),weftComposition:fiberNames(values.weft)}
  return <FiberDirectionDiagram values={specimen} renderMissing={key=>
    missing.includes(key)?<span className="requirement-missing">未填写</span>:'—'}>
    <div className="confirmation-fabric-inputs">
      <dl className="reported-fabric-specs confirmation-fabric-specs">
        <div><dt>品名</dt><dd>{values.fabric || '未填写'}</dd></div>
        <div><dt>白坯克重</dt><dd>{values.weight>0 ? values.weight+' '+(values.weightUnit || 'g/m²') : '未填写'}</dd></div>
        <div><dt>白坯门幅</dt><dd>{values.width>0 ? values.width+' '+(values.widthUnit || 'cm') : '未填写'}</dd></div>
      </dl>
      <Fields fields={fieldsFor('sizing','edge')} missing={missing} context={context}/>
      <FiberField name="warp" label="经向成分" formatValue={fiberNames}/>
      <FiberField name="weft" label="纬向成分" formatValue={fiberNames}/>
      <Form.Item name="blend" label="总比例"><BlendInputs fibers={selectedFibers(specimen)}/></Form.Item>
      {incomplete && onEnterFabric && <Button type="link" size="small" onClick={onEnterFabric}>录入缺少的白坯规格</Button>}
    </div>
  </FiberDirectionDiagram>
}

function GroupHeading({title,missing,locked}) {
  return <header className="check-panel-title"><h3 className="confirmation-section-title">{title}</h3>
    {missing && <Tag bordered={false} color={missing.length?'default':'green'}>{missing.length?(locked?'资料未齐':'待补 '+missing.length+' 项'):'资料齐全'}</Tag>}
  </header>
}

export default function ConfirmationChecklist({sheetRef,form,values,active,onSelect,attempts=0,locked,disabled,originalReport=false,legacyDue,references,lots,orders,onEnterFabric,onColorChange}) {
  const issues=Object.fromEntries(checks.map(group=>[group.key,issuesFor(group,values)]))
  const cardIssues={...issues,finished:finishedGroups.flatMap(group=>issues[group.key])}
  const deliveryFields=originalReport ? deliveryGroup.fields.filter(field=>field.key==='clientDue') : deliveryGroup.fields
  const context={form,disabled,attempted:attempts>0,references}
  return <section ref={sheetRef} className="confirmation-sheet" aria-label="订单确认资料">
    <section aria-label="白坯与要求">
      <h3 className="confirmation-section-title">白坯与要求</h3>
      <RequirementCards groups={cardGroups} values={values} issues={cardIssues} active={active} onSelect={onSelect} readOnly={disabled}
        renderFields={group=>group.key==='basic'
          ? <FabricFields group={group} context={context} missing={issues.basic} values={values} onEnterFabric={onEnterFabric}/>
          : <div className="finished-requirement-fields">{finishedGroups.map(section=>
            <section key={section.key} aria-label={section.title+'编辑'}>
              <h5>{section.title}</h5>
              <Fields fields={section.fields} missing={issues[section.key]} context={context}/>
            </section>)}</div>}/>
    </section>
    <section className="check-panel requirement-panel" data-check-group="color" aria-label={colorGroup.title}>
      <GroupHeading title={colorGroup.title} missing={originalReport ? undefined : issues.color} locked={locked}/>
      <ColorDetailsTable originalReport={originalReport} validationAttempt={active==='color'?attempts:0} values={values} context={context} onChange={onColorChange} lots={lots} orders={orders}/>
    </section>
    <section className="check-panel requirement-panel" data-check-group="delivery" aria-label={deliveryGroup.title}>
      <GroupHeading title={deliveryGroup.title} missing={originalReport ? undefined : issues.delivery} locked={locked}/>
      <Fields fields={deliveryFields} context={context} missing={issues.delivery}/>
      {legacyDue && <small className="legacy-due">原报单交货日期 {legacyDue}</small>}
    </section>
  </section>
}

