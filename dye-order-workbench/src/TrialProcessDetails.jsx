import React from 'react'
import {Button,Table} from 'antd'
import {CloseOutlined} from '@ant-design/icons'
import {editableProcessSteps,processMeasurement,usesRecipeProcess} from './process-parameters'

const displayValue=value=>value==null || value==='' ? '—' : value

export function ProcessDetailTable({recipe,print=false,settingsOnly=false,showFinished=true,compare=false,onRecipe}) {
  const planned=editableProcessSteps(recipe)
  const actual=settingsOnly ? [] : editableProcessSteps(recipe,'actual')
  const rows=planned.flatMap((step,index)=>{
    const parameters=[...step.parameters,...(actual[index]?.parameters.slice(step.parameters.length) || [])
      .map(item=>({...item,setting:'',finishedSetting:''}))]
    const visible=parameters.map((parameter,pi)=>({parameter,sourceIndex:pi,value:actual[index]?.parameters[pi]}))
      .filter(({parameter})=>showFinished || parameter.label || !parameter.finishedItem)
    return visible.map(({parameter,value,sourceIndex},pi)=>{
      const process=processMeasurement(step.name,parameter.label,parameter.setting,value?.setting)
      const finished=processMeasurement(step.name,parameter.finishedItem,parameter.finishedSetting,value?.finishedSetting)
      return {...process,key:index+'-'+pi,index,name:step.name,span:pi===0?visible.length:0,
        changeValue:parameter.changeValue ?? recipe.details?.[index]?.changeValues?.[sourceIndex],
        confirmedValue:parameter.confirmedValue ?? recipe.details?.[index]?.confirmedValues?.[sourceIndex],
        finishedItem:finished.label,finishedSetting:finished.setting,finishedActual:finished.actual}
    })
  })
  const grouped=row=>({rowSpan:row.span})
  const columns=[
      {title:'序号',width:48,onCell:grouped,render:(_,row)=>row.index+1},
      {title:'工序',dataIndex:'name',width:100,onCell:grouped},
      {title:'工艺',dataIndex:'label',width:140},
      {title:'设定值',dataIndex:'setting',width:90,align:'center',render:(value,row)=>
        row.label==='配方' && value && onRecipe && !print
          ? <Button type="link" size="small" aria-label={'查看配方 '+value+' 详情'} onClick={()=>onRecipe(value)}>{value}</Button>
          : !value && usesRecipeProcess(row.name) && row.label==='配方' ? '配方未出' : displayValue(value)},
      ...(compare?[
        {title:'变更值',dataIndex:'changeValue',width:82,align:'center',render:displayValue},
        {title:'确认值',dataIndex:'confirmedValue',width:82,align:'center',render:displayValue},
      ]:[]),
      ...(!settingsOnly?[{title:'实际值',dataIndex:'actual',width:90,align:'center',render:displayValue}]:[]),
      ...(showFinished ? [
      {title:'完成品',dataIndex:'finishedItem',width:140,render:displayValue},
      {title:'设定值',dataIndex:'finishedSetting',width:90,align:'center',render:displayValue},
      ...(!settingsOnly?[
        {title:'实际值',dataIndex:'finishedActual',width:90,align:'center',render:displayValue},
      ]:[]),
      ] : []),
      ...(!settingsOnly?[
        {title:'进仓备注',width:130,onCell:grouped,render:()=>recipe.reason || '—'},
      ]:[]),
  ]
  return <Table bordered size="small" pagination={false} rowKey="key" dataSource={rows}
    scroll={settingsOnly?{x:608}:print?undefined:{x:showFinished?880:compare?690:598,y:410}} columns={compare?columns.map((col,i)=>({...col,width:[46,84,124,86,82,82,86,100][i]})):columns}/>
}
export default function TrialProcessDetails({recipe,compare=false,busy,onClose,onSync,onRecipe}) {
  const hasActual=(recipe.details || []).some(step=>step.actual?.trim())
  return <section className="trial-process-details" aria-label="来源工艺明细">
    <header><span>{recipe.cardId || recipe.mark || '工艺路线'} · 工艺明细</span>
      <Button size="small" type="text" aria-label="返回工艺列表" icon={<CloseOutlined/>} onClick={onClose}/></header>
    <ProcessDetailTable recipe={recipe} compare={compare} showFinished={false} onRecipe={onRecipe}/>
    {onSync && <footer><Button disabled={busy || !hasActual} onClick={()=>onSync('actual')}>同步实际值</Button>
      <Button disabled={busy} onClick={()=>onSync('planned')}>同步设定值</Button></footer>}
  </section>
}
