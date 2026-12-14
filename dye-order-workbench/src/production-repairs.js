import dayjs from 'dayjs'
import {demoStart} from './production-planning-demo.js'
import {demoFabricRequirements} from './trial-card-demo.js'
import {workCards} from './work-cards.js'
import {workbenchActor} from './staff.js'

export const repairStates=['未开始','处理中','已回修','无需回修']
export const repairActions={
  未开始:['无需回修','复样','带布','去处理'],
  处理中:['无需回修','去处理','完成回修'],
  已回修:[],无需回修:[],
}
export const repairStorageKey='dyeflow.production-repairs.v1'
export const defaultRepairQuery=()=>({keyword:'',number:'',dates:[demoStart.subtract(72,'day'),dayjs()]})

export function filterRepairs(rows,{keyword,number,dates}){
  const term=keyword.trim().toLowerCase()
  const cardNumber=number.trim().toLowerCase()
  return rows.filter(({card,createdAt})=>
    [card.mark,card.colorCode].some(value=>value.toLowerCase().includes(term)) &&
    card.number.toLowerCase().includes(cardNumber) &&
    (!dates || (!dayjs(createdAt).isBefore(dates[0],'day') && !dayjs(createdAt).isAfter(dates[1],'day'))))
}

export function createRepair(card,{initiator,defect},at=dayjs()){
  if(!card || !initiator?.trim() || !defect?.trim()) throw new Error('请填写流程卡号、发起人和不良情况')
  return {id:card.number+'-'+at.valueOf(),card,initiator:initiator.trim(),defect:defect.trim(),
    submitter:workbenchActor.name,createdAt:at.toISOString(),state:'未开始',history:[]}
}

export function processRepair(row,action,{step,note,kind='回修',target}={},at=dayjs()){
  if(!repairActions[row.state].includes(action)) throw new Error('回修状态已更新，请刷新后重试')
  if(action==='去处理' && kind!=='回修'){
    if(!['改染','拆卡','结案'].includes(kind)) throw new Error('请选择换卡类型')
    const closed=kind==='结案'
    if(!closed && !target?.trim()) throw new Error('请填写处理要求')
    const progress=closed?'已结案':kind+'中'
    const detail=closed?'':(kind==='改染'?'目标色号：':'拆卡要求：')+target.trim()
    const event={progress,note:[detail,note?.trim()].filter(Boolean).join('；'),time:at.toISOString(),actor:workbenchActor.name}
    return {...row,state:closed?'已回修':'处理中',history:[...row.history,event]}
  }
  if(action==='去处理' && !step?.trim()) throw new Error('请选择回修工序')
  const state=action==='无需回修'?'无需回修':action==='完成回修'?'已回修':'处理中'
  const progress=action==='复样'?'复样中':action==='带布'?'带布中':action==='去处理'?step+'回修中':state
  const event={progress,note:note?.trim() ?? '',time:at.toISOString(),actor:workbenchActor.name}
  return {...row,state,history:[...row.history,event]}
}

// 历史申请保留创建时的工艺，即使原卡之后被拼卡也能查看。
export function demoRepairs(){
  const cards=workCards().filter(card=>card.done)
  const fabric='短纤与棉'
  const sample={...cards[0],number:'Y2606306806',mark:'芹王AE',fabric,spec:demoFabricRequirements(fabric),
    colorCode:'薄荷绿',color:'薄荷绿',opened:dayjs('2026-10-28 08:00')}
  const first=createRepair(sample,{initiator:'贾军军',defect:'烧毛污迹'},dayjs('2026-10-29 10:58'))
  return [{...first,submitter:'SuperAdmin'},...cards.slice(0,14).map((card,i)=>{
    const start=card.opened.add(2,'hour')
    const defect=['色差','门幅偏差','布面折痕','手感偏硬','染色不匀'][i%5]
    const row=createRepair(card,{defect,initiator:['沈悦','贾军军','林晓','陈宁'][i%4]},start)
    if(i>=10) return processRepair(row,'无需回修',{note:'复核后符合要求'},start.add(1,'hour'))
    const step=['定型','染色','平洗','预缩'][i%4]
    const action=['复样','去处理','带布','去处理'][i%4]
    const active=processRepair(row,action,{step},start.add(30,'minute'))
    return i<4?active:processRepair(active,'完成回修',{note:'已复检合格'},start.add(6,'hour'))
  })]
}

export function readRepairs(storage=localStorage){
  const saved=storage.getItem(repairStorageKey)
  if(!saved) return demoRepairs()
  return JSON.parse(saved).map(row=>({...row,card:{...row.card,opened:dayjs(row.card.opened)}}))
}
