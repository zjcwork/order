import React from 'react'
import {Card,Collapse,Progress,Space,Table,Tag} from 'antd'
import dayjs from 'dayjs'
import {flowCardStatus,isDateOnly,productionProgress} from './order-production-progress'

const statusColors={
  '已完成':['green','#3d9549'],
  '进行中':['blue','#5264d9'],
  '已超时':['red','#ca333d'],
  '未开工':['default','#8895a9'],
  '待验收':['cyan','#278a9e'],
  '待工艺确认':['purple','#7954b5'],
  '待开卡':['gold','#ad7910'],
  '待排产':['blue','#5264d9'],
}
const stamp=value=>value && dayjs(value).isValid()
  ? dayjs(value).format(isDateOnly(value)?'MM-DD':'MM-DD HH:mm') : '—'

function CardStatus({card,trial}) {
  const label=trial ? (card.lateHours>0 && !card.finishedAt ? '已超时' : card.label) : flowCardStatus(card)
  if (!label) return null
  return <div className="managed-card-status">
    <Tag bordered={false} color={statusColors[label]?.[0]}>{label}</Tag>
    {trial && card.lateHours>0 && <small>超时 {Math.max(.1,card.lateHours).toFixed(1)} 小时</small>}
  </div>
}

function CardProgressTable({cards,trial=false}) {
  const columns=[
    {title:trial?'带布卡号':'流程卡号',dataIndex:'number',width:160,render:(value,card)=><>
      <span className="managed-card-number">{value || '—'}
        {card.type==='量产' && card.isFirstVat===true && <Tag bordered={false} color="blue">头缸</Tag>}
      </span>
      {card.type && !(card.demo && card.type==='量产') && <small className="managed-card-type">{card.type}
        {card.type==='打样' && card.label==='进行中' && (card.shotCount==null?' · 枪数待登记':' · '+card.shotCount+' 枪')}
      </small>}
    </>},
    ...(trial?[{title:'色号',dataIndex:'colors',render:value=>value || '—'}]:[]),
    {title:'时间进度',dataIndex:'percent',width:142,render:(percent,card)=>percent==null?'—':<div className="managed-time-progress">
      <Progress percent={percent} size="small" showInfo={false}
        strokeColor={statusColors[card.lateHours>0?'已超时':card.label]?.[1] || '#5264d9'}/>
      <span>{percent}%</span>
    </div>},
    {title:'开始时间',dataIndex:'startedAt',className:'managed-card-date',render:stamp},
    {title:'要求完成',dataIndex:'due',className:'managed-card-date',render:stamp},
    {title:'当前工序',dataIndex:'operation',render:value=>value || '—'},
    {title:trial?'状态 / 是否超时':'流程卡状态',key:'status',render:(_,card)=><CardStatus card={card} trial={trial}/>},
    {title:'责任人',dataIndex:'owner',render:value=>value || '—'},
  ]
  return <Table bordered aria-label={trial?'带布进度':'色号流程卡进度'} size="small" rowKey="key" columns={columns}
    dataSource={cards} pagination={false} scroll={{x:trial?880:760}} locale={{emptyText:'暂无流程卡'}}/>
}

export default function OrderProductionProgress({row,now}) {
  const {trials,groups}=productionProgress(row,now)
  const singleColor=groups.length===1
  const hasExamples=groups.some(group=>group.cards.some(card=>card.demo))
  const panels=groups.map(group=>{
    const late=group.cards.filter(card=>flowCardStatus(card)==='已超时').length
    return {key:group.key,label:<Space className="managed-color-heading" size={[12,4]} wrap>
      <strong>色号 {group.label}</strong>
      {group.planned!=='—' && <span>预排 {group.planned}</span>}
      {group.sampleType && <span>打样类型 {group.sampleType}</span>}
      {group.scheduledVatNo && <span>排产缸号 {group.scheduledVatNo}</span>}
      {late>0 && <Tag color="red">{late} 张流程卡超时</Tag>}
    </Space>,children:<CardProgressTable cards={group.cards}/>}
  })
  return <section className="managed-progress">
    <h3 className="managed-progress-heading">带布进度</h3>
    <CardProgressTable cards={trials} trial/>
    <h3 className="managed-progress-heading">{singleColor?'色号进度':`各色号进度（${groups.length}）`}</h3>
    {singleColor ? <Card size="small" title={panels[0].label}>{panels[0].children}</Card> :
      panels.length>0 && <Collapse size="small" defaultActiveKey={panels.map(panel=>panel.key)} items={panels}/>}
    {hasExamples && <p className="managed-demo-note">各色号下的流程卡使用示例时间、工序和责任人。</p>}
  </section>
}
