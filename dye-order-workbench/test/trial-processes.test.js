import test from 'node:test'
import assert from 'node:assert/strict'
import {trialProcessSources,issueProcessSteps,prepareIssueStep} from '../src/trial-processes.js'
import {editableProcessSteps,newProcessStep,processMeasurement as display} from '../src/process-parameters.js'

test('开卡同步只选用配方工艺编码，保留前导零和后缀',()=>{
  const dye=newProcessStep('染色')
  dye.parameters[1].setting='02100-1'
  const result=prepareIssueStep(dye,'C0027')
  assert.deepEqual(result.parameters.map(item=>item.setting),['C0027','02100-1','',''])
  assert.equal(issueProcessSteps([result])[0].planned,'配方：C0027，一阶段工艺：02100-1')
  dye.parameters[1].setting='活性染色，浴比：1:8'
  assert.deepEqual(prepareIssueStep(dye,'').parameters.map(item=>item.setting),['','','',''])
  assert.equal(prepareIssueStep(dye,'T123').parameters[0].setting,'')
  assert.equal(dye.parameters[0].setting,'')
})

test('染色开卡提供配方和三个阶段工艺，保存后可分别沿用设定与实际内容',()=>{
  const step=newProcessStep('染色')
  assert.deepEqual(step.parameters.map(item=>item.label),['配方','一阶段工艺','二阶段工艺','三阶段工艺'])
  step.parameters[0].setting='色料甲，色料乙；按批次称量'
  step.parameters[1].setting='升温，保温；水洗'
  const [saved]=issueProcessSteps([step])
  const recipe={details:[{...saved,actual:'配方：色料丙，色料丁；按实称量，工艺：先水洗，再保温'}]}
  const values=mode=>editableProcessSteps(recipe,mode)[0].parameters.map(item=>[item.label,item.setting])
  assert.deepEqual(values('planned'),[['配方',step.parameters[0].setting],['一阶段工艺',step.parameters[1].setting],['二阶段工艺',''],['三阶段工艺','']])
  assert.deepEqual(values('actual'),[['配方','色料丙，色料丁；按实称量'],['一阶段工艺','先水洗，再保温'],['二阶段工艺',''],['三阶段工艺','']])
  assert.deepEqual(display('染色','配方','2 g/L',''),{label:'配方',setting:'2 g/L',actual:''})
})

test('沿用旧染色卡时温度、浴比归入工艺，配方只带入已记录的内容',()=>{
  const recipe={details:[{processName:'染色',name:'蓝 · 染色',parameters:[
    {label:'温度',setting:'80℃'},{label:'工艺',setting:'活性染色'},{label:'浴比',setting:'1:8'},
  ],actual:'温度 82℃，浴比 1:9'}]}
  const values=mode=>editableProcessSteps(recipe,mode)[0].parameters.map(item=>[item.label,item.setting])
  assert.deepEqual(values('planned'),[['配方',''],['一阶段工艺','温度：80℃，活性染色，浴比：1:8'],['二阶段工艺',''],['三阶段工艺','']])
  assert.deepEqual(values('actual'),[['配方',''],['一阶段工艺','温度：82℃，浴比：1:9'],['二阶段工艺',''],['三阶段工艺','']])
  assert.equal(recipe.details[0].parameters[0].label,'温度')
})

test('三个阶段工艺分别选码并完整保存、回显和同步实际值',()=>{
  const step=newProcessStep('染色')
  const codes=['02100','02100B','0211-2']
  codes.forEach((code,index)=>{step.parameters[index+1].setting=code})
  const prepared=prepareIssueStep(step,'C0268')
  const [saved]=issueProcessSteps([prepared])
  const recipe={details:[{...saved,actual:'配方：C0268，一阶段工艺：0210，二阶段工艺：02100Y，三阶段工艺：0211'}]}
  assert.deepEqual(editableProcessSteps(recipe)[0].parameters.map(item=>item.setting),['C0268',...codes])
  assert.deepEqual(editableProcessSteps(recipe,'actual')[0].parameters.map(item=>item.setting),['C0268','0210','02100Y','0211'])
  assert.deepEqual(prepareIssueStep(editableProcessSteps(recipe)[0],'C0310').parameters.map(item=>item.setting),['C0310',...codes])
  step.parameters[2].setting='错误编码'
  assert.equal(prepareIssueStep(step).parameters[2].setting,'')
  assert.equal(display('染色','二阶段工艺','02100B').setting,'02100B')
})

