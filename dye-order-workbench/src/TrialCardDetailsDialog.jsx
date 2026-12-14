import React,{useState} from 'react'
import {Button,Input,Modal,Table,Tabs} from 'antd'
import dayjs from 'dayjs'
import {fiberNames,reportedFabricSpecs} from './confirmation'
import {orderProcessingRows,processingFields} from './order-report'
import {fabricRequirementGroups} from './ConfirmationChecklist'
import {FiberDirectionDiagram} from './FabricSpecimen'
import RequirementCards from './RequirementCards'
import {trialCardDetailRows,trialCardHistory} from './trial-card-details'
import RecipeDetailsModal from './RecipeDetailsModal'
import './trial-card-details.css'

const show=value=>value==null || value===''?'—':value
const stamp=value=>value && dayjs(value).isValid()?dayjs(value).format('YYYY-MM-DD HH:mm:ss'):'—'
const join=values=>[...new Set(values.filter(value=>value!=null && value!==''))].join(' / ')
export default function TrialCardDetailsDialog({order,record,orders,markForOrder,onCancel,onConfirm,onSaveValues,busy}) {
  const [recipe,setRecipe]=useState(null)
  const [draft,setDraft]=useState({})
  const snapshot=record?.snapshot
  const savedValues=record?.confirmationValues || {}
  const dirty=Object.keys(draft).length>0
  async function saveValues(proceed) {
    if (await onSaveValues({...savedValues,...draft},proceed)) setDraft({})
  }
  const card=snapshot ? {...order.card,...snapshot,id:snapshot.cardId || order.card.id,
    time:snapshot.cardTime || order.card.time} : order.card
  const specs={...order,...reportedFabricSpecs(order)}
  const specimen={...specs,blend:order.blend || order.composition,
    warpComposition:fiberNames(order.warp) || '',weftComposition:fiberNames(order.weft) || ''}
  const processing=orderProcessingRows(order)
  const [basic,finished]=fabricRequirementGroups
  const groups=[basic,{...finished,sections:finished.sections.map(section=>({...section,
    fields:[...section.fields,...processing.flatMap((row,index)=>processingFields[row.category]
      ? [] : [{key:'processing-'+index,label:row.category || '其他要求',
        formatValue:()=>join([row.indicator,row.content])}])],
  }))}]
  const requirements={...order,shrinkage:order.shrinkage || order.shrinkageText,
    shrinkageText:order.shrinkage ? order.shrinkageText : undefined}
  for (const [label,key] of Object.entries(processingFields)) {
    const entries=processing.filter(row=>row.category===label)
      .map(row=>[row.indicator,row.content].filter(Boolean).join('：')).filter(Boolean)
    if(entries.length) requirements[key]=entries.join('；')
  }
  const grouped=row=>({rowSpan:row.span})
  const columns=[
    {title:'序号',dataIndex:'index',width:50,onCell:grouped,align:'center'},
    {title:'工序',dataIndex:'name',width:105,onCell:grouped},
    {title:'工艺',dataIndex:'label',width:155},
    {title:'设定值',dataIndex:'setting',width:110,render:(value,row)=>row.label==='配方' && value
      ? <Button size="small" type="link" onClick={()=>setRecipe(value)} aria-label={'查看配方 '+value+' 详情'}>{value}</Button>:show(value)},
    {title:'变更值',dataIndex:'changeValue',width:110,render:show},
    {title:'确认值',key:'confirmationValue',width:145,render:(_,row)=>{
      const value=draft[row.key] ?? savedValues[row.key] ?? (record ? row.actual : '')
      return onSaveValues ? <Input size="small" value={value ?? ''} disabled={busy}
        aria-label={row.name+' '+row.label+' 确认值'}
        onChange={event=>{const value=event.target.value;setDraft(previous=>({...previous,[row.key]:value}))}}/> : show(value)
    }},
    {title:'实际值',dataIndex:'actual',width:110,render:show},
    {title:'备注',dataIndex:'note',width:130,onCell:grouped,render:show},
    {title:'绑定Y卡',width:125,onCell:grouped,render:()=> '—'},
    {title:'绑定Y卡实际工艺',width:145,render:()=> '—'},
    {title:'操作人/负责人',width:130,onCell:grouped,render:(_,row)=>show(row.operator)+' / '+show(row.owner)},
    {title:'开始时间/结束时间',width:180,onCell:grouped,render:(_,row)=>row.startedAt || row.finishedAt
      ? <div>{stamp(row.startedAt)}<br/>{stamp(row.finishedAt)}</div> : '—'},
  ]
  const historyColumns=[
    {title:'时间',dataIndex:'time',width:180,render:stamp},
    {title:'操作',dataIndex:'action',width:155},
    {title:'工序',dataIndex:'operation',width:130,render:show},
    {title:'记录',render:(_,event)=>[event.percent!=null?'进度 '+event.percent+'%':'',event.actualProcess,event.result,event.note].filter(Boolean).join('；') || '—'},
    {title:'操作人',dataIndex:'by',width:100,render:show},
  ]
  return <>
    <Modal open title={'流程卡详情 · '+card.id} width="calc(100vw - 48px)" className="trial-card-details-modal"
      style={{top:24}} footer={[
        <Button key="close" onClick={onCancel}>关闭</Button>,
        onSaveValues && <Button key="save-values" disabled={!dirty} loading={busy}
          onClick={()=>saveValues(false)}>保存确认值</Button>,
        onConfirm && <Button key="confirm" type="primary" disabled={busy}
          onClick={()=>dirty ? saveValues(true) : onConfirm()}>继续确认工艺</Button>,
      ]} onCancel={onCancel}>
      <RequirementCards groups={groups} values={requirements} readOnly renderFields={()=>
        <FiberDirectionDiagram values={specimen} renderMissing={()=> <span className="requirement-missing">未填写</span>}/>}/> 
      <Tabs className="trial-card-process-tabs" size="small" defaultActiveKey="details" tabBarExtraContent={card.due?<span className="trial-card-details-due">计划完成时间：{card.due}</span>:null}
        items={[
          {key:'details',label:'工艺详情',children:<Table bordered size="small" pagination={false} rowKey="key" columns={columns}
            dataSource={trialCardDetailRows(card)} scroll={{x:1465}} locale={{emptyText:'暂无工艺详情'}}/>},
          {key:'history',label:'工艺记录',children:<Table bordered size="small" pagination={false} rowKey={(_,index)=>index}
            dataSource={trialCardHistory(order)} columns={historyColumns} scroll={{x:800}} locale={{emptyText:'暂无工艺记录'}}/>},
        ]}/>
      <p className="trial-card-details-footnote">开卡时间：{stamp(card.time)}　开卡人：{show(card.by)}</p>
    </Modal>
    <RecipeDetailsModal number={recipe} orders={orders} markForOrder={markForOrder} onClose={()=>setRecipe(null)}/>
  </>
}
