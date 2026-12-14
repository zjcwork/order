import React from 'react'
import {Button,Form,Modal} from 'antd'
import {checks,fiberNames,issuesFor,originalWarpNotice} from './confirmation'
import {FiberDirectionDiagram} from './FabricSpecimen'
import {FiberField,BlendInputs} from './WarehouseForms'
import {selectedFibers} from './inbound-catalog'
import {Fields} from './ConfirmationFields'
import {ReportProcessing} from './ReportDetails'
import {orderProcessingRows,processingFields,processingRequirements} from './order-report'
import ColorDetailsTable,{RemainingStock} from './ColorDetailsTable'
import OrderReferenceMark from './OrderReferenceMark'
import RequirementCards from './RequirementCards'
import './confirmation.css'

const finishedGroups=checks.filter(group=>['finished','processing'].includes(group.key))
export const fabricRequirementGroups=[
  checks.find(group=>group.key==='basic'),
  {...finishedGroups[0],fields:finishedGroups.flatMap(group=>group.fields),
    summaryFields:finishedGroups[0].fields,sections:finishedGroups.slice(1)},
]
const colorGroup=checks.find(group=>group.key==='color')
const deliveryGroup=checks.find(group=>group.key==='delivery')

function FabricFields({group,context,missing,values,source,warpNotice,compactReview}) {
  const fieldsFor=(...keys)=>keys.map(key=>group.fields.find(f=>f.key===key))
  const specs=[
    ['fabric','品名',values.fabric],
    ['weight','白坯克重',values.weight>0 && values.weight+' '+(values.weightUnit || 'g/m²')],
    ['width','白坯门幅',values.width>0 && values.width+' '+(values.widthUnit || 'cm')],
  ]
  const specimen={...values,warpComposition:fiberNames(values.warp),weftComposition:fiberNames(values.weft)}
  if (compactReview) {
    const facts=[
      ...specs, ['sizing','浆料',values.sizing], ['edge','丙纶边',values.edge],
      ['warp','经向成分',specimen.warpComposition], ['weft','纬向成分',specimen.weftComposition],
      ['blend','总比例',values.blend || values.composition],
    ]
    return <div className="review-fabric-summary">
      <FiberDirectionDiagram values={specimen} renderMissing={()=> <span className="requirement-missing">未填写</span>}>
        <dl>{facts.map(([key,label,value])=><div key={key}>
          <dt>{label}</dt><dd>{value || '—'}
            {key==='warp' && warpNotice!=null && <small className="warp-change-note">原始报单：{warpNotice}</small>}
          </dd>
        </div>)}</dl>
      </FiberDirectionDiagram>
    </div>
  }
  return <FiberDirectionDiagram values={specimen} renderMissing={key=>
    missing.includes(key)?<span className="requirement-missing">未填写</span>:'—'}>
    <div className="confirmation-fabric-inputs">
      <div className="reported-fabric-specs confirmation-fabric-specs">
        {specs.map(([key,label,value])=>key!=='weight' && source && !source[key]
          ? <Fields key={key} fields={key==='fabric'?fieldsFor(key):fieldsFor(key,key+'Unit')} missing={missing} context={context}/>
          : <dl key={key}><dt>{label}</dt><dd>{value || '未填写'}</dd></dl>)}
      </div>
      <Fields fields={fieldsFor('sizing','edge')} missing={missing} context={context}/>
      <FiberField name="warp" label={warpNotice===null?'经向成分':<span className="warp-change-note">经向成分</span>} formatValue={fiberNames}
        extra={warpNotice===null?undefined:<span className="warp-change-note" role="status">原始报单：{warpNotice}</span>}/>
      <FiberField name="weft" label="纬向成分" formatValue={fiberNames}/>
      <Form.Item name="blend" label="总比例"><BlendInputs fibers={selectedFibers(specimen)}/></Form.Item>
    </div>
  </FiberDirectionDiagram>
}

