import dayjs from 'dayjs'
import { checks, fiberNames, reportFields, reportColorKeys, issuesFor, normalizeSampleType, orderColors, photoReport, referenceMarkFields, reportedFabricSpecs, requireTrialMeters, sameWarpComposition } from './confirmation.js'
import { readLots, validateAllocations, warehouseKey } from './warehouse.js'
import { act, nextTrialCardNumber } from './workflow.js'
import { canHandle } from './staff.js'
import { applyTrialAction, inspectionItems } from './trial-cards.js'
import { currentInspection } from './trial-cycle.js'
import { owningOrder, updateSelectedTrial } from './trial-card-context.js'
import {trialCardDemoOrders,trialDemoVersion,withTrialDemoDefaults} from './trial-card-demo.js'
import {withDemoSizing} from './demo-sizing.js'

export const statuses = ['待确认', '待补充', '已确认']
export const samples = [
  { name: '深海蓝', code: '19-4024 TCX', hex: '#344d69' },
  { name: '燕麦米', code: '13-1008 TCX', hex: '#c6b193' },
  { name: '鼠尾草绿', code: '16-0110 TCX', hex: '#8b9a81' },
  { name: '雾霾蓝', code: '15-4307 TCX', hex: '#92a8b8' },
  { name: '豆沙粉', code: '16-1511 TCX', hex: '#bf9298' },
  { name: '炭灰色', code: '18-0601 TCX', hex: '#666970' },
  { name: '丁香紫', code: '15-3207 TCX', hex: '#ac98b6' },
  { name: '陶土棕', code: '18-1340 TCX', hex: '#ac755c' },
]
export function nextSampleCode(previousColor, currentCode, selectedColor) {
  const next=samples.find(s=>s.name===selectedColor)
  const previous=samples.find(s=>s.name===previousColor)
  return next && (!currentCode || currentCode===previous?.code) ? next.code : currentCode
}

export function intakeColors(fields,previous={}) {
  const previousColors=orderColors(previous||{})
  function shadeFor(line) {
    const sample=samples.find(s=>s.name===line.color) || samples.find(s=>s.code===line.colorCode)
    const old=previousColors.find(c=>c.color===line.color && c.colorCode===line.colorCode)
    return sample?.hex || old?.shade || '#9ba6bc'
  }
  const otherColors=(fields.otherColors||[]).map(line=>{
    const clean=Object.fromEntries(Object.entries(line).map(([k,v])=>[k,typeof v==='string'?v.trim():v]))
    return {...clean,shade:shadeFor(clean)}
  })
  return {...fields,shade:shadeFor(fields),otherColors}
}

const fabrics = [
  ['纯棉精梳汗布', '100% 棉', '180', '165', '活性染色'],
  ['棉氨弹力罗纹', '95% 棉 / 5% 氨纶', '240', '155', '活性染色'],
  ['天丝斜纹布', '100% 莱赛尔', '210', '150', '活性染色'],
  ['涤棉双面布', '65% 涤 / 35% 棉', '200', '168', '分散 / 活性两浴法'],
  ['莫代尔汗布', '95% 莫代尔 / 5% 氨纶', '175', '165', '活性染色'],
  ['全涤鸟眼布', '100% 涤纶', '150', '160', '分散染色'],
]
export const clients = ['华锦纺织', '嘉禾服饰', '森源布业', '恒泰纺织', '锦棉织造', '远帆服饰', '禾川纺织', '云帛布业']
export const processes = ['活性染色', '分散染色', '分散 / 活性两浴法', '酸性染色', '直接染色']
export const finishes = ['柔软定型', '预缩定型', '吸湿排汗', '磨毛', '常规定型']
export const number = (n) => Number(n).toLocaleString('zh-CN')
export const storeKey = 'dyeflow.orders.v1'
export const today = () => dayjs().startOf('day')

export const intakeFields = ['client', 'fabric', 'qty', 'due']
export const confirmationFields = [...intakeFields, 'composition', 'color', 'colorCode', 'weight', 'width']
const numericLimits = { qty: [0.01, 99999999], weight: [1, 5000], width: [1, 1000] }

