import React,{useState} from 'react'
import {Empty,Select,Table,Tabs,Tag} from 'antd'
import dayjs from 'dayjs'
import {materialRows,recipeDifferences} from './recipe-register'
import {orderColors,reportTime} from './confirmation'

export const shown=value=>value==null || value===''?'—':value
export const joined=values=>shown(values.filter(Boolean).join(' / '))
export const stamp=value=>value && dayjs(value).isValid()?dayjs(value).format('YYYY-MM-DD HH:mm'):'—'
export const rate=value=>Number.isFinite(value)?Number(value.toFixed(1))+'%':'—'
const empty=label=><Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={label}/>
const column=(title,dataIndex,width,render=shown)=>({title,dataIndex,width,render})
const materialColumns=[
  column('用料代码','code',135,value=><strong className="recipe-code">{value}</strong>),column('类别','category',100),
  {...column('比例','ratio',85),align:'right'},column('单位','unit',95),column('计算依据','algorithm',110),
]
const usageColumns=[
  column('流程卡号','cardId',150,value=><strong className="recipe-code">{value}</strong>),
  column('使用时间','time',145,stamp),column('订字','marks',130),column('色号','colors',100),
  column('浴比','bathRatios',72,joined),column('加料次数','additionCount',80),
  column('回修','reworked',66,value=>value==null?'—':value?'是':'否'),
  column('半检对样','semiCheck',92),column('成品对样','finishedCheck',100),
]

function RecipeMaterials({version}) {
  if (!version.stages.length) return empty('此版本暂无用料明细')
  return <div className="recipe-stages">{version.stages.map((stage,index)=><section className="recipe-stage" key={index}>
    <header><h4><small>阶段 {index+1}</small>{stage.processName || '工艺未登记'}</h4>
      <span>工艺代码 <b>{shown(stage.processCode)}</b></span><span>pH <b>{shown(stage.ph)}</b></span></header>
    <Table bordered size="small" rowKey="key" pagination={false} columns={materialColumns} dataSource={materialRows(stage)}
      aria-label={'阶段 '+(index+1)+' 用料'} scroll={{x:525}}/>
  </section>)}</div>
}

function RecipeChanges({version,previous}) {
  const changes=recipeDifferences(previous,version)
  const columns=[column('阶段 / 用料','item',160),column('变更项','field',95),
    column('原值 · '+(previous?.label || '上一版'),'before',140),
    column('现值 · '+version.label,'after',140,value=><strong className="recipe-new-value">{shown(value)}</strong>)]
  return <div className="recipe-changes">
    {changes.length>0 ? <Table bordered size="small" rowKey="key" pagination={false} columns={columns} dataSource={changes} scroll={{x:545}}/> :
      <p className="recipe-empty-note">{!previous?'没有更早的已登记版本':!previous.stages.length || !version.stages.length?
        '用料明细未齐，暂无法对比两个版本':'与 '+previous.label+' 的配方明细一致'}</p>}
    {version.changes.length>0 && <ul className="recipe-change-log">{version.changes.map(change=><li key={change.key}>
      <span>{stamp(change.time)} · {shown(change.by)}</span><strong>{change.content}</strong>
    </li>)}</ul>}
  </div>
}