test('平蒸工序使用参考工艺卡的温度和车速允差',()=>{
  assert.deepEqual(newProcessStep('平蒸').parameters.map(row=>row.label),['温度(±3°C)','车速(±2m/min)'])
})

test('减量按配方和工艺选码，可保存和同步设定值、实际值及完成品指标',()=>{
  const step=newProcessStep('减量')
  assert.deepEqual(step.parameters.map(row=>row.label).filter(Boolean),['配方','工艺'])
  step.parameters[1].setting='02100Y'
  step.parameters[0].finishedSetting='152 cm'
  const [saved]=issueProcessSteps([prepareIssueStep(step,'C0123')])
  const recipe={details:[{...saved,actual:saved.planned.replace('02100Y','02100-1').replace('152 cm','151 cm')}]}
  for (const [mode,code,width] of [['planned','02100Y','152 cm'],['actual','02100-1','151 cm']]) {
    const [source]=editableProcessSteps(recipe,mode)
    assert.deepEqual(source.parameters.slice(0,2).map(row=>row.setting),['C0123',code])
    const synced=prepareIssueStep(source,'C0456')
    assert.deepEqual(synced.parameters.slice(0,2).map(row=>row.setting),['C0456',code])
    assert.equal(synced.parameters[0].finishedSetting,width)
  }
  const old={details:[{name:'减量',planned:'双氧水浓度 10 g/L，减量后门幅 152 cm'}]}
  const [source]=editableProcessSteps(old)
  assert.equal(source.parameters[1].setting,'双氧水浓度：10 g/L')
  assert.deepEqual(prepareIssueStep(source,'').parameters.map(row=>row.setting),['',''])
  assert.equal(source.parameters[0].finishedSetting,'152 cm')
})

test('历史工艺明细按工序补充允差，单位统一显示在参数名旁',()=>{
  assert.deepEqual(display('生坯定型','车速','55 m/min','58 m/min'),
    {label:'车速(±2m/min)',setting:'55',actual:'58'})
  assert.deepEqual(display('生坯定型','落布门幅','157 cm','156 cm'),
    {label:'落布门幅(±1.5cm)',setting:'157',actual:'156'})
  assert.deepEqual(display('平蒸','温度','100℃',''),{label:'温度(±3°C)',setting:'100',actual:''})
  assert.deepEqual(display('酶退浆','保温','30 分钟',''),{label:'保温(min)',setting:'30',actual:''})
  assert.deepEqual(display('上油定型','浓度','',''),{label:'浓度(±5g/L)',setting:'',actual:''})
})

test('显示保留工卡自定允差、不同单位和工艺说明',()=>{
  assert.deepEqual(display('平蒸','温度(±5°C)','55','52℃'),{label:'温度(±5°C)',setting:'55',actual:'52'})
  assert.deepEqual(display('水洗','时间','1 小时','55 分钟'),{label:'时间',setting:'1 小时',actual:'55 分钟'})
  assert.deepEqual(display('平蒸','车速','2 ft/s',''),{label:'车速(ft/s)',setting:'2',actual:''})
  assert.deepEqual(display('磨毛','工艺说明','按来样核对绒感',''),{label:'工艺说明',setting:'按来样核对绒感',actual:''})
})

test('整卡工艺保留参数和完成品设定，来源实际值缺失时不冒用设定值',()=>{
  const steps=[{name:'平蒸',planned:'温度：55，车速：22',actual:'温度：52',parameters:[
    {label:'温度(±5°C)',setting:'55',finishedItem:'落布门幅',finishedSetting:'165'},
    {label:'车速(±10m/min)',setting:'22',finishedItem:'',finishedSetting:''},
  ]}]
  const recipe={details:steps}
  const planned=editableProcessSteps(recipe,'planned')
  assert.equal(planned[0].parameters[0].setting,'55')
  const actual=editableProcessSteps(recipe,'actual')
  assert.equal(actual[0].parameters[0].setting,'52')
  assert.equal(actual[0].parameters[1].setting,'')
  assert.equal(actual[0].parameters[0].finishedSetting,'')
  planned[0].parameters[0].setting='60'
  assert.equal(steps[0].parameters[0].setting,'55')
  const compiled=issueProcessSteps(editableProcessSteps(recipe,'planned'))
  assert.match(compiled[0].planned,/温度：55/)
  assert.match(compiled[0].planned,/落布门幅：165/)
  assert.equal(compiled[0].parameters[1].setting,'22')
  assert.equal(issueProcessSteps([newProcessStep('白坯发货')])[0].planned,'白坯发货')
})