export function fieldRules(key, label) {
  if (!confirmationFields.includes(key)) return []
  if (key === 'due') return [{ required: true, type: 'object', message: '请选择交货日期' }]
  if (numericLimits[key]) {
    const [min, max] = numericLimits[key]
    return [{ required: true, type: 'number', min, max, message: label + '须在 ' + min + ' 到 ' + max + ' 之间' }]
  }
  return [{ required: true, type: 'string', whitespace: true, message: '请填写' + label }]
}

export function getFields(o) {
  const keys = ['client','mark','qty','qtyUnit','due','shade','process','note','priority','checkVersion','photoSource','stockExcluded','allocations','otherColors',
    'reportVersion','orderType','sales','reportLots','requirements','widthMin','widthMax','finishedWidthUnit','weightMin','weightMax','finishedWeightUnit',
    ...reportColorKeys,...referenceMarkFields.map(field=>field.key),...reportFields.map(f=>f.key)]
  return Object.fromEntries(keys.filter(k=>o[k] !== undefined).map(k=>[k,o[k]]))
}

const reportDays = [5,7,3,6,4,8,5,4,3,3].flatMap((count,day)=>Array(count).fill(day))
const demoOrdersWithoutRatio = 2
const demoOrderType=index=>index%7?'正常订单':'试样单'
const demoShades = [
  {colorCode:'730E-1',color:'深海蓝',shade:'#344d69'},
  {colorCode:'门555',color:'燕麦米',shade:'#c6b193'},
  {colorCode:'8#浅紫',color:'浅紫',shade:'#b8a4c9'},
  {colorCode:'漂白',color:'白色',shade:'#fafaf4'},
  {colorCode:'3#皮红',color:'皮红',shade:'#ac6965'},
  {colorCode:'耐光藏青',color:'藏青',shade:'#303c61'},
  {colorCode:'31#紫红还固',color:'紫红',shade:'#8d426a'},
  {colorCode:'2#灰',color:'灰色',shade:'#878991'},
]
const demoShadeIndex=i=>i<6?i:(i*5+Math.floor(i/8))%demoShades.length
// Each fixture has an order weight and two independently reported fabric quantities.
const demoQuantities=[
  {kg:1200,unit:'匹',first:24,second:16}, {kg:850,unit:'米',first:1360,second:920},
  {kg:2000,unit:'匹',first:40,second:27}, {kg:1500,unit:'米',first:2680,second:1780},
  {kg:680,unit:'匹',first:14,second:9}, {kg:3200,unit:'米',first:8000,second:5300},
  {kg:1800,unit:'匹',first:36,second:24}, {kg:960,unit:'米',first:1540,second:1040},
]

function demoColorFields(source) {
  const {color,colorCode,shade,colorVats,colorQtyUnit,colorRolls,bathRaw,otherColors}=source
  return {color,colorCode,shade,colorVats,colorQtyUnit,colorRolls,bathRaw,otherColors}
}

const demoRequirements={
  finishedWidth:'150–155 cm',finishedWeight:'180 ± 5 g/m²',shrinkage:'≤3%',
  pretreatment:'重烧毛',packagingRequirement:'打短卷',handle:'手感按标样',
  ph:'4.0–7.5',warpShrinkage:'≤3%',weftShrinkage:'≤3%',dryRub:'≥4 级',wetRub:'≥3–4 级',
}

