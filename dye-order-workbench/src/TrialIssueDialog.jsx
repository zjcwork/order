import {confirmationProcessSteps} from './trial-card-details'
import React,{useMemo,useRef,useState} from 'react'
import {Button,DatePicker,Form,Input,Modal,Table,Tabs,Tag} from 'antd'
import dayjs from 'dayjs'
import {staff} from './staff.js'
import {issueProcessSteps,prepareIssueStep,trialProcessSources} from './trial-processes'
import {editableProcessSteps,newProcessStep} from './process-parameters'
import TrialIssueSummary from './TrialIssueSummary'
import TrialProcessPlanner from './TrialProcessPlanner'
import TrialProcessDetails,{ProcessDetailTable} from './TrialProcessDetails'
import TrialProcessLibrary from './TrialProcessLibrary'
import {buildTrialIssueLibrary} from './process-library'
import RecipeDetailsModal from './RecipeDetailsModal'
import './trial-issue.css'

const tabs=[['history','工艺库'],['trials','带布工艺'],['routes','工艺路线']]
const display=value=>value==null || value===''?'—':value
const measure=(value,unit)=>value>0?value+' '+(unit || ''):'—'

export default function TrialIssueDialog({order,orders,markForOrder,busy,onCancel,onSubmit,mode='issue',reviewing=false,reviewStatus,record}) {
  const [form]=Form.useForm()
  const [tab,setTab]=useState('history')
  const [query,setQuery]=useState('')
  const [similar,setSimilar]=useState(false)
  const [libraryQueryOpen,setLibraryQueryOpen]=useState(false)
  const [recipe,setRecipe]=useState(null)
  const [recipeDetails,setRecipeDetails]=useState(null)
  const [synced,setSynced]=useState('')
  const printAfterSave=useRef(false)
  const confirming=mode==='confirmProcess'
  const canConfirm=confirming && record?.result==='合格'
  const readOnly=mode==='preview' || (confirming && !canConfirm)
  const editable=mode==='issue' || mode==='approveDirect' || canConfirm
  const library=useMemo(()=>buildTrialIssueLibrary(orders,markForOrder),[orders,markForOrder])
  const sources=useMemo(()=>{
    const result=trialProcessSources(orders)
    const archived=new Set(result.history.map(row=>row.cardId+'-'+row.colorCode))
    result.history=[...result.history,...result.cards.filter(row=>!archived.has(row.cardId+'-'+row.colorCode))]
    const routes=new Map()
    for(const row of [...result.history,...result.trials]) {
      const names=row.steps.map(step=>step.name)
      const key=names.join(' → ')
      if(!routes.has(key))routes.set(key,{key,mark:key,cardId:'',steps:names.map(name=>({name,planned:name})),
        details:names.map(newProcessStep),fabric:'',status:'已有工艺路线'})
    }
    const names=['白坯发货','订边缝纫','平蒸','成品收货']
    const key=names.join(' → ')
    if(!routes.has(key))routes.set(key,{key,mark:key,steps:names.map(name=>({name,planned:name})),
      details:names.map(newProcessStep),fabric:'',status:'基础路线'})
    result.routes=[...routes.values()]
    return result
  },[orders])
  const marks=markForOrder(order)
  const term=query.trim().toLowerCase()
  const rows=sources[tab].filter(row=>(!similar || tab==='routes' || row.fabric===order.fabric) &&
    [row.cardId,row.orderId,row.mark,row.fabric,row.colorCode].some(value=>String(value || '').toLowerCase().includes(term)))
  const due=order.factoryDue || order.due
  const initialDue=due && dayjs(due).isValid()?dayjs(due):undefined
  const recipeNo=order.recipeNo || ''
  const card=(confirming && record?.snapshot) || order.card
  const confirmedPlan=mode==='approve' && record?.confirmedSteps
  const steps=confirmedPlan || card?.steps
  const currentProcess=steps?.length ? {details:steps}
    : card?.plannedProcess ? {details:[{name:'整卡工艺',planned:card.plannedProcess,actual:card.actualProcess}]} : null
  const inspectedSteps=confirming && currentProcess ? confirmationProcessSteps(card,record?.confirmationValues) : []
  const initialSteps=inspectedSteps.map(step=>({...step,parameters:step.parameters.map(item=>
    item.label==='配方' && !item.setting && /^c[^\s]+$/i.test(recipeNo)
      ? {...item,setting:recipeNo} : item)}))
  function sync(mode) {
    form.setFieldValue('steps',editableProcessSteps(recipe,mode).map(step=>prepareIssueStep(step,recipeNo)))
    setSynced('已同步'+(mode==='actual'?'实际值':'设定值'))
  }
  async function submit() {
    if(busy || readOnly)return
    if(mode==='approve') return onSubmit({}, {})
    const values=form.getFieldsValue(true)
    if(confirming) {
      return onSubmit({result:'通过',steps:issueProcessSteps(values.steps)},{print:printAfterSave.current})
    }
    await onSubmit({...values,due:values.due?.format('YYYY-MM-DD'),steps:issueProcessSteps(values.steps),
      requiresAcceptance:mode==='issue'},{print:printAfterSave.current})
  }
  function save(print=false) {
    printAfterSave.current=print
    form.submit()
  }
  const columns=tab==='routes' ? [
    {title:'工艺路线',dataIndex:'mark'},
    {title:'来源',dataIndex:'status',width:120},
    {title:'操作',width:70,render:(_,row)=><Button type="link" size="small" onClick={()=>setRecipe(row)}>查看</Button>},
  ] : [
    {title:'流程卡号',dataIndex:'cardId',width:135,render:display},
    {title:'订字',key:'mark',width:130,render:(_,row)=>display(markForOrder(orders.find(item=>item.id===row.orderId))?.join(' / ') || row.mark)},
    {title:'品名',dataIndex:'fabric',width:125,render:display},
    {title:'色号',dataIndex:'colorCode',width:95,render:display},
    {title:'白坯门幅/克重',width:130,render:(_,row)=><div className="cell-stack">
      <span>{measure(row.width,row.widthUnit || 'cm')}</span><span>{measure(row.weight,row.weightUnit || 'g/m²')}</span></div>},
    {title:'成品门幅/克重',width:130,render:(_,row)=><div className="cell-stack">
      <span>{display(row.finishedWidth)}</span><span>{display(row.finishedWeight)}</span></div>},
    {title:'连缸号/加料',dataIndex:'linkedVat',width:110,render:display},
    {title:'不良/原因',width:130,render:(_,row)=><div className="cell-stack"><Tag color={row.status==='进行中'?'orange':undefined}>{row.status}</Tag><span>{display(row.reason)}</span></div>},
  ]
  const footerNote=confirming?'带布卡 '+order.card.id:mode==='issue'?'整张带布卡共用工艺':mode==='approveDirect'?'审核通过后进入待排产':reviewStatus
  return <Modal open aria-label={confirming?'确认工艺':reviewing?'工艺审核':'工艺开卡'} width="min(1920px, 98vw)" className="trial-issue-dialog"
    onCancel={()=>{if(!busy)onCancel()}} maskClosable={!busy} closable={!busy} keyboard={!busy}
    footer={<div className="trial-issue-footer"><span>{footerNote}{confirming && !canConfirm && ' · 请在待确认列表办理不通过或重带'}{synced?' · '+synced:''}</span><div>
      <Button disabled={busy} onClick={onCancel}>{readOnly?'关闭':'取消'}</Button>
      {editable && <Button disabled={busy} onClick={()=>{form.setFieldValue('steps',[]);setSynced('')}}>清空数据</Button>}
      {!readOnly && <Button type="primary" loading={busy} onClick={()=>save()}>{confirming?'保存确认':mode==='issue'?'保存':'通过工艺审核'}</Button>}
      {(mode==='issue' || canConfirm) && <Button type="primary" disabled={busy} onClick={()=>save(true)}>保存并打印</Button>}
    </div></div>}>
    <Form form={form} layout="vertical" size="small" disabled={busy} onFinish={submit}
      initialValues={{owner:staff['带布执行'],due:initialDue,steps:initialSteps}}
      scrollToFirstError={{block:'nearest',focus:true}}>
      <TrialIssueSummary order={order} marks={marks} minimalHeader/>
      {mode==='issue' && !initialDue && <Form.Item name="due" label="计划完成日期" rules={[{required:true,message:'请选择计划完成日期'}]}>
        <DatePicker/>
      </Form.Item>}
      <div className="trial-issue-processes">
        <section aria-label="工艺来源" className="trial-process-sources">
          <Tabs activeKey={tab} onChange={value=>{setTab(value);setRecipe(null)}} items={tabs.map(([key,label])=>({key,label}))}
            tabBarExtraContent={tab==='history'?{right:<Button size="small" aria-haspopup="dialog" disabled={busy}
              onClick={()=>setLibraryQueryOpen(true)}>相似工艺查询</Button>}:undefined}/>
          {tab==='history' && <div hidden={Boolean(recipe)}><TrialProcessLibrary key={order.id} groups={library} marks={marks} fabric={order.fabric}
            busy={busy} cardColumns={columns} onSelect={setRecipe} queryOpen={libraryQueryOpen}
            onQueryClose={()=>setLibraryQueryOpen(false)}/></div>}
          {recipe ? <TrialProcessDetails compare recipe={recipe} busy={busy} onClose={()=>setRecipe(null)} onSync={editable?sync:undefined} onRecipe={setRecipeDetails}/> : tab!=='history' && <>
            <div className="trial-process-search"><Input aria-label="查询工艺" allowClear value={query}
              onChange={event=>setQuery(event.target.value)} placeholder="搜索流程卡号、订字、品名或色号"/>
              <Button aria-pressed={similar} type={similar?'primary':'default'} onClick={()=>setSimilar(!similar)}>相似工艺查询</Button></div>
            <Table aria-label="可选工艺" bordered size="small" rowKey="key" columns={columns} dataSource={rows}
              onRow={row=>({onClick:()=>{if(!busy)setRecipe(row)}})}
              scroll={{x:tab==='routes'?undefined:985,y:410}} pagination={{pageSize:10,showSizeChanger:false,hideOnSinglePage:true}}
              locale={{emptyText:'暂无符合条件的工艺'}}/>
          </>}
        </section>
        {editable ? <TrialProcessPlanner busy={busy} recipeNo={recipeNo} onRecipe={setRecipeDetails}/> :
          <section className="trial-process-planner" aria-label="工艺信息">
            <header><h3>工艺信息</h3></header>
            {currentProcess ? <ProcessDetailTable recipe={currentProcess} settingsOnly={Boolean(confirmedPlan)} onRecipe={setRecipeDetails}/> : <span className="muted">暂无工艺记录</span>}
          </section>}
      </div>
    </Form>
    <RecipeDetailsModal number={recipeDetails} orders={orders} markForOrder={markForOrder} onClose={()=>setRecipeDetails(null)}/>
  </Modal>
}
