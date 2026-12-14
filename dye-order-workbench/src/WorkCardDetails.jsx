import React from 'react'
import {Button,Empty,Form,Input,InputNumber,Modal,Select,Table,Tag} from 'antd'
import {CheckCircleFilled} from '@ant-design/icons'
import {createPortal} from 'react-dom'
import FlowCardSummary from './FlowCardSummary'
import {workSteps} from './work-cards.js'
import './trial-issue.css'

const stepColumns=[
  ['序号','index',32],['工序','name',74],['审核状态','audit',56],
  ['工艺','parameter',80],['设定','setting',34],['实际','actual',34],
  ['完成品','product',88],['设定','target',84],['实际','result',36],
].map(([title,dataIndex,width],i)=>({title,dataIndex,width,align:'center',
  onCell:i<3?line=>({rowSpan:line.span}):undefined,
  render:(value,line)=>{
    if(dataIndex==='name' && line.completedAt) return <span className="work-completed"><CheckCircleFilled/> {value}</span>
    if(dataIndex==='audit') return line.index===1?null:<Tag color={line.completedAt?'green':undefined}>{line.completedAt?'已审核':'未审核'}</Tag>
    if(i>3 && !(i<6?line.parameter:line.product)) return null
    return value || (i===3?null:'—')
  },
}))
const outputColumns=[{title:'序号',dataIndex:'index',width:38},{title:'工序',dataIndex:'name'},{title:'完成时间',dataIndex:'completedAt',width:95}]
const requirementColumns=[{title:'加工要求',dataIndex:'name',width:76},{title:'说明',dataIndex:'value'}]
function StepTable({lines,expanded}){
  return <Table size="small" bordered columns={stepColumns} dataSource={lines} pagination={false}
    scroll={{x:stepColumns.reduce((sum,column)=>sum+column.width,0),y:expanded?'max(240px, calc(100dvh - 420px))':'var(--work-detail-height)'}}/>
}
export function WorkCardDetails({card,onAction}){
  if(!card) return null
  const {spec}=card
  const lines=workSteps(card)
  const requirements=[
    ['白坯克重',spec.weight+' g/m²'],['白坯门幅',spec.width+' cm'],
    ['成品克重',spec.finishedWeight],['成品门幅',spec.finishedWidth],['后整理要求',spec.finish],
  ].map(([name,value])=>({name,value}))
  const closed=card.status==='已结案'
  const actions=['编辑','结案',card.status==='已暂停'?'继续':'暂停','回修开卡','改染开卡','拆卡']
  return <div className="work-card-details work-grid" key={card.number}>
    <section>
      <header><h3>工序</h3><span className="work-reference" title={[card.number,card.mark,card.colorCode].join(' · ')}>{card.number} · {card.mark} · {card.colorCode}</span>
        <div className="work-actions">{actions.map(label=><Button key={label} size="small" type={label==='编辑'?'primary':'default'}
          disabled={closed && !label.endsWith('开卡') || label==='拆卡' && (card.done>0 || card.plannedPieces<2)}
          onClick={()=>onAction(label)}>{label}</Button>)}</div>
      </header>
      <StepTable lines={lines}/>
    </section>
    <section><header><h3>计产列表</h3></header>
      <Table size="small" bordered pagination={false} columns={outputColumns} dataSource={lines.filter(line=>line.span && line.completedAt)}
        scroll={{y:'var(--work-detail-height)'}} locale={{emptyText:<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无计产记录"/>}}/>
    </section>
    <section><header><h3>加工要求</h3></header>
      <Table size="small" bordered pagination={false} rowKey="name" columns={requirementColumns} dataSource={requirements}/>
    </section>
  </div>
}
export function WorkCardModal({card,onClose}){
  const quantity='预配 '+card.plannedPieces+' 匹 / '+card.plannedMeters+' 米 · 实配 '+(card.actualPieces?card.actualPieces+' 匹 / '+card.actualMeters+' 米':'—')
  return <Modal title={<>流程卡详情 · {card.number}　<Tag color="blue">{card.status}</Tag><Tag>模拟数据</Tag></>}
    open onCancel={onClose} width="calc(100vw - 48px)" style={{top:24}} footer={null}
    styles={{body:{maxHeight:'calc(100dvh - 130px)',overflow:'auto'}}}>
    <FlowCardSummary card={{...card,quantity}} values={card.spec}/>
    <div className="work-grid work-modal-steps">
      <header><h3>工艺详情</h3><span>{card.client} · {card.salesperson}　开卡时间 {card.opened.format('MM-DD HH:mm')}　排缸号 {card.vat}</span></header>
      <StepTable lines={workSteps(card)} expanded/>
    </div>
  </Modal>
}

const required=[{required:true,whitespace:true,message:'请填写此项'}]
export function CardOperation({action,card,selected,onSave,onClose}){
  const [form]=Form.useForm()
  const merge=action==='拼卡'
  const initialValues={vat:card.vat,pieces:Math.floor(card.plannedPieces/2),repairStage:'后整理',repairStep:'定型'}
  return <Modal open title={action+' · '+card.number} width={455} onCancel={onClose}
    okText={action==='编辑'?'保存':'确认'+action} onOk={()=>form.submit()}>
    <Form form={form} layout="vertical" initialValues={initialValues} onFinish={onSave}>
      <p>{card.mark} · {card.fabric} · {card.colorCode}　预配 {card.plannedPieces} 匹 / {card.plannedMeters} 米</p>
      {action==='编辑' && <Form.Item name="vat" label="排缸号" rules={required}><Input maxLength={24}/></Form.Item>}
      {action==='回修开卡' && <>
        <Form.Item name="repairStage" label="回修工段" rules={[{required:true}]}><Select options={['前道','染色','定型','后整理'].map(value=>({value}))}/></Form.Item>
        <Form.Item name="repairStep" label="回修工序" rules={required}><Input maxLength={32}/></Form.Item>
        <Form.Item name="defect" label="不良" rules={required}><Input maxLength={80} placeholder="填写不良情况"/></Form.Item>
      </>}
      {action==='改染开卡' && <>
        <Form.Item name="colorCode" label="新色号" rules={required}><Input maxLength={32}/></Form.Item>
        <Form.Item name="color" label="新颜色" rules={required}><Input maxLength={32}/></Form.Item>
      </>}
      {action==='拆卡' && <Form.Item name="pieces" label="拆出匹数" rules={[{required:true}]}>
        <InputNumber min={1} max={card.plannedPieces-1} precision={0}/></Form.Item>}
      {merge && <p>将 {selected.map(item=>item.number).join('、')} 合并为 {card.number}，合计 {selected.reduce((sum,item)=>sum+item.plannedPieces,0)} 匹。</p>}
      {['暂停','继续','结案'].includes(action) && <p>确认{action}这张工卡？</p>}
      <span className="work-note">仅修改本次会话的模拟数据。</span>
    </Form>
  </Modal>
}

function PrintSheets({cards,action}){
  return cards.map(card=><article className="work-sheet" key={card.number}>
    <h2>{action==='打印流水'?'工序流水单':action==='打印头缸'?'头缸工卡':'生产工卡'} · {card.number}</h2>
    <p>{card.mark}　{card.fabric}　{card.colorCode}　排缸号 {card.vat}　预配 {card.plannedPieces} 匹 / {card.plannedMeters} 米</p>
    {action==='打印流水'?<table><thead><tr><th>序号</th><th>工序</th><th>完成时间</th></tr></thead>
      <tbody>{workSteps(card).filter(line=>line.span).map(line=><tr key={line.key}><td>{line.index}</td><td>{line.name}</td><td>{line.completedAt || '—'}</td></tr>)}</tbody></table>:
      <table><thead><tr><th>序号</th><th>工序</th><th>工艺</th><th>设定</th><th>实际</th><th>完成品</th><th>设定</th><th>实际</th></tr></thead>
        <tbody>{workSteps(card).map(line=><tr key={line.key}>
          {line.span>0 && <><td rowSpan={line.span}>{line.index}</td><td rowSpan={line.span}>{line.name}</td></>}
          {['parameter','setting','actual','product','target','result'].map(key=><td key={key}>{line[key]}</td>)}
        </tr>)}</tbody></table>}
  </article>)
}
export function WorkPrint({action,cards,onClose,onPrinted}){
  const sheets=<PrintSheets cards={cards} action={action}/>
  return <Modal open title={action+' · 预览（'+cards.length+' 张）'} width={900} onCancel={onClose}
    styles={{body:{maxHeight:'62dvh',overflow:'auto'}}} footer={<>
      <Button onClick={onClose}>关闭</Button><Button onClick={()=>window.print()}>打印</Button>
      <Button type="primary" onClick={()=>onPrinted(cards)}>标记为已打印</Button>
    </>}>
    {sheets}
    {createPortal(<div className="trial-card-print">{sheets}</div>,document.body)}
  </Modal>
}