export function seed(base = today()) {
  const first = ['待确认','待补充','已确认','待确认','待补充','已确认']
  const rest = [...Array(16).fill('待确认'), ...Array(6).fill('待补充'), ...Array(20).fill('已确认')]
  const orders = Array.from({length:48}, (_, i) => {
    const idx = demoShadeIndex(i)
    const f = fabrics[i % fabrics.length]
    const status = i < 6 ? first[i] : rest[((i-6)*13)%42]
    const submitted = base.subtract(reportDays[i], 'day').hour(10).minute(48 - (i-reportDays.indexOf(reportDays[i]))*6)
    const quantity=demoQuantities[i%demoQuantities.length]
    const o = withDemoSizing({
      ...demoRequirements,demoRequirementsVersion:1,
      id: 'DY-' + submitted.format('YYMMDD') + '-' + String(48-i).padStart(3,'0'),
      created: submitted.toISOString(), client: clients[i%8], fabric: f[0], orderType:demoOrderType(i),
      composition:i<demoOrdersWithoutRatio ? fiberNames(f[1]) : f[1],
      mark: clients[i%8].slice(0,2)+submitted.format('YYMM')+'-'+(142+i),
      weight: status==='待补充' ? null : Number(f[2]), width:Number(f[3]),
      process: status==='待补充' ? undefined : f[4], finish:finishes[i%finishes.length],
      qty:quantity.kg,...demoShades[idx],colorVats:1,colorRolls:quantity.first,colorQtyUnit:quantity.unit,bathRaw:'1:8',
      otherColors:[{...demoShades[(idx+1)%demoShades.length],colorVats:1,colorRolls:quantity.second,colorQtyUnit:quantity.unit,bathRaw:'1:10'}],
      due:base.add([3,6,8,2,10,12,7,5,9,14,4][i%11], 'day').format('YYYY-MM-DD'),
      priority:[0,3,9,13,17,26,32,37,44].includes(i), note:'', status, owner:'林晓',
    })
    o.original=getFields(o)
    o.history=[{time:o.created, action:'录入客户报单', by:'林晓'}]
    if(status!=='待确认') o.history.push({time:submitted.add(25,'minute').toISOString(),action:status==='已确认'?'确认订单':'暂存补充资料',by:'林晓'})
    return o
  })
  let confirmedIndex = 0
  const records=[]
  for(const order of orders) records.push(order.status === '已确认' ? seedReview(order, confirmedIndex++,records) : order)
  return records
}

function seedReview(order, index,records) {
  const depth = [0, 4, 1, 2, 5, 6][index % 6]
  const lab = { role: '化验室', name: '陈宁' }
  const production = { role: '生产科', name: '周岚' }
  const operator = { role: '带布执行', name: '沈悦' }
  const dye = order.process.includes('两浴') ? '分散＋活性染料' : order.process.replace('染色', '染料')
  const steps = [
    {name: '前处理', planned: '按坯布要求完成前处理并检布'},
    {name: '染色', planned: order.process},
    {name: '水洗', planned: '清水洗两道'},
    {name: '后整理', planned: order.finish},
  ]
  const operations = [
    ['labPass', {dyes:orderColors(order).map(()=>dye), note: '已核对客户色号与来样。'}, lab],
    ['issue', {owner: operator.name, due: dayjs(order.created).add(3, 'day').format('YYYY-MM-DD'), steps,
      scheduledVats:orderColors(order).map((_,i)=>'G-'+order.id.slice(3)+'-'+(i+1))}, production],
    ['start', {}, operator],
    ['reportStep', {stepId: 'step-1', percent: 100, actual: steps[0].planned}, operator],
    ['reportStep', {stepId: 'step-2', percent: 50, actual: order.process}, operator],
    ['reportStep', {stepId: 'step-2', percent: 100, actual: order.process}, operator],
    ['reportStep', {stepId: 'step-3', percent: 100, actual: '清水洗三道，末道复核布面'}, operator],
    ['reportStep', {stepId: 'step-4', percent: 100, actual: order.finish}, operator],
    ['finish', {result: '色光与手感已核对，带布完工。'}, operator],
    ['approve', {note: '已逐道核对，水洗调整符合来样要求。'}, production],
  ]
  const end = [0, 1, 2, 3, 5, 9, 10][depth]
  const timed = minute => dayjs(order.created).add(minute,'minute').toISOString()
  return operations.slice(0, end).reduce((current, [action, fields, actor], i) => {
    const minute = 30 + i * 8
    let next = act(current, action, fields, actor, timed(minute),records)
    if (action==='labPass' && index!==8) {
      next = applyTrialAction(next,'notice',{quantity:index%2?2:5,unit:'米',cut:index%3!==0,
        note:index%2?'核对后整理手感':'带布时留米样'},lab,timed(minute+1))
    }
    if (action==='finish' && (depth===6 || index%12===10)) {
      next = applyTrialAction(next,'inspect',{width:order.width,ph:6.3,meterSample:'有',
        checks:Object.fromEntries(inspectionItems.map(item=>[item,true])),result:'合格',note:'布面、色光与来样一致'},operator,timed(minute+2))
      if (depth===6) next = applyTrialAction(next,'confirm',{result:'通过',note:'已核对验收记录'},production,timed(minute+4))
    }
    return next
  }, order)
}

