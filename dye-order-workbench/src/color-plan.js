import {colorFields,colorIssues,orderColors,plannedOrderColors,trialRequirementField,trialMetersField,validTrialMeters} from './confirmation.js'
import {dependentVatFields} from './vat-planning.js'
import {getFields} from './data.js'
import {canHandle} from './staff.js'

export const planningFields=[...colorFields.filter(field=>['vats','rolls','vatType','vatWeight'].includes(field.key)),trialRequirementField,trialMetersField]

export function updateColorPlan(order,index,key,value,actor,reason='') {
  if(!canHandle(actor,'业务跟单员')) throw new Error('仅生产科或业务跟单员可编辑预排资料')
  if(!actor.name?.trim()) throw new Error('请填写经办人')
  const field=planningFields.find(item=>item.key===key)
  const line=orderColors(order)[index]
  if(!field || !Number.isInteger(index) || !line) throw new Error('请核对色号和预排字段')
  if(typeof value==='string') value=value.trim() || null
  if(order.status==='已确认' && (key==='needsTrial' || key==='trialMeters')) throw new Error('订单已确认，请在颜色审核中核对带布需求')
  if(key==='needsTrial' && !field.choices.includes(value)) throw new Error('请选择是否需要带布')
  if(key==='trialMeters') {
    if(line.needsTrial!=='是') throw new Error('请先选择需要带布')
    if(value!==null && !validTrialMeters(value)) throw new Error('带布米数须大于零')
  }
  if(value!==null && colorIssues({...line,[key]:value}).includes(key)) throw new Error('请填写有效的'+field.label)
  if(value===(line[key] ?? null)) return order
  if(order.status==='已确认' && !reason.trim()) throw new Error('请填写变更原因')
  const patch={[key]:value}
  if(key==='needsTrial' && value==='否') patch.trialMeters=null
  for(const dependent of dependentVatFields(key)) patch[dependent]=null
  if(key==='rolls' && line.rolls==null) patch.planQtyUnit=line.planQtyUnit
  const next=index===0 ? {...order,...patch} : {...order,otherColors:order.otherColors.map((row,i)=>
    i===index-1?{...row,...patch}:row)}
  if(!order.original) next.original=structuredClone(getFields(order))
  const before=plannedOrderColors(order)[index], after=plannedOrderColors(next)[index]
  if(order.status==='已确认' && colorIssues(after).includes(key)) throw new Error('请填写有效的'+field.label)
  const changes=[key,...dependentVatFields(key)].filter(k=>k===key || before[k]!==after[k]).map(k=>({
    label:'颜色明细第 '+(index+1)+' 行 · '+planningFields.find(f=>f.key===k).label,
    before:String(before[k] ?? ''),after:String(after[k] ?? '')
  }))
  const change=changes[0]
  next.history=[...(order.history || []),{
    action:order.status==='已确认'?'修改已确认订单':'更新色号预排资料',
    by:actor.name,department:actor.role,time:new Date().toISOString(),
    ...(order.status==='已确认'?{note:reason.trim(),changes}:
      {operation:change.label,note:(change.before || '未填写')+' → '+(change.after || '未填写')}),
  }]
  return next
}
