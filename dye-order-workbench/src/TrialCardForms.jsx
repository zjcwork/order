import React, { useState } from 'react'
import { createPortal } from 'react-dom'
import { Alert, Button, Checkbox, Empty, Form, Input, InputNumber, Modal, Radio, Select } from 'antd'
import { PrinterOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import { inspectionItems } from './trial-cards.js'
import './trial-card-forms.css'

const options = values => values.map(value => ({ value, label: value }))
const required = message => [{ required: true, message }]
const requiredText = message => [{ required: true, whitespace: true, message }]
const dateTime = time => time && dayjs(time).isValid() ? dayjs(time).format('YYYY-MM-DD HH:mm') : '—'
const measure = (value, unit) => value == null || value === '' ? '—' : [value, unit].filter(part => part !== undefined && part !== '').join(' ')
const markText = marks => Array.isArray(marks) ? marks.filter(Boolean).join('、') : marks

function Facts({ entries }) {
  return <dl className="trial-form-facts">{entries.map(([label, value]) =>
    <div key={label}><dt>{label}</dt><dd>{value === '' || value == null ? '—' : value}</dd></div>
  )}</dl>
}

function CardHeading({ order }) {
  return <Facts entries={[
    ['流程卡号', order.card?.id], ['订单编号', order.id], ['品名', order.fabric],
  ]}/>
}

function EntryDialog({ title, action, form, onSubmit, onCancel, busy, initialValues, children, disabled, width = 600, footer }) {
  return <Modal open className="trial-form-dialog" width={width} title={title} onCancel={onCancel}
    footer={footer} okText={action} cancelText="取消" okButtonProps={{ disabled }} confirmLoading={busy} onOk={() => form.submit()}>
    <Form form={form} layout="vertical" initialValues={initialValues} onFinish={onSubmit} disabled={busy}
      scrollToFirstError={{ block: 'nearest', focus: true }}>
      {children}
    </Form>
  </Modal>
}

export function TrialNoticeDialog({ orders, markForOrder, onCancel, onSubmit, busy }) {
  const [form] = Form.useForm()
  const orderId = Form.useWatch('orderId', form)
  const order = orders.find(item => item.id === orderId)
  const onlyOrder = orders.length === 1 ? orders[0] : null

  function submit({ orderId: selectedId, ...fields }) {
    const selected = orders.find(item => item.id === selectedId)
    if (selected) onSubmit(selected, fields)
  }

  return <EntryDialog form={form} title="新增带布通知" action="保存通知" onCancel={onCancel} busy={busy}
    disabled={!order} onSubmit={submit} initialValues={{ orderId: onlyOrder?.id, unit: '米', cut: Boolean(onlyOrder?.trialNotice?.cut) }}>
    {orders.length ? <>
      <Form.Item name="orderId" label="订单" rules={required('请选择订单')}>
        <Select showSearch optionFilterProp="label" placeholder="搜索订单编号、订字、品名或客户"
          onChange={id => form.setFieldValue('cut', Boolean(orders.find(item => item.id === id)?.trialNotice?.cut))}
          options={orders.map(item => ({
            value: item.id, label: [item.id, markText(markForOrder(item)), item.fabric, item.client].filter(Boolean).join(' · '),
          }))}/>
      </Form.Item>
      {order && <Facts entries={[['订字', markText(markForOrder(order))], ['品名', order.fabric], ['客户', order.client]]}/>}
      <div className="trial-form-grid">
        <Form.Item name="quantity" label="带布数量" rules={[{ required: true, type: 'number', min: 0.0001, message: '带布数量须大于零' }]}>
          <InputNumber min={0.0001} precision={4} placeholder="输入数量"/>
        </Form.Item>
        <Form.Item name="unit" label="单位" rules={required('请选择单位')}>
          <Select options={options(['米', '匹', '码', '件', 'kg'])}/>
        </Form.Item>
      </div>
      <Form.Item name="cut" valuePropName="checked"><Checkbox>已切布</Checkbox></Form.Item>
      <Form.Item name="note" label="通知备注"><Input.TextArea autoSize={{ minRows: 2, maxRows: 5 }} maxLength={1000} placeholder="填写带布要求（选填）"/></Form.Item>
    </> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无可新增带布通知的订单"/>}
  </EntryDialog>
}

function CheckFields({ value = {}, onChange }) {
  return <div className="trial-check-fields" role="group" aria-label="验收判定项目">
    {inspectionItems.map(name => <div key={name}>
      <label htmlFor={'trial-check-' + name}>{name}</label>
      <Select id={'trial-check-' + name} aria-label={name + '判定'} value={judgementText(value[name])}
        options={options(['未判定', '合格', '不合格'])}
        onChange={choice => onChange({ ...value, [name]: choice === '未判定' ? null : choice === '合格' })}/>
    </div>)}
  </div>
}

const blankInspection = () => ({ checks: Object.fromEntries(inspectionItems.map(name => [name, null])) })

function InspectionFields({ path = [] }) {
  const name = key => [...path, key]
  return <>
    <div className="trial-form-grid">
      <Form.Item name={name('width')} label="实测门幅（cm）" rules={[{ type: 'number', required: true, min: 0.0001, message: '请输入大于零的实测门幅' }]}>
        <InputNumber min={0.0001} precision={4} placeholder="输入实测门幅"/>
      </Form.Item>
      <Form.Item name={name('ph')} label="实测 pH 值" rules={[{ type: 'number', required: true, min: 0, max: 14, message: '请输入 0 至 14 的 pH 值' }]}>
        <InputNumber min={0} max={14} step={0.1} placeholder="0 至 14"/>
      </Form.Item>
    </div>
    <Form.Item name={name('meterSample')} label="米样" rules={required('请选择米样状态')}>
      <Radio.Group options={options(['有', '无'])}/>
    </Form.Item>
    <Form.Item name={name('checks')} label="验收判定项目"><CheckFields/></Form.Item>
    <Form.Item name={name('result')} label="验收结果" rules={required('请选择验收结果')}>
      <Radio.Group options={options(['合格', '不合格'])}/>
    </Form.Item>
    <Form.Item name={name('note')} label="验收备注"><Input.TextArea autoSize={{ minRows: 2, maxRows: 5 }} maxLength={1000} placeholder="记录异常项目或补充说明"/></Form.Item>
  </>
}

export function TrialInspectionDialog({ order, onCancel, onSubmit, busy }) {
  const [form] = Form.useForm()
  return <EntryDialog form={form} title="带布验收" action="保存验收" onCancel={onCancel} onSubmit={onSubmit} busy={busy} initialValues={blankInspection()}>
    <CardHeading order={order}/>
    <InspectionFields/>
  </EntryDialog>
}

function judgementText(value) {
  if (value === true) return '合格'
  if (value === false) return '不合格'
  return '未判定'
}

function RecordedChecks({ checks = {} }) {
  return <ul className="trial-record-checks" aria-label="验收判定项目">{inspectionItems.map(name =>
    <li key={name}><span>{name}</span>
      <strong data-value={checks[name]}>{judgementText(checks[name])}</strong>
    </li>
  )}</ul>
}

export function InspectionDetails({ record }) {
  return <>
    <Facts entries={[
      ['实测门幅', measure(record.width, record.widthUnit || record.snapshot?.widthUnit || 'cm')], ['实测 pH 值', record.ph],
      ['米样', record.meterSample], ['验收结果', record.result], ['验收人', record.by], ['验收时间', dateTime(record.time)],
    ]}/>
    <h4 className="trial-form-subheading">验收判定项目</h4>
    <RecordedChecks checks={record.checks}/>
    <div className="trial-record-note"><strong>验收备注</strong><p>{record.note || '—'}</p></div>
  </>
}

export function TrialConfirmationFields({record}) {
  const form=Form.useFormInstance()
  const failed = record.result === '不合格'
  const result = Form.useWatch('result', form)
  return <>
    <Form.Item name="result" label="确认结果" rules={required('请选择确认结果')}>
      <Radio.Group options={[{ value: '通过', label: '通过', disabled: failed }, { value: '不通过', label: '不通过' }]}/>
    </Form.Item>
    <Form.Item name="note" label="确认意见" rules={result === '不通过' ? requiredText('请填写不通过的原因') : []}>
      <Input.TextArea autoSize={{ minRows: 2, maxRows: 5 }} maxLength={1000}
        placeholder={result === '不通过' ? '说明不通过的原因和复带要求' : '填写确认意见（选填）'}/>
    </Form.Item>
  </>
}

export function TrialConfirmationDialog({ order, record, onCancel, onSubmit, busy }) {
  const [form] = Form.useForm()
  return <EntryDialog form={form} title="工艺确认" action="保存确认" busy={busy} onCancel={onCancel} onSubmit={onSubmit}
    initialValues={{ result: record.result==='不合格' ? '不通过' : undefined }}>
    <CardHeading order={order}/>
    <InspectionDetails record={record}/>
    <TrialConfirmationFields record={record}/>
  </EntryDialog>
}

const retryReasons = ['门幅不符', '修订工艺', '其他原因']

export function TrialRetryDialog({ onCancel, onSubmit, busy }) {
  const [form] = Form.useForm()
  const reason = Form.useWatch('note', form)
  const prompt = '请选择带布原因'
  return <EntryDialog form={form} title="重新带布" action="保存" width={520} onCancel={onCancel} busy={busy}
    disabled={!retryReasons.includes(reason)} onSubmit={onSubmit}>
    <Form.Item name="note" label={prompt} rules={required(prompt)}>
      <Radio.Group aria-label={prompt} options={options(retryReasons)}/>
    </Form.Item>
  </EntryDialog>
}

function BatchInspection({ entries, markForOrder, busy, onCancel, onSubmit }) {
  const [form] = Form.useForm()
  const [index, setIndex] = useState(0)
  const { order } = entries[index]
  const last = index === entries.length - 1
  function next() {
    if (last) return onSubmit(form.getFieldValue('cards'))
    setIndex(index + 1)
  }
  return <EntryDialog form={form} title={'批量验收 · 第 ' + (index + 1) + ' / ' + entries.length + ' 张'}
    action={last ? '提交全部验收' : '下一张'} onCancel={onCancel} onSubmit={next} busy={busy}
    initialValues={{ cards: entries.map(blankInspection) }}
    footer={buttons => <div className="trial-batch-step-actions">
      <Button disabled={!index || busy} onClick={() => setIndex(index - 1)}>上一张</Button><div>{buttons}</div>
    </div>}>
    <Facts entries={[['流程卡号', order.card?.id], ['订字', markText(markForOrder(order))], ['品名', order.fabric]]}/>
    <InspectionFields key={order.card.id} path={['cards', index]}/>
  </EntryDialog>
}

export function TrialBatchDialog({ action, entries, markForOrder, busy, onCancel, onSubmit }) {
  const [form] = Form.useForm()
  if (!entries.length) return <Modal open title="批量办理" onCancel={onCancel} footer={<Button onClick={onCancel}>关闭</Button>}>
    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="尚未选择带布卡"/>
  </Modal>
  if (action === 'inspect') return <BatchInspection {...{ entries, markForOrder, busy, onCancel, onSubmit }}/>
  const pass = action === 'pass'
  const decision = pass ? '通过' : '不通过'
  const blocked = pass && entries.some(({ record }) => record?.result !== '合格')
  return <EntryDialog title={'批量' + decision + ' · ' + entries.length + ' 张'} action={'确认' + decision} form={form}
    disabled={blocked} busy={busy} onCancel={onCancel}
    onSubmit={({ note }) => { if (!blocked) return onSubmit(entries.map(() => ({ result: decision, note: note || '' }))) }}>
    <table className="trial-batch-confirm-table"><thead><tr><th>流程卡号</th><th>订字</th><th>验收结果</th></tr></thead>
      <tbody>{entries.map(({ order, record }) => <tr key={record.id}>
        <td>{record?.snapshot?.cardId || order.card?.id || '—'}</td>
        <td>{markText(record?.snapshot?.marks ?? record?.snapshot?.mark ?? markForOrder(order)) || '—'}</td>
        <td>{record?.result || '—'}</td>
      </tr>)}</tbody>
    </table>
    {blocked && <Alert type="warning" showIcon message="仅验收合格的卡可批量通过，请调整选择。"/>}
    <Form.Item name="note" label={pass ? '确认意见' : '不通过原因'} rules={pass ? [] : requiredText('请填写不通过的原因')}>
      <Input.TextArea autoSize={{ minRows: 2, maxRows: 5 }} maxLength={1000}
        placeholder={pass ? '填写所选卡的确认意见（选填）' : '说明所选卡不通过的原因和复带要求'}/>
    </Form.Item>
  </EntryDialog>
}

function PrintedCard({ order, record, markForOrder }) {
  // Old records use their order's card. New records keep the route from this inspection.
  const card = order.card || {}
  const snapshot = record.snapshot || {
    orderId: order.id, cardId: card.id, cardTime: card.time, owner: card.owner,
    fabric: order.fabric, client: order.client, mark: markForOrder(order), color: order.color, colorCode: order.colorCode,
    steps: card.steps, plannedProcess: card.plannedProcess, actualProcess: card.actualProcess, result: card.result,
    notice: order.trialNotice, cut: order.trialNotice?.cut,
  }
  const steps = snapshot.steps?.length ? snapshot.steps : [{
    name: '整卡工艺', planned: snapshot.plannedProcess, actual: snapshot.actualProcess,
  }]
  const notice = snapshot.notice
  const colors = snapshot.colors?.length ? snapshot.colors : [snapshot]
  const colorDetails = colors.map(line => [line.color, line.colorCode].filter(Boolean).join(' / ')).filter(Boolean).join('\n')
  return <article className="trial-inspection-sheet">
    <header><h2>带布卡验收记录</h2><span>{record.id}</span></header>
    <Facts entries={[
      ['流程卡号', snapshot.cardId], ['订单编号', snapshot.orderId], ['订字', markText(snapshot.marks ?? snapshot.mark)],
      ['品名', snapshot.fabric], ['客户', snapshot.client], ['颜色 / 色号', colorDetails],
      ['开卡时间', dateTime(snapshot.cardTime)], ['带布负责人', snapshot.owner], ['带布数量', measure(notice?.quantity, notice?.unit)],
      ['切布', snapshot.cut == null ? '—' : snapshot.cut ? '已切布' : '未切布'],
    ]}/>
    {notice?.note && <div className="trial-record-note"><strong>通知备注</strong><p>{notice.note}</p></div>}
    <h3>设定与实际工艺</h3>
    <table><thead><tr><th scope="col">工序</th><th scope="col">设定工艺</th><th scope="col">实际工艺</th></tr></thead>
      <tbody>{steps.map((step, index) => <tr key={index}><th scope="row">{step.name || '—'}</th><td>{step.planned || '—'}</td><td>{step.actual || '—'}</td></tr>)}</tbody>
    </table>
    <div className="trial-record-note"><strong>带布结果</strong><p>{snapshot.result || '—'}</p></div>
    <h3>验收记录</h3>
    <InspectionDetails record={record}/>
    <h3>确认记录</h3>
    <Facts entries={[['确认结果', record.confirmation || (record.supersededAt ? '已重新带布' : '待确认')], ['确认人', record.confirmedBy], ['确认时间', dateTime(record.confirmedAt)]]}/>
    <div className="trial-record-note"><strong>确认意见</strong><p>{record.confirmationNote || '—'}</p></div>
    {record.supersededAt && <>
      <Facts entries={[['重带经办人', record.supersededBy], ['重带时间', dateTime(record.supersededAt)]]}/>
      <div className="trial-record-note"><strong>重新带布原因</strong><p>{record.retryNote || '—'}</p></div>
    </>}
  </article>
}

export function TrialPrintDialog({ order, record, entries = [{ order, record }], markForOrder, onCancel, onPrinted, busy }) {
  const [printedSelection, setPrintedSelection] = useState(null)
  const selection = JSON.stringify(entries.map(entry => [entry.order.id, entry.record.id]))
  const started = printedSelection === selection
  const needsRegistration = entries.some(entry => !entry.record.printedAt)
  function print() {
    window.print()
    setPrintedSelection(selection)
  }
  const sheets = entries.map(entry => <PrintedCard key={JSON.stringify([entry.order.id, entry.record.id])} {...entry} markForOrder={markForOrder}/>)
  const title = entries.length > 1 ? '批量打印验收记录 · ' + entries.length + ' 张' : '打印验收记录'
  return <Modal open title={title} width={790} className="trial-form-dialog" onCancel={onCancel}
    footer={<div className="trial-print-actions">
      <Button onClick={onCancel}>关闭</Button>
      <Button disabled={!entries.length || busy} type={started && needsRegistration ? 'default' : 'primary'} icon={<PrinterOutlined/>} onClick={print}>打印</Button>
      {started && needsRegistration && <Button type="primary" loading={busy} onClick={() => onPrinted()}>登记已打印</Button>}
    </div>}>
    {entries.length ? <div className="trial-sheet-preview">{sheets}</div> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="尚未选择验收记录"/>}
    {started && needsRegistration && <p className="trial-print-hint" role="status">打印完成后，请点击“登记已打印”。</p>}
    {entries.length > 0 && createPortal(<div className="trial-sheet-print">{sheets}</div>, document.body)}
  </Modal>
}