// Old demo rows have no version flag. Match their original fixture and untouched
// event history before supplying the new sample fields, without writing on read.
function upgradeDemoOrders(rows) {
  const fixturesByDay=new Map()
  return rows.map(order=>{
    if (order.trialDemoVersion && /^DY-DEMO-TRIAL-\d{3}$/.test(order.id)) return withDemoSizing(order)
    if(order.reportVersion || order.allocations?.length ||
      order.history?.[0]?.action!=='录入客户报单' || order.history[0].time!==order.created) return order
    const id=/^DY-\d{6}-(\d{3})$/.exec(order.id)
    const index=id ? 48-Number(id[1]) : -1
    if(index<0 || index>=48) return order
    const created=dayjs(order.created)
    if (created.isValid() && order.id.slice(3,9)===created.format('YYMMDD') &&
        order.original?.client===clients[index%clients.length] && order.original.fabric===fabrics[index%fabrics.length][0] &&
        (order.demoRequirementsVersion===1 || order.original.mark===clients[index%clients.length].slice(0,2)+created.format('YYMM')+'-'+(142+index))) {
      order=withDemoSizing(order)
      if (!order.orderType || order.orderType==='客户报单') {
        const originalType=order.original.orderType
        const orderType=originalType && originalType!=='客户报单'?originalType:demoOrderType(index)
        order={...order,orderType,original:{...order.original,orderType}}
      }
    }
    if (order.checkVersion) return order
    const oldComposition=fabrics[index%fabrics.length][1]
    const updateComposition=index<demoOrdersWithoutRatio && !order.blend && !order.original?.blend &&
      order.composition===oldComposition && order.original?.composition===oldComposition
    const shadeIndex=demoShadeIndex(index)
    const legacyShade=samples[shadeIndex]
    const legacyColors=order.colorCode===legacyShade.code && order.color===legacyShade.name &&
      order.original?.colorCode===legacyShade.code && order.original?.color===legacyShade.name
    const missingDemoVats=order.colorVats==null && order.original?.colorVats==null && order.colorCode===demoShades[shadeIndex].colorCode
    const legacyKg=order.colorQtyUnit==='kg' && order.original?.colorQtyUnit==='kg'
    const missingRequirements=!order.demoRequirementsVersion && Object.keys(demoRequirements)
      .every(key=>order[key]==null && order.original?.[key]==null)
    if(order.mark && !updateComposition && !legacyColors && !missingDemoVats && !legacyKg && !missingRequirements) return order
    if(!order.created || !dayjs(order.created).isValid()) return order
    const base=dayjs(order.created).startOf('day').add(reportDays[index],'day')
    const key=base.valueOf()
    if(!fixturesByDay.has(key)) fixturesByDay.set(key,seed(base))
    const demo=fixturesByDay.get(key)[index]
    if((order.mark && order.mark!==demo.mark) || order.id!==demo.id || order.created!==demo.created || order.original?.client!==demo.client ||
      order.original?.fabric!==demo.fabric || (!legacyColors && order.colorCode!==demo.colorCode)) return order
    const expectedHistory=order.status==='已确认' && !order.lab && !order.card ? demo.history.slice(0,2) : demo.history
    const legacyHistory=expectedHistory.filter(event=>!['新增带布通知','登记带布验收','确认带布验收'].includes(event.action))
    if(![expectedHistory,legacyHistory].some(events=>JSON.stringify(events)===JSON.stringify(order.history))) return order
    const oldSecond=samples[(shadeIndex+1)%samples.length]
    const oldOther=[{color:oldSecond.name,colorCode:oldSecond.code,shade:oldSecond.hex}]
    const candidates=[demo.otherColors,demo.original.otherColors,oldOther]
    if(legacyKg || missingDemoVats) {
      const firstKg=Math.round(demo.qty*0.6)
      if(!legacyKg || order.qty!==demo.qty || [order,order.original].some(row=>
        row.colorRolls!==firstKg || row.reportedRolls!=null || row.reportedMeters!=null ||
        (row.colorVats!=null && row.colorVats!==1))) return order
      const weighted=[demo.original.otherColors,demo.otherColors].map(lines=>lines.map(line=>({...line,
        colorQtyUnit:'kg',colorRolls:demo.qty-firstKg,...(line.planQtyUnit && {planQtyUnit:'kg'})})))
      candidates.push(...weighted)
      if(missingDemoVats) {
        const withoutVats=lines=>lines.map(({colorVats,...line})=>line)
        candidates.push(...weighted.map(withoutVats))
        // The previous demo initialized a default plan unit even before a quantity was entered.
        if(order.card) candidates.push(withoutVats(weighted[1]).map(line=>({...line,planQtyUnit:'匹'})))
      }
    }
    if([order.otherColors,order.original.otherColors].some(colors=>colors!=null &&
      !candidates.some(expected=>JSON.stringify(colors)===JSON.stringify(expected)))) return order
    const compositionFields=updateComposition?{composition:demo.composition}:{}
    const requirementFields=missingRequirements?{...demoRequirements,demoRequirementsVersion:1}:{}
    const reported=demoColorFields(demo.original)
    return withDemoSizing({...order,...compositionFields,...requirementFields,mark:demo.mark,...reported,
      ...(order.card && demo.scheduledVatNo && {scheduledVatNo:demo.scheduledVatNo,planQtyUnit:demo.planQtyUnit,otherColors:demo.otherColors}),
      original:{...order.original,...compositionFields,...(missingRequirements?demoRequirements:{}),mark:demo.mark,...reported},
      ...(order.lab?.decision==='通过' && demo.lab && {lab:{...order.lab,color:demo.color,colorCode:demo.colorCode,colors:demo.lab.colors}})})
  })
}

