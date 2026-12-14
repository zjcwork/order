import dayjs from 'dayjs'
import {demoBatches} from './production-planning-demo.js'

export const reviewStatuses = ['待审核', '进行中', '异常']
export const reviewGroup = card => ['异常拦截', '成检退回'].includes(card.status) ? '异常' : card.status
const examples = [
  ['Y2606305801', '阳光1982厚', '2026-09-17 13:06:51'],
  ['Y2606306806', '芹王AE', '2026-09-17 15:42:50'],
  ['Y2606307806', '华荣220475', '2026-09-20 09:25:55'],
  ['Y2606309804', '芹王AE', '2026-09-22 16:32:40'],
  ['Y2606300907', '芹仑369', '2026-10-07 14:07:15'],
  ['Y2606303908', '国华900-666', '2026-10-12 17:29:09'],
]
export const reviewCards = demoBatches.slice(0, 79).map((batch, index) => {
  const [number, mark, opened] = examples[index] || [
    batch.flowCardNumber, batch.mark, dayjs('2026-10-13 08:00').add(index, 'hour').format('YYYY-MM-DD HH:mm:ss'),
  ]
  return {
    route: batch.route, number, mark, opened, warehouseAt: dayjs(opened).add(11, 'minute').format('MM-DD HH:mm'),
    status: index < 75 ? '待审核' : '进行中',
    type: index === 53 ? '试样' : index >= 54 && index < 75 ? '回修' : '大货',
    transfer: index > 0 && index < 6 ? '头缸' : '',
    fabric: index === 0 ? 'T/R' : batch.fabric,
    color: index === 0 ? '绿色' : batch.colorName,
    colorType: index === 0 ? '中色' : batch.colorType,
    colorCode: index === 0 ? '女装13#' : batch.colorCode,
    orderNumber: batch.orderNumber,
    pattern: index === 0 ? '9973' : '',
    requirements: index === 0 ? '打长卷' : '',
    fabricSpec: index === 0 ? '白坯门幅 166 cm · 白坯克重 355 g · 成品门幅 146 cm · 成品克重 290 g/m²' : '',
    quantity: index === 0 ? '预配 1 匹 · 实配 14 匹 · 1680 米' : '',
  }
})

export function filterReviewCards(cards, {number, mark}) {
  const cardQuery = number.trim().toLowerCase()
  const markQuery = mark.trim().toLowerCase()
  return cards.filter(card => card.number.toLowerCase().includes(cardQuery) && card.mark.toLowerCase().includes(markQuery))
}

export const groups = [
  {key: 'dry', name: '烘干定型', rows: [
    ['temperature', '温度 (±2°C)', '170', '落布门幅 (±1.5 cm)'],
    ['speed', '车速 (±2 m/min)', '50', '克重'],
    ['upper', '上超喂', '', '四面弹烫缩率', '<3%'],
    ['lower', '下超喂'],
  ]},
  {key: 'oil', name: '上油定型', rows: [
    ['temperature', '温度 (±2°C)', '170', '落布门幅 (±1.5 cm)', '154'],
    ['speed', '车速 (±2 m/min)', '30', '克重', '226'],
    ['silicone', '硅油'],
    ['softener', '柔软'],
    ['density', '浓度 (±5 g/L)', '54'],
  ]},
]
export const processRows = groups.flatMap(({key, name, rows}, index) => {
  const parameters = rows.map(([id, parameter, value = '']) => ({
    id: key + '-' + id, parameter, value, additive: ['silicone', 'softener'].includes(id),
  }))
  // 完成品另起一行，沿用原来的保存键，兼容已审核和已申请变更的值。
  const products = rows.flatMap(([id,,,product,target = '']) => product
    ? [{id:key + '-' + id + '-product', parameter:product, value:target, isProduct:true}] : [])
  return [...parameters, ...products].map((item, i, items) => ({
    ...item, name, group:index + 1, span:i === 0 ? items.length : 0,
  }))
})

export const reviewStorageKey='dyeflow.production-review.v1'
export const readReviews=()=>JSON.parse(localStorage.getItem(reviewStorageKey) || '{}') || {}
export const changeTypes=['减量调整','预定调整','前处理调整','pH值调整','浴比调整','助剂调整','前道工艺调整','后整理工艺调整','上油温度调整','原料调整','染料调整','配方调整','客户品质调整','其他调整']

// 单选时优先匹配具体参数，再按工序归类。
export function suggestChangeType(changes){
  if(changes.some(({id})=>id==='oil-temperature')) return '上油温度调整'
  if(changes.some(({id})=>['oil-silicone','oil-softener','oil-density'].includes(id))) return '助剂调整'
  if(changes.some(({id})=>id.endsWith('-product'))) return '客户品质调整'
  if(changes.some(({step})=>step==='上油定型')) return '后整理工艺调整'
  if(changes.some(({step})=>step==='烘干定型')) return '预定调整'
  return '其他调整'
}

