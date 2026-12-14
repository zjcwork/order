import React, {useState} from 'react'
import {App, Button, Empty, Form, Input, Modal, Radio, Select, Table, Tabs, Tag} from 'antd'
import TrialProcessDetails from './TrialProcessDetails'
import './trial-issue.css'
import {SearchOutlined} from '@ant-design/icons'
import {demoReviewHistory, filterReviewCards, reviewCards, reviewCardUpdate, reviewStatuses, reviewGroup} from './production-review.js'
import FlowCardSummary from './FlowCardSummary'
import {demoFabricRequirements} from './trial-card-demo.js'
import './production-review.css'

import {groups, processRows, changeTypes, suggestChangeType, reviewDiff, reviewValues, readReviews, reviewStorageKey as storageKey} from './production-review.js'
const emptyQuery = {number: '', mark: ''}
const tabItems = cards => reviewStatuses.map(key => ({
  key, label: key + ' (' + cards.filter(card => reviewGroup(card) === key).length + ')',
}))

function historyRecipe(row) {
  const offset = Number(row.number.slice(-2)) % 3 - 1
  const planned = {}
  const actual = {}
  const details = groups.map(({name}, index) => {
    const measurements = []
    const parameters = processRows.filter(item=>item.group===index+1 && !item.isProduct).map(item=>{
      const setting = row.values?.[item.id] ?? (item.value ? String(Number(item.value)+offset) : '')
      if (setting) planned[item.id] = setting
      if (!row.approvedAt && setting) {
        const value = String(Number(setting)+(index===0?1:-1))
        actual[item.id] = value
        measurements.push(item.parameter.split(' ')[0]+'：'+value)
      }
      return {label:item.parameter,setting}
    })
    return {name,parameters,actual:measurements.join('；')}
  })
  return {cardId:row.number,reason:row.defect,details,planned,actual}
}

function historyColumns(onOpen) {
  return [
    {title:'流程卡号 / 订字',width:'25%',render:(_,row)=><>
      <button type="button" className="review-history-link" onClick={()=>onOpen(historyRecipe(row))}>{row.number}</button>
      <div className="history-secondary">{row.mark}</div>
    </>},
    {title:'品名 / 颜色 · 色号',width:'24%',render:(_,row)=><>
      <div>{row.fabric}</div>
      <div className="history-secondary">{row.color} · {row.colorCode}</div>
    </>},
    {title:'门幅 / 克重',width:'31%',render:(_,row)=><>
      <div>白坯　{row.raw || '—'}</div>
      <div>成品　{row.finished || '—'}</div>
    </>},
    {title:'缸别 / 不良原因',render:(_,row)=><>
      <div>{row.transfer || '—'}</div>
      <div className={row.defect && row.defect!=='无'?'history-defect':'history-secondary'}>{row.defect || '—'}</div>
    </>},
  ]
}

export function ReviewSummary({card}) {
  const values = {
    ...demoFabricRequirements(card.fabric),
    ...(card.fabricSpec && {width:166,weight:355,weightUnit:'g',finishedWidth:'146 cm',finishedWeight:'290 g/m²'}),
    ...(card.requirements && {finish:'',packagingRequirement:card.requirements}),
  }
  return <FlowCardSummary card={card} values={values}/>
}