function parseStoredOrders(value) {
  const parsed=JSON.parse(value)
  if(!Array.isArray(parsed)) throw new Error('订单数据格式错误')
  const orders=upgradeDemoOrders(parsed)
  for(const [index,order] of orders.entries()){
    const old=order.card?.id
    if(!/^DB-DEMO-TRIAL-\d+$/.test(old) || !order.card.time) continue
    const number=nextTrialCardNumber(order.card.time,orders)
    orders[index]=JSON.parse(JSON.stringify(order,(key,value)=>{
      if(typeof value==='string' && /^(id|cardId|recordId)$/.test(key) &&
        (value===old || value.startsWith(old+'-YS-'))) return number+value.slice(old.length)
      return value
    }))
  }
  return orders
}

export function readOrders(storage = localStorage) {
  const value=storage.getItem(storeKey)
  if(value) return parseStoredOrders(value)
  const rows=seed()
  storage.setItem(storeKey,JSON.stringify(rows))
  return rows
}

export async function ensureTrialCardDemos(storage = localStorage, date = dayjs()) {
  function commit() {
    const previous = readOrders(storage)
    const records = previous.map(withTrialDemoDefaults)
    if (records.some(order=>order.trialDemoVersion===trialDemoVersion)) {
      if(records.some((order,index)=>order!==previous[index]))storage.setItem(storeKey,JSON.stringify(records))
      return {records}
    }
    const ids = new Set(records.map(order=>order.id))
    const examples = trialCardDemoOrders(date).filter(order=>!ids.has(order.id))
    const updated = [...examples,...records]
    storage.setItem(storeKey,JSON.stringify(updated))
    return {records:updated}
  }
  return globalThis.navigator?.locks ? navigator.locks.request(storeKey,commit) : commit()
}

function orderConflict() {
  const error = new Error('该订单已更新，请按最新资料重新办理。')
  error.name = 'OrderConflict'
  return error
}

function checkOrderVersion(expected, previous) {
  if (!previous || JSON.stringify(previous) !== JSON.stringify(expected)) throw orderConflict()
}

// Read and write under the same origin-wide lock so two open tabs cannot overwrite an order.
export async function persistOrder(expected, makeOrder, storage = localStorage) {
  function commit() {
    const live = readOrders(storage)
    const previous = expected && live.find(order => order.id === expected.id)
    if (expected) checkOrderVersion(expected,previous)
    const order = makeOrder(previous, live)
    if (order.reportVersion || order.allocations?.length || previous?.allocations?.length) {
      validateAllocations(order,readLots(storage),live)
    }
    const records = previous ? live.map(item => item.id === order.id ? order : item) : [order, ...live]
    storage.setItem(storeKey, JSON.stringify(records))
    return {order, records}
  }
  return globalThis.navigator?.locks ? navigator.locks.request(storeKey, commit) : commit()
}