export function reviewValues(values={}){
  return Object.fromEntries(processRows.map(({id,value})=>[id,(values[id] ?? value).trim()]))
}
export function reviewDiff(card,values){
  const before=reviewValues(card.values)
  const after=reviewValues({...before,...values})
  return processRows.filter(({id})=>before[id]!==after[id]).map(({id,name,parameter})=>
    ({id,step:name,parameter,before:before[id],after:after[id]}))
}
export function reviewCardUpdate(card,values,action,time,details={}){
  if(action==='defect'){
    const reason=details.reason?.trim()
    if(!reason) return null
    const step=card.route.find(item=>!item.completed)?.name ?? '已完成'
    const defect={reason,step,time}
    return {status:card.status,values:card.values,approvedAt:card.approvedAt,history:card.history,
      request:card.request,defects:[defect,...(card.defects || [])]}
  }
  if(card.request) return null
  const canApprove=['待审核','成检退回'].includes(card.status)
  const changes=reviewDiff(card,values)
  const next={status:card.status,values:card.values,approvedAt:card.approvedAt,history:card.history,defects:card.defects}
  if(action==='approve' && canApprove && !changes.length) {
    return {...next,status:'进行中',values:reviewValues(card.values),approvedAt:time}
  }
  if(action==='request' && (canApprove || card.status==='进行中') && changes.length &&
      changeTypes.includes(details.type) && details.reason?.trim()){
    return {...next,request:{type:details.type,reason:details.reason.trim(),values:reviewValues({...card.values,...values}),time}}
  }
  return null
}

export function reviewChangeRows(records){
  return reviewCards.flatMap((card,index)=>{
    const saved=records[card.number]
    if(!saved) return []
    const requests=[...(saved.history || [])]
    if(saved.request) requests.push({...saved.request,before:reviewValues(saved.values),state:'待确认'})
    return requests.map(request=>{
      const requestedAt=dayjs(request.time)
      const minutes=Math.max(0,dayjs(request.closedAt).diff(requestedAt,'minute'))
      const items=reviewDiff({values:request.before},request.values).map(item=>({...item,
        confirmed:request.state==='待确认'?null:request.state==='已确认'?item.after:item.before}))
      return {...request,review:card,number:card.number,mark:card.mark,color:card.colorCode,
        id:card.number+'-'+request.time,applicant:'周岚',trial:request.trial || '—',items,requestedAt,
        wait:minutes<60?minutes+' min':Math.floor(minutes/60)+' h',serial:800+index}
    })
  }).sort((a,b)=>b.requestedAt-a.requestedAt)
}

export function resolveReview(record,row,label,time){
  if(!record?.request || record.request.time!==row.time || (record.request.trial || '—')!==row.trial) return null
  const {request,...base}=record
  if(label==='带布开卡') return {...base,request:{...request,trial:'T'+dayjs(time).format('YYMMDD')+row.serial}}
  if(!['确认','无需变更'].includes(label))return null
  const accepted=label==='确认'
  const entry={...request,before:reviewValues(base.values),closedAt:time,confirmedBy:'周岚',state:accepted?'已确认':'无需变更'}
  return {...base,history:[...(base.history || []),entry],...(accepted?{values:request.values,status:'进行中',approvedAt:time}:{})}
}

export function demoReviewHistory(card) {
  const serial = reviewCards.findIndex(row=>row.number===card.number)+1
  const [width,weight,finishedWidth,finishedWeight] = card.fabricSpec
    ? [166,355,146,290] : [157,210,153,card.fabric==='阳粘纬弹'?225:card.fabric==='全棉提花'?205:220]
  return [3,5,9,14,17,21,26,30,34,38,42,46].map((days,index)=>{
    const date = dayjs(card.opened).subtract(days,'day').format('YYMMDD')
    const offset = (serial+index)%3-1
    return {
      number:'Y'+date+String(serial*100+index+1).padStart(4,'0'),
      mark:card.mark, fabric:card.fabric, color:card.color, colorCode:card.colorCode,
      raw:(width+offset)+' cm / '+(weight+offset*2)+' g/m²',
      finished:(finishedWidth+offset)+' cm / '+(finishedWeight+offset*3)+' g/m²',
      transfer:index%3===2?'头缸':'连缸',
      defect:index===3?'色差 / 缸差':index===8?'手感偏硬 / 柔软不足':'无',
    }
  })
}
