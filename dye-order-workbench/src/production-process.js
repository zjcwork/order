import {newProcessStep,parameterKey,processMeasurement} from './process-parameters.js'

const parameters={
  平烧:[['车速','80 m/min']],平洗:[['温度','85 ℃']],酶退浆:[['温度','60 ℃'],['保温','30 min']],
  退煮:[['温度','95 ℃']],平蒸:[['温度','100 ℃'],['时间','12 min']],冷堆:[['室温堆置','8 h']],
  丝光:[['车速','45 m/min']],轧光:[['车速','30 m/min']],烘干:[['温度','160 ℃']],
  定型:[['温度','170 ℃'],['车速','50 m/min']],预缩:[['车速','30 m/min']],
  罐蒸:[['卷布工艺号','82'],['蒸筒工艺号','82']],蒸呢:[['车速','20 m/min']],
  立检:[['车速','—']],摺检:[['尺码','—']],成品收货:[['收货匹数','—']],
}
export function processRows(row,spec){
  const route=[...row.batch.route]
  if(row.step && !route.some(step=>step.name===row.step)){
    const dye=route.findIndex(step=>step.stage==='dye')
    route.splice(['平蒸','生坯定型'].includes(row.step)?dye:dye+1,0,{name:row.step})
  }
  route.unshift({name:'白坯发货'})
  route.push(...['成品对样','立检','摺检','成品收货'].map(name=>({name})))
  return route.flatMap(({name},index)=>{
    const changed=name===row.step
    const params=name==='染色' ? [['浴比','1:'+row.batch.bathRatio]] : [...(parameters[name] || [])]
    const changes=changed?row.items:[]
    for(const item of changes){
      if(!params.some(([label])=>label===item.parameter)) params.push([item.parameter,item.before])
    }
    const outputs=newProcessStep(name==='定型'?'预定型':name).parameters
      .map(param=>param.finishedItem).filter(Boolean)
    if(name==='轧光')outputs.push('进布门幅','落布门幅')
    if(name==='成品对样')outputs.push('送样时间')
    const targets={'进布门幅':spec.width+' cm','落布门幅':spec.finishedWidth,'克重':spec.finishedWeight}
    const count=Math.max(1,params.length+outputs.length)
    return Array.from({length:count},(_,i)=>{
      const [label,setting]=params[i] || []
      const item=changes.find(change=>change.parameter===label)
      const before=item?.before ?? setting
      const process=processMeasurement(name,label,before,item?.after ?? before)
      const product=outputs[i-params.length]
      const target=targets[parameterKey(product)]
      return {id:index+'-'+i,index:index+1,name,label:product || process.label,setting:product?target:process.setting,
        confirmed:item?.confirmed == null ? null : processMeasurement(name,label,before,item.confirmed).actual,
        change:product?target:process.actual,focus:Boolean(item && item.before!==item.after),
        isProduct:Boolean(product),span:i===0?count:0,
        machine:name==='染色'?row.batch.allocatedVatId:null,
        material:index===0?'白坯':name==='成品收货'?'完成品':null,
        remark:changed?row.reason:null}
    })
  })
}
