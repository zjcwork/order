import { orderColors } from './confirmation'
import React, { useState } from 'react'
import { Alert, AutoComplete, Button, DatePicker, Form, Input, InputNumber, Modal, Progress, Segmented, Steps, Tag } from 'antd'
import { AuditOutlined, CheckCircleOutlined, ExperimentOutlined, FileTextOutlined, SwapOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import { dyeOptions, labColorValues, stages, stageOf, overdue, stepsComplete } from './workflow'
import {trialState} from './trial-cards'
import { Swatch } from './Graphics'
import { StepComparison, StepPlanFields } from './CardSteps'

export const staff = {
  '业务跟单员': '林晓',
  '化验室': '陈宁',
  '生产科': '周岚',
  '带布执行': '沈悦',
}

const required = (label) => [{ required: true, message: '请填写' + label }]
const format = value => dayjs(value).format('MM-DD HH:mm')
const operationNames = ['前处理', '染色', '水洗', '后整理', '定型', '检验']
const options = values => values.map(value => ({ value }))

export function StageBadge({ order }) {
  const stage = stages[stageOf(order)]
  return stage ? <Tag className="flow-tag" color={stage.color} bordered={false}>{stage.label}</Tag> : null
}

function Fact({ label, children, wide }) {
  return <div className={wide ? 'wide' : ''}><dt>{label}</dt><dd>{children || '—'}</dd></div>
}

export function CardProgress({ card }) {
  if (!card) return <span className="muted">尚未开卡</span>
  return <div className="card-progress">
    <span>{card.operation}<b>{card.percent}%</b></span>
    <Progress percent={card.percent} showInfo={false} size="small" strokeColor={card.finishedAt ? '#339b79' : '#6679e7'}/>
  </div>
}

function CardDetail({ order, stage, role, onRole, onAct, busy }) {
  const card = order.card
  return <section className="flow-record">
    <div className="flow-record-title"><h3><FileTextOutlined/> 带布卡</h3><b>{card.id}</b></div>
    <div className="card-overview"><CardProgress card={card}/>{overdue(card) && <Tag color="volcano">带布已超期</Tag>}</div>
    <dl className="flow-facts">
      <Fact label="带布负责人">{card.owner}</Fact>
      <Fact label="计划完成">{card.due}</Fact>
      {card.legacy && <Fact label="旧卡原始记录" wide>{card.legacy.operation} · {card.legacy.percent}% · {card.legacy.plannedProcess}</Fact>}
      {card.reworkNote && !card.finishedAt && <Fact label="上次退回原因" wide>{card.reworkNote}</Fact>}
      {card.finishedAt && <>
        <Fact label="带布结果" wide>{card.result}</Fact>
        <Fact label="完工时间">{format(card.finishedAt)}</Fact>
      </>}
    </dl>
    <StepComparison card={card} review={order.review} stage={stage} role={role} onRole={onRole} onAct={onAct} busy={busy}/>
  </section>
}

function ActionForm({ order, stage, onAct, busy }) {
  const [mode, setMode] = useState('progress')
  const [returning, setReturning] = useState(false)
  const [note, setNote] = useState('')
  const card = order.card
  const colors=orderColors(order)
  const reviewedColors=colors.map((line,i)=>labColorValues(order,line,i))
  const dyes=reviewedColors.map(line=>line.dye)
  const detailed = Boolean(card?.steps)
  const canFinish = !detailed || stepsComplete(card.steps)
  const command = { lab: 'labPass', issue: 'issue', queued: 'start', running: detailed ? 'finish' : mode, review: 'approve' }[stage]
  const primary = { labPass: '审色通过，转生产科', issue: '开立带布卡', start: '开始带布', progress: '保存进度', finish: card?.requiresAcceptance || card?.inspections?.length ? '登记完工，提交验收' : '登记完工，提交工艺审核', approve: '通过工艺审核' }[command]
  async function submit(values) {
    const fields = { ...values }
    if (values.due) fields.due = values.due.format('YYYY-MM-DD')
    await onAct(command, fields)
  }
  async function submitReturn() {
    const success = await onAct(stage === 'lab' ? 'labReturn' : 'rework', { note })
    if (success) setReturning(false)
  }
  return <>
    {stage === 'running' && !detailed && <Segmented value={mode} onChange={setMode} options={[{ label: '更新进度', value: 'progress' }, { label: '登记完工', value: 'finish' }]}/>}
    <Form key={command} layout="vertical" className="flow-form" onFinish={submit} initialValues={{
      dye:dyes[0],dyes,
      owner: staff['带布执行'], due: dayjs(order.due), steps: [{name: '染色', planned: order.process || ''}],
      operation: card?.operation === '已开始' ? undefined : card?.operation, percent: card?.percent,
    }}>
      {stage === 'lab' && <>
        {reviewedColors.map((line,i)=><Form.Item key={i} name={colors.length===1?'dye':['dyes',i]} label={colors.length===1?'审核染料类型':[line.color,line.colorCode,'染料类型'].join(' · ')} rules={required('染料类型')}>
          <AutoComplete options={options(dyeOptions)} placeholder="选择或输入染料类型，可填写组合染料"/>
        </Form.Item>)}
        <Form.Item name="note" label="颜色审核意见"><Input.TextArea rows={2} maxLength={500} placeholder="记录色光、来样或对色要求"/></Form.Item>
      </>}
      {stage === 'issue' && <>
        <div className="form-grid">
          <Form.Item name="owner" label="带布负责人" rules={required('负责人')}><Input maxLength={40}/></Form.Item>
          <Form.Item name="due" label="计划完成日期" rules={required('计划完成日期')}><DatePicker style={{ width: '100%' }}/></Form.Item>
        </div>
        <div className="form-grid">{colors.map((line,i)=><Form.Item key={i} name={['scheduledVats',i]} initialValue={line.scheduledVatNo}
          label={(line.colorCode||'色号 '+(i+1))+' · 排产缸号'}><Input maxLength={240} placeholder="填写排产缸号（选填）"/></Form.Item>)}</div>
        <StepPlanFields/>
      </>}
      {command === 'progress' && <div className="form-grid">
        <Form.Item name="operation" label="当前工序" rules={required('当前工序')}><AutoComplete options={options(operationNames)} placeholder="选择或输入工序"/></Form.Item>
        <Form.Item name="percent" label="完成进度（%）" rules={required('进度')}><InputNumber min={card.percent} max={99} precision={0}/></Form.Item>
      </div>}
      {command === 'finish' && <>
        {!detailed && <Form.Item name="actualProcess" label="带布卡实际工艺" rules={required('实际工艺')}><Input.TextArea rows={3} maxLength={2400} placeholder="按实际执行顺序填写工艺路线及调整"/></Form.Item>}
        {detailed && !canFinish && <p className="legacy-note">请在上方逐道登记工序进度与实际工艺。全部工序完成后可登记完工。</p>}
        <Form.Item name="result" label="带布结果" rules={required('带布结果')}><Input.TextArea rows={2} maxLength={1600} disabled={!canFinish} placeholder="记录色光、手感及其他完工结果"/></Form.Item>
      </>}
      {stage === 'review' && <>
        <div className="review-basis"><span>审核依据</span><strong>{card.id} · {detailed ? card.steps.length + ' 道工序已完成' : '原卡已完工'}</strong></div>
        <Form.Item name="note" label="工艺审核意见"><Input.TextArea rows={2} maxLength={600} placeholder="记录审核意见"/></Form.Item>
      </>}
      <div className="flow-actions">
        {(stage === 'lab' || stage === 'review') && <Button disabled={busy} onClick={() => setReturning(true)}>{stage === 'lab' ? '退回补充' : '退回原卡复做'}</Button>}
        <Button loading={busy} disabled={command==='finish' && !canFinish} type="primary" htmlType="submit">{primary}</Button>
      </div>
    </Form>
    <Modal open={returning} title={stage === 'lab' ? '退回跟单员补充' : '退回原带布卡复做'} onCancel={() => setReturning(false)} okText="确认退回" cancelText="取消" onOk={submitReturn} confirmLoading={busy} okButtonProps={{ disabled: !note.trim() }}>
      <label>退回原因<Input.TextArea autoFocus value={note} maxLength={600} rows={3} onChange={e => setNote(e.target.value)} placeholder="说明需要补充或复做的内容"/></label>
    </Modal>
  </>
}

export default function OrderFlow({ order, role, onRole, onAct, onTrialQueue, busy }) {
  const stage = stageOf(order)
  const current = stages[stage]
  const lab = order.lab
  const quality = trialState(order)
  const titles = { lab: '颜色与染料审核', issue: '生产科开带布卡', queued: '开始执行带布', running: order.card?.steps ? '带布完工登记' : '登记带布进度', review: '生产科工艺审核' }
  return <div className="order-flow">
    <Steps current={current.step} size="small" responsive={false} labelPlacement="vertical" items={['化验室审色', '生产科开卡', '带布执行', '工艺审核'].map(title => ({ title }))}/>
    <section className="flow-record">
      <div className="flow-record-title"><h3><ExperimentOutlined/> 颜色与染料</h3>{lab?.decision === '通过' && <Tag color="green" bordered={false}>化验室已审</Tag>}</div>
      {orderColors(order).map((line,i)=>{
        const reviewed=labColorValues(order,line,i)
        return <div className="flow-shade" key={i}><Swatch shade={reviewed.shade}/><div><strong>{reviewed.color}</strong><small>{[line.colorCode,reviewed.depth].filter(Boolean).join(' · ')}</small></div>
        <span>{order.fabric}<small>{[order.warp,order.weft,order.blend].filter(Boolean).join(' / ')||order.composition}</small></span>
        {reviewed.sampleType==='抄样' && <div><small>参照订单 {reviewed.copyOrderId || '待选择'}</small><small>参照色号 {reviewed.copyColorCode || '待选择'}</small></div>}
        <div>{line.requestedDye && <small>报单建议染料 {line.requestedDye}</small>}{line.matchRef && <small>对色依据 {line.matchRef}</small>}{line.referenceOrder && <small>参考订单 {line.referenceOrder}</small>}{line.colorNote && <small>颜色备注 {line.colorNote}</small>}{lab?.colors?.[i] && <small>已审染料 {lab.colors[i].dye}</small>}{reviewed.needsTrial && <small>是否需要带布 {reviewed.needsTrial}{reviewed.needsTrial==='是' && (reviewed.trialMeters>0?' · '+reviewed.trialMeters+' 米':' · 米数待填')}</small>}{reviewed.meterSample && <small>米样 {reviewed.meterSample}</small>}</div></div>})}
      {lab?.decision === '通过' && <dl className="flow-facts">
        <Fact label="审核染料">{lab.dye}</Fact><Fact label="审核人 / 时间">{lab.by} · {format(lab.time)}</Fact>
        {lab.note && <Fact label="审色意见" wide>{lab.note}</Fact>}
      </dl>}
      {lab?.decision === '退回' && <Alert type="warning" message={'上次审色退回 · ' + lab.note}/>}
    </section>
    {order.card && <CardDetail order={order} stage={stage} role={role} onRole={onRole} onAct={onAct} busy={busy}/>}
    {(quality==='inspect' || quality==='confirm') && <Alert type="info" showIcon
      message={quality==='inspect'?'带布已完工，等待验收。':'带布已验收，等待生产科确认。'}
      action={<Button size="small" onClick={()=>onTrialQueue(order)}>前往带布卡</Button>}/>}
    {stage === 'approved' ? <section className="flow-record approved-record">
      <div className="flow-record-title"><h3><CheckCircleOutlined/> 工艺审核通过</h3></div>
      <dl className="flow-facts">{!order.review.steps && <Fact label="核定工艺" wide>{order.review.process}</Fact>}<Fact label="依据带布卡">{order.review.cardId}</Fact><Fact label="生产科审核">{order.review.by} · {format(order.review.time)}</Fact>{order.review.note && <Fact label="审核意见" wide>{order.review.note}</Fact>}</dl>
    </section> : <section className="flow-record action-record">
      <div className="flow-record-title"><h3><AuditOutlined/> {titles[stage]}</h3><span>{current.role}</span></div>
      {role === current.role
        ? <ActionForm key={stage} order={order} stage={stage} busy={busy} onAct={onAct}/>
        : <div className="role-prompt"><span>当前演示岗位为{role}</span><Button icon={<SwapOutlined/>} onClick={() => onRole(current.role)}>切换至{current.role}办理</Button></div>}
    </section>}
  </div>
}
