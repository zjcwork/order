import React,{useEffect,useMemo,useRef,useState} from 'react'
import {App,Button,Card,DatePicker,Empty,Input,Select,Table,Tag} from 'antd'
import {DownOutlined,PrinterOutlined,UpOutlined} from '@ant-design/icons'
import {readChanges} from './production-changes.js'
import {defaultQuery,deriveCard,filterWorkCards,mergeCards,workCards,workCardTypes,workTotals} from './work-cards.js'
import {CardOperation,WorkCardDetails,WorkCardModal,WorkPrint} from './WorkCardDetails'
import ProductionTableTools from './ProductionTableTools'
import './work-card-query.css'

const options=values=>values.map(value=>({value,label:value}))
const advancedFields=['status','printStatus','head','current','fabric','colorCode','vat']
function QueryFilters({cards,input,setInput,onApply}){
  const [advanced,setAdvanced]=useState(false)
  const update=(key,value)=>setInput(previous=>({...previous,[key]:value}))
  const text=(label,key)=><label className="query-field"><span>{label}</span>
    <Input value={input[key] ?? ''} allowClear placeholder={'请输入'+label} onChange={event=>update(key,event.target.value)}/></label>
  const select=(label,key)=><div className="query-field"><span>{label}</span>
    <Select aria-label={label} allowClear showSearch placeholder={'全部'+label} value={input[key]} onChange={value=>update(key,value)}
      options={options([...new Set(cards.map(card=>card[key]))])}/></div>
  const count=advancedFields.filter(key=>input[key]).length
  return <form className="order-search order-filter-bar work-card-search" role="search" aria-label="工卡查询筛选"
    onSubmit={event=>{event.preventDefault();onApply(input)}}>
    {text('订字','mark')}{text('流程卡号','number')}
    <div className="query-field query-dates"><span>开卡日期</span>
      <DatePicker.RangePicker value={input.dates} onChange={dates=>update('dates',dates)}/></div>
    <div className="query-field"><span>工卡类型</span>
      <Select aria-label="工卡类型" allowClear mode="multiple" maxTagCount={1} placeholder="全部类型" value={input.types}
        onChange={value=>update('types',value)} options={options(workCardTypes)}/></div>
    {select('业务员','salesperson')}{select('客户','client')}
    <div className="query-actions">
      <Button type="primary" htmlType="submit">查询</Button>
      <Button onClick={()=>onApply(defaultQuery)}>重置</Button>
      <Button type="link" aria-expanded={advanced} onClick={()=>setAdvanced(!advanced)}>
        {advanced?'收起查询':'高级查询'}{count>0?' ('+count+')':''}{advanced?<UpOutlined/>:<DownOutlined/>}
      </Button>
    </div>
    {advanced && <div className="work-advanced">
      {select('工卡状态','status')}{select('打印状态','printStatus')}{select('头缸类型','head')}{select('当前工序','current')}
      {text('品名','fabric')}{text('色号','colorCode')}{text('排缸号','vat')}
    </div>}
  </form>
}