function ReviewDetails({card, cards, onSave}) {
  const [values, setValues] = useState(card.request?.values || card.values || {})
  const [recipe, setRecipe] = useState(null)
  const [showHistory, setShowHistory] = useState(false)
  const [defectReason,setDefectReason] = useState(null)
  const [requestOpen, setRequestOpen] = useState(false)
  const [form] = Form.useForm()
  const canApprove = ['待审核', '成检退回'].includes(card.status) && !card.request
  const canRequest = (canApprove || card.status === '进行中') && !card.request
  const changed = reviewDiff(card,values)
  const type = Form.useWatch('type',form)
  const reason = Form.useWatch('reason',form)
  const update = (key, value) => setValues(previous => ({...previous, [key]: value}))
  const entry = row => {
    const label = row.name + ' ' + row.parameter + '变更值'
    if (row.additive) {
      return <Select size="small" allowClear aria-label={label} placeholder="选择助剂"
        disabled={!canApprove && !canRequest} value={values[row.id] || undefined}
        options={(row.parameter === '硅油' ? ['亲水硅油', '柔软硅油'] : ['亲水柔软剂', '非离子柔软剂'])
          .map(value => ({value, label: value}))} onChange={value => update(row.id, value || '')}/>
    }
    return <Input size="small" aria-label={label} maxLength={40} disabled={!canApprove && !canRequest}
      value={values[row.id] ?? row.value} onChange={event => update(row.id, event.target.value)}/>
  }
  const columns = [
    {title:'序号', dataIndex:'group', width:44, onCell:row=>({rowSpan:row.span})},
    {title:'工序', dataIndex:'name', width:72, onCell:row=>({rowSpan:row.span})},
    {title:'工艺 / 完成品', dataIndex:'parameter'},
    {title:'设定值', dataIndex:'value', width:'15%', render:(value,row)=>card.values?.[row.id] ?? value},
    {title:'变更', key:'change', width:'26%', render:(_,row)=>entry(row)},
  ].map(column=>({...column,align:'center'}))
  const history = cards.filter(row => row.number !== card.number && row.mark === card.mark && row.approvedAt).map(row => ({
    ...row, defect:row.defects?.[0]?.reason, raw: row.fabricSpec ? '166 cm / 355 g' : '',
    finished: row.fabricSpec ? '146 cm / 290 g/m²' : '',
  })).concat(demoReviewHistory(card))
  const save = (action, reason) => {
    const snapshot = reviewValues(values)
    if (onSave(card.number, snapshot, action, reason)) {
      setRequestOpen(false)
      form.resetFields()
    }
  }
  return <div className="production-review-detail">
    <ReviewSummary card={card}/>
    <div className="review-tables">
      <section className="list-card review-panel" aria-labelledby="review-history-title">
        <header className="review-panel-head"><h3 id="review-history-title">工艺履历</h3>
          {!recipe && <Button size="small" icon={<SearchOutlined/>} onClick={()=>setShowHistory(!showHistory)}>{showHistory?'收起':'查询全部'}</Button>}
        </header>
        {recipe ? <TrialProcessDetails recipe={recipe} onClose={()=>setRecipe(null)}
          onSync={canApprove || canRequest ? mode=>setValues(previous=>({...previous,...recipe[mode]})) : undefined}/>
          : <Table className="review-history" bordered size="small" rowKey="number" tableLayout="fixed"
            columns={historyColumns(setRecipe)} dataSource={showHistory?history:history.slice(0,6)}
            pagination={false} scroll={{y:410}}/>}
      </section>
      <section className="list-card review-panel" aria-labelledby="review-process-title">
        <header className="review-panel-head"><h3 id="review-process-title">当前工艺详情</h3>
          {card.pattern && <Tag color="blue">已绑定样卡：{card.pattern}</Tag>}
        </header>
        <Table className="review-process-table" bordered size="small" rowKey="id" columns={columns}
          rowClassName={row=>changed.some(item=>item.id===row.id)?'review-modified':''} dataSource={processRows} pagination={false} tableLayout="fixed"/>
        <footer className="review-panel-actions">
          <Button size="small" danger style={{marginRight:'auto'}} onClick={()=>setDefectReason('')}>提交不良{card.defects?.length ? '（'+card.defects.length+'）' : ''}</Button>
          {card.request && <Tag color="gold">已申请变更</Tag>}
          <Button type={changed.length?'default':'primary'} size="small" disabled={!canApprove || !!changed.length} onClick={()=>save('approve')}>审核保存工艺</Button>
          <Button type={changed.length?'primary':'default'} size="small" disabled={!canRequest || !changed.length} onClick={()=>{
            form.setFieldValue('type',suggestChangeType(changed))
            setRequestOpen(true)
          }}>申请变更</Button>
        </footer>
      </section>
    </div>
    <Modal title="提交不良" open={defectReason!==null} onCancel={()=>setDefectReason(null)}
      okText="提交不良" okButtonProps={{disabled:!defectReason?.trim()}}
      onOk={()=>{if(onSave(card.number,{},'defect',{reason:defectReason})) setDefectReason(null)}}>
      <p>{card.number} · {card.mark} · {card.route.find(step=>!step.completed)?.name ?? '已完成'}</p>
      <label htmlFor="review-defect">不良原因（必填）</label>
      <Input.TextArea id="review-defect" rows={4} maxLength={300} placeholder="请描述不良情况"
        value={defectReason ?? ''} onChange={event=>setDefectReason(event.target.value)}/>
      {card.defects?.length>0 && <section style={{maxHeight:180,overflow:'auto',overflowWrap:'anywhere'}}>
        <h4>不良记录</h4>
        {card.defects.map(item=><p key={item.time}>{new Date(item.time).toLocaleString('zh-CN')} · {item.step}<br/>{item.reason}</p>)}
      </section>}
    </Modal>
    <Modal forceRender title="提交工艺变更申请" width={900} open={requestOpen} onCancel={()=>setRequestOpen(false)}
      onOk={()=>form.submit()} okText="提交变更申请" okButtonProps={{disabled:!type || !reason?.trim()}}>
      <Form form={form} className="review-change-form" labelCol={{flex:'100px'}} labelAlign="left" colon={false}
        onFinish={details=>save('request',details)}>
        <Form.Item name="type" label="变更类型" rules={[{required:true,message:'请选择变更类型'}]}>
          <Radio.Group options={changeTypes}/>
        </Form.Item>
        <Form.Item name="reason" label="变更原因" rules={[{required:true,whitespace:true,message:'请输入变更原因'}]}>
          <Input.TextArea rows={4} placeholder="请填写变更原因（必填）" maxLength={300}/>
        </Form.Item>
      </Form>
    </Modal>
  </div>
}