function GroupHeading({title,children}) {
  return <header className="check-panel-title"><h3 className="confirmation-section-title">{title}</h3>
    {children}
  </header>
}

function FinishedRequirementsModal({values,disabled,attempted,onApply,onClose}) {
  const [draft]=Form.useForm()
  const fields=fabricRequirementGroups[1].fields
  const initial={...Object.fromEntries(fields.map(({key})=>[key,values[key]])),requirements:values.requirements}
  const current=Form.useWatch(data=>data,{form:draft,preserve:true}) || initial
  return <Modal open title={disabled?'查看成品要求':'编辑成品要求'} width={1060} onCancel={onClose}
    styles={{body:{maxHeight:'70dvh',overflowY:'auto'}}} okText="保存" cancelText="取消"
    onOk={()=>onApply(draft.getFieldsValue(true))}
    footer={disabled?<Button disabled={false} onClick={onClose}>关闭</Button>:undefined}>
    <Form name="finished-requirements" layout="vertical" form={draft} initialValues={initial} disabled={disabled}
      className="finished-requirement-fields">
      {finishedGroups.map(section=><section key={section.key} aria-label={section.title}>
        <h5>{section.key==='finished'?'成品信息':section.title}</h5>
        {section.key==='processing'
          ? <ReportProcessing value={orderProcessingRows(current)} disabled={disabled} onChange={rows=>{
            draft.setFieldsValue({...Object.fromEntries(Object.values(processingFields).map(key=>[key,null])),
              ...processingRequirements(rows)})
          }}/>
          : <Fields fields={section.fields} missing={issuesFor(section,current)} context={{form:draft,disabled,attempted}}/>}
      </section>)}
    </Form>
  </Modal>
}

export default function ConfirmationChecklist({sheetRef,compactReview=false,form,order,values,active,onSelect,attempts=0,disabled,originalReport=false,legacyDue,references,lots,orders,fabricSource,onColorChange}) {
  const issues=Object.fromEntries(checks.map(group=>[group.key,issuesFor(group,values)]))
  const deliveryFields=deliveryGroup.fields.filter(field=>originalReport ? field.key==='clientDue' : field.key!=='reportedAt')
  const context={form,disabled,attempted:attempts>0,references,canEditTrialMeters:order.status!=='已确认'}
  return <section ref={sheetRef} className="confirmation-sheet" aria-label="订单确认资料">
    <section aria-label="白坯与要求">
      <RequirementCards groups={fabricRequirementGroups} values={values} active={active} onSelect={onSelect} readOnly={disabled}
        renderFields={group=><FabricFields compactReview={compactReview} group={group} context={context} missing={issues.basic} values={values} source={fabricSource}
          warpNotice={originalReport?null:originalWarpNotice(order,values.warp)}/>}/>
      {active==='finished' && <FinishedRequirementsModal values={values} disabled={disabled} attempted={attempts>0}
        onApply={changes=>{form.setFieldsValue(changes);onSelect('overview')}} onClose={()=>onSelect('overview')}/>}
    </section>
    <section className="check-panel requirement-panel" data-check-group="color" aria-label={colorGroup.title}>
      <GroupHeading title={colorGroup.title}>
        <OrderReferenceMark order={order} values={values} form={form} lots={lots} orders={orders} disabled={disabled}/>
        <RemainingStock values={values} lots={lots} orders={orders}/>
      </GroupHeading>
      <ColorDetailsTable originalReport={originalReport} validationAttempt={active==='color'?attempts:0} values={values} context={context} onChange={onColorChange}/>
    </section>
    <section className="check-panel requirement-panel" data-check-group="delivery" aria-label={deliveryGroup.title}>
      <GroupHeading title={deliveryGroup.title}/>
      <Fields fields={deliveryFields} context={context} missing={issues.delivery}/>
      {legacyDue && <small className="legacy-due">原报单交货日期 {legacyDue}</small>}
    </section>
  </section>
}

