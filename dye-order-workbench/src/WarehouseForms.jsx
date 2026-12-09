import React from 'react'
import {Form, Input, InputNumber, Select, Space} from 'antd'
import InboundSelect from './InboundSelect'
import {selectedFibers,readFiberPercentages,formatFiberPercentages,sizingChoices} from './inbound-catalog'
import FabricSpecimen, {FiberDirectionDiagram} from './FabricSpecimen'
import {readyToStore} from './warehouse'

export const options = values => values.map(value=>({value,label:value}))
const required = label => [{required:true,message:'请填写'+label}]
function TextField({name,label,needed=false,placeholder}) {
  return <Form.Item name={name} label={label} rules={needed?required(label):[]}>
    <Input maxLength={160} placeholder={placeholder}/>
  </Form.Item>
}
function Measure({name,label,suffix,needed=false,min=0.0001}) {
  return <Form.Item name={name} label={label} rules={needed?required(label):[]}>
    <InputNumber min={min} max={999999999} precision={4} addonAfter={suffix} placeholder="输入数值"/>
  </Form.Item>
}

function FabricMeasure({name,label,units}) {
  const id='specimen-'+name
  const isWeight=name==='weight'
  const min=isWeight?1:0.0001
  return <Form.Item label={label} htmlFor={id} required>
    <Space.Compact block>
      <Form.Item name={name} noStyle rules={[
        ...required(label),
        {type:'number',min,max:999999999,message:label+'须大于零，且不超过999999999'},
      ]}><InputNumber id={id} aria-label={label} min={min} max={999999999} precision={isWeight?0:4} placeholder="填写实测值"/></Form.Item>
      <Form.Item name={name+'Unit'} noStyle><Select aria-label={label+'单位'} options={options(units)}/></Form.Item>
    </Space.Compact>
  </Form.Item>
}

function FabricName({choices,label}) {
  return <Form.Item name="fabric" label={label} rules={[{required:true,whitespace:true,message:'请选择或输入'+label}]}><InboundSelect choices={choices} allowNew placeholder="选择或输入品名"/></Form.Item>
}

const fiberOptions = options(['棉','涤纶','锦纶','氨纶','粘胶','莱赛尔','莫代尔','腈纶','丙纶','亚麻','羊毛','桑蚕丝'])

export function FiberField({name,label,formatValue=value=>value,extra}) {
  return <Form.Item name={name} label={label} extra={extra}
    getValueProps={text=>({value:formatValue(text) ? formatValue(text).split('、').map(fiber=>fiber.trim()).filter(Boolean) : []})}
    getValueFromEvent={fibers=>fibers.join('、')}>
    <Select mode="tags" allowClear placeholder="选择成分" options={fiberOptions} tokenSeparators={['、']}/>
  </Form.Item>
}

export function BlendInputs({fibers,value,onChange}) {
  const percentages=readFiberPercentages(value)
  function change(fiber,percent) {
    if (percent!=null && (!Number.isFinite(percent) || percent<0 || percent>100)) return
    const next=new Map(percentages)
    if (percent==null) next.delete(fiber)
    else next.set(fiber,Math.round(percent))
    onChange(formatFiberPercentages(fibers,next))
  }
  return <div role="group" aria-label="总比例" className="inbound-blend-inputs">
    {(!percentages || [...percentages.keys()].some(name=>!fibers.includes(name))) && <small>原总比例 {value}</small>}
    {fibers.length ? fibers.map(fiber=><label key={fiber}>{fiber}
      <InputNumber aria-label={fiber+'比例'} min={0} max={100} precision={0} addonAfter="%"
        value={percentages?.get(fiber) ?? null} onChange={percent=>change(fiber,percent)} placeholder="输入"/>
    </label>) : <small>请先选择经向或纬向成分</small>}
  </div>
}

export function InboundFabricFields({fabrics}) {
  const form=Form.useFormInstance()
  const values=Form.useWatch([],form) ?? form.getFieldsValue()
  return <FiberDirectionDiagram values={values}>
    <div className="inbound-fabric-fields">
      <FabricName label="品名" choices={fabrics}/>
      <FabricMeasure name="weight" label="白坯克重" units={['g/m²','g']}/>
      <FabricMeasure name="width" label="白坯门幅" units={['cm','英寸']}/>
      <Form.Item name="sizing" label="浆料">
        <InboundSelect choices={sizingChoices} allowClear placeholder="请选择浆料"/>
      </Form.Item>
      <Form.Item name="edge" label="丙纶边">
        <InboundSelect choices={['是','否']} allowClear placeholder="请选择"/>
      </Form.Item>
      <FiberField name="warpComposition" label="经向成分"/>
      <FiberField name="weftComposition" label="纬向成分"/>
      <Form.Item name="blend" label="总比例"><BlendInputs fibers={selectedFibers(values)}/></Form.Item>
    </div>
  </FiberDirectionDiagram>
}

export function SupplementFields({customers,fabrics}) {
  const form=Form.useFormInstance()
  const values=Form.useWatch(values=>values,{form,preserve:true})||form.getFieldsValue(true)
  const ready=readyToStore(values)
  const focusField=name=>form.scrollToField(name,{block:'nearest',focus:true})
  return <div className="specimen-workspace">
    <FabricSpecimen values={values} onEdit={focusField}/>
    <div className="specimen-form">
      <section><h3>布面参数</h3><div className="wh-grid">
        <FabricName label="确认品名" choices={fabrics}/>
        <TextField name="spec" label="规格" placeholder="填写坯布规格"/>
        <FabricMeasure name="width" label="白坯门幅" units={['cm','英寸']}/>
        <FabricMeasure name="weight" label="白坯克重" units={['g/m²','g']}/>
      </div></section>
      <section><h3>经纬与成分</h3><div className="wh-grid">
        <TextField name="warp" label="经纱支数" placeholder="如 32S"/>
        <TextField name="weft" label="纬纱支数" placeholder="如 40S"/>
        <div className="specimen-wide"><TextField name="composition" label="成分构成" placeholder="如 65% 涤、35% 棉"/></div>
      </div></section>
      <section><h3>仓储资料</h3><div className="wh-grid">
        <div className="specimen-wide"><Form.Item name="client" label="客户" rules={required('客户')}>
          <InboundSelect choices={customers} placeholder="请选择左订字"/>
        </Form.Item></div>
        <TextField name="mark" label="订字"/><TextField name="location" label="库位"/>
      </div></section>
      <p className={'specimen-status'+(ready?' is-ready':'')} role="status">{ready?'客户、品名、门幅和克重已齐，可保存后办理入库。':'请填写必填的客户、品名、门幅和克重，资料齐全后可入库。'}</p>
    </div>
  </div>
}

export function ReturnFields({lot,available}) {
  return <><div className="wh-facts"><span>坯布批次 <b>{lot.id}</b></span><span>可退数量 <b>{available} {lot.unit}</b></span></div>
    <Measure name="quantity" label="退仓数量" suffix={lot.unit} needed/><TextField name="reason" label="退仓原因" needed/></>
}
