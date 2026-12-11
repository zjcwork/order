import React,{useMemo,useState} from 'react'
import {Alert,Button,DatePicker,Empty,Input,InputNumber,Modal,Table,Tag} from 'antd'
import {SearchOutlined} from '@ant-design/icons'
import dayjs from 'dayjs'
import {findSettlementCards,settlementCards} from './writeoff'
import {settlementAmount} from './warehouse'
import './writeoff.css'

const formatTime=value=>value?dayjs(value).format('MM-DD HH:mm'):'—'
const show=value=>value??'—'
const indexColumn={title:'序号',width:38,render:(_,row,index)=>index+1}
const lotKey=row=>row.lot.id
const empty=description=><Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={description}/>
const compact={size:'small',pagination:false,tableLayout:'fixed'}
const initialQuery=()=>({term:'',range:[dayjs().subtract(1,'month'),dayjs()]})
const labelledColumns=columns=>columns.map(column=>({...column,onCell:()=>({'data-label':column.title})}))

function CardLookup({cards,onSelect,onClose}) {
  const [term,setTerm]=useState('')
  const results=findSettlementCards(cards,{term})
  return <Modal className="wo-lookup-dialog" title="工卡查询" open onCancel={onClose} footer={null} width={720}>
    <Input className="wo-lookup" allowClear autoFocus aria-label="查找工卡" placeholder="输入流程卡号、订字或订单号"
      prefix={<SearchOutlined/>} value={term} onChange={event=>setTerm(event.target.value)}/>
    <Table bordered size="small" tableLayout="fixed" rowKey="key" dataSource={results} pagination={{pageSize:8,hideOnSinglePage:true,showSizeChanger:false}}
      locale={{emptyText:empty('没有匹配的流程卡')}} columns={[
        {title:'流程卡号',render:(_,card)=>card.number || '待登记'},
        {title:'订单号',render:(_,card)=>card.order.id},{title:'订字',dataIndex:'mark'},
        {title:'状态',width:76,render:(_,card)=>card.settled?'已销账':'待销账'},
        {title:'操作',width:62,render:(_,card)=><Button size="small" type="link" onClick={()=>onSelect(card)}>选择</Button>},
      ]}/>
  </Modal>
}

const draftLine=row=>({lotId:row.lot.id,actual:settlementAmount(row.lot.unit,row.line.actual ?? row.line.quantity),note:row.line.note || ''})

function SettlementDetail({card,settled,busy,onSave,onBatch,demo}) {
  const [draft,setDraft]=useState(()=>demo && !settled && card? [draftLine(card.rows[0])]:[])
  const [cardNumber,setCardNumber]=useState(card?.number || '')
  const [expected,setExpected]=useState(card?.order)
  const [error,setError]=useState('')
  const rows=card?.rows || []
  const edits=new Map(draft.map(item=>[item.lotId,item]))
  const selectedRows=settled?rows:rows.filter(row=>edits.has(row.lot.id))
  function toggle(row) {
    setError('')
    if(edits.has(row.lot.id)) setDraft(draft.filter(item=>item.lotId!==row.lot.id))
    else {
      if(!draft.length) setExpected(card.order)
      setDraft([...draft,draftLine(row)])
    }
  }
  function update(id,change) {
    setDraft(draft.map(item=>item.lotId===id?{...item,...change}:item))
    setError('')
  }
  async function submit() {
    setError('')
    if(!cardNumber.trim()) {setError('请填写流程卡号');return}
    try {
      await onSave(expected,cardNumber.trim(),draft)
    } catch(err) {
      if(err.name==='OrderConflict') setDraft([])
      setError(err.message)
    }
  }
  const lotColumn={title:'坯布批次',render:(_,row)=><button className="order-code" onClick={()=>onBatch(row.lot.id)}>{row.lot.id}</button>}
  const markColumn={title:'订字',dataIndex:'mark',render:show}
  const summary=[indexColumn,{title:'订单号',render:()=>card?.order.id},lotColumn,markColumn,
    {title:'订单数量',render:(_,row)=>row.line.quantity+' '+row.lot.unit},
    {title:'已出库',render:(_,row)=>(row.line.settledAt?row.line.actual:0)+' '+row.lot.unit},
    {title:'剩余库存',render:(_,row)=>row.stock+' '+row.lot.unit},
    ...(settled?[]:[{title:'操作',width:54,render:(_,row)=><Button size="small" type="link" disabled={busy}
      aria-pressed={edits.has(row.lot.id)} onClick={()=>toggle(row)}>{edits.has(row.lot.id)?'移除':'选择'}</Button>}])]
  const details=[indexColumn,lotColumn,markColumn,
    {title:'估算匹数/件',width:'9%',render:(_,row)=>show(row.lot.rollsPerPack)},
    {title:'估算米数/匹',width:'9%',render:(_,row)=>show(row.lot.metersPerRoll)},
    {title:'规格',render:(_,row)=>show(row.lot.spec)},
    {title:'实配数量',width:'15%',render:(_,row)=>{
      const unit=row.lot.unit
      if(settled) return row.line.actual+' '+unit
      return <div className="wo-amount"><InputNumber size="small" controls={false} aria-label={row.lot.id+'实配数量（'+unit+'）'}
        disabled={busy} min={0} precision={unit==='匹'?0:4} value={edits.get(row.lot.id).actual}
        onChange={actual=>update(row.lot.id,{actual})}/><span>{unit}</span></div>
    }},
    {title:'备注',width:'17%',render:(_,row)=>settled?row.line.note||'—':<Input size="small" maxLength={160}
      disabled={busy} aria-label={row.lot.id+'销账备注'} placeholder="填写备注" value={edits.get(row.lot.id).note}
      onChange={event=>update(row.lot.id,{note:event.target.value})}/>},
    ...(settled?[{title:'销账时间',render:(_,row)=>dayjs(row.line.settledAt).format('YYYY-MM-DD HH:mm')}]:[])]
  return <section className="list-card wo-detail">
    <div className="panel-head"><div className="section-label"><span className="section-line"/>
      <h2>{card?[card.mark || card.order.id,card.number].filter(Boolean).join(' · '):'流程卡详情'}</h2>
      {demo && <Tag color="blue" bordered={false}>模拟数据</Tag>}</div></div>
    <div className="wo-section"><h3>{settled?'已销账信息':'待销账信息'}</h3>
      <Table {...compact} bordered rowKey={lotKey} columns={labelledColumns(summary)} dataSource={rows}
        locale={{emptyText:empty('选择流程卡后查看批次库存')}}/></div>
    <div className="wo-section"><h3>销账明细</h3>
      {card && !settled && !card.number && <label className="wo-card-input">流程卡号<Input aria-label="登记流程卡号" placeholder="输入流程卡号"
        maxLength={80} value={cardNumber} disabled={busy} onChange={event=>setCardNumber(event.target.value)}/></label>}
      <Table bordered {...compact} rowKey={lotKey} columns={labelledColumns(details)} dataSource={selectedRows}
        locale={{emptyText:empty(settled?'暂无销账明细':'选择上方批次后填写实配数量')}}/></div>
    {error && <Alert className="wo-error" role="alert" type="error" showIcon message={error}/>}
    {!settled && <footer className="wo-save"><Button type="primary" loading={busy} disabled={!selectedRows.length} onClick={submit}>保存销账</Button></footer>}
  </section>
}

