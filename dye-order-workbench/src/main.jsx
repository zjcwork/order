import React, {useEffect,useMemo,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {App as AntApp, Avatar, Badge, Button, Card, ConfigProvider, Drawer, Empty, Input, Modal, Pagination, Popover, Select, Table, Tag, message} from 'antd'
import zhCN from 'antd/locale/zh_CN'
import {ClockCircleOutlined, FormOutlined, SafetyCertificateOutlined, NotificationOutlined, AuditOutlined, AppstoreOutlined, BellOutlined, BgColorsOutlined, CalendarOutlined, CheckSquareOutlined, ContainerOutlined, DatabaseOutlined, FileTextOutlined, HistoryOutlined, IdcardOutlined, MenuFoldOutlined, MenuOutlined, MenuUnfoldOutlined, PlusOutlined, QuestionCircleOutlined, RightOutlined, SearchOutlined, ToolOutlined, ThunderboltFilled} from '@ant-design/icons'
import dayjs from 'dayjs'
import 'dayjs/locale/zh-cn'
import 'antd/dist/reset.css'
import './style.css'
import brandLogo from '/dyeflow.svg?url'
import {clients,intakeColors,saveIntake,confirmOrder,readOrders,persistOrder,persistTrialBatch,ensureTrialCardDemos,statuses,storeKey} from './data'
import {FabricArt,Swatch} from './Graphics'
import Editor from './Editor'
import NewOrderReport from './NewOrderReport'
import {buildOrderReport} from './order-report'
import {amendConfirmedOrder} from './order-amendment'
import OrderSearch from './OrderSearch'
import OrderFabricCell from './OrderFabricCell'
import OrderMarkCell from './OrderMarkCell'
import {SampleTypeFilterMenu} from './SampleTypeFilter'
import OrderStatusFilter from './OrderStatusFilter'
import OrderManagement from './OrderManagement'
import ProductionPlanning from './ProductionPlanning'
import ProductionReview from './ProductionReview'
import WorkCardQuery from './WorkCardQuery'
import ProductionRepairs from './ProductionRepairs'
import ProductionChangeBoard from './ProductionChangeBoard'
import RecipeHistoryBoard from './RecipeHistoryBoard'
import {defaultOrderQuery,emptyOrderQuery,filterBySampleType,groupColorReviews,matchesOrderQuery,orderColorRows,orderSearchInfo} from './order-query'
import { checks, displayPlanBath, reportedColorQuantity } from './confirmation'
import TrialCards from './TrialCards'
import {applyTrialAction,trialState} from './trial-cards'
import {owningOrder,trialCardView,updateSelectedTrial} from './trial-card-context'
import {orderDetailRow} from './order-detail-row'
import LabColorControl from './LabColorControl'
import ColorPlanControl from './ColorPlanControl'
import {updateColorPlan} from './color-plan'
import ColorArchive from './ColorArchive'
import { orderHasSample } from './color-archive'
import {staff,workbenchActor} from './staff.js'
import { act, eventDetail, labColorValues, labFields, stageOf } from './workflow'
import Warehouse,{warehousePages} from './WarehouseBoard.jsx'
import {readLots,warehouseKey} from './warehouse'
import './workflow.css'
import './navigation.css'
import './order-workspace.css'
import './application-theme.css'

dayjs.locale('zh-cn')
const trialCardPages=[
  ['trial-cards',NotificationOutlined,'带布通知','notice'],
  ['trial-cards-running',ClockCircleOutlined,'进行中','running'],
  ['trial-cards-inspect',FormOutlined,'待验收','inspect'],
  ['trial-cards-confirm',SafetyCertificateOutlined,'待确认','confirm'],
  ['trial-cards-done',HistoryOutlined,'验收记录','done'],
]
const trialPageFor=tab=>trialCardPages.find(item=>item[3]===tab)?.[0] ?? 'trial-cards'
const pages={...warehousePages,orders:'订单确认','order-management':'订单查询','color-review':'颜色审核',workflow:'工艺审核',...Object.fromEntries(trialCardPages.map(([key,,label])=>[key,label])),'production-review':'工段工艺审核','production-planning':'排产计划','production-changes':'变更管理','work-card-query':'工卡查询','production-repairs':'回修管理','recipe-history':'配方履历',clients:'客户档案',colors:'色样档案',history:'操作记录'}
function pageFromLocation() {
  const key = window.location.hash.slice(1)
  if(key==='warehouse') return 'receiving'
  return Object.hasOwn(pages,key) ? key : 'orders'
}
const productionCardPages=[['production-review',AuditOutlined],['production-changes',AuditOutlined],['production-repairs',ToolOutlined],['work-card-query',SearchOutlined]]
const navGroups=[['订单管理',[['orders',FileTextOutlined],['color-review',BgColorsOutlined],['workflow',AuditOutlined],['order-management',AppstoreOutlined]]],['仓库管理',[['inbound',ContainerOutlined,'白坯入库'],['stock',DatabaseOutlined],['writeoff',CheckSquareOutlined]]],['生产管理',[['production-planning',CalendarOutlined],...trialCardPages,...productionCardPages]],['试样管理',[['recipe-history',HistoryOutlined]]],['工作记录',[['history',HistoryOutlined]]]]
const navigationGroupFor = page => navGroups.find(([title,items])=>
  items.some(([key])=>key===page) || (title==='订单管理' && ['clients','colors'].includes(page)) ||
  (title==='仓库管理' && Object.hasOwn(warehousePages,page)))
const initialOrders=()=>{try{return {records:readOrders()}} catch{return {records:[],failed:true}}}

function CardMenu({page,mini,go,title,childrenPages}) {
  const active=childrenPages.some(([key])=>key===page)
  const [expanded,setExpanded]=useState(true)
  useEffect(()=>{if(active)setExpanded(true)},[active])
  return <>
    {!mini && <button className="nav-item" title={title} aria-expanded={expanded}
      onClick={()=>setExpanded(!expanded)}>
      <IdcardOutlined/><span>{title}</span><RightOutlined style={{marginLeft:'auto',fontSize:10}} rotate={expanded?90:0}/>
    </button>}
    {(mini || expanded) && childrenPages.map(([key,Icon])=>
      <button key={key} title={pages[key]} className={'nav-item '+(page===key?'active':'')}
        style={mini?undefined:{paddingInlineStart:32}} aria-current={page===key?'page':undefined} onClick={()=>go(key)}>
        <Icon/><span>{pages[key]}</span>
      </button>)}
  </>
}

function Sidebar({page,go,help,mini,toggle}) {
  const [title,items] = navigationGroupFor(page)
  return <aside className={'sidebar module-sidebar'+(mini?' mini':'')}>
    <div className="module-sidebar-heading"><strong>{title}</strong><button className="collapse" onClick={toggle}
      aria-label={mini?'展开导航':'收起导航'}>{mini?<MenuUnfoldOutlined/>:<MenuFoldOutlined/>}</button></div>
    <nav className="side-nav" aria-label={title+'菜单'}>{items.map(([key,Icon,label=pages[key]])=>
      trialCardPages.some(([item])=>item===key) ?
        (key===trialCardPages[0][0] && <CardMenu title="带布卡" childrenPages={trialCardPages} key={key} page={page} mini={mini} go={go}/>) :
      productionCardPages.some(([item])=>item===key) ?
        (key===productionCardPages[0][0] && <CardMenu title="量产卡" childrenPages={productionCardPages} key={key} page={page} mini={mini} go={go}/>) :
      <button title={label} key={key} onClick={()=>go(key)} aria-current={page===key?'page':undefined}
        className={'nav-item '+(page===key?'active':'')}><Icon/><span>{label}</span></button>)}</nav>
    <div className="side-bottom"><button className="help-link" onClick={help} title="使用帮助"><QuestionCircleOutlined/><span>使用帮助</span></button>
      <div className="profile"><Avatar shape="square" size={34}>{workbenchActor.name[0]}</Avatar><div><strong>{workbenchActor.name}</strong><small>{workbenchActor.role}</small></div></div></div>
  </aside>
}

function OrderSwatch({order,line,index,sampleScope}) {
  const lab=order.lab
  const selected=sampleScope && line.color===sampleScope.color && line.colorCode===sampleScope.colorCode
  const approved=order.status==='已确认' && lab?.decision==='通过' && (lab.colors
    ? lab.colors.some(color=>color.colorCode===line.colorCode && color.color===line.color)
    : index===0 && (!lab.colorCode || lab.colorCode===line.colorCode))
  return <div className={'order-swatch swatch-cell'+(selected?' matched-swatch':'')}>
    {approved && <Swatch shade={line.shade || (selected && sampleScope.shade)}/>}
    <span className="color-code" title={line.colorCode}>{line.colorCode || '色号待补充'}</span>
  </div>
}
function Workbench(){
  const [initial]=useState(initialOrders),[orders,setOrders]=useState(initial.records)
  const [lotState,setLotState]=useState(()=>{try{return {lots:readLots()}}catch{return {lots:[],error:'白坯数据读取失败，请检查浏览器存储权限或数据格式。'}}})
  const {lots}=lotState
  const updateLots=lots=>setLotState({lots})
  const [page,setPage]=useState(pageFromLocation),[mobileNav,setMobileNav]=useState(false),[mini,setMini]=useState(false)
  const [modulePages,setModulePages]=useState({})
  const [productionPlan,setProductionPlan]=useState(null)
  const [workCardEdits,setWorkCardEdits]=useState({})
  const activeModule=navigationGroupFor(page)[0]
  const colorReview=page==='color-review'
  const processReview=page==='workflow'
  const trialTab=trialCardPages.find(([key])=>key===page)?.[3]
  const showTrialBoard=Boolean(trialTab) || processReview
  const loadTrialExamples=showTrialBoard || page==='recipe-history' || page==='order-management'
  const showOrderList=page==='orders' || colorReview
  const [orderTab,setOrderTab]=useState('待确认'),[reviewTab,setReviewTab]=useState('待审核')
  const [orderSampleType,setOrderSampleType]=useState('全部'),[reviewSampleType,setReviewSampleType]=useState('全部')
  const sampleTypeTab=colorReview?reviewSampleType:orderSampleType
  const tab=colorReview?reviewTab:orderTab
  const [query,setQuery]=useState(defaultOrderQuery)
  const [inputs,setInputs]=useState(query)
  const [current,setCurrent]=useState(1),[pageSize,setPageSize]=useState(6),[editor,setEditor]=useState(null),[help,setHelp]=useState(false),[notice,setNotice]=useState(false),[archiveSearch,setArchiveSearch]=useState('')
  const [sampleScope,setSampleScope]=useState(null)
  const [processReviewTab,setProcessReviewTab]=useState('review')
  const [boardTab,setBoardTab]=processReview?[processReviewTab,setProcessReviewTab]:[trialTab,next=>go(trialPageFor(next))]
  const confirmationDetails=page==='orders' || (editor?.confirmationDetails ?? colorReview)
  const [busy,setBusy]=useState(false)
  const saving=useRef(false)
  const [api,context]=message.useMessage()
  useEffect(()=>{
    if(initial.failed)api.error('无法读取本地订单，请检查浏览器存储权限。')
    const sync=e=>{
      if(e.key===warehouseKey){try{updateLots(readLots())}catch{setLotState({lots:[],error:'无法读取白坯数据'})}}
      if(e.key===storeKey&&e.newValue){try{setOrders(readOrders())}catch{api.error('无法同步本地订单')}}}
    window.addEventListener('storage',sync);return()=>window.removeEventListener('storage',sync)
  },[initial,api])
  useEffect(()=>{
    const syncPage=()=>{setPage(pageFromLocation());setMobileNav(false);setArchiveSearch('')}
    window.addEventListener('hashchange',syncPage)
    return ()=>window.removeEventListener('hashchange',syncPage)
  },[])
  useEffect(()=>{
    document.title=pages[page]+' · 染序 DyeFlow'
    setCurrent(1)
    if(navigationGroupFor(page)[1].some(([key])=>key===page))
      setModulePages(previous=>previous[activeModule]===page?previous:{...previous,[activeModule]:page})
  },[page,activeModule])
  const go=p=>{setPage(p);setMobileNav(false);setArchiveSearch('');if(window.location.hash!=='#'+p)window.location.hash=p}
  const applyQuery=next=>{setQuery(next);setInputs(next);setCurrent(1)}
  const clear=()=>{applyQuery(emptyOrderQuery);setSampleScope(null);setOrderSampleType('全部');setReviewSampleType('全部')}
  const changeTab=t=>{if(colorReview)setReviewTab(t);else setOrderTab(t);setCurrent(1)}
  const changeSampleType=type=>{
    if(colorReview) setReviewSampleType(type); else setOrderSampleType(type)
    setCurrent(1)
  }
  const showRelated=(status='待确认')=>{go('orders');clear();setOrderTab(status)}
  const relatedClient=name=>{showRelated(orders.find(order=>order.client===name)?.status);applyQuery({...emptyOrderQuery,client:name})}
  const relatedSample=sample=>{showRelated(orders.find(order=>orderHasSample(order,sample.key))?.status);applyQuery({...emptyOrderQuery,client:sample.client||undefined});setSampleScope(sample)}
  const searchInfo=useMemo(()=>{
    const lotsById=new Map(lots.map(lot=>[lot.id,lot]))
    return new Map(orders.map(order=>[order.id,orderSearchInfo(order,lotsById)]))
  },[orders,lots])
  const salesNames=[...new Set(Array.from(searchInfo.values()).flatMap(info=>info.sales))]
  const activeFilter=!!sampleScope || Object.values(query).some(Boolean) || sampleTypeTab!=='全部'
  const matching=useMemo(()=>orders.filter(order=>
    (!sampleScope || orderHasSample(order,sampleScope.key))
    && matchesOrderQuery(order,searchInfo.get(order.id),query)
  ),[orders,sampleScope,query,searchInfo])
  const reviewGroups=useMemo(()=>colorReview?groupColorReviews(matching):null,[colorReview,matching])
  const {counts:sampleCounts,groups:filtered}=useMemo(()=>{
    const ordersInStatus=colorReview?reviewGroups[reviewTab]:matching.filter(order=>order.status===orderTab)
    return filterBySampleType(showOrderList?ordersInStatus.map(order=>({order})):[],sampleTypeTab,colorReview?'lab':'report')
  },[showOrderList,colorReview,reviewGroups,reviewTab,matching,orderTab,sampleTypeTab])
  const tabs=colorReview?Object.entries(reviewGroups).map(([name,rows])=>({key:name,name,count:rows.length}))
    :statuses.map(name=>({key:name,name,count:orders.filter(order=>order.status===name).length}))
  const customerNames=Array.from(new Set([...orders.map(o=>o.client).filter(Boolean),...clients]))
  const commitOrders = async transaction => {
    if (saving.current || initial.failed) return null
    saving.current = true
    setBusy(true)
    try {
      const update = await transaction()
      setOrders(update.records)
      return update
    } catch (error) {
      if (error.name === 'OrderConflict') {
        const latest = readOrders()
        setOrders(latest)
        setEditor(null)
      }
      api.error(error.message || '订单保存失败，请重试。')
      return null
    } finally {
      saving.current = false
      setBusy(false)
    }
  }
  const persist = async (makeOrder,expected=editor?.order) => {
    const base=expected && owningOrder(expected)
    const saved=(await commitOrders(()=>persistOrder(base,(previous,live)=>
      updateSelectedTrial(previous,expected,view=>makeOrder(view,live)))))?.order
    return saved && expected!==base ? trialCardView(saved,expected.card.id) : saved
  }
  useEffect(()=>{
    if(!loadTrialExamples || initial.failed) return
    let active=true
    ensureTrialCardDemos().then(update=>{
      if(active) setOrders(update.records)
    }).catch(error=>{
      if(active) api.error(error.message || '带布示例加载失败，请重试')
    })
    return ()=>{active=false}
  },[loadTrialExamples,initial.failed,api])
  const save = async (fields,status) => {
    const row = await persist((previous, live) =>
      saveIntake(previous, fields, status, workbenchActor, live))
    if (!row) return
    setEditor(status==='已确认'?{order:row}:null)
    api.success(status==='已确认'?'订单已确认，已送化验室审核':'资料已暂存')
  }
  const submitReport = async draft => {
    const row=await persist((previous,live)=>{
      const report=buildOrderReport(draft,readLots(),live)
      return saveIntake(null,intakeColors(report),'待确认',workbenchActor,live)
    })
    if(!row) return false
    showRelated()
    setEditor(null)
    api.success('报单已提交，指定库存已锁定，订单待确认')
    return true
  }
  const saveAmendment = async (fields,reason) => {
    const row=await persist(previous=>amendConfirmedOrder(previous,fields,reason,workbenchActor))
    if(!row) return false
    setEditor(null)
    api.success(row.history.at(-1).previousLab?'修改已记录，颜色已送化验室复核':'订单修改已记录')
    return true
  }
  const handleAction = async (action, values) => {
    const fields = {...values}
    if(action==='issue' && showTrialBoard) fields.requiresAcceptance=true
    if (dayjs.isDayjs(fields.due)) fields.due = fields.due.format('YYYY-MM-DD')
    const row = await persist((previous,live) => act(previous,action,fields,workbenchActor,undefined,live))
    if (!row) return
    if(showTrialBoard && ['issue','finish'].includes(action)){
      setBoardTab(trialState(row))
      setEditor(null)
    } else setEditor(row.status==='已确认' && !(colorReview && action==='labPass') ? {order:row} : null)
    api.success(row.history.at(-1).action)
    return true
  }
  const saveLabField = (order,index,key,value) =>
    persist((previous,live)=>act(previous,'labEdit',{index,key,value},workbenchActor,undefined,live),order)
  const savePlanField = (order,index,key,value,reason) =>
    persist(previous=>updateColorPlan(previous,index,key,value,workbenchActor,reason),order)
  const confirmListedOrder = async order => {
    const saved=await persist(previous=>confirmOrder(previous,workbenchActor),order)
    if(saved) api.success('订单已确认，已送化验室审核')
  }
  const saveTrial = async (action,order,fields) => {
    const details=action==='inspect'?{...fields,marks:searchInfo.get(order.id)?.marks}:fields
    const row=await persist((previous,live)=>applyTrialAction(previous,action,details,workbenchActor,undefined,live),order)
    if(row) api.success(row.history.at(-1).action)
    return row && action==='issueTrial' ? trialCardView(row,row.history.at(-1).cardId) : row
  }
  const saveTrialBatch = async (action,entries,fields) => {
    const details=fields.map((value,index)=>action==='inspect'
      ? {...value,marks:searchInfo.get(entries[index].order.id)?.marks} : value)
    const saved=await commitOrders(()=>persistTrialBatch(entries,action,details,workbenchActor))
    if(saved) api.success('已'+({inspect:'验收',confirm:'确认',print:'登记打印'}[action])+' '+entries.length+' 条记录')
    return Boolean(saved)
  }
  const openTrialQueue=order=>{
    setEditor(null)
    go(trialPageFor(trialState(order)))
  }
  const openOrder=(order,{confirmationDetails=colorReview}={})=>{setEditor({order,confirmationDetails});setNotice(false)}
  const orderRow=({order})=>orderDetailRow(()=>openOrder(order),busy)
  const orderCell=row=>({rowSpan:row.rowSpan})
  const commonCols=[
    {title:'订字',key:'marks',width:120,fixed:'left',className:'order-mark-column',onCell:orderCell,render:(_,{order})=>{
      const marks=searchInfo.get(order.id).marks
      return <OrderMarkCell order={order}>
        {marks.length?<div className="order-marks">{marks.map(mark=><span key={mark}>{mark}</span>)}</div>:<span className="muted">—</span>}
      </OrderMarkCell>
    }},
    {title:'面料品名',key:'fabric',width:137,onCell:orderCell,render:(_,{order})=><OrderFabricCell order={order}/>},
    {title:'色号',key:'colors',width:137,render:(_,{order,line,index})=><OrderSwatch order={order} line={line} index={index} sampleScope={sampleScope}/>},
  ]
  const bathColumn={title:'浴比',key:'bathRatio',width:84,render:(_,{line})=>displayPlanBath(line) || '—'}
  const cols=colorReview ? [...commonCols,bathColumn,
    ...labFields.map(field=>({
      key:field.key,title:field.title,width:field.width,
      ...(field.key==='sampleType' && {
        filtered:sampleTypeTab!=='全部',
        filterDropdown:({close})=><SampleTypeFilterMenu counts={sampleCounts} value={sampleTypeTab}
          onChange={type=>{changeSampleType(type);close()}}/>,
      }),
      render:(_,row)=><LabColorControl field={field} row={row} orders={orders} busy={busy} onSave={saveLabField}/>,
    })),
    ...(reviewTab==='待审核'?[{
      title:'操作',key:'labReview',width:80,fixed:'right',onCell:orderCell,
      render:(_,{order})=><Button type="link" size="small" disabled={busy} onClick={()=>openOrder(order,{confirmationDetails:false})}>审核</Button>,
    }]:[]),
  ] : [...commonCols,
    {title:'色号报单数量',key:'reportedQuantity',width:130,render:(_,{line})=>reportedColorQuantity(line)},
    {title:'预排数量',key:'plannedQuantity',width:220,render:(_,row)=><ColorPlanControl field="quantity" row={row} busy={busy} onSave={savePlanField}/>},
    {title:'排缸类型',key:'vatType',width:130,render:(_,row)=><ColorPlanControl field="vatType" row={row} busy={busy} onSave={savePlanField}/>},
    {title:'预估缸重',key:'vatWeight',width:130,render:(_,row)=><ColorPlanControl field="vatWeight" row={row} busy={busy} onSave={savePlanField}/>},
    bathColumn,
    {title:'交货日期',dataIndex:['order','due'],width:109,onCell:orderCell,render:(v,{order})=><div className="cell-stack due"><span>{order.factoryDue||v||'待补充'}</span>{order.priority&&<small className="urgent"><ThunderboltFilled/>加急</small>}</div>},
    {title:'操作',width:76,fixed:'right',onCell:orderCell,render:(_,{order})=><Button type="link" size="small" className="order-row-action" disabled={busy} icon={<RightOutlined/>} iconPosition="end"
      onClick={()=>order.status==='待确认'?confirmListedOrder(order):setEditor({order,amendment:order.status==='已确认'})}>{order.status==='已确认'?'修改':order.status==='待补充'?'补充':'确认'}</Button>},
  ]
  const numPages=Math.max(1,Math.ceil(filtered.length/pageSize)),visiblePage=Math.min(current,numPages)
  const listed=orderColorRows(filtered.slice((visiblePage-1)*pageSize,visiblePage*pageSize))
  const urgent=orders.filter(o=>o.priority&&stageOf(o)!=='approved').sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999'))
  const nav=<Sidebar page={page} go={go} help={()=>{setHelp(true);setMobileNav(false)}} mini={mini} toggle={()=>setMini(!mini)}/>
  const warehouseHero={'warehouse-home':['FABRIC INVENTORY','按批次查看在库、锁定和可用数量，办理报单领用及退仓。']}
  const heroInfo={...warehouseHero,clients:['CUSTOMER DIRECTORY','查看客户报单记录与待跟进订单。'],colors:['COLOR LIBRARY','按面料品名归档，区分不同颜色、色号和客户的订单色样。'],history:['ACTIVITY LOG','查看报单确认、颜色审核、带布进度与工艺审核记录。']}
  return <div className={'shell workspace-layout'+(mini?' compact':'')}>{context}<div className="desktop-side">{nav}</div>
    <Drawer rootClassName="module-navigation-drawer" open={mobileNav} placement="left" width={214} onClose={()=>setMobileNav(false)} closable={false} styles={{body:{padding:0}}}>{mobileNav&&<Sidebar page={page} go={go} help={()=>{setHelp(true);setMobileNav(false)}} mini={false} toggle={()=>setMobileNav(false)}/>}</Drawer>
    <header className="topbar global-topbar">
      <div className="global-brand"><button className="mobile-trigger" onClick={()=>setMobileNav(true)} aria-label="打开导航"><MenuOutlined/></button><img src={brandLogo} alt=""/><strong>航民股份四车间</strong></div>
      <nav className="module-nav" aria-label="业务模块">{navGroups.map(([title,items])=>
        <button key={title} className={activeModule===title?'active':''} aria-current={activeModule===title?'true':undefined}
          onClick={()=>go(modulePages[title] || items[0][0])}>{title}</button>)}</nav>
      <div className="top-actions"><span className="header-role" aria-label="当前岗位">{workbenchActor.role}</span><CalendarOutlined/><span>{dayjs().format('YYYY年M月D日')}<span className="weekday">{dayjs().format('dddd')}</span></span><i/><Popover placement="bottomRight" trigger="click" open={notice} onOpenChange={setNotice} title="加急订单提醒" content={<div className="notice-list">{urgent.length?urgent.slice(0,5).map(o=><button key={o.id} onClick={()=>openOrder(o)}><span><b>{o.client}</b> · {o.fabric}<small>{o.id} · {o.factoryDue||o.due||'交期待补充'}</small></span><RightOutlined/></button>):'暂无待处理的加急订单'}</div>}><button className="notification" aria-label="订单提醒"><Badge dot={urgent.length>0} color="#7282ef"><BellOutlined/></Badge></button></Popover></div></header>
    <div className="main-shell">
    <main className={showOrderList || (page!=='production-review' && productionCardPages.some(([key])=>key===page))?'order-workspace order-reference-layout':processReview || page==='order-management' ? 'order-workspace' : undefined}>{heroInfo[page] && <section className="hero"><div className="hero-text"><div className="eyebrow"><i/>{heroInfo[page][0]}</div><h1>{pages[page]}</h1><p>{heroInfo[page][1]}</p></div><FabricArt/></section>}
    {page==='production-review'?<ProductionReview/>:page==='production-changes'?<ProductionChangeBoard/>:page==='production-repairs'?<ProductionRepairs plan={productionPlan} edits={workCardEdits}/>:page==='work-card-query'?<WorkCardQuery plan={productionPlan} edits={workCardEdits} onEdit={setWorkCardEdits}/>:page==='production-planning'?<ProductionPlanning edits={workCardEdits} value={productionPlan} onChange={setProductionPlan}/>:page==='recipe-history'?<RecipeHistoryBoard orders={orders} searchInfo={searchInfo}/>:page==='order-management'?<OrderManagement orders={orders} lots={lots} searchInfo={searchInfo}/>:showTrialBoard?<TrialCards key={page} orders={orders} reviewSearchInfo={processReview?searchInfo:undefined} markForOrder={order=>searchInfo.get(order.id)?.marks || []}
      tab={boardTab} onTabChange={setBoardTab} busy={busy} onOpen={openOrder}
      onSave={saveTrial} onSaveBatch={saveTrialBatch} onLab={()=>go('color-review')}/>:warehousePages[page]?(lotState.error?<div role="alert">{lotState.error}</div>:<Warehouse key={page} page={page} go={go} lots={lots} orders={orders} onLots={updateLots} onOrders={setOrders} customers={[...new Set([...customerNames,...lots.map(l=>l.client).filter(Boolean)])]} actor={workbenchActor.name} api={api} onReport={lot=>setEditor({order:null,lot})}/>):showOrderList?<>
      <OrderSearch value={inputs} onChange={setInputs} onReset={clear} salesNames={salesNames} customerNames={customerNames}
        onQuery={next=>{if(sampleScope && next.client!==query.client)setSampleScope(null);applyQuery(next)}}>
      </OrderSearch>
      <Card className="list-card" styles={{body:{padding:0}}}><div className="panel-head order-list-header">
        <div className="section-label"><span className="section-line"/><h2>订单列表</h2></div>
        <span className="toolbar-filter-label">状态</span>
        <OrderStatusFilter compact label={colorReview?'按颜色审核状态筛选':'按订单状态筛选'} items={tabs} value={tab} onChange={changeTab}/>
        {!colorReview && <div className="toolbar-sample-filter"><span className="toolbar-filter-label">打样</span>
          <OrderStatusFilter compact label="按打样类型筛选" value={sampleTypeTab} onChange={changeSampleType}
            items={Object.entries(sampleCounts).map(([key,count])=>({key,name:key==='不打不抄'?'不打样不抄样':key,count}))}/>
        </div>}
        <div className="head-buttons"><Button type="primary" icon={<PlusOutlined/>} onClick={()=>setEditor({order:null})}>新建订单</Button></div>
      </div>
      {sampleScope&&<div className="sample-scope"><span>关联色样</span><Tag color="geekblue" closable onClose={()=>{setSampleScope(null);applyQuery({...query,client:undefined})}}>{[sampleScope.fabric,sampleScope.color,sampleScope.colorCode,sampleScope.client].filter(Boolean).join(' · ')}</Tag></div>}
      <div className="table-wrap order-list-table"><Table bordered rowKey="key" columns={[{title:'序号',key:'sequence',width:58,align:'center',onCell:orderCell,render:(_,{groupIndex})=>(visiblePage-1)*pageSize+groupIndex+1},...cols]} dataSource={listed} onRow={orderRow} pagination={false} size="small" tableLayout="fixed" scroll={{x:58+cols.reduce((sum,col)=>sum+col.width,0)}} locale={{emptyText:<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有符合条件的订单">{activeFilter&&<Button onClick={clear}>重置筛选</Button>}</Empty>}}/></div>
      <footer className="list-footer"><span>当前：{tab} / {sampleTypeTab==='不打不抄'?'不打样不抄样':sampleTypeTab}　共 <b>{filtered.length}</b> 笔订单 · 打样分类数量按色号统计</span><div className="pager"><Pagination size="small" current={visiblePage} total={filtered.length} pageSize={pageSize} onChange={setCurrent} showSizeChanger={false} showLessItems/><Select size="small" aria-label="每页订单数" value={pageSize} options={[6,10,12,24].map(n=>({value:n,label:n+' 条/页'}))} onChange={v=>{setPageSize(v);setCurrent(1)}}/></div></footer>
    </Card></>:page==='colors'?<ColorArchive orders={orders} onRelated={relatedSample}/>:<section className="list-card archive"><div className="panel-head"><div className="section-label"><span className="section-line"/><h2>{page==='clients'?'客户列表':'订单操作记录'}</h2></div><Input prefix={<SearchOutlined/>} allowClear value={archiveSearch} onChange={e=>setArchiveSearch(e.target.value)} placeholder={page==='history'?'搜索订单号或操作':'搜索客户名称'}/></div>
      {page==='history'?<Table bordered rowKey="key" pagination={{pageSize:10,showSizeChanger:false}} scroll={{x:580}} dataSource={orders.flatMap(o=>(o.history||[]).map((h,i)=>({...h,id:o.id,order:o,key:o.id+'-'+i}))).filter(h=>(h.id+h.action+eventDetail(h)).includes(archiveSearch)).sort((a,b)=>b.time.localeCompare(a.time))} columns={[{title:'操作时间',dataIndex:'time',render:t=>dayjs(t).format('YYYY-MM-DD HH:mm')},{title:'订单编号',dataIndex:'id',render:(id,r)=><button className="order-code" onClick={()=>openOrder(r.order)}>{id}</button>},{title:'操作内容',dataIndex:'action',render:(value,h)=><div className="cell-stack"><span>{value}</span>{eventDetail(h)&&<small className="log-detail">{eventDetail(h)}</small>}</div>},{title:'操作人',dataIndex:'by',render:(by,h)=><div className="cell-stack"><span>{by}</span><small>{h.department||'业务跟单员'}</small></div>}]}/>:<div className="catalog-grid">{customerNames.filter(name=>name.includes(archiveSearch)).map(name=>{
        const arr=orders.filter(o=>o.client===name)
        return <button className="catalog-item" key={name} onClick={()=>relatedClient(name)}><Avatar shape="square">{name.slice(0,1)}</Avatar><div><strong>{name}</strong><small>待跟进 {arr.filter(o=>stageOf(o)!=='approved').length} 笔</small><span>{arr.length} 笔订单 <RightOutlined/></span></div></button>})}{!customerNames.some(n=>n.includes(archiveSearch))&&<Empty description="没有匹配的记录"/>}</div>}
    </section>}</main></div>
    {editor && (editor.order
      ? <Editor key={editor.order.id+(editor.amendment?'amend':confirmationDetails?'confirmation':editor.order.status==='已确认'?'flow':'edit')} order={editor.order} amendment={editor.amendment} confirmationDetails={confirmationDetails} onAmend={saveAmendment} lots={lots} orders={orders} references={orders.filter(o=>o.id!==editor.order.id).map(o=>o.id)} onAct={handleAction} onTrialQueue={openTrialQueue} busy={busy} onSave={save} onClose={()=>setEditor(null)}/>
      : <NewOrderReport initialLot={editor.lot} lots={lots} orders={orders} customers={customerNames} salesNames={salesNames} defaultSales={staff['业务跟单员']}
          busy={busy} onClose={()=>setEditor(null)} onSubmit={submitReport}/>)}
    <Modal open={help} title="订单工作台使用帮助" footer={<Button type="primary" onClick={()=>setHelp(false)}>知道了</Button>} onCancel={()=>setHelp(false)}><div className="help-content"><h3>1. 录入客户报单</h3><p>点击“新建订单”，选择订单类型、业务员和客户，指定已入库的坯布批次和用量。录入各色数量、交付和加工要求后，预览并提交。提交成功后，批次用量锁定，订单进入“待确认”。</p><h3>2. 核对并补充资料</h3><p>在订单列表点击“核对”或“补充”，可随时切换到“原始报单”对照。资料不齐时可以暂存。</p><h3>3. 确认订单</h3><p>补齐客户、数量和{checks.length} 组确认资料后，点击“确认订单”送化验室审核。</p><h3>4. 审色、带布与工艺审核</h3><p>生产科可在“颜色审核”核对颜色及染料类型，在“{pages.workflow}”办理带布及工艺审核。生产科可在工艺审核各状态下为同一订单开立多张带布卡，每张卡独立登记进度和验收结果。开卡时逐道填写工序名称和拟用工艺。带布执行人员在各工序点“登记”，填写进度、实际工艺。整卡进度按各道工序等权汇总。所有工序完成后登记带布结果。生产科在订单中逐行对照拟用与实际工艺，可筛选有差异的工序，通过或退回原卡复做。</p><p className="muted">工作台包含示例报单。修改保存在当前浏览器。</p></div></Modal>
  </div>
}
createRoot(document.getElementById('root')).render(<ConfigProvider locale={zhCN} theme={{token:{colorPrimary:'#2563eb',colorText:'#334155',colorTextSecondary:'#6b778a',colorBorder:'#dce3ed',borderRadius:4,controlHeight:32,fontSize:13,fontFamily:'Inter, -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif'},components:{Button:{primaryShadow:'none',defaultShadow:'none'},Table:{headerBg:'#f3f6fa',rowHoverBg:'#f5f9ff',borderColor:'#edf0f5'},Pagination:{itemActiveBg:'#fff'}}}}><AntApp><Workbench/></AntApp></ConfigProvider>)
