import React from 'react'
import {Button,Modal,Table,Tag} from 'antd'
import {demoFabricRequirements} from './trial-card-demo.js'
import {fabricRequirementGroups} from './ConfirmationChecklist'
import {FiberDirectionDiagram} from './FabricSpecimen'
import RequirementCards from './RequirementCards'
import './trial-card-details.css'

const dyes={
  blue:['分散蓝','分散深蓝','分散紫'],
  gray:['分散黑','分散蓝','分散黄'],
  red:['分散红','分散黄','分散紫'],
  white:['增白剂'],
}
const columns=fields=>fields.map(([title,dataIndex,width])=>({title,dataIndex,width,align:'center'}))
const recipeColumns=columns([['行号','index',44],['阶段','phase',44],['染助剂代码','code',88],
  ['染助剂名称','name',104],['比例','ratio',52],['染料类别','type',76]])
const routeColumns=columns([['行号','index',44],['工序编号','code',74],['工序名称','name',88],
  ['是否完成','done',74],['完成时间','time',92],['标准用时(小时)','hours',112]])

function demoRecipe(batch) {
  const materials=(dyes[batch.family] || dyes.blue).map((name,index)=>({
    name,code:['A1','A12','A14'][index],ratio:[2,1.2,0.4][index],type:batch.family==='white'?'助剂':'染料',
  }))
  return [...materials,{code:'P2',name:'冰醋',ratio:0.7,type:'助剂'},
    {code:'P103',name:'匀染剂',ratio:0.5,type:'助剂'}].map((item,index)=>({...item,index:index+1,phase:1}))
}

function processRows(batch) {
  const steps=batch.route.flatMap(step=>step.stage==='dye' ? [
    {code:'0705',name:'减量',standardHours:2},
    {code:'2228',name:'中和',standardHours:0},
    {...step,standardHours:Math.max(0,step.standardHours-2)},
    {code:'1201',name:'染色对样',standardHours:0},
    {code:'1202',name:'半检对样',standardHours:0},
  ] : [step])
  return [...steps,{code:'1207',name:'成品对样',standardHours:0},
    {code:'1901',name:'立检',standardHours:2},{code:'1902',name:'摺检',standardHours:2},
    {code:'2201',name:'成品收货',standardHours:0}].map((step,index)=>({
      index:index+1,code:step.code,name:step.name,hours:step.standardHours,
      done:step.completed?'是':'否',time:step.completed?'未记录':'未完成',
    }))
}

export default function PlanningFlowCard({batch,operation,onClose,onEdit}) {
  const number=operation.cardNumber || batch.cardNumber || batch.flowCardNumber
  const requirements=demoFabricRequirements(batch.fabric)
  return <Modal open width={1100} title={<>流程卡信息 · {number}　<Tag>模拟数据</Tag></>} onCancel={onClose}
    styles={{body:{maxHeight:'72vh',overflow:'auto'}}}
    footer={<><Button onClick={onClose}>关闭</Button>{!operation.locked &&
      <Button type="primary" onClick={()=>{onClose();onEdit(operation)}}>调整排程</Button>}</>}>
    <div className="trial-card-details-modal">
      <RequirementCards groups={fabricRequirementGroups} values={requirements} readOnly renderFields={()=>
        <FiberDirectionDiagram values={requirements} renderMissing={()=><span className="requirement-missing">未填写</span>}/>}/>
    </div>
    <div className="planning-flow-tables">
      <section><header>化验室配方信息 · C{batch.orderNumber.replace(/\D/g,'').slice(-8)}</header>
        <Table size="small" bordered pagination={false} rowKey="index" columns={recipeColumns}
          dataSource={demoRecipe(batch)} scroll={{x:408}}/>
      </section>
      <section><header>工序流信息<span>预计白坯发货时间：{batch.route.some(step=>step.completed)?'已发货':'待安排'}</span></header>
        <Table size="small" bordered pagination={false} rowKey="index" columns={routeColumns}
          dataSource={processRows(batch)} scroll={{x:484}}/>
      </section>
    </div>
  </Modal>
}
