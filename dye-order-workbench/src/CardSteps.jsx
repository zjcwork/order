import React, {useState} from 'react'
import {Button, Checkbox, Form, Input, InputNumber, Modal, Progress, Table, Tag} from 'antd'
import {ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined, EditOutlined, PlusOutlined} from '@ant-design/icons'
import dayjs from 'dayjs'

const textRule = label => [{required: true, whitespace: true, message: '请填写' + label}]
const stamp = time => dayjs(time).format('MM-DD HH:mm')

export function StepPlanFields({captureProgress = false}) {
  return <Form.List name="steps" rules={[{validator: (_, rows) =>
    rows?.length ? Promise.resolve() : Promise.reject(new Error('请至少添加一道工序'))}]}>
    {(fields, {add, remove, move}, {errors}) => <div className="step-plan">
      <div className="step-plan-heading"><strong>工序计划</strong><span>{fields.length} 道工序</span></div>
      {fields.map(({key, name}, index) => <div className="step-plan-row" key={key}>
        <div className="step-plan-tools"><b>工序 {index + 1}</b><div>
          <Button type="text" size="small" aria-label={'上移工序 '+(index+1)} disabled={index===0} icon={<ArrowUpOutlined/>} onClick={()=>move(index,index-1)}/>
          <Button type="text" size="small" aria-label={'下移工序 '+(index+1)} disabled={index===fields.length-1} icon={<ArrowDownOutlined/>} onClick={()=>move(index,index+1)}/>
          <Button type="text" size="small" aria-label={'移除工序 '+(index+1)} disabled={fields.length===1} icon={<DeleteOutlined/>} onClick={()=>remove(name)}/>
        </div></div>
        <div className="step-form-pair">
          <Form.Item name={[name,'name']} label="工序名称" rules={textRule('工序名称')}><Input placeholder="如 染色" maxLength={60}/></Form.Item>
          <Form.Item name={[name,'planned']} label="拟用工艺" rules={textRule('拟用工艺')}><Input.TextArea autoSize={{minRows:1,maxRows:5}} maxLength={1600} placeholder="填写工艺要求或计划参数"/></Form.Item>
        </div>
        {captureProgress && <div className="step-form-pair">
          <Form.Item name={[name,'percent']} label="已完成（%）"><InputNumber min={0} max={100} precision={0} placeholder="0"/></Form.Item>
          <Form.Item name={[name,'actual']} label="已执行的实际工艺" dependencies={[[ 'steps', name, 'percent' ]]} rules={[({getFieldValue})=>({
            validator: (_,value) => getFieldValue(['steps',name,'percent'])===100 && !value?.trim()
              ? Promise.reject(new Error('完成工序须填写实际工艺')) : Promise.resolve()
          })]}><Input.TextArea autoSize={{minRows:1,maxRows:5}} maxLength={2400}/></Form.Item>
        </div>}
      </div>)}
      <Button block type="dashed" icon={<PlusOutlined/>} onClick={()=>add({name:'',planned:''})}>添加工序</Button>
      <Form.ErrorList errors={errors}/>
    </div>}
  </Form.List>
}

function StepReport({step, index, busy, onAct, onClose}) {
  const [form]=Form.useForm()
  async function save(values) {
    if (await onAct('reportStep',{...values,stepId:step.id})) onClose()
  }
  return <Modal open title={'登记工序 '+(index+1)+' · '+step.name} onCancel={onClose} okText="保存工序记录" cancelText="取消" confirmLoading={busy} onOk={()=>form.submit()}>
    <div className="review-basis"><span>本工序拟用工艺</span><strong>{step.planned}</strong></div>
    <Form form={form} layout="vertical" initialValues={{percent:step.percent,actual:step.actual}} onFinish={save}>
      <Form.Item name="percent" label="本工序完成进度（%）" rules={[{type:'integer',required:true,min:step.percent,max:100,message:'请填写 '+step.percent+' 至 100 的整数'}]}>
        <InputNumber min={step.percent} max={100} precision={0}/>
      </Form.Item>
      <Form.Item name="actual" label="本工序实际工艺" dependencies={['percent']} rules={[({getFieldValue})=>({
        validator: (_,value) => getFieldValue('percent')===100 && !value?.trim()
          ? Promise.reject(new Error('请填写完工采用的实际工艺')) : Promise.resolve()
      })]}><Input.TextArea rows={3} maxLength={2400} placeholder="记录实际做法、执行参数或本次调整"/></Form.Item>
    </Form>
  </Modal>
}

