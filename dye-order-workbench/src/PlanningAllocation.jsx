import React,{useState} from 'react'
import {Alert,Button,InputNumber,Select} from 'antd'
import {demoVats} from './production-planning-demo.js'

export default function PlanningAllocation({items,availableBatches,plan,cards,onSave,onClose}) {
  const ids=new Set(items.map(batch=>batch.id))
  const source=items[0]
  const total=items.reduce((sum,batch)=>sum+batch.kg,0)
  const queueSize=id=>plan.filter(op=>op.stage==='dye' && op.resourceId===id && !ids.has(op.batchId)).length
  const recommended=demoVats.find(vat=>vat.id===plan.find(op=>op.stage==='dye' && op.batchId===source.id)?.resourceId) ||
    demoVats.find(vat=>source.kg>=vat.minKg && source.kg<=vat.maxKg)
  const initialRows=items.map((batch,index)=>{
    const op=plan.find(op=>op.stage==='dye' && op.batchId===batch.id)
    const vat=op?.resourceId || recommended?.id
    const previousOnVat=items.slice(0,index).filter(item=>
      plan.find(op=>op.stage==='dye' && op.batchId===item.id)?.resourceId===vat).length
    const existingPosition=plan.filter(op=>op.stage==='dye' && op.resourceId===vat)
      .sort((a,b)=>a.start-b.start).findIndex(op=>op.batchId===batch.id)
    return {key:index,kg:batch.kg,resourceId:vat,position:existingPosition>=0?existingPosition+1:queueSize(vat)+previousOnVat+1,
      isFirstVat:batch.isFirstVat ?? index===0,bathRatio:batch.bathRatio ?? 7}
  })
  const [rows,setRows]=useState(initialRows)
  const [error,setError]=useState('')
  const allocated=rows.reduce((sum,row)=>sum+(row.kg || 0),0)
  const remaining=Number((total-allocated).toFixed(3))
  const previousOperation=plan.filter(op=>op.stage==='dye' && op.resourceId===rows.at(-1)?.resourceId && !ids.has(op.batchId))
    .sort((a,b)=>a.start-b.start).at(-1)
  const previousKg=rows.length>1?rows.at(-2).kg:availableBatches.find(batch=>batch.id===previousOperation?.batchId)?.kg
  const history=[...new Set(cards.filter(card=>card.mark===source.mark && card.colorCode===source.colorCode).map(card=>card.vat))]
  const update=(key,patch)=>setRows(previous=>previous.map(row=>row.key===key?{...row,...patch}:row))
  const addRow=()=>setRows(previous=>[...previous,{key:Math.max(-1,...previous.map(row=>row.key))+1,
    kg:Math.max(0,remaining),resourceId:recommended?.id,isFirstVat:false,bathRatio:7,
    position:queueSize(recommended?.id)+previous.filter(row=>row.resourceId===recommended?.id).length+1}])
  function save() {
    try {
      onSave(rows)
      onClose()
    } catch (failure) { setError(failure.message) }
  }
  return <div className="planning-allocation" role="dialog" aria-label={source.mark+' '+source.colorCode+'排产'}
    onKeyDown={event=>{if(event.key==='Escape')onClose()}}>
    <div className="planning-allocation-summary">
      <strong>{source.mark} · {source.colorCode}</strong>
      <span>历史缸 {history.join('、') || '暂无记录'}</span>
      <span>推荐缸 <strong>{recommended?.name || '暂无匹配染缸'}</strong></span>
    </div>
    <div className="planning-allocation-table">
      <table><thead><tr>{['操作','预配数量','头缸','排缸号','排缸位置','配方（浴比）','染缸浴比范围'].map(label=><th key={label}>{label}</th>)}</tr></thead>
        <tbody>{rows.map((row,index)=>{
          const vat=demoVats.find(vat=>vat.id===row.resourceId)
          const inRange=vat && row.kg>=vat.minKg && row.kg<=vat.maxKg
          const positions=queueSize(row.resourceId)+rows.filter(item=>item.resourceId===row.resourceId).length
          return <tr key={row.key}>
            <td><Button type="link" size="small" onClick={addRow}>增</Button><Button type="link" size="small"
              aria-label={'删除第'+(index+1)+'行'} onClick={()=>setRows(previous=>previous.filter(item=>item.key!==row.key))}>删</Button></td>
            <td><InputNumber size="small" min={0} precision={3} value={row.kg} aria-label={'第'+(index+1)+'行预配数量'}
              onChange={kg=>update(row.key,{kg})} status={inRange?'':'error'}/> kg
              <small>{vat?vat.minKg+'–'+vat.maxKg+' kg':'请选择染缸'}</small></td>
            <td><Select size="small" aria-label={'第'+(index+1)+'行头缸'} value={row.isFirstVat} options={[{value:true,label:'是'},{value:false,label:'否'}]}
              onChange={isFirstVat=>setRows(previous=>previous.map(item=>({...item,isFirstVat:item.key===row.key?isFirstVat:(isFirstVat?false:item.isFirstVat)})))}/></td>
            <td><Select size="small" showSearch optionFilterProp="label" aria-label={'第'+(index+1)+'行排缸号'} value={row.resourceId}
              options={demoVats.map(vat=>({value:vat.id,label:vat.name}))}
              onChange={resourceId=>update(row.key,{resourceId,position:queueSize(resourceId)+1})}/></td>
            <td><Select size="small" aria-label={'第'+(index+1)+'行排缸位置'} value={row.position}
              options={Array.from({length:positions},(_,i)=>({value:i+1,label:i+1}))} onChange={position=>update(row.key,{position})}/></td>
            <td><InputNumber size="small" min={5} max={9} step={0.1} value={row.bathRatio}
              aria-label={'第'+(index+1)+'行浴比'} onChange={bathRatio=>update(row.key,{bathRatio})}/></td>
            <td>5–9</td>
          </tr>
        })}</tbody>
      </table>
    </div>
    {!rows.length && <Button type="link" onClick={addRow}>增加预配行</Button>}
    <div className={'planning-allocation-total'+(remaining!==0?' planning-allocation-unbalanced':'')} aria-live="polite">
      预排后剩余 {remaining} kg · {Math.max(0,items.length-rows.length)} 缸
    </div>
    <div className="planning-allocation-total">上一缸预配数量 {previousKg==null?'暂无':previousKg+' kg'}</div>
    {error && <Alert type="error" showIcon message={error}/>}
    <div className="planning-allocation-actions"><Button size="small" onClick={onClose}>取消</Button>
      <Button type="primary" size="small" disabled={remaining!==0 || !rows.length} onClick={save}>排产</Button></div>
  </div>
}
