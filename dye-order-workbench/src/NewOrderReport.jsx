import React,{useState} from 'react'
import {Button,DatePicker,Form,Input,InputNumber,Modal,Radio,Select,Tabs} from 'antd'
import {CheckOutlined,EyeOutlined,InboxOutlined} from '@ant-design/icons'
import dayjs from 'dayjs'
import {buildOrderReport,orderTypes} from './order-report'
import ReportLotPicker from './ReportLotPicker'
import {ReportColors,ReportProcessing} from './ReportDetails'
import ReportSummary,{ReportLotTable} from './ReportSummary'
import './new-order-report.css'

const options=values=>values.map(value=>({value,label:value}))
const distinct=values=>[...new Set(values.filter(Boolean))]

function RangeField({label,prefix,unitKey,units,draft,update}) {
  return <Form.Item label={label}>
    <div className="report-range" role="group" aria-label={label}>
      <InputNumber aria-label={label+'最小值'} value={draft[prefix+'Min']} controls={false} min={0} placeholder="最小值" onChange={value=>update(prefix+'Min',value)}/>
      <span>至</span>
      <InputNumber aria-label={label+'最大值'} value={draft[prefix+'Max']} controls={false} min={0} placeholder="最大值" onChange={value=>update(prefix+'Max',value)}/>
      <Select aria-label={label+'单位'} value={draft[unitKey]} options={options(units)} onChange={value=>update(unitKey,value)}/>
    </div>
  </Form.Item>
}

export default function NewOrderReport({initialLot,lots,orders,customers,salesNames,defaultSales,role,onRole,busy,onClose,onSubmit}) {
  const [draft,setDraft]=useState(()=>({
    orderType:'正常订单',client:initialLot?.client,sales:initialLot?.sales||defaultSales,
    allocations:initialLot?[{lotId:initialLot.id}]:[],finishedWidthUnit:'cm',finishedWeightUnit:'g/m²',colors:[],requirements:[],
  }))
  const [picking,setPicking]=useState(!!initialLot)
  const [tab,setTab]=useState('colors')
  const [preview,setPreview]=useState(null)
  const [error,setError]=useState('')
  const canReport=role==='业务跟单员'
  const clientOptions=distinct([...lots.filter(lot=>lot.storedAt).map(lot=>lot.client),...customers])
  const salesOptions=distinct([defaultSales,...salesNames,...lots.map(lot=>lot.sales)])
  const rows=draft.allocations.map(line=>({...lots.find(lot=>lot.id===line.lotId),id:line.lotId,quantity:line.quantity}))
  function update(key,value) {
    setError('')
    setDraft(current=>({...current,[key]:value}))
  }
  function selectClient(client) {
    setDraft(current=>({...current,client,allocations:client===current.client?current.allocations:[]}))
    setError('')
  }
  function previewReport() {
    try {
      setPreview(buildOrderReport(draft,lots,orders))
      setError('')
    } catch(e) {
      setError(e.message)
      if(!draft.colors.length || /颜色|色号|缸数/.test(e.message)) setTab('colors')
    }
  }
  async function submit() {
    if(await onSubmit(draft)) return
    setPreview(null)
    setError('提交未完成，请核对报单资料和批次可用量后重试。')
  }
  const footer=<div className="report-actions">
    {error && <span className="report-error" role="alert">{error}</span>}
    {preview?<><Button disabled={busy} onClick={()=>setPreview(null)}>返回编辑</Button><Button type="primary" loading={busy} icon={<CheckOutlined/>} onClick={submit}>提交报单</Button></>
      :<><Button disabled={busy} onClick={onClose}>取消</Button>{canReport?<Button type="primary" icon={<EyeOutlined/>} onClick={previewReport}>预览并提交</Button>
        :<Button type="primary" onClick={()=>onRole('业务跟单员')}>切换至跟单员办理</Button>}</>}
  </div>
  return <Modal open centered title={preview?'报单预览':'新建订单'} className="new-report-modal"
    width="min(1480px, calc(100vw - 24px))" footer={footer} maskClosable={false} closable={!busy} keyboard={!busy}
    onCancel={()=>{if(!busy)onClose()}}>
    {preview?<ReportSummary report={preview}/>:<Form component="div" layout="vertical" disabled={!canReport||busy} className="new-report-form">
      <section className="report-section"><h3>报色信息</h3>
        <div className="report-header-fields">
          <Form.Item label="订单类型" required><Radio.Group aria-label="订单类型" value={draft.orderType} options={orderTypes} onChange={e=>update('orderType',e.target.value)}/></Form.Item>
          <Form.Item label="业务员" required><Select aria-label="业务员" showSearch value={draft.sales} options={options(salesOptions)} onChange={value=>update('sales',value)} placeholder="选择业务员"/></Form.Item>
          <Form.Item label="客户" required><Select aria-label="客户" showSearch value={draft.client} options={options(clientOptions)} onChange={selectClient} placeholder="选择客户"/></Form.Item>
        </div>
      </section>
      <section className="report-section"><header><h3>坯布信息</h3>
        <Button size="small" disabled={!draft.client||!canReport} icon={<InboxOutlined/>} onClick={()=>setPicking(true)}>{rows.length?'更换订字 / 坯布':'指定坯布库存'}</Button></header>
        <ReportLotTable rows={rows} onRemove={id=>update('allocations',draft.allocations.filter(line=>line.lotId!==id))}
          emptyText={draft.client?'请选择坯布批次并指定用量':'选择客户后可指定坯布库存'}/>
      </section>
      <section className="report-section"><h3>交付要求</h3>
        <div className="report-delivery-grid">
          <RangeField label="成品门幅" prefix="width" unitKey="finishedWidthUnit" units={['cm','英寸','全幅','半幅']} draft={draft} update={update}/>
          <RangeField label="成品克重" prefix="weight" unitKey="finishedWeightUnit" units={['g/m²','g/m']} draft={draft} update={update}/>
          <Form.Item label="期望交期"><DatePicker aria-label="期望交期" value={draft.clientDue?dayjs(draft.clientDue):null} onChange={date=>update('clientDue',date?.format('YYYY-MM-DD'))}/></Form.Item>
          <Form.Item label="缩率"><Input aria-label="缩率" suffix="%" value={draft.shrinkage??''} onChange={e=>update('shrinkage',e.target.value)} placeholder="输入数值或范围"/></Form.Item>
          <Form.Item label="文字缩率"><Input aria-label="文字缩率" value={draft.shrinkageText??''} onChange={e=>update('shrinkageText',e.target.value)} placeholder="填写收缩要求"/></Form.Item>
          <Form.Item label="尺码"><Input aria-label="尺码" suffix="cm" value={draft.finishedSize??''} onChange={e=>update('finishedSize',e.target.value)} placeholder="输入尺码或范围"/></Form.Item>
        </div>
      </section>
      <section className="report-section report-detail-tabs"><Tabs activeKey={tab} onChange={setTab} items={[
        {key:'colors',label:'颜色信息',children:<ReportColors value={draft.colors} onChange={value=>update('colors',value)} orders={orders} client={draft.client}/>},
        {key:'processing',label:'加工信息',children:<ReportProcessing value={draft.requirements} onChange={value=>update('requirements',value)}/>},
      ]}/></section>
    </Form>}
    {picking && canReport && <ReportLotPicker client={draft.client} lots={lots} orders={orders} allocations={draft.allocations}
      onCancel={()=>setPicking(false)} onApply={allocations=>{update('allocations',allocations);setPicking(false)}}/>}
  </Modal>
}