function LegacyPlan({card, busy, onAct, onClose}) {
  const [form]=Form.useForm()
  const suggested=card.plannedProcess.split(/\s*(?:→|->|\n)\s*/).filter(Boolean)
  const steps=suggested.map(planned=>({name:suggested.length>1?planned.slice(0,60):'',planned,percent:0}))
  async function save(values) {
    if (await onAct('detailPlan',values)) onClose()
  }
  return <Modal open title="补录旧卡工序明细" width={640} onCancel={onClose} confirmLoading={busy} onOk={()=>form.submit()} okText="保存工序明细" cancelText="取消">
    <p className="legacy-note">原卡已登记「{card.operation} · {card.percent}%」。{card.startedAt?'请按现场情况补录各道工序的进度，保存后按明细重新汇总。':'请核对工序名称与拟用工艺。'}</p>
    <Form layout="vertical" form={form} initialValues={{steps:steps.length?steps:[{}]}} onFinish={save}>
      <StepPlanFields captureProgress={Boolean(card.startedAt)}/>
    </Form>
  </Modal>
}

const differs = step => Boolean(step.actual?.trim()) && step.planned.trim() !== step.actual.trim()

export function StepComparison({card, review, stage, role, onRole, onAct, busy}) {
  const [selected,setSelected]=useState(null)
  const [importing,setImporting]=useState(false)
  const [changesOnly,setChangesOnly]=useState(false)
  const steps=review?.steps || card.steps
  if (!steps) {
    const canImport=['queued','running'].includes(stage)
    return <div className="step-comparison">
      <div className="step-plan-heading"><h4>拟用与实际工艺对照</h4><Tag>旧卡整卡记录</Tag></div>
      <div className="legacy-pair"><div><span>拟用工艺</span><p>{card.plannedProcess}</p></div><div><span>实际工艺</span><p>{review?.process || card.actualProcess || '尚未登记'}</p></div></div>
      {canImport && <Button onClick={()=>role==='生产科'?setImporting(true):onRole('生产科')}>
        {role==='生产科'?'补录工序明细':'切换至生产科补录工序'}
      </Button>}
      {importing && <LegacyPlan card={card} busy={busy} onClose={()=>setImporting(false)} onAct={onAct}/>}
    </div>
  }
  const isReview=stage==='review'||stage==='approved'
  const canReport=stage==='running'&&role==='带布执行'
  const changes=steps.filter(differs).length
  const visible=steps.map((s,i)=>({...s,position:i+1})).filter(s=>!isReview || !changesOnly || differs(s))
  const columns=[
    {title:'工序 / 进度',width:'25%',render:(_,s)=><div className="step-status-cell">
      <div><span className="step-index">{s.position}</span><strong>{s.name}</strong></div>
      <span className={'step-percent '+(s.percent===100?'done':'')}>{s.percent===100?'已完成':s.percent>0?'执行中':'待执行'} · {s.percent}%</span>
      {!isReview && <Progress percent={s.percent} size="small" showInfo={false}/>}
    </div>},
    {title:'拟用工艺',dataIndex:'planned',width:'33%',render:text=><div className="step-text">{text}</div>},
    {title:'实际工艺',render:(_,s)=><div className="step-actual-cell">
      <div className={'step-text'+(s.actual?'':' muted')}>{s.actual || '尚未登记'}</div>
      {isReview && <Tag color={differs(s)?'gold':'green'} bordered={false}>{differs(s)?'有差异':'一致'}</Tag>}
      {s.by && <small>{s.by} · {stamp(s.time)}</small>}
      {canReport && <Button type="link" size="small" icon={<EditOutlined/>} onClick={()=>setSelected(s.id)}>登记</Button>}
    </div>},
  ]
  const index=steps.findIndex(step=>step.id===selected)
  return <div className="step-comparison">
    <div className="step-plan-heading"><h4>{isReview?'工序工艺对照':'工序执行明细'}</h4><span>已完成 {steps.filter(s=>s.percent===100).length} / {steps.length} 道</span></div>
    {isReview && <div className="step-diff-filter"><Checkbox checked={changesOnly} onChange={e=>setChangesOnly(e.target.checked)}>仅看有差异的工序（{changes}）</Checkbox></div>}
    <Table columns={columns} dataSource={visible} rowKey="id" pagination={false} size="small" tableLayout="fixed"
      locale={{emptyText:'所有工序的拟用与实际记录一致'}}/>
    {index>=0 && canReport && <StepReport step={steps[index]} index={index} onClose={()=>setSelected(null)} busy={busy} onAct={onAct}/>}
  </div>
}
