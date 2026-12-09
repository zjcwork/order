import test from 'node:test'
import assert from 'node:assert/strict'
import { confirmationFields, confirmOrder, saveIntake } from '../src/data.js'
import { updateColorPlan } from '../src/color-plan.js'
import { amendConfirmedOrder } from '../src/order-amendment.js'
import { workbenchActor } from '../src/staff.js'

const order = { id: 'DY-100', status: '已确认', color:'深海蓝', colorCode:'C-10', process:'建议工艺', original:{color:'深海蓝'}, history:[] }
const lab = {role:'化验室', name:'周青'}
const prod = {role:'生产科', name:'陈立'}
const operator = {role:'带布执行', name:'王宁'}
const labInfo = {dye:'活性染料', note:'色样核对通过'}
const plan = {owner:'王宁', due:'2026-12-01', plannedProcess:'预处理 → 染色'}
const done = {actualProcess:'预处理 → 活性染色 → 水洗 → 定型', result:'手感、色光已核对'}
const load = () => import('../src/workflow.js')
async function stages() {
  const {act} = await load()
  const checked = act(order,'labPass',labInfo,lab)
  const issued = act(checked,'issue',plan,prod)
  const running = act(issued,'start',{},operator)
  const completed = act(running,'finish',done,operator)
  return {act,checked,issued,running,completed}
}

