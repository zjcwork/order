import React,{useEffect,useMemo,useState} from 'react'
import {Form} from 'antd'
import ConfirmationChecklist from './ConfirmationChecklist'
import {reportedFabricSpecs} from './confirmation'
import {getFields} from './data'

export default function OrderReviewInfo({order,orders,lots}) {
  const [form]=Form.useForm()
  const [active,setActive]=useState('overview')
  const values=useMemo(()=>({
    referenceMark:order.original?.referenceMark,
    ...getFields(order),
    ...reportedFabricSpecs(order),
  }),[order])
  const original=order.original || order
  const legacyDue=original.checkVersion ? undefined : original.due

  useEffect(()=>{form.resetFields()},[form,values])

  return <Form form={form} name="managed-order-review" className="order-form managed-review-form"
    layout="vertical" initialValues={values} disabled>
    <ConfirmationChecklist compactReview form={form} order={order} values={values} active={active} onSelect={setActive}
      lots={lots} orders={orders} legacyDue={legacyDue} disabled/>
  </Form>
}
