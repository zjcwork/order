import {demoBatches,demoStart,planningTime} from './production-planning-demo.js'
import {changeRows} from './production-changes.js'
import {processRows} from './production-process.js'
import {demoFabricRequirements} from './trial-card-demo.js'

export const workCardTypes=['正常转卡','回修开卡','改染开卡']
export const defaultQuery={dates:[demoStart.subtract(45,'day'),demoStart],types:['正常转卡']}
const types={'厂外重修':'回修开卡','厂外改染':'改染开卡'}
const totalsKeys=['plannedPieces','plannedMeters','actualPieces','actualMeters']

// 工序里工艺和完成品各自排成一列，两个列表长度不必相同。
function stepsFor(row,spec){
  const steps=[]
  for(const line of processRows(row,spec)){
    if(line.span) steps.push({index:line.index,name:line.name,params:[],products:[]})
    if(line.label) steps.at(-1)[line.isProduct?'products':'params'].push({
      label:line.label,value:line.confirmed ?? line.setting,
    })
  }
  return steps
}
function makeCard(row,i,issued){
  const {batch,number,mark}=row
  const spec=demoFabricRequirements(batch.fabric)
  const steps=stepsFor(row,spec)
  const type=issued?'正常转卡':types[batch.orderType] || '正常转卡'
  const plannedMeters=Math.round(batch.kg*100000/spec.width/spec.weight)
  const plannedPieces=Math.ceil(plannedMeters/120)
  const first=issued?.isFirstVat ?? (batch.vatSequence===1)
  const opened=issued?demoStart:demoStart.subtract(3+i*13,'hour')
  const status=issued?'进行中':i%13===12?'已结案':i%10===9?'已暂停':'进行中'
  const done=issued?0:status==='已结案'?steps.length:[1,3,0,0,2,4,0,1][i%8]
  return {
    number,mark,type,opened,steps,spec,status,done,fabric:batch.fabric,client:batch.client,salesperson:batch.salesperson,
    colorCode:batch.colorCode,color:batch.colorName,colorType:batch.colorType,orderNumber:batch.orderNumber,
    vat:issued?.vat ?? ('J'+String((i*7+11)%40+1).padStart(2,'0')+'#'),due:planningTime(batch.due),
    head:first?'头缸':'连缸',chain:first?'待确认':batch.orderId+'-'+batch.colorCode,
    printed:!issued && (i%4===1 || status==='已结案'),plannedPieces,plannedMeters,
    actualPieces:done?plannedPieces:0,actualMeters:done?plannedMeters:0,
    repairStage:type==='回修开卡'?'后整理':null,repairStep:type==='回修开卡'?'定型':null,
    defect:type==='回修开卡'?'门幅偏差':null,
  }
}
export function workCards(plan,changes={},edits={}){
  const batches=plan?.batches ?? demoBatches
  const rows=changeRows(changes)
  const cards=new Map()
  for(const issued of plan?.cards ?? []){
    const batch=batches.find(item=>item.id===issued.batchId)
    if(!batch) continue
    const row=rows.find(item=>item.batch.id===batch.id)
    cards.set(issued.number,makeCard({...row,batch,number:issued.number,mark:issued.mark},0,issued))
  }
  rows.forEach((row,index)=>{
    if(!cards.has(row.number)) cards.set(row.number,makeCard(row,index))
  })
  for(const [number,edit] of Object.entries(edits)){
    if(edit.mergedInto) cards.delete(number)
    else cards.set(number,{...cards.get(number),...edit})
  }
  return [...cards.values()].map(card=>({...card,
    current:card.done?card.steps[card.done-1].name:'未发货',
    printStatus:card.printed?'已打印':'未打印',
  }))
}
export function filterWorkCards(cards,query){
  const {dates,types}=query
  return cards.filter(card=>
    (!dates || (!card.opened.isBefore(dates[0],'day') && !card.opened.isAfter(dates[1],'day'))) &&
    (!types?.length || types.includes(card.type)) &&
    ['client','salesperson','status','current','printStatus','head'].every(key=>!query[key] || card[key]===query[key]) &&
    ['number','mark','fabric','colorCode','vat'].every(key=>!query[key] || card[key].toLowerCase().includes(query[key].trim().toLowerCase())))
}
function quantities(cards){
  return Object.fromEntries(totalsKeys.map(key=>[key,cards.reduce((sum,card)=>sum+card[key],0)]))
}
export function workTotals(cards){
  const unshipped=cards.filter(card=>!card.done)
  const {plannedPieces,plannedMeters,actualPieces,actualMeters}=quantities(cards)
  const pending=quantities(unshipped)
  return {合计缸数:cards.length,发货缸数:cards.length-unshipped.length,未发缸数:unshipped.length,
    预配匹数:plannedPieces,预配米数:plannedMeters,实配匹数:actualPieces,实配米数:actualMeters,
    未发匹数:pending.plannedPieces,未发米数:pending.plannedMeters}
}
export function workSteps(card){
  return card.steps.flatMap(({index,name,params,products})=>{
    const count=Math.max(1,params.length,products.length)
    const complete=index<=card.done
    return Array.from({length:count},(_,i)=>({
      key:index+'-'+i,index,name,span:i===0?count:0,
      completedAt:complete?card.opened.add(index,'hour').format('MM-DD HH:mm'):null,
      parameter:params[i]?.label,setting:params[i]?.value,actual:complete?params[i]?.value:null,
      product:products[i]?.label,target:products[i]?.value,result:complete?products[i]?.value:null,
    }))
  })
}

export function mergeCards(cards){
  const [first,...others]=cards
  if(cards.length<2) throw new Error('请勾选至少两张工卡')
  if(cards.some(card=>card.done || card.status!=='进行中' || card.orderNumber!==first.orderNumber ||
    card.colorCode!==first.colorCode || card.type!==first.type || card.fabric!==first.fabric)){
    throw new Error('请勾选同订单、同色号、同类型且尚未发货的进行中工卡')
  }
  return {[first.number]:{...quantities(cards),printed:false},
    ...Object.fromEntries(others.map(card=>[card.number,{mergedInto:first.number}]))}
}

export function deriveCard(card,action,values,cards){
  const split=action==='拆卡'
  const repair=action==='回修开卡'
  const suffix=split?'S':repair?'R':'D'
  let serial=1
  while(cards.some(item=>item.number===card.number+'-'+suffix+serial)) serial++
  const number=card.number+'-'+suffix+serial
  const plannedPieces=split?values.pieces:card.plannedPieces
  if(split && (card.done || !Number.isInteger(plannedPieces) || plannedPieces<1 || plannedPieces>=card.plannedPieces)){
    throw new Error('仅支持拆分未发货的工卡，原卡至少保留 1 匹')
  }
  const plannedMeters=Math.round(card.plannedMeters*plannedPieces/card.plannedPieces)
  const created={...card,number,plannedPieces,plannedMeters,opened:demoStart,status:'进行中',
    type:split?card.type:action,done:0,actualPieces:0,actualMeters:0,printed:false,
    head:'连缸',chain:card.number,
    ...(repair?values:split?{}:{colorCode:values.colorCode,color:values.color,repairStage:null,repairStep:null,defect:null}),
  }
  return {[number]:created,...(split?{[card.number]:{plannedPieces:card.plannedPieces-plannedPieces,
    plannedMeters:card.plannedMeters-plannedMeters,printed:false}}:{})}
}