test('报单确认允许暂未拟定染色工艺',()=>assert.ok(!confirmationFields.includes('process')))
test('弹窗一次保存抄样参照订单与色号，校验失败保留原选择',async()=>{
  const {act,labColorValues}=await load()
  const sources=[{id:'DY-2',colorCode:'A',otherColors:[{colorCode:'B'}]},{id:'DY-3',colorCode:'C'}]
  const copying=act(order,'labEdit',{index:0,key:'sampleType',value:'抄样'},lab)
  const choose=(row,id,code)=>act(row,'labEdit',{index:0,key:'copySampleReference',
    value:{copyOrderId:id,copyColorCode:code}},lab,undefined,sources)
  const initial=structuredClone(copying)
  const saved=choose(copying,'DY-2','B')
  assert.deepEqual(copying,initial)
  assert.equal(saved.history.length,copying.history.length+1)
  assert.deepEqual([saved.labDraft[0].copyOrderId,saved.labDraft[0].copyColorCode],['DY-2','B'])
  assert.equal(choose(saved,'DY-2','B'),saved)
  assert.throws(()=>choose(saved,'DY-3','B'),/该参照订单/)
  assert.throws(()=>choose(saved,order.id,'C-10'),/其他参照订单/)
  const switched=choose(saved,'DY-3','C')
  const values=labColorValues(switched,switched,0)
  assert.deepEqual([values.copyOrderId,values.copyColorCode],['DY-3','C'])
  assert.equal(saved.labDraft[0].copyColorCode,'B')
})
test('抄样逐色选择参照订单和色号，换单或退出抄样后清空原选项',async()=>{
  const {act,labColorValues}=await load()
  const current={...order,otherColors:[{color:'红',colorCode:'C-11'}]}
  const sources=[current,{id:'DY-2',colorCode:'A',otherColors:[{colorCode:'B'}]},{id:'DY-3',colorCode:'C'}]
  const edit=(row,key,value)=>act(row,'labEdit',{index:1,key,value},lab,undefined,sources)
  const pass=(row,all=sources)=>act(row,'labPass',{dyes:['活性','分散']},lab,undefined,all)
  const copying=edit(current,'sampleType','抄样')
  assert.throws(()=>pass(copying),/参照订单和色号/)
  assert.throws(()=>edit(copying,'copyOrderId',current.id),/其他参照订单/)
  const chosen=edit(copying,'copyOrderId','DY-2')
  assert.throws(()=>edit(chosen,'copyColorCode','C'),/该参照订单/)
  const filled=edit(chosen,'copyColorCode','B')
  assert.throws(()=>pass(filled,[{id:'DY-2',colorCode:'C'}]),/参照订单和色号/)
  const approved=pass(filled)
  assert.equal(approved.lab.colors[0].copyOrderId,undefined)
  assert.equal(approved.lab.colors[1].copyColorCode,'B')
  const switched=edit(filled,'copyOrderId','DY-3')
  assert.throws(()=>pass(switched),/参照订单和色号/)
  const ordinary=edit(switched,'sampleType','打样')
  assert.equal(labColorValues(ordinary,ordinary.otherColors[0],1).copyOrderId,null)
  assert.equal(pass(ordinary).lab.colors[1].sampleType,'打样')
})
test('化验室逐色暂存审核字段，提交后保留米样和核定颜色，原报单可追溯',async()=>{
  const {act,stageOf,labColorValues}=await load()
  const original={...order,otherColors:[{color:'豆沙粉',colorCode:'C-20',depth:'浅色',sampleType:'打样'}]}
  const input=(key,value)=>({index:1,key,value})
  for(const blocked of [()=>act({...original,status:'待确认'},'labEdit',input('depth','中色'),lab),
    ()=>act(original,'labEdit',input('dye','活性染料'),operator),()=>act(original,'labEdit',input('meterSample','2米样'),lab)]) assert.throws(blocked)
  for (const invalid of ['', '大货', '复样']) assert.throws(()=>act(original,'labEdit',input('sampleType',invalid),lab),/打样类型/)
  let draft=original
  for(const [key,value] of Object.entries({shade:'#aa3344',depth:'深色',dye:'分散染料',sampleType:'不打不抄',meterSample:'5米样'})) {
    draft=act(draft,'labEdit',input(key,value),lab)
  }
  assert.equal(stageOf(draft),'lab')
  assert.equal(labColorValues(draft,draft.otherColors[0],1).meterSample,'5米样')
  assert.ok(!labColorValues(draft,draft,0).meterSample)
  assert.equal(draft.otherColors[0].depth,'浅色')
  const passed=act(draft,'labPass',{dyes:['活性染料','分散染料']},lab)
  assert.deepEqual(passed.lab.colors[1],{color:'豆沙粉',colorCode:'C-20',shade:'#aa3344',depth:'深色',dye:'分散染料',sampleType:'不打不抄',meterSample:'5米样'})
  assert.equal(passed.otherColors[0].shade,'#aa3344')
  assert.deepEqual(passed.original,original.original)
  assert.equal(passed.labDraft,undefined)
  assert.equal(stageOf(passed),'issue')
  assert.throws(()=>act(passed,'labEdit',input('depth','中色'),lab))
})
test('选择命名色卡同时暂存本色号的颜色和深浅，重选按档案复位，审核后保留原报单',async()=>{
  const {act,labColorValues}=await load()
  const lines={...order,otherColors:[{color:'原客户蓝',colorCode:'B2',depth:'浅色'}]}
  const source={...lines,original:structuredClone(lines)}
  const edit=(current,key,value)=>act(current,'labEdit',{index:1,key,value},lab)
  assert.throws(()=>edit(source,'paletteName','无此色卡'))
  let draft=edit(source,'paletteName','藏青')
  let values=labColorValues(draft,draft.otherColors[0],1)
  assert.deepEqual([values.color,values.depth],['藏青','深色'])
  assert.equal(draft.history.length,source.history.length+1)
  assert.equal(labColorValues(draft,draft,0).color,source.color)
  draft=edit(edit(draft,'depth','浅色'),'paletteName','藏青')
  assert.equal(labColorValues(draft,draft.otherColors[0],1).depth,'深色')
  for(const [name,depth] of [['本白','本白'],['漂白','漂白'],['浅蓝','浅色'],['深蓝','中色'],['大红','中色'],['宝蓝','特殊']]) {
    draft=edit(draft,'paletteName',name)
    values=labColorValues(draft,draft.otherColors[0],1)
    assert.deepEqual([values.color,values.depth],[name,depth])
  }
  const passed=act(draft,'labPass',{dyes:['染料A','染料B']},lab)
  assert.equal(passed.otherColors[0].colorCode,'B2')
  assert.deepEqual([passed.otherColors[0].color,passed.otherColors[0].depth],['宝蓝','特殊'])
  assert.equal(labColorValues(passed,passed.otherColors[0],1).color,'宝蓝')
  assert.deepEqual(passed.original,source.original)
})
test('审色时逐色登记是否需要带布，旧单留空，审核结果保留是和否',async()=>{
  const {act,labColorValues}=await load()
  const initial={...order,otherColors:[{color:'白',colorCode:'C-2'}]}
  assert.equal(labColorValues(initial,initial,0).needsTrial,undefined)
  const edit=(row,index,value)=>act(row,'labEdit',{index,key:'needsTrial',value},lab)
  assert.throws(()=>edit(initial,0,'未知'))
  const first=edit(initial,0,'否')
  assert.equal(labColorValues(first,first.otherColors[0],1).needsTrial,undefined)
  const pending=edit(first,1,'是')
  const measured=act(pending,'labEdit',{index:1,key:'trialMeters',value:0.5},lab)
  const cleared=edit(measured,1,'否')
  const switchedBack=edit(cleared,1,'是')
  assert.throws(()=>act(switchedBack,'labPass',{dyes:['活性染料','分散染料']},lab),/带布米数/)
  const passed=act(measured,'labPass',{dyes:['活性染料','分散染料']},lab)
  assert.deepEqual(passed.lab.colors.map(color=>color.needsTrial),['否','是'])
})
test('既有已确认订单进入化验室队列，未确认订单不能开卡或审色',async()=>{
  const {stageOf,act}=await load()
  assert.equal(stageOf(order),'lab')
  assert.throws(()=>act(order,'issue',plan,prod))
  assert.throws(()=>act({...order,status:'待确认'},'labPass',labInfo,lab))
  assert.throws(()=>act(order,'labPass',{dye:' '},lab))
  assert.throws(()=>act(order,'labPass',labInfo,operator))
})
test('工作台生产科账号可从录单、审色办理至带布完工和审核，按实际经办人留痕',async()=>{
  const {act,stageOf}=await load()
  const actor=workbenchActor
  const draft=saveIntake(null,{client:'华锦',fabric:'棉布',color:'蓝',colorCode:'A'},'待确认',actor,[])
  const planned=updateColorPlan(draft,0,'vats',2,actor)
  const confirmed=confirmOrder(planned,actor)
  const amended=amendConfirmedOrder(confirmed,{finish:'预缩'},'客户补充要求',actor)
  const reviewed=act(act(amended,'labEdit',{index:0,key:'dye',value:labInfo.dye},actor),'labPass',labInfo,actor)
  const issued=act(reviewed,'issue',plan,actor)
  const running=act(issued,'start',{},actor)
  const approved=act(act(running,'finish',done,actor),'approve',{},actor)
  assert.equal(stageOf(approved),'approved')
  assert.ok(approved.history.every(event=>event.department==='生产科' && event.by===actor.name))
  assert.equal(approved.lab.by,actor.name)
  assert.equal(approved.review.by,actor.name)
})
test('一单一张卡，重复开卡或跨岗开卡失败',async()=>{
  const {act,checked,issued} = await stages()
  assert.equal(issued.card.orderId,order.id)
  assert.deepEqual(issued.original,order.original)
  assert.throws(()=>act(checked,'issue',plan,lab))
  assert.throws(()=>act(issued,'issue',plan,prod))
})
test('生产科开卡可逐色登记排产缸号，保留原始报单和已审染料',async()=>{
  const {act}=await load()
  const checked=act({...order,otherColors:[{color:'青色',colorCode:'C-20'}]},'labPass',{dyes:['活性','分散']},lab)
  const issued=act(checked,'issue',{...plan,scheduledVats:[' G-01 ','G-02']},prod)
  assert.deepEqual([issued.scheduledVatNo,issued.otherColors[0].scheduledVatNo],['G-01','G-02'])
  assert.deepEqual(issued.original,order.original)
  assert.deepEqual(issued.lab,checked.lab)
})
test('带布可登记工序和进度，完工须有实际工艺和结果',async()=>{
  const {act,running}=await stages()
  const updated=act(running,'progress',{operation:'水洗',percent:65},operator)
  assert.equal(updated.card.percent,65)
  assert.equal(updated.card.operation,'水洗')
  assert.throws(()=>act(updated,'progress',{operation:'水洗',percent:100},operator))
  assert.throws(()=>act(updated,'finish',{...done,actualProcess:' '},operator))
  assert.throws(()=>act(updated,'finish',{...done,result:''},operator))
})
test('未完成与异单带布卡不能审工艺，审核工艺取自本单完工卡',async()=>{
  const {act,issued,running,completed}=await stages()
  assert.throws(()=>act(issued,'approve',{},prod))
  assert.throws(()=>act(running,'approve',{},prod))
  assert.throws(()=>act({...completed,card:{...completed.card,orderId:'DY-101'}},'approve',{},prod))
  assert.throws(()=>act(completed,'approve',{},lab))
  const result=act(completed,'approve',{actualProcess:'误传的工艺'},prod)
  assert.equal(result.review.process,done.actualProcess)
  assert.equal(result.review.cardId,completed.card.id)
  assert.equal(result.review.by,prod.name)
  assert.equal(result.history.at(-1).department,'生产科')
  assert.throws(()=>act(result,'approve',{},prod))
})
test('无需带布的订单可在工艺审核后进入待排产并保留工序',async()=>{
  const {act,stageOf}=await load()
  const {applyTrialAction,trialState}=await import('../src/trial-cards.js')
  const {buildOrderTracking,pendingProcessReview}=await import('../src/order-management.js')
  const {orderProcessHistory}=await import('../src/order-process-history.js')
  const {productionProgress}=await import('../src/order-production-progress.js')
  const checked=act({...order,needsTrial:'否'},'labPass',labInfo,lab)
  const fields={steps:[{name:'定型',planned:'温度：150℃',parameters:[{label:'温度',setting:'150℃'}]}]}
  const save=(row=checked,values=fields,actor=prod)=>applyTrialAction(row,'approveDirect',values,actor)
  const result=save()
  assert.equal(result.card,undefined)
  assert.equal(result.review.steps[0].parameters[0].setting,'150℃')
  assert.equal(stageOf(result),'approved')
  assert.equal(trialState(result),null)
  assert.equal(pendingProcessReview(result),null)
  const [tracking]=buildOrderTracking([result],new Map())
  assert.deepEqual(tracking.tracking.production,{running:0,completed:0,notStarted:0})
  assert.equal(tracking.tracking.trial.label,'无需带布')
  assert.equal(productionProgress(tracking).groups[0].cards.find(card=>card.type==='量产').label,'待排产')
  assert.deepEqual(orderProcessHistory(tracking,[tracking])[0].recipe.details,result.review.steps)
  assert.throws(()=>save(result))
  assert.throws(()=>save(checked,{steps:[]}))
  assert.throws(()=>save(checked,fields,lab))
  assert.throws(()=>save({...checked,trialNotice:{quantity:2}}))
  assert.throws(()=>save({...checked,otherColors:[{color:'米白',colorCode:'W'}]}))
})
test('退回带布复核沿用原卡，原完工工艺可追溯，重新完工后才可复审',async()=>{
  const {act,completed}=await stages()
  assert.throws(()=>act(completed,'rework',{note:''},prod))
  const reopened=act(completed,'rework',{note:'复核定型工序'},prod)
  assert.equal(reopened.card.id,completed.card.id)
  assert.equal(reopened.history.at(-1).actualProcess,done.actualProcess)
  assert.throws(()=>act(reopened,'approve',{},prod))
  const revised=act(reopened,'finish',{...done,actualProcess:'修订后工艺'},operator)
  assert.equal(act(revised,'approve',{},prod).review.process,'修订后工艺')
})
test('审色退回补单后需重新审色，保留原始报单',async()=>{
  const {act,stageOf}=await load()
  const returned=act(order,'labReturn',{note:'请补充来样色号'},lab)
  assert.equal(returned.status,'待补充')
  assert.deepEqual(returned.original,order.original)
  assert.equal(stageOf({...returned,status:'已确认'}),'lab')
  assert.match(returned.history.at(-1).note,/来样色号/)
})
test('并发打开时重复开同一张卡会被拒绝，其他订单的更新会保留',async()=>{
  const data=await import('../src/data.js')
  const {act,checked} = await stages()
  const different={...order,id:'DY-OTHER',note:'其他订单的最新修改'}
  let value=JSON.stringify([checked,different])
  const store={getItem:()=>value,setItem:(_,s)=>{value=s}}
  assert.equal(typeof data.persistOrder,'function')
  const update=prev=>act(prev,'issue',plan,prod)
  const first=await data.persistOrder(checked,update,store)
  assert.equal(first.order.card.orderId,order.id)
  await assert.rejects(data.persistOrder(checked,update,store))
  assert.deepEqual(JSON.parse(value)[1],different)
})
test('新示例台账包含审色、开卡、带布、待审和已审订单',async()=>{
  const {seed}=await import('../src/data.js')
  const {stageOf}=await load()
  const rows=seed().filter(o=>o.status==='已确认')
  assert.deepEqual([...new Set(rows.map(stageOf))].sort(),['approved','issue','lab','queued','review','running'])
  for(const o of rows.filter(o=>o.review)) {
    assert.equal(o.review.process,o.card.actualProcess)
    assert.equal(o.review.cardId,o.card.id)
  }
})
test('审色退回后，只有跟单员能修改和重新确认报单，并记下实际经办人',async()=>{
  const {saveIntake}=await import('../src/data.js')
  assert.equal(typeof saveIntake,'function')
  const {act,stageOf}=await load()
  const returned=act(order,'labReturn',{note:'色号需要补充'},lab)
  assert.throws(()=>saveIntake(returned,{colorCode:'19-4007'},'已确认',lab,[returned]))
  const revised=saveIntake(returned,{colorCode:'19-4007'},'已确认',{name:'林晓',role:'业务跟单员'},[returned])
  assert.equal(revised.history.at(-1).by,'林晓')
  assert.equal(revised.colorCode,'19-4007')
  assert.equal(stageOf(revised),'lab')
  assert.throws(()=>saveIntake(revised,{colorCode:'其他'},'待补充',{name:'林晓',role:'业务跟单员'},[revised]))
})
