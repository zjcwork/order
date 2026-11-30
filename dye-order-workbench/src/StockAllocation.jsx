import React from 'react'
import {Button,Form,InputNumber,Select} from 'antd'
import {DeleteOutlined,PlusOutlined} from '@ant-design/icons'
import {balance} from './warehouse'

export default function StockAllocation({values,lots,orders,order,disabled}) {
  const others=orders.filter(o=>o.id!==order?.id)
  const selected=values.allocations||[]
  const matching=lots.filter(l=>l.storedAt && l.client===values.client && l.fabric===values.fabric)
  function candidates(index) {
    return matching.filter(l=>(balance(l,others).available>0 || selected[index]?.lotId===l.id) &&
      !selected.some((line,i)=>i!==index && line?.lotId===l.id)).map(l=>({
      value:l.id,label:[l.id,l.mark,l.location,'可配 '+balance(l,others).available+' '+l.unit].filter(Boolean).join(' · ')
    }))
  }
  return <section className="wh-allocation"><h5>报单领用批次</h5><Form.List name="allocations">{(fields,{add,remove})=><>
    {fields.map(({key,name})=>{
      const line=selected[name]||{},lot=lots.find(l=>l.id===line.lotId),fixed=disabled||!!line.settledAt
      return <div className="wh-allocation-line" key={key}><Form.Item name={[name,'lotId']} label="坯布批次"><Select disabled={fixed} showSearch optionFilterProp="label" options={candidates(name)} placeholder="选择同客户、同品名的批次"/></Form.Item>
        <Form.Item name={[name,'quantity']} label="报单用量"><InputNumber disabled={fixed} min={0.0001} precision={4} addonAfter={lot?.unit||'单位'}/></Form.Item>
        {!fixed&&<Button type="text" aria-label="移除领用批次" icon={<DeleteOutlined/>} onClick={()=>remove(name)}/>}</div>
    })}
    {!disabled&&<Button type="dashed" size="small" icon={<PlusOutlined/>} onClick={()=>add({})}>选择领用批次</Button>}
  </>}</Form.List><p className="muted">{!disabled && !matching.length?'先填写与入库记录一致的客户和品名，或从库存管理选择批次报单。':'保存报单时按批次锁定可用数量。'}</p></section>
}