function OrderContext({contexts}) {
  const [selected,setSelected]=useState()
  const context=contexts.find(context=>context.order.id===selected) || contexts[0]
  if (!context) return null
  const {order,marks,colors,dmNumbers}=context
  const lines=orderColors(order).filter(line=>colors.includes(line.colorCode || line.color))
  const fields=[
    ['订字',joined(marks)],['客户',order.client],['品名',order.fabric],['色号',joined(colors)],
    ['颜色',joined(lines.map(line=>line.color))],['成分',order.composition],
    ['克重 / 门幅',joined([order.weight && order.weight+' '+(order.weightUnit || 'g/m²'),order.width && order.width+' '+(order.widthUnit || 'cm')])],
    ['打样要求',joined(lines.map(line=>line.sampleType).filter(Boolean))],['加工要求',joined([order.pretreatment,order.finish,order.packagingRequirement,order.handle])],
    ['参考订字',order.referenceMark],['报单时间',reportTime(order)],['DM 编号',joined(dmNumbers)],
  ]
  return <details className="recipe-order-context"><summary>订单与打样资料 <span>{joined(marks)} · {joined(colors)}</span></summary>
    {contexts.length>1 && <Select aria-label="查看关联订单" value={order.id} onChange={setSelected}
      options={contexts.map(({order,marks})=>({value:order.id,label:joined(marks)+' · '+order.id}))}/>}
    <dl>{fields.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{shown(value)}</dd></div>)}</dl>
  </details>
}

export default function RecipeVersionDetail({group,initialVersionKey=null}) {
  const [selectedKey,setSelectedKey]=useState(initialVersionKey)
  const [tab,setTab]=useState('materials')
  const versions=group.versions
  const version=versions.find(item=>item.key===selectedKey) || versions.find(item=>item.available) || versions[0]
  return <div className="recipe-detail-layout">
    <aside className="recipe-version-rail"><h3>版本记录 <small>{versions.length}</small></h3>
      <nav aria-label="配方版本">{versions.map(item=><button key={item.key} type="button"
        aria-pressed={item.key===version.key} onClick={()=>setSelectedKey(item.key)}>
        <span><b>{item.label}</b>{item.available && <Tag color="green" bordered={false}>当前可用</Tag>}</span>
        <strong>{item.reason || (item.confirmation?'已确认':'配方记录')}</strong>
        <time>{stamp(item.createdAt || item.confirmation?.time || item.recordedAt)}</time>
      </button>)}</nav>
    </aside>
    <section className="recipe-version-content" aria-label="所选版本">
      <header className="recipe-version-heading"><div><strong className="recipe-code">{group.number}</strong>
        <b>{version.label}</b>{version.confirmation && <Tag color="blue" bordered={false}>已确认</Tag>}
        {version.demo && <small>示例数据</small>}</div>
        <dl>{[['浴比',joined(version.bathRatios)],['确认人',version.confirmation?.by],['确认时间',stamp(version.confirmation?.time)],
          ['回修率',rate(version.reworkRate)],['加料率',rate(version.additionRate)]].map(([label,value])=>
          <div key={label}><dt>{label}</dt><dd>{shown(value)}</dd></div>)}</dl>
      </header>
      <OrderContext key={version.key} contexts={version.contexts}/>
      <RecipeTabs versions={versions} version={version} tab={tab} setTab={setTab}/>
    </section>
  </div>
}

export function RecipeTabs({versions,version,tab,setTab,embedded=false}) {
  const previous=version.revision==null?null:versions.find(item=>item.revision!=null && item.revision<version.revision)
  return <Tabs size={embedded?"small":"middle"} tabBarExtraContent={embedded && version.demo?<Tag>演示数据</Tag>:null} activeKey={tab} onChange={setTab} items={[
        {key:'materials',label:'配方明细',children:<>
          {embedded && <p className="managed-recipe-bath">浴比<strong>{joined(version.bathRatios)}</strong>　配方类型<strong>{shown(version.recipeType)}</strong></p>}
          <RecipeMaterials version={version}/>
          {embedded && <OrderContext key={version.key} contexts={version.contexts}/>}
        </>},
        {key:'uses',label:'使用记录（'+version.uses.length+'）',children:<Table bordered size="small" rowKey="key"
          pagination={version.uses.length>10?{pageSize:10,showSizeChanger:false}:false} columns={usageColumns}
          dataSource={version.uses} scroll={{x:935}} locale={{emptyText:empty('此版本暂无流程卡使用记录')}}/>},
        {key:'changes',label:'变更记录',children:<RecipeChanges version={version} previous={previous}/>},
      ]}/>
}