export async function persistTrialBatch(entries, action, fieldsList, actor, storage = localStorage) {
  if (!['inspect','confirm','print'].includes(action)) throw new Error('不能批量办理此操作')
  if (!Array.isArray(entries) || !entries.length || !Array.isArray(fieldsList) || entries.length !== fieldsList.length) {
    throw new Error('请核对所选带布卡和办理资料')
  }
  function commit() {
    const value = storage.getItem(storeKey)
    if (!value) throw orderConflict()
    const live = parseStoredOrders(value)
    const originals = new Map(live.map(order => [order.id,order]))
    const updated = new Map()
    const time = new Date().toISOString()
    for (const [i,entry] of entries.entries()) {
      const expected = entry?.order
      const original = originals.get(expected?.id)
      checkOrderVersion(expected && owningOrder(expected),original)
      // Multiple historical records can belong to the same selected card.
      const order = updated.get(original.id) || original
      const fields = fieldsList[i]
      if (!fields || typeof fields !== 'object') throw new Error('请核对带布卡办理资料')
      if (action === 'print' && entry.record && entry.record.id !== fields.recordId) throw orderConflict()
      const next = updateSelectedTrial(order,expected,view=>{
        if (action === 'confirm' && (!entry.record?.id || entry.record.id !== currentInspection(view)?.id)) throw orderConflict()
        return applyTrialAction(view,action,fields,actor,time)
      })
      if (next !== order) updated.set(order.id,next)
    }
    const records = live.map(order => updated.get(order.id) || order)
    if (updated.size) storage.setItem(storeKey,JSON.stringify(records))
    return {records}
  }
  return globalThis.navigator?.locks ? navigator.locks.request(storeKey,commit) : commit()
}

export async function persistLots(change, storage = localStorage) {
  function commit() {
    const lots = change(readLots(storage),readOrders(storage))
    storage.setItem(warehouseKey,JSON.stringify(lots))
    return lots
  }
  return globalThis.navigator?.locks ? navigator.locks.request(storeKey,commit) : commit()
}

export function confirmOrder(order,actor) {
  if(!canHandle(actor,'业务跟单员')) throw new Error('仅生产科或业务跟单员可确认订单')
  if(!actor.name?.trim()) throw new Error('请填写经办人')
  if(order?.status!=='待确认') throw new Error('仅可确认待确认订单')
  requireTrialMeters(orderColors(order))
  return {...order,status:'已确认',
    original:order.original || structuredClone(getFields(order)),
    history:[...(order.history || []),{time:new Date().toISOString(),by:actor.name.trim(),
      department:actor.role,action:'确认订单并送化验室'}],
  }
}

export function saveIntake(previous, fields, status, actor, live, sourceLot) {
  if (!canHandle(actor,'业务跟单员')) throw new Error('仅生产科或业务跟单员可办理报单')
  if (previous?.status === '已确认') throw new Error('该订单已经确认，请进入工艺审核')
  const source=previous || sourceLot || (fields.photoSource ? photoReport() : null)
  const updated = {...previous, ...fields, ...reportedFabricSpecs(source)}
  if (previous && !sameWarpComposition(previous.warp,updated.warp)) updated.warpEdited=true
  updated.sampleType=normalizeSampleType(updated.sampleType)
  if (updated.otherColors) updated.otherColors=updated.otherColors.map(line=>({...line,sampleType:normalizeSampleType(line.sampleType)}))
  if(status==='已确认') requireTrialMeters(orderColors(updated))
  if (updated.checkVersion && status === '已确认') {
    if (!updated.client?.trim() || !Number.isFinite(updated.qty) || updated.qty <= 0) throw new Error('请填写客户和订单数量')
    const pending = checks.filter(group => issuesFor(group,updated).length)
    if (pending.length) throw new Error('请完成核对：'+pending.map(group=>group.title).join('、'))
  }
  if (updated.factoryDue) updated.due = updated.factoryDue.slice(0,10)
  const now = dayjs()
  const prefix = 'DY-' + now.format('YYMMDD') + '-'
  const next = Math.max(0, ...live.filter(o => o.id.startsWith(prefix)).map(o => Number(o.id.split('-').pop()) || 0)) + 1
  const action = status === '已确认' ? '确认订单并送化验室' : previous ? '暂存订单资料' : '创建客户报单'
  return {
    ...updated, status,
    id: previous?.id || prefix + String(next).padStart(3,'0'),
    created: previous?.created || now.toISOString(),
    original: previous?.original || structuredClone(getFields(!previous && updated.photoSource ? photoReport() : previous || updated)),
    history: [...(previous?.history || []), {time:now.toISOString(), by:actor.name, department:actor.role, action}],
  }
}