test('旧卡的完成品参数归入完成品栏，同步实际值时仍保留输出项目',()=>{
  const recipe={details:[{name:'生坯定型',planned:'车速 55 m/min，落布门幅 157 cm',actual:'车速 58 m/min，落布门幅 156 cm'}]}
  const planned=editableProcessSteps(recipe)[0].parameters
  assert.equal(planned[0].label,'车速')
  assert.equal(planned[0].finishedItem,'落布门幅')
  assert.equal(planned[0].finishedSetting,'157 cm')
  const actual=editableProcessSteps(recipe,'actual')[0].parameters
  assert.equal(actual[0].setting,'58 m/min')
  assert.equal(actual[0].finishedSetting,'156 cm')
})

test('旧卡的多段文字说明同步实际值时按出现顺序配对，不重复首段',()=>{
  const actual=editableProcessSteps({details:[{name:'磨毛',planned:'轻磨单面，按来样核对绒感',
    actual:'轻磨双面，核对绒感合格，已留样'}]},'actual')
  assert.deepEqual(actual[0].parameters.map(item=>item.setting),['轻磨双面','核对绒感合格','已留样'])
})

test('工艺来源按在用工卡、历史和通过验收的带布记录提取，复制时清除执行进度',()=>{
  const steps=[{id:'step-1',name:'定型',planned:'温度 180℃',actual:'温度 175℃',percent:100,by:'执行人'}]
  const sources=trialProcessSources([{id:'a',fabric:'棉布',card:{id:'card-a',steps,finishedAt:'2026-12-02',
    inspections:[{id:'ys-1',confirmation:'通过',snapshot:{cardId:'old-card',steps}},
      {id:'ys-2',result:'不合格',snapshot:{steps}}]},history:[{action:'重新带布',steps}]}])
  assert.deepEqual(sources.cards[0].steps,[{name:'定型',planned:'温度 180℃'}])
  assert.deepEqual(sources.history[0].steps,[{name:'定型',planned:'温度 175℃'}])
  assert.equal(sources.trials.length,1)
  assert.equal(sources.trials[0].cardId,'old-card')
  assert.deepEqual(sources.standard,[])
  assert.equal(steps[0].percent,100)
})

test('旧卡整卡工艺可供选择，没有工艺内容的记录不会被列出',()=>{
  const sources=trialProcessSources([{id:'a',card:{id:'old',plannedProcess:'水洗、定型'}},{id:'b',card:{}}])
  assert.equal(sources.cards.length,1)
  assert.deepEqual(sources.cards[0].steps,[{name:'整卡工艺',planned:'水洗、定型'}])
})

test('工艺选择中的各项设定完整带入新卡计划，不带入旧卡执行记录',()=>{
  assert.deepEqual(issueProcessSteps([{name:' 定型 ',technique:' 预定型 ',planned:'温度 180℃',
    finishedItem:'门幅',finishedSetting:'150 cm',actual:'旧记录',percent:100}]),[
    {name:'定型',planned:'工艺：预定型，温度 180℃，完成品：门幅，完成品设定：150 cm'},
  ])
})

test('新卡各色号的工艺独立列为来源，复制时使用原工序名并清除色号前缀',()=>{
  const sources=trialProcessSources([{id:'a',card:{id:'card-a',steps:[
    {name:'W · 水洗',processName:'水洗',colorIndex:0,colorCode:'W',color:'白',planned:'清水洗'},
    {name:'B · 染色',processName:'染色',colorIndex:1,colorCode:'B',color:'蓝',planned:'温度 80℃'},
    {name:'B · 水洗',processName:'水洗',colorIndex:1,colorCode:'B',color:'蓝',planned:'皂洗'},
  ]}}])
  assert.equal(sources.cards.length,2)
  assert.equal(new Set(sources.cards.map(row=>row.key)).size,2)
  assert.deepEqual(sources.cards.map(row=>[row.colorCode,row.steps.map(step=>step.name)]),[
    ['W',['水洗']],['B',['染色','水洗']],
  ])
})
