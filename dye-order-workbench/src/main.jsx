import React, {useEffect,useMemo,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {App as AntApp, Avatar, Badge, Button, ConfigProvider, Drawer, Empty, Input, Modal, Pagination, Popover, Select, Table, Tag, message} from 'antd'
import zhCN from 'antd/locale/zh_CN'
import {AuditOutlined, AppstoreOutlined, BellOutlined, BgColorsOutlined, CalendarOutlined, CheckSquareOutlined, ContainerOutlined, DatabaseOutlined, ExportOutlined, FileTextOutlined, HistoryOutlined, IdcardOutlined, InboxOutlined, MenuFoldOutlined, MenuOutlined, MenuUnfoldOutlined, PlusOutlined, QuestionCircleOutlined, RightOutlined, SearchOutlined, SkinOutlined, TeamOutlined, ThunderboltFilled} from '@ant-design/icons'
import dayjs from 'dayjs'
import 'dayjs/locale/zh-cn'
import 'antd/dist/reset.css'
import './style.css'
import {clients,intakeColors,saveIntake,confirmOrder,readOrders,persistOrder,persistTrialBatch,ensureTrialCardDemos,statuses,storeKey,today} from './data'
import {FabricArt,Swatch} from './Graphics'
import Editor from './Editor'
import NewOrderReport from './NewOrderReport'
import {buildOrderReport} from './order-report'
import {amendConfirmedOrder} from './order-amendment'
import OrderSearch from './OrderSearch'
import {emptyOrderQuery,groupColorReviews,matchesOrderQuery,orderSearchInfo} from './order-query'
import { checks, colorFields, plannedOrderColors, displayPlanBath, reportedColorQuantity, reportFields, reportTime, requiredMeters, trialRequirementField } from './confirmation'
import ReviewBoard from './ReviewBoard'
import TrialCards from './TrialCards'
import {applyTrialAction,trialState} from './trial-cards'
import LabColorControl from './LabColorControl'
import ColorPlanControl from './ColorPlanControl'
import {updateColorPlan} from './color-plan'
import ColorArchive from './ColorArchive'
import { orderHasSample } from './color-archive'
import { staff } from './OrderFlow'
import { act, eventDetail, labColorValues, labFields, stageOf, stages } from './workflow'
import Warehouse,{warehousePages} from './WarehouseBoard.jsx'
import {readLots,warehouseKey} from './warehouse'
import './workflow.css'

dayjs.locale('zh-cn')
const pages={...warehousePages,orders:'订单管理','color-review':'颜色审核',workflow:'审核与带布','trial-cards':'带布卡',clients:'客户档案',colors:'色样档案',history:'操作记录'}
function pageFromLocation() {
  const key = window.location.hash.slice(1)
  if(key==='warehouse') return 'receiving'
  return Object.hasOwn(pages,key) ? key : 'orders'
}
const navGroups=[['业务管理',[['orders',FileTextOutlined,'订单确认'],['color-review',BgColorsOutlined],['workflow',AuditOutlined],['clients',TeamOutlined],['colors',SkinOutlined]]],['仓库管理',[['warehouse-home',AppstoreOutlined],['receiving',InboxOutlined,'白坯收货'],['inbound',ContainerOutlined,'白坯入库'],['stock',DatabaseOutlined],['writeoff',CheckSquareOutlined]]],['生产管理',[['trial-cards',IdcardOutlined]]],['工作记录',[['history',HistoryOutlined]]]]
const safeCSV=v=>'"'+String(v??'').replace(/^[=+@\-\t\r]/,"'$&").replaceAll('"','""')+'"'
const initialOrders=()=>{try{return {records:readOrders()}} catch{return {records:[],failed:true}}}

function Sidebar({page,go,help,mini,toggle,role}){
  return <aside className={'sidebar'+(mini?' mini':'')}>
    <div className="brand"><img src="/dyeflow.svg" alt=""/><div><strong>染序<span className="brand-en">DyeFlow</span></strong><small>印染业务管理系统</small></div></div>
    <div className="side-nav">{navGroups.map(([title,items])=><div className="nav-group" key={title}><div className="nav-caption">{title}</div>{items.map(([key,Icon,label=pages[key]])=><button title={label} key={key} onClick={()=>go(key)} className={'nav-item '+(page===key?'active':'')}><Icon/><span>{label}</span>{page===key&&<i/>}</button>)}</div>)}</div>
    <div className="side-bottom"><button className="help-link" onClick={help} title="使用帮助"><QuestionCircleOutlined/><span>使用帮助</span></button><div className="profile"><Avatar shape="square" size={34}>{staff[role][0]}</Avatar><div><strong>{staff[role]}</strong><small>{role}</small></div><button className="collapse" onClick={toggle} aria-label="收起导航"><MenuFoldOutlined/></button></div></div>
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
  const colorReview=page==='color-review'
  const showOrderList=page==='orders' || colorReview
  const [orderTab,setOrderTab]=useState('待确认'),[reviewTab,setReviewTab]=useState('待审核')
  const tab=colorReview?reviewTab:orderTab
  const [query,setQuery]=useState(()=>({...emptyOrderQuery,start:today().subtract(1,'month').format('YYYY-MM-DD'),end:today().format('YYYY-MM-DD')}))
  const [inputs,setInputs]=useState(query)
  const [current,setCurrent]=useState(1),[pageSize,setPageSize]=useState(6),[editor,setEditor]=useState(null),[help,setHelp]=useState(false),[notice,setNotice]=useState(false),[archiveSearch,setArchiveSearch]=useState('')
  const [sampleScope,setSampleScope]=useState(null)
  const workbenchRole=useState('业务跟单员')
  const colorReviewRole=useState('化验室')
  const trialRole=useState('生产科')
  const [trialTab,setTrialTab]=useState('notice')
  const [role,setRole]=colorReview?colorReviewRole:page==='trial-cards'?trialRole:workbenchRole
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
  useEffect(()=>{document.title=pages[page]+' · 染序 DyeFlow';setCurrent(1)},[page])
  const go=p=>{setPage(p);setMobileNav(false);setArchiveSearch('');if(window.location.hash!=='#'+p)window.location.hash=p}
  const applyQuery=next=>{setQuery(next);setInputs(next);setCurrent(1)}
  const clear=()=>{applyQuery(emptyOrderQuery);setSampleScope(null)}
  const changeTab=t=>{if(colorReview)setReviewTab(t);else setOrderTab(t);setCurrent(1)}
  const showRelated=(status='待确认')=>{go('orders');clear();setOrderTab(status)}
  const relatedClient=name=>{showRelated(orders.find(order=>order.client===name)?.status);applyQuery({...emptyOrderQuery,client:name})}
  const relatedSample=sample=>{showRelated(orders.find(order=>orderHasSample(order,sample.key))?.status);applyQuery({...emptyOrderQuery,client:sample.client||undefined});setSampleScope(sample)}
  const searchInfo=useMemo(()=>{
    const lotsById=new Map(lots.map(lot=>[lot.id,lot]))
    return new Map(orders.map(order=>[order.id,orderSearchInfo(order,lotsById)]))
  },[orders,lots])
  const salesNames=[...new Set(Array.from(searchInfo.values()).flatMap(info=>info.sales))]
  const activeFilter=!!sampleScope || Object.values(query).some(Boolean)
  const matching=useMemo(()=>orders.filter(order=>
    (!sampleScope || orderHasSample(order,sampleScope.key))
    && matchesOrderQuery(order,searchInfo.get(order.id),query)
  ),[orders,sampleScope,query,searchInfo])
  const reviewGroups=useMemo(()=>colorReview?groupColorReviews(matching):null,[colorReview,matching])
  const filtered=colorReview?reviewGroups[reviewTab]:matching.filter(order=>order.status===orderTab)
  const tabs=colorReview?Object.entries(reviewGroups).map(([name,rows])=>[name,rows.length])
    :statuses.map(name=>[name,orders.filter(order=>order.status===name).length])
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
  const persist = async (makeOrder,expected=editor?.order) =>
    (await commitOrders(()=>persistOrder(expected,makeOrder)))?.order
  useEffect(()=>{
    if(page!=='trial-cards' || initial.failed) return
    let active=true
    ensureTrialCardDemos().then(update=>{
      if(active) setOrders(update.records)
    }).catch(error=>{
      if(active) api.error(error.message || '带布示例加载失败，请重试')
    })
    return ()=>{active=false}
  },[page,initial.failed,api])
  const save = async (fields,status) => {
    const row = await persist((previous, live) =>
      saveIntake(previous, fields, status, {role,name:staff[role]}, live))
    if (!row) return
    setEditor(status==='已确认'?{order:row}:null)
    api.success(status==='已确认'?'订单已确认，已送化验室审核':'资料已暂存')
  }
  const submitReport = async draft => {
    const row=await persist((previous,live)=>{
      const report=buildOrderReport(draft,readLots(),live)
      return saveIntake(null,intakeColors(report),'待确认',{role,name:staff[role]},live)
    })
    if(!row) return false
    showRelated()
    setEditor(null)
    api.success('报单已提交，指定库存已锁定，订单待确认')
    return true
  }
  const saveAmendment = async (fields,reason) => {
    const row=await persist(previous=>amendConfirmedOrder(previous,fields,reason,{role,name:staff[role]}))
    if(!row) return false
    setEditor(null)
    api.success(row.history.at(-1).previousLab?'修改已记录，颜色已送化验室复核':'订单修改已记录')
    return true
  }
  const handleAction = async (action, values) => {
    const fields = {...values}
    if(action==='issue' && page==='trial-cards') fields.requiresAcceptance=true
    if (dayjs.isDayjs(fields.due)) fields.due = fields.due.format('YYYY-MM-DD')
    const row = await persist((previous,live) => act(previous,action,fields,{role,name:staff[role]},undefined,live))
    if (!row) return
    if(page==='trial-cards' && ['issue','finish'].includes(action)){
      setTrialTab(trialState(row))
      setEditor(null)
    } else setEditor(row.status==='已确认' && !(colorReview && action==='labPass') ? {order:row} : null)
    api.success(row.history.at(-1).action)
    return true
  }
  const saveLabField = (order,index,key,value) =>
    persist((previous,live)=>act(previous,'labEdit',{index,key,value},{role,name:staff[role]},undefined,live),order)
  const savePlanField = (order,index,key,value,reason) =>
    persist(previous=>updateColorPlan(previous,index,key,value,{role,name:staff[role]},reason),order)
  const confirmListedOrder = async order => {
    const saved=await persist(previous=>confirmOrder(previous,{role,name:staff[role]}),order)
    if(saved) api.success('订单已确认，已送化验室审核')
  }
  const saveTrial = async (action,order,fields) => {
    const details=action==='inspect'?{...fields,marks:searchInfo.get(order.id)?.marks}:fields
    const row=await persist(previous=>applyTrialAction(previous,action,details,{role,name:staff[role]}),order)
    if(row) api.success(row.history.at(-1).action)
    return row
  }
  const saveTrialBatch = async (action,entries,fields) => {
    const details=fields.map((value,index)=>action==='inspect'
      ? {...value,marks:searchInfo.get(entries[index].order.id)?.marks} : value)
    const saved=await commitOrders(()=>persistTrialBatch(entries,action,details,{role,name:staff[role]}))
    if(saved) api.success('已'+({inspect:'验收',confirm:'确认',print:'登记打印'}[action])+' '+entries.length+' 条记录')
    return Boolean(saved)
  }
  const openTrialQueue=order=>{
    setTrialTab(trialState(order) || 'notice')
    setEditor(null)
    go('trial-cards')
  }
  const exportCsv=()=>{
    if(!filtered.length){api.info('没有可导出的订单');return}
    const exportedKeys = new Set(['fabric','composition','color','colorCode','weight','width','widthUnit','weightUnit','finish'])
    const extraFields = reportFields.filter(field=>!exportedKeys.has(field.key))
    const colorColumn=(o,key)=>plannedOrderColors(o).map(c=>(key==='bathRaw' ? c.recommendedBath || c.bathRaw : c[key])??'').join('\n')
    const headers = ['订单编号','客户名称','品名','成分','颜色','色号','色号报单数量','订单数量','数量单位','交货日期','状态','白坯克重','克重单位','白坯门幅','门幅单位','报单建议工艺','后整理','备注','审核环节','审核染料','带布卡号','带布负责人','计划完成','当前工序','带布进度','实际工艺','带布结果','完工时间','核定工艺','工艺审核人','审核时间','带布卡拟用工艺','逐道执行记录',...extraFields.map(f=>f.label+(f.unit?' ('+f.unit+')':'')),'库存领用','计划用布量 (米)']
    const trialColumn=(order,key)=>plannedOrderColors(order).map((line,index)=>labColorValues(order,line,index)[key] ?? '').join('\n')
    const rows = colorReview ? [
      ['订字','面料品名','色号','浴比',...labFields.map(field=>field.title),'带布米数（米）','抄样参照订单','抄样参照色号'],
      ...filtered.flatMap(order=>plannedOrderColors(order).map((line,index)=>{
        const values=labColorValues(order,line,index)
        return [searchInfo.get(order.id).marks.join(' / '),order.fabric,line.colorCode,
          displayPlanBath(line),...labFields.map(f=>f.key==='shade'?[values.color,values.shade].filter(Boolean).join(' '):values[f.key]),values.trialMeters,values.copyOrderId,values.copyColorCode]
      })),
    ] : [[...headers,trialRequirementField.label,'带布米数（米）'],...filtered.map(o=>[o.id,o.client,o.fabric,o.composition,colorColumn(o,'color'),colorColumn(o,'colorCode'),plannedOrderColors(o).map(reportedColorQuantity).join('\n'),o.qty,o.qtyUnit||'kg',o.due,o.status,o.weight,o.weightUnit||'g/m²',o.width,o.widthUnit||'cm',o.process,o.finish,o.note,
      stages[stageOf(o)]?.label,o.lab?.dye,o.card?.id,o.card?.owner,o.card?.due,o.card?.operation,
      o.card ? o.card.percent+'%' : '',o.card?.actualProcess,o.card?.result,o.card?.finishedAt,o.review?.process,o.review?.by,o.review?.time,o.card?.plannedProcess,
      o.card?.steps?.map((step,i)=>(i+1)+'. '+step.name+' · '+step.percent+'% · '+(step.actual||'尚未登记')).join('\n'),...extraFields.map(f=>f.key==='metersPerRoll' && o.stockExcluded?'':colorFields.some(c=>c.key===f.key)?colorColumn(o,f.key):f.key==='reportedAt'?reportTime(o):o[f.key]),o.stockExcluded?'本单无需领布':(o.allocations||[]).map(line=>[line.lotId,line.quantity,(o.reportLots||lots).find(lot=>lot.id===line.lotId)?.unit].filter(v=>v!=null).join(' ')).join('\n'),requiredMeters(o),
      trialColumn(o,'needsTrial'),trialColumn(o,'trialMeters')])]
    const url=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(r=>r.map(safeCSV).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8;'}))
    const a=document.createElement('a');a.href=url;a.download=(colorReview?'染序颜色审核-':'染序订单-')+dayjs().format('YYYYMMDD')+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);api.success('已导出 '+filtered.length+' 笔订单')
  }
  const openOrder=o=>{setEditor({order:o});setNotice(false)}
  const orderRow=({order})=>colorReview ? {} : {
    className:'order-detail-row',tabIndex:busy?-1:0,
    onClick:event=>{
      if(busy || !event.currentTarget.contains(event.target)) return
      if(event.target.closest('button,a,input,select,textarea,label,[role="button"],[role="combobox"],.ant-select,.ant-input-number,.order-plan-inputs,.order-plan-field,.trial-requirement-control')) return
      openOrder(order)
    },
    onKeyDown:event=>{
      if(!busy && event.target===event.currentTarget && event.key==='Enter') openOrder(order)
    },
  }
  const orderCell=row=>({rowSpan:row.rowSpan})
  const commonCols=[
    {title:'订字',key:'marks',width:120,className:'order-mark-column',onCell:orderCell,render:(_,{order})=>{
      const marks=searchInfo.get(order.id).marks
      return marks.length?<div className="order-marks">{marks.map(mark=><span key={mark}>{mark}</span>)}</div>:<span className="muted">—</span>
    }},
    {title:'面料品名',dataIndex:['order','fabric'],width:137,onCell:orderCell,render:(fabric,{order})=>{
      const composition=order.composition?.trim()||[order.warp,order.weft].filter(Boolean).join(' / ')
      const includesRatio=/\d\s*(?:%|[:/比]\s*\d)/.test(composition.normalize('NFKC'))
      const blend=String(order.blend??'').trim()
      const detail=includesRatio?composition:[composition,blend].filter(Boolean).join(' · ')
      return <div className="cell-stack">
        <span>{fabric}</span>
        {detail && <small>{detail}</small>}
        {!includesRatio && !blend && <span className="requirement-missing">比例未填写</span>}
      </div>
    }},
    {title:'色号',key:'colors',width:137,render:(_,{order,line,index})=><OrderSwatch order={order} line={line} index={index} sampleScope={sampleScope}/>},
  ]
  const bathColumn={title:'浴比',key:'bathRatio',width:84,render:(_,{line})=>displayPlanBath(line) || '—'}
  const cols=colorReview ? [...commonCols,bathColumn,
    ...labFields.map(field=>({
      key:field.key,title:field.title,width:field.width,
      render:(_,row)=><LabColorControl field={field} row={row} orders={orders} role={role} busy={busy} onSave={saveLabField}/>,
    })),
    ...(reviewTab==='待审核'?[{
      title:'操作',key:'labReview',width:80,fixed:'right',onCell:orderCell,
      render:(_,{order})=><Button type="link" size="small" disabled={busy} onClick={()=>openOrder(order)}>审核</Button>,
    }]:[]),
  ] : [...commonCols,
    {title:'色号报单数量',key:'reportedQuantity',width:130,render:(_,{line})=>reportedColorQuantity(line)},
    {title:'预排数量',key:'plannedQuantity',width:220,render:(_,row)=><ColorPlanControl field="quantity" row={row} role={role} busy={busy} onSave={savePlanField}/>},
    {title:'排缸类型',key:'vatType',width:130,render:(_,row)=><ColorPlanControl field="vatType" row={row} role={role} busy={busy} onSave={savePlanField}/>},
    {title:'预估缸重',key:'vatWeight',width:130,render:(_,row)=><ColorPlanControl field="vatWeight" row={row} role={role} busy={busy} onSave={savePlanField}/>},
    bathColumn,
    {title:trialRequirementField.label,key:trialRequirementField.key,width:123,render:(_,row)=><ColorPlanControl field={trialRequirementField.key} row={row} role={role} busy={busy} onSave={savePlanField}/>},
    {title:'交货日期',dataIndex:['order','due'],width:109,onCell:orderCell,render:(v,{order})=><div className="cell-stack due"><span>{order.factoryDue||v||'待补充'}</span>{order.priority&&<small className="urgent"><ThunderboltFilled/>加急</small>}</div>},
    {title:'操作',width:76,onCell:orderCell,render:(_,{order})=><button className="action-link" disabled={busy} onClick={()=>order.status==='待确认'?confirmListedOrder(order):setEditor({order,amendment:order.status==='已确认'})}>{order.status==='已确认'?'修改':order.status==='待补充'?'补充':'确认'}<RightOutlined/></button>},
  ]
  const numPages=Math.max(1,Math.ceil(filtered.length/pageSize)),visiblePage=Math.min(current,numPages)
  const listed=filtered.slice((visiblePage-1)*pageSize,visiblePage*pageSize).flatMap(order=>{
    const colors=plannedOrderColors(order)
    return colors.map((line,index)=>({key:order.id+'-'+index,order,line,index,rowSpan:index===0?colors.length:0}))
  })
  const urgent=orders.filter(o=>o.priority&&stageOf(o)!=='approved').sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999'))
  const nav=<Sidebar role={role} page={page} go={go} help={()=>{setHelp(true);setMobileNav(false)}} mini={mini} toggle={()=>setMini(!mini)}/>
  const warehouseHero={'warehouse-home':['FABRIC INVENTORY','按批次查看在库、锁定和可用数量，办理报单领用及退仓。']}
  const heroInfo={...warehouseHero,workflow:['ORDER REVIEW','按订单跟进化验室审色、带布执行与生产科工艺审核。'],clients:['CUSTOMER DIRECTORY','查看客户报单记录与待跟进订单。'],colors:['COLOR LIBRARY','按面料品名归档，区分不同颜色、色号和客户的订单色样。'],history:['ACTIVITY LOG','查看报单确认、颜色审核、带布进度与工艺审核记录。']}
  return <div className={'shell'+(mini?' compact':'')}>{context}<div className="desktop-side">{nav}</div>
    <Drawer open={mobileNav} placement="left" width={214} onClose={()=>setMobileNav(false)} closable={false} styles={{body:{padding:0}}}>{mobileNav&&<Sidebar role={role} page={page} go={go} help={()=>{setHelp(true);setMobileNav(false)}} mini={false} toggle={()=>setMobileNav(false)}/>}</Drawer>
    <div className="main-shell"><header className="topbar"><div className="crumb"><button className="mobile-trigger" onClick={()=>setMobileNav(true)} aria-label="打开导航"><MenuOutlined/></button>{mini&&<button className="expand" onClick={()=>setMini(false)} aria-label="展开导航"><MenuUnfoldOutlined/></button>}<AppstoreOutlined/><span>业务工作台</span><span className="slash">/</span><b>{pages[page]}</b></div><div className="top-actions"><label className="header-role"><span>演示岗位</span><Select size="small" aria-label="切换演示岗位" value={role} onChange={setRole} options={Object.keys(staff).map(value=>({value,label:value}))}/></label><CalendarOutlined/><span>{dayjs().format('YYYY年M月D日')}<span className="weekday">{dayjs().format('dddd')}</span></span><i/><Popover placement="bottomRight" trigger="click" open={notice} onOpenChange={setNotice} title="加急订单提醒" content={<div className="notice-list">{urgent.length?urgent.slice(0,5).map(o=><button key={o.id} onClick={()=>openOrder(o)}><span><b>{o.client}</b> · {o.fabric}<small>{o.id} · {o.factoryDue||o.due||'交期待补充'}</small></span><RightOutlined/></button>):'暂无待处理的加急订单'}</div>}><button className="notification" aria-label="订单提醒"><Badge dot={urgent.length>0} color="#7282ef"><BellOutlined/></Badge></button></Popover></div></header>
    <main>{heroInfo[page] && <section className="hero"><div className="hero-text"><div className="eyebrow"><i/>{heroInfo[page][0]}</div><h1>{pages[page]}</h1><p>{heroInfo[page][1]}</p></div><FabricArt/></section>}
    {page==='trial-cards'?<TrialCards orders={orders} markForOrder={order=>searchInfo.get(order.id)?.marks || []}
      tab={trialTab} onTabChange={setTrialTab} role={role} onRole={setRole} busy={busy} onOpen={openOrder}
      onSave={saveTrial} onSaveBatch={saveTrialBatch} onLab={()=>go('color-review')}/>:warehousePages[page]?(lotState.error?<div role="alert">{lotState.error}</div>:<Warehouse key={page} page={page} go={go} lots={lots} orders={orders} onLots={updateLots} onOrders={setOrders} customers={[...new Set([...customerNames,...lots.map(l=>l.client).filter(Boolean)])]} actor={staff[role]} api={api} onReport={lot=>setEditor({order:null,lot})}/>):showOrderList?<>
      <OrderSearch value={inputs} onChange={setInputs} customers={customerNames} salesNames={salesNames} onReset={clear}
        onQuery={()=>{if(sampleScope && inputs.client!==query.client)setSampleScope(null);applyQuery(inputs)}}/>
      <section className="list-card"><div className="panel-head"><div className="section-label"><span className="section-line"/><h2>订单列表</h2></div><div className="head-buttons"><Button className="flow-shortcut" icon={<AuditOutlined/>} onClick={()=>go('workflow')}>审核与带布</Button><Button icon={<ExportOutlined/>} onClick={exportCsv}>导出</Button><Button type="primary" icon={<PlusOutlined/>} onClick={()=>setEditor({order:null})}>新建订单</Button></div></div>
      <nav className="order-tabs" aria-label={colorReview?'按颜色审核状态筛选':'按订单状态筛选'}>{tabs.map(([name,count])=><button key={name} className={tab===name?'chosen':''} onClick={()=>changeTab(name)} aria-pressed={tab===name}>{name}<em>{count}</em></button>)}</nav>
      {sampleScope&&<div className="sample-scope"><span>关联色样</span><Tag color="geekblue" closable onClose={()=>{setSampleScope(null);applyQuery({...query,client:undefined})}}>{[sampleScope.fabric,sampleScope.color,sampleScope.colorCode,sampleScope.client].filter(Boolean).join(' · ')}</Tag></div>}
      <div className="table-wrap order-list-table"><Table rowKey="key" columns={cols} dataSource={listed} onRow={orderRow} pagination={false} size="middle" tableLayout="fixed" scroll={{x:cols.reduce((sum,col)=>sum+col.width,0)}} locale={{emptyText:<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有符合条件的订单">{activeFilter&&<Button onClick={clear}>重置筛选</Button>}</Empty>}}/></div>
      <footer className="list-footer"><span>共 <b>{filtered.length}</b> 笔订单</span><div className="pager"><Pagination size="small" current={visiblePage} total={filtered.length} pageSize={pageSize} onChange={setCurrent} showSizeChanger={false} showLessItems/><Select size="small" aria-label="每页订单数" value={pageSize} options={[6,12,24].map(n=>({value:n,label:n+' 条/页'}))} onChange={v=>{setPageSize(v);setCurrent(1)}}/></div></footer>
    </section></>:page==='workflow'?<ReviewBoard orders={orders} onOpen={openOrder}/>:page==='colors'?<ColorArchive orders={orders} onRelated={relatedSample}/>:<section className="list-card archive"><div className="panel-head"><div className="section-label"><span className="section-line"/><h2>{page==='clients'?'客户列表':'订单操作记录'}</h2></div><Input prefix={<SearchOutlined/>} allowClear value={archiveSearch} onChange={e=>setArchiveSearch(e.target.value)} placeholder={page==='history'?'搜索订单号或操作':'搜索客户名称'}/></div>
      {page==='history'?<Table rowKey="key" pagination={{pageSize:10,showSizeChanger:false}} scroll={{x:580}} dataSource={orders.flatMap(o=>(o.history||[]).map((h,i)=>({...h,id:o.id,order:o,key:o.id+'-'+i}))).filter(h=>(h.id+h.action+eventDetail(h)).includes(archiveSearch)).sort((a,b)=>b.time.localeCompare(a.time))} columns={[{title:'操作时间',dataIndex:'time',render:t=>dayjs(t).format('YYYY-MM-DD HH:mm')},{title:'订单编号',dataIndex:'id',render:(id,r)=><button className="order-code" onClick={()=>openOrder(r.order)}>{id}</button>},{title:'操作内容',dataIndex:'action',render:(value,h)=><div className="cell-stack"><span>{value}</span>{eventDetail(h)&&<small className="log-detail">{eventDetail(h)}</small>}</div>},{title:'操作人',dataIndex:'by',render:(by,h)=><div className="cell-stack"><span>{by}</span><small>{h.department||'业务跟单员'}</small></div>}]}/>:<div className="catalog-grid">{customerNames.filter(name=>name.includes(archiveSearch)).map(name=>{
        const arr=orders.filter(o=>o.client===name)
        return <button className="catalog-item" key={name} onClick={()=>relatedClient(name)}><Avatar shape="square">{name.slice(0,1)}</Avatar><div><strong>{name}</strong><small>待跟进 {arr.filter(o=>stageOf(o)!=='approved').length} 笔</small><span>{arr.length} 笔订单 <RightOutlined/></span></div></button>})}{!customerNames.some(n=>n.includes(archiveSearch))&&<Empty description="没有匹配的记录"/>}</div>}
    </section>}</main></div>
    {editor && (editor.order
      ? <Editor key={editor.order.id+(editor.amendment?'amend':editor.order.status==='已确认'?'flow':'edit')} order={editor.order} amendment={editor.amendment} onAmend={saveAmendment} lots={lots} orders={orders} references={orders.filter(o=>o.id!==editor.order.id).map(o=>o.id)} onAct={handleAction} onTrialQueue={openTrialQueue} busy={busy} role={role} onRole={setRole} onSave={save} onClose={()=>setEditor(null)}/>
      : <NewOrderReport initialLot={editor.lot} lots={lots} orders={orders} customers={customerNames} salesNames={salesNames} defaultSales={staff['业务跟单员']}
          role={role} onRole={setRole} busy={busy} onClose={()=>setEditor(null)} onSubmit={submitReport}/>)}
    <Modal open={help} title="订单工作台使用帮助" footer={<Button type="primary" onClick={()=>setHelp(false)}>知道了</Button>} onCancel={()=>setHelp(false)}><div className="help-content"><h3>1. 录入客户报单</h3><p>点击“新建订单”，选择订单类型、业务员和客户，指定已入库的坯布批次和用量。录入各色数量、交付和加工要求后，预览并提交。提交成功后，批次用量锁定，订单进入“待确认”。</p><h3>2. 核对并补充资料</h3><p>在订单列表点击“核对”或“补充”，可随时切换到“原始报单”对照。资料不齐时可以暂存。</p><h3>3. 确认订单</h3><p>补齐客户、数量和{checks.length} 组确认资料后，点击“确认订单”送化验室审核。</p><h3>4. 审色、带布与工艺审核</h3><p>打开“审核与带布”，切换至对应演示岗位办理。化验室审核颜色及染料类型后，生产科为该订单开立一张带布卡。开卡时逐道填写工序名称和拟用工艺。带布执行人员在各工序点“登记”，填写进度、实际工艺。整卡进度按各道工序等权汇总。所有工序完成后登记带布结果。生产科在订单中逐行对照拟用与实际工艺，可筛选有差异的工序，通过或退回原卡复做。</p><p className="muted">工作台包含示例报单。修改保存在当前浏览器，可导出筛选后的订单。</p></div></Modal>
  </div>
}
createRoot(document.getElementById('root')).render(<ConfigProvider locale={zhCN} theme={{token:{colorPrimary:'#5264e8',colorText:'#273149',colorTextSecondary:'#68748a',colorBorder:'#dce1ea',borderRadius:6,controlHeight:34,fontSize:13,fontFamily:'Inter, -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif'},components:{Button:{primaryShadow:'none',defaultShadow:'none'},Table:{headerBg:'#f7f8fb',rowHoverBg:'#f8f9ff',borderColor:'#edf0f4'},Pagination:{itemActiveBg:'#eef0ff'}}}}><AntApp><Workbench/></AntApp></ConfigProvider>)
