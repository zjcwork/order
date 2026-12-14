import React,{useState} from 'react'
import {Button,Dropdown,Form,Input,Select} from 'antd'
import {DownOutlined,PlusCircleFilled} from '@ant-design/icons'
import {isRecipeMethod,newProcessStep,processMeasurement,processNames,usesRecipeProcess} from './process-parameters'
import {recipeProcessCodes,prepareIssueStep} from './trial-processes'

const recipeProcessOptions=recipeProcessCodes.map(value=>({label:value,value}))

function SettingInput({value='',process,label,...inputProps}) {
  const [editing,setEditing]=useState(false)
  // Show the compact number at rest and the original, editable measurement on focus.
  return <Input.TextArea {...inputProps} value={editing ? value : processMeasurement(process,label,value).setting}
    autoSize={{minRows:1}} rows={1} size="small" onFocus={()=>setEditing(true)} onBlur={event=>{
      setEditing(false)
      inputProps.onBlur?.(event)
    }}/>
}

function SettingCell({rowName,parameterIndex,field,label,process,busy,setting,onRecipe}) {
  if (usesRecipeProcess(process) && field==='setting') {
    if (label==='配方') return <td>{setting && onRecipe
      ? <Button type="link" size="small" className="trial-recipe-link" disabled={busy}
        aria-label={'查看配方 '+setting+' 详情'} onClick={()=>onRecipe(setting)}>{setting}</Button>
      : <span aria-label={'工序 '+(rowName+1)+' 配方号'}>{setting || '配方未出'}</span>}</td>
    if (isRecipeMethod(label)) return <td><Form.Item name={[rowName,'parameters',parameterIndex,field]}
      getValueProps={value=>({value:value || undefined})}>
      <Select aria-label={'工序 '+(rowName+1)+' '+(label==='工艺'?'配方工艺':label)+'编码'} placeholder="选择编码" size="small"
        showSearch allowClear disabled={busy} popupMatchSelectWidth={false} options={recipeProcessOptions}/>
    </Form.Item></td>
  }
  return <td>{label && <Form.Item name={[rowName,'parameters',parameterIndex,field]}>
    <SettingInput process={process} label={label} disabled={busy} maxLength={field==='setting'?1600:160}
      aria-label={'工序 '+(rowName+1)+' '+label+' 设定值'}/>
  </Form.Item>}</td>
}

export default function TrialProcessPlanner({name='steps',busy,recipeNo,onRecipe}) {
  const form=Form.useFormInstance()
  const steps=Form.useWatch(values=>values[name],{form,preserve:true}) || []
  return <Form.List name={name} rules={[{validator:(_,rows)=>rows?.length
    ? Promise.resolve() : Promise.reject(new Error('请添加工序或同步左侧来源工艺'))}]}>
    {(fields,{add,remove,move},{errors})=><section className="trial-process-planner" aria-label="工艺信息">
      <header><h3>工艺信息</h3></header>
      <div className="trial-planner-scroll">
        <table className="trial-planner-grid" aria-label="工艺信息编辑表">
          <colgroup>{['7%','10%','21%','34%','28%'].map((width,index)=>
            <col key={index} style={{width}}/>)}</colgroup>
          <thead><tr>
            <th scope="col">序号</th>
            <th scope="col">操作<Button type="link" size="small" className="trial-add-step"
              icon={<PlusCircleFilled/>} aria-label="添加工序" title="在末尾添加工序"
              disabled={busy} onClick={()=>add(newProcessStep())}/></th>
            <th scope="col">工序</th><th scope="col">工艺 / 完成品</th><th scope="col">设定值</th>
          </tr></thead>
          {!fields.length && <tbody><tr><td className="trial-planner-empty" colSpan={5}>请添加工序或同步左侧来源工艺</td></tr></tbody>}
          {fields.map(field=>{
            const index=field.name
            const step=steps[index] || newProcessStep()
            const parameters=step.parameters?.length ? step.parameters : [{}]
            const rows=[]
            for(const [labelKey,fieldName] of [['label','setting'],['finishedItem','finishedSetting']]){
              parameters.forEach((item,pi)=>{
                if(item[labelKey]) rows.push({pi,label:item[labelKey],setting:item[fieldName],fieldName})
              })
            }
            if(!rows.length) rows.push({pi:0,label:'',fieldName:'setting'})
            const position=index+1
            const reorder=[
              {key:'up',label:'上移工序',disabled:index===0,onClick:()=>move(index,index-1)},
              {key:'down',label:'下移工序',disabled:position===fields.length,onClick:()=>move(index,index+1)},
            ]
            return <tbody key={field.key}>{rows.map(({pi,label,setting,fieldName},ri)=><tr key={fieldName+pi}>
              {ri===0 && <>
                <td rowSpan={rows.length}><Dropdown trigger={['click']} menu={{items:reorder}} disabled={busy || fields.length<2}>
                  <Button type="text" size="small" className="trial-step-number" disabled={busy || fields.length<2}
                    aria-label={'调整第 '+position+' 道工序顺序'} title="调整工序顺序">{position}<DownOutlined aria-hidden="true"/></Button>
                </Dropdown></td>
                <td rowSpan={rows.length}><div className="trial-step-actions">
                  <Button type="link" size="small" disabled={busy} aria-label={'在第 '+position+' 道工序后插入'}
                    onClick={()=>add(newProcessStep('平蒸'),position)}>增</Button><span aria-hidden="true">|</span>
                  <Button type="link" size="small" danger disabled={busy} aria-label={'删除第 '+position+' 道工序'}
                    onClick={()=>remove(index)}>删</Button>
                </div></td>
                <td rowSpan={rows.length}><Form.Item name={[index,'name']} rules={[{required:true,message:'请选择工序'}]}>
                  <Select aria-label={'工序 '+position+' 名称'} placeholder="选择工序" showSearch disabled={busy}
                    size="small" popupMatchSelectWidth={false}
                    options={[...new Set([...processNames,step.name].filter(Boolean))].map(value=>({value,label:value}))}
                    onChange={value=>form.setFieldValue([name,index],prepareIssueStep(newProcessStep(value),recipeNo))}/>
                </Form.Item></td>
              </>}
              <td>{processMeasurement(step.name,label,setting).label}</td>
              <SettingCell rowName={index} parameterIndex={pi} field={fieldName} label={label} setting={setting} process={step.name} busy={busy} onRecipe={onRecipe}/>
            </tr>)}</tbody>
          })}
        </table>
      </div>
      <Form.ErrorList errors={errors}/>
    </section>}
  </Form.List>
}