const statusColor={'进行中':'green','已暂停':'gold'}
const fields=[
  ['打印状态','printStatus',92,value=><span className={'work-print-status'+(value==='已打印'?' printed':'')}>{value}</span>],
  ['流程卡号','number',137],['连缸号','chain',98],['头缸类型','head',88],['订字','mark',132],
  ['品名','fabric',113],['色号','colorCode',95],['白坯克重','weight',84],['白坯门幅','width',84],
  ['预配米匹','plannedMeters',113],['实配米匹','actualMeters',113],['当前工序','current',88],
  ['工卡状态','status',88,value=><Tag color={statusColor[value]}>{value}</Tag>],['排缸号','vat',76],
  ['回修工段','repairStage',84],['回修工序','repairStep',84],['不良','defect',88],
  ['计划发货时间','due',132,value=>value.format('MM-DD HH:mm')],
]
const numberFormat=new Intl.NumberFormat('zh-CN')
function fieldValue(card,key){
  return card[key] ?? card.spec[key]
}
function quantity(card,key){
  const pieces=key==='plannedMeters'?card.plannedPieces:card.actualPieces
  return pieces?pieces+'匹 / '+numberFormat.format(card[key])+'米':'—'
}
function columnsFor(hidden,onOpen){
  return [{title:'序号',key:'index',width:48,align:'center',fixed:'left',render:(_,record,index)=>index+1},
    ...fields.filter(([,key])=>!hidden.includes(key)).map(([title,key,width,render])=>({
      title,key,width,ellipsis:true,fixed:['printStatus','number'].includes(key)?'left':undefined,
      align:['mark','fabric','colorCode','defect'].includes(key)?'left':'center',
      sorter:(a,b)=>{
        const x=fieldValue(a,key),y=fieldValue(b,key)
        return typeof x==='number' || key==='due'?x-y:(x ?? '').localeCompare(y ?? '','zh-CN',{numeric:true})
      },
      render:(_,card)=>{
        if(key==='number') return <button className="work-number" onClick={()=>onOpen(card)}>{card.number}</button>
        if(key.endsWith('Meters')) return quantity(card,key)
        const value=fieldValue(card,key)
        return render?render(value):value ?? '—'
      },
    }))]
}
function WorkList({rows,active,select,onOpen,checked,onCheck,hidden,roomy}){
  const container=useRef(null)
  const [height,setHeight]=useState(290)
  useEffect(()=>{
    const element=container.current
    const resize=new ResizeObserver(()=>{
      const header=element.querySelector('.ant-table-header')
      setHeight(Math.max(130,element.clientHeight-(header?.offsetHeight ?? 36)-2))
    })
    resize.observe(element)
    return ()=>resize.disconnect()
  },[])
  const columns=columnsFor(hidden,onOpen)
  return <div className={'work-card-list work-grid'+(roomy?' work-roomy':'')} ref={container}>
    <Table bordered size="small" rowKey="number" dataSource={rows} pagination={false} columns={columns}
      scroll={{x:columns.reduce((total,col)=>total+col.width,36),y:height}}
      rowSelection={{columnWidth:36,fixed:true,selectedRowKeys:checked,onChange:onCheck}}
      rowClassName={card=>card.number===active?'work-active':''}
      onRow={card=>({onClick:event=>{if(!event.target.closest('.ant-table-selection-column'))select(card.number)}})}
      locale={{emptyText:<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有符合条件的工卡"/>}}/>
  </div>
}
function WorkSummary({rows}){
  return <div className="work-totals" aria-label="工卡汇总">{Object.entries(workTotals(rows)).map(([label,value])=>
    <span key={label}>{label}<b>{numberFormat.format(value)}{label.includes('匹')?' 匹':label.includes('米')?' 米':' 缸'}</b></span>)}</div>
}

export default function WorkCardQuery({plan,edits,onEdit}){
  const {message}=App.useApp()
  const [changes,setChanges]=useState(()=>{try{return readChanges()}catch{return {}}})
  const [input,setInput]=useState(defaultQuery)
  const [query,setQuery]=useState(defaultQuery)
  const [active,setActive]=useState()
  const [checked,setChecked]=useState([])
  const [hidden,setHidden]=useState([])
  const [roomy,setRoomy]=useState(false)
  const [collapsed,setCollapsed]=useState(false)
  const [expanded,setExpanded]=useState(false)
  const [action,setAction]=useState(null)
  const cards=useMemo(()=>workCards(plan,changes,edits),[plan,changes,edits])
  const rows=useMemo(()=>filterWorkCards(cards,query),[cards,query])
  const current=rows.find(card=>card.number===active) ?? rows[0]
  const selected=rows.filter(card=>checked.includes(card.number))
  useEffect(()=>{
    if(!expanded) return
    const close=event=>{if(event.key==='Escape' && !action)setExpanded(false)}
    window.addEventListener('keydown',close)
    return ()=>window.removeEventListener('keydown',close)
  },[expanded,action])
  function apply(next){
    setInput(next)
    setQuery(next)
    setChecked([])
    setActive(null)
  }
  function save(patches){
    const next={...edits}
    for(const [number,patch] of Object.entries(patches)) next[number]={...next[number],...patch}
    onEdit(next)
    setAction(null)
    setChecked([])
  }
  function handleOperation(values){
    try{
      if(action==='拼卡'){
        save(mergeCards(selected))
        setActive(selected[0].number)
      }else if(['回修开卡','改染开卡','拆卡'].includes(action)){
        const patches=deriveCard(current,action,values,cards)
        const created=Object.values(patches).find(card=>card.number)
        save(patches)
        apply({...defaultQuery,types:[created.type],number:created.number})
        setActive(created.number)
        message.success('已生成工卡 '+created.number)
        return
      }else{
        const status={暂停:'已暂停',继续:'进行中',结案:'已结案'}[action]
        save({[current.number]:status?{status}:{...values,printed:false}})
      }
      message.success(action+'成功')
    }catch(error){message.warning(error.message)}
  }
  const printCards=selected.length?selected:current?[current]:[]
  const heads=printCards.filter(card=>card.head==='头缸')
  const close=()=>setAction(null)
  return <>
    <QueryFilters cards={cards} input={input} setInput={setInput} onApply={apply}/>
    <Card className={'list-card work-card-board'+(expanded?' work-expanded':'')} aria-label="工卡查询" styles={{body:{padding:0}}}>
      <header className="panel-head order-list-header">
        <div className="section-label"><span className="section-line"/><h2>工卡查询</h2><Tag>模拟数据</Tag>
          {!!selected.length && <span className="work-selected">已选 {selected.length} 张</span>}
        </div>
        <div className="work-actions">
          <Button disabled={!selected.length} icon={<PrinterOutlined/>} onClick={()=>setAction('批量打印')}>批量打印</Button>
          <Button disabled={selected.length<2} onClick={()=>{
            try{mergeCards(selected);setAction('拼卡')}catch(error){message.warning(error.message)}
          }}>拼卡</Button>
          <Button type="primary" disabled={!current} onClick={()=>heads.length?setAction('打印头缸'):message.info('请选择头缸工卡')}>打印头缸</Button>
          <Button type="primary" disabled={!current} onClick={()=>setAction('打印流水')}>打印流水</Button>
          <Button onClick={()=>setCollapsed(!collapsed)}>{collapsed?'显示模块':'隐藏模块'}</Button>
          <ProductionTableTools fields={fields} expanded={expanded} onExpand={()=>setExpanded(!expanded)} onRefresh={()=>{
            try{setChanges(readChanges());message.success('已刷新工卡')}catch{message.error('读取工艺变更失败，请检查浏览器存储')}
          }} roomy={roomy} onDensity={()=>setRoomy(!roomy)} hidden={hidden} onColumns={setHidden}/>
        </div>
      </header>
      <WorkList rows={rows} active={current?.number} select={setActive} checked={checked} onCheck={setChecked} hidden={hidden} roomy={roomy}
        onOpen={card=>{setActive(card.number);setAction('详情')}}/>
      <WorkSummary rows={rows}/>
      {!collapsed && <WorkCardDetails card={current} onAction={setAction}/>}
    </Card>
    {action && current && (action==='详情'?<WorkCardModal card={current} onClose={close}/>:
      action.includes('打印')?<WorkPrint action={action} cards={action==='打印头缸'?heads:printCards} onClose={close}
        onPrinted={printed=>save(Object.fromEntries(printed.map(card=>[card.number,{printed:true}])))}/>:
      <CardOperation card={action==='拼卡'?selected[0]:current} selected={selected} action={action} onClose={close} onSave={handleOperation}/>)}
  </>
}
