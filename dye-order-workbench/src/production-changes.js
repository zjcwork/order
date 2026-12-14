import dayjs from 'dayjs'
import {demoBatches} from './production-planning-demo.js'

export const states=['待确认','已确认','已过期','无需变更']
export const applicants=['前道工段长','后整理工段长','定型工段长']
const changes=[
  ['平蒸','调整平蒸工艺',[['温度','50 ℃','55 ℃'],['时间','12 min','10 min']]],
  ['拉头子','调整走布速度',[['车速','40 m/min','45 m/min']]],
  ['上油定型','调整定型助剂',[['硅油','1 g/L','1.2 g/L'],['柔软剂','3 g/L','4 g/L']]],
  ['生坯定型','优化布面效果',[['车速','80 m/min','75 m/min'],['温度','175 ℃','180 ℃'],['上超喂','2%','3%']]],
]
const rows=demoBatches.slice(0,56).map((batch,index)=>{
  const state=states[index<16?0:index<29?1:index<35?2:3]
  const [step,reason,params]=changes[index%changes.length]
  return {batch,id:index+1,number:batch.flowCardNumber.replace(/^PD/,'Y'),mark:batch.mark,color:batch.colorCode,
    requestedAt:dayjs('2026-12-12 09:30').subtract(index*17,'hour'),applicant:applicants[index%applicants.length],
    wait:index%3===0?'2 h':index%3===1?'30 min':'15 min',
    reason,step,items:params.map(([parameter,before,after])=>({parameter,before,after})),
    trial:index%4===0?'T261130025':'—',confirmedBy:state==='已确认'?'周岚':'—',state}
})
export const storageKey='dyeflow.production-changes.v1'
export function readChanges(){
  return JSON.parse(localStorage.getItem(storageKey) || '{}')
}

export function changeRows(updates={}){
  return rows.map(row=>{
    const saved=updates[row.id]
    const state=saved?.state ?? row.state
    // 已处理的旧版单参数记录只保留当时审核的首项。
    const original=saved?.state && !saved.items ? row.items.slice(0,1) : row.items
    const items=saved?.items ?? original.map(item=>({...item,
      confirmed:state==='无需变更'?item.before:state==='已确认'?saved?.confirmed ?? item.after:null,
    }))
    return {...row,...saved,items}
  })
}