export default function WriteoffBoard({orders,lots,busy,onSave,onBatch,onStock,demo=false}) {
  const [query,setQuery]=useState(initialQuery)
  const [inputs,setInputs]=useState(query)
  const [settled,setSettled]=useState(false)
  const [selected,setSelected]=useState('')
  const [lookup,setLookup]=useState(false)
  const cards=useMemo(()=>settlementCards(orders,lots),[orders,lots])
  const matched=findSettlementCards(cards,{...query,range:query.range?.map(date=>date.format('YYYY-MM-DD'))})
  const visible=matched.filter(card=>card.settled===settled)
  const active=visible.find(card=>card.key===selected) || visible[0]
  function apply(next) {setInputs(next);setQuery(next)}
  function locate(card) {
    apply({term:'',range:null});setSettled(card.settled);setSelected(card.key);setLookup(false)
  }
  async function save(expected,number,lines) {
    await onSave(expected,number,lines)
    setSettled(true)
    setSelected(JSON.stringify([expected.id,number,true]))
    // A manually registered card may have a settlement date outside the original query.
    apply({term:number,range:null})
  }
  const columns=[
    {title:'流程卡号',width:'25%',render:(_,card)=><button className="order-code" aria-pressed={active?.key===card.key}
      disabled={busy} onClick={()=>setSelected(card.key)}>{card.number || '待登记'}{!card.number && <small>{card.order.id}</small>}</button>},
    {title:'订字',dataIndex:'mark',width:'22%',render:value=>value || '—'},
    {title:'开卡时间',dataIndex:'time',width:'19%',render:formatTime},
    {title:'预配',dataIndex:'planned'},{title:'实配',dataIndex:'actual'},
  ]
  return <div className="wo-page">
    <form className="order-search wo-query" role="search" aria-label="白坯销账查询" onSubmit={event=>{event.preventDefault();apply(inputs)}}>
      <label className="query-field"><span>查询内容</span><Input aria-label="查询订字或流程卡号" placeholder="订字 / 流程卡号"
        allowClear value={inputs.term} onChange={event=>setInputs({...inputs,term:event.target.value})}/></label>
      <div className="query-field"><span>查询时间</span><DatePicker.RangePicker aria-label="查询时间" value={inputs.range}
        onChange={range=>setInputs({...inputs,range})}/></div>
      <Button onClick={()=>apply({...inputs,range:[dayjs(),dayjs()]})}>当天</Button>
      <div className="query-actions"><Button icon={<SearchOutlined/>} onClick={()=>setLookup(true)}>工卡查询</Button>
        <Button onClick={()=>apply({term:'',range:null})}>重置</Button><Button type="primary" htmlType="submit">查询</Button></div>
    </form>
    <div className="wo-grid"><section className="list-card wo-cards">
      <nav className="order-tabs" aria-label="销账状态">{[false,true].map(done=><button key={String(done)} disabled={busy}
        className={done===settled?'chosen':''} aria-pressed={done===settled} onClick={()=>setSettled(done)}>
        {done?'已销账':'待销账'}<em>{matched.filter(card=>card.settled===done).length}</em></button>)}</nav>
      <div className="wo-card-scroll"><Table bordered {...compact} rowKey="key" columns={columns} dataSource={visible}
        onRow={card=>({onClick:()=>{if(!busy)setSelected(card.key)}})} rowClassName={card=>active?.key===card.key?'wo-selected':''}
        locale={{emptyText:<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={cards.length?'没有符合条件的流程卡':'暂无报单领布记录'}>
          {!cards.length && <Button size="small" onClick={onStock}>查看白坯库存</Button>}</Empty>}}/></div>
    </section><SettlementDetail key={active?.key || String(settled)} card={active} settled={settled} demo={demo} busy={busy} onBatch={onBatch} onSave={save}/></div>
    {lookup && <CardLookup cards={cards} onClose={()=>setLookup(false)} onSelect={locate}/>}
  </div>
}
