import {inspectionItems} from './trial-cards.js'

function numeric(value) {
  return value==null || !['number','string'].includes(typeof value) || String(value).trim()==='' ? NaN : Number(value)
}
export function prepareInlineInspection(draft={}) {
  const width=numeric(draft.width),ph=numeric(draft.ph)
  const errors={}
  if(!Number.isFinite(width) || width<=0)errors.width='请填写大于零的门幅'
  if(!Number.isFinite(ph) || ph<0 || ph>14)errors.ph='请填写0至14的pH值'
  if(inspectionItems.some(item=>typeof draft.checks?.[item]!=='boolean'))errors.checks='请完成全部验收项目的勾叉判定'
  if(Object.keys(errors).length)return {fields:null,errors}
  const checks=Object.fromEntries(inspectionItems.map(item=>[item,draft.checks[item]]))
  return {errors,fields:{width,widthUnit:'cm',ph,checks,
    result:inspectionItems.some(item=>checks[item]===false)?'不合格':'合格',note:String(draft.note || '').trim()}}
}