export default function ProductionReview() {
  const {message} = App.useApp()
  const [records, setRecords] = useState(()=>{
    try { return readReviews() } catch { return {} }
  })
  const [status, setStatus] = useState(reviewStatuses[0])
  const [input, setInput] = useState(emptyQuery)
  const [query, setQuery] = useState(emptyQuery)
  const [selection, setSelection] = useState(null)
  const allCards = reviewCards.map(card=>({...card,...records[card.number]}))
  const matches = filterReviewCards(allCards,query)
  const visible = matches.filter(card=>reviewGroup(card)===status)
  const selected = visible.find(card=>card.number===selection) || visible[0]
  const save = (number, values, action, reason) => {
    try {
      const latest = readReviews()
      const base = reviewCards.find(card=>card.number===number)
      const update = JSON.stringify(latest[number])===JSON.stringify(records[number]) &&
        reviewCardUpdate({...base,...latest[number]},values,action,new Date().toISOString(),reason)
      if (!update) {
        setRecords(latest)
        message.warning('流程卡状态已更新，请核对后重试')
        return false
      }
      const next = {...latest,[number]:update}
      localStorage.setItem(storageKey,JSON.stringify(next))
      setRecords(next)
      message.success(action==='defect'?'不良已提交':action==='approve'?'工艺已审核保存':'变更申请已提交')
      return true
    } catch {
      message.error('保存失败，请检查浏览器存储后重试')
      return false
    }
  }
  const apply = next=>{setQuery(next);setSelection(null)}
  return <section className="production-review" aria-labelledby="production-review-title">
    <header className="review-toolbar list-card">
      <div className="section-label"><span className="section-line"/><h2 id="production-review-title">工段工艺审核</h2><Tag>模拟数据</Tag></div>
    </header>
    <div className="review-workspace">
      <section className="list-card review-queue" aria-label="审核流程卡列表">
        <form role="search" aria-label="查询审核流程卡" onSubmit={event=>{event.preventDefault();apply(input)}}>
          <Input size="small" aria-label="流程卡号" placeholder="流程卡号" allowClear value={input.number}
            onChange={event=>setInput({...input,number:event.target.value})}/>
          <Input size="small" aria-label="订字" placeholder="订字" allowClear value={input.mark}
            onChange={event=>setInput({...input,mark:event.target.value})}/>
          <Button size="small" type="primary" htmlType="submit" icon={<SearchOutlined/>}>查询</Button>
          <Button size="small" onClick={()=>{setInput(emptyQuery);apply(emptyQuery)}}>重置</Button>
        </form>
        <Tabs size="small" activeKey={status} items={tabItems(matches)}
          onChange={key=>{setStatus(key);setSelection(null)}}/>
        <div className="review-card-list">
          {!visible.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无流程卡"/>}
          {visible.map(card=><button type="button" className="review-card" key={card.number}
            aria-pressed={selected?.number===card.number} onClick={()=>setSelection(card.number)}>
            <span><strong>{card.number}</strong>{status==='异常' ? <Tag color="error">{card.status}</Tag> : <Tag color="cyan">正常转卡</Tag>}</span>
            <span>
              <span className="review-mark" title={card.mark}>{card.mark}</span>
              <span className="review-current-step" title="当前工序">{card.route.find(step=>!step.completed)?.name ?? '已完成'}</span>
            </span>
            <span><time>{card.opened}</time>{card.transfer && <Tag>{card.transfer}</Tag>}</span>
          </button>)}
        </div>
      </section>
      {selected ? <ReviewDetails key={selected.number+JSON.stringify({...records[selected.number],defects:undefined})} card={selected} cards={allCards} onSave={save}/> :
        <div className="list-card review-no-selection"><Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="当前分类暂无可查看的流程卡"/></div>}
    </div>
  </section>
}
