import dayjs from 'dayjs'

export const demoStart = dayjs('2026-12-14T08:00:00')
export const colorFamilies = {
  blue:{name:'蓝系', fill:'#dceafe', ink:'#2458b5'},
  gray:{name:'灰系', fill:'#e8edf3', ink:'#475569'},
  white:{name:'白系', fill:'#f4f1e7', ink:'#655532'},
  red:{name:'红系', fill:'#f9e4e9', ink:'#9d3150'},
}
export const colorTypes = ['浅色','中色','深色','漂白','本白','特殊']

const vatProfiles = [
  {minKg:150,maxKg:450,initialFamily:'blue'},
  {minKg:300,maxKg:850,initialFamily:'blue'},
  {minKg:150,maxKg:650,initialFamily:'gray'},
  {minKg:250,maxKg:650,initialFamily:'red'},
]

export const demoRunningCards = [
  {number:'Y261212001',resourceId:'D01',timeoutStage:'发货',timeoutVatCount:18,mark:'国华900-235',colorCode:'浅兰',status:'进行中',remainingHours:3},
  {number:'Y261212002',resourceId:'D03',timeoutStage:'上油',timeoutVatCount:12,mark:'芹王AE',colorCode:'金棕渐变',status:'进行中',remainingHours:1.5,activeStep:{name:'加料',remainingHours:1}},
  {number:'Y261213003',resourceId:'D02',timeoutStage:'预定',timeoutVatCount:16,mark:'王盛亮定',colorCode:'雾蓝',status:'进行中',remainingHours:2},
  {number:'Y261213004',resourceId:'D04',timeoutStage:'回修',timeoutVatCount:10,mark:'平开2K8573',colorCode:'藏青',status:'进行中',remainingHours:4},
  {number:'Y261213005',resourceId:'D06',mark:'远帆2611',colorCode:'皮红',status:'进行中',remainingHours:3.5},
  {number:'Y261213006',resourceId:'D07',mark:'阳光1887',colorCode:'漂白',status:'进行中',remainingHours:2},
  {number:'Y261213007',resourceId:'D09',mark:'国华900',colorCode:'本白',status:'进行中',remainingHours:1},
  {number:'Y261213008',resourceId:'D12',mark:'芹王AE',colorCode:'金棕',status:'进行中',remainingHours:3},
  {number:'Y261213009',resourceId:'D16',mark:'王盛亮定',colorCode:'炭灰',status:'进行中',remainingHours:2},
  {number:'Y261213010',resourceId:'D21',mark:'远帆2611',colorCode:'浅灰',status:'进行中',remainingHours:4},
  {number:'Y261213011',resourceId:'D28',mark:'平开2K8573',colorCode:'藏青',status:'进行中',remainingHours:2.5},
  {number:'Y261213012',resourceId:'D35',mark:'国华900',colorCode:'浅兰',status:'进行中',remainingHours:3},
]

export const demoVats = Array.from({length:40},(_,index)=>{
  const number=String(index+1).padStart(2,'0')
  return {id:'D'+number,name:'染缸 '+number,stage:'dye',equipment:'染缸',...vatProfiles[index%vatProfiles.length],
    ...(number==='07'?{initialFamily:'blue'}:{}),
    availableFrom:demoRunningCards.find(card=>card.resourceId==='D'+number)?.remainingHours ?? 0}
})

const equipmentGroups = [
  {stage:'prep', types:[['轧光机',1],['烧毛机',2],['酶退机',1],['退煮机',1],['平蒸机',1],['平洗机',1],['丝光机',1],['冷堆机',1]]},
  {stage:'setting', types:[['定型机',6],['烘干机',1]]},
  {stage:'finish', types:[['罐蒸机',4],['蒸呢机',1],['预缩机',1]]},
]

export const demoResources = [
  ...demoVats,
  ...equipmentGroups.flatMap(({stage,types})=>types.flatMap(([equipment,count],typeIndex)=>
    Array.from({length:count},(_,index)=>({
      id:stage+'-'+(typeIndex+1)+'-'+(index+1),stage,equipment,
      name:equipment+' '+String(index+1).padStart(2,'0'),
    }))
  )),
]

const procedures = {
  轧光:{code:'1301',stage:'prep',equipment:'轧光机'},
  平烧:{code:'0602',stage:'prep',equipment:'烧毛机'},
  酶退浆:{code:'0402',stage:'prep',equipment:'酶退机'},
  退煮:{code:'0403',stage:'prep',equipment:'退煮机'},
  平蒸:{code:'0604',stage:'prep',equipment:'平蒸机'},
  平洗:{code:'0605',stage:'prep',equipment:'平洗机'},
  丝光:{code:'0606',stage:'prep',equipment:'丝光机'},
  冷堆:{code:'0607',stage:'prep',equipment:'冷堆机'},
  染色:{code:'1001',stage:'dye',equipment:'染缸'},
  定型:{code:'1101',stage:'setting',equipment:'定型机'},
  烘干:{code:'1102',stage:'setting',equipment:'烘干机'},
  罐蒸:{code:'1401',stage:'finish',equipment:'罐蒸机'},
  蒸呢:{code:'1402',stage:'finish',equipment:'蒸呢机'},
  预缩:{code:'1403',stage:'finish',equipment:'预缩机'},
}

const seedOrders = [
  {id:'1201',number:'DD2611300012',mark:'王盛亮定',client:'王盛纺织',salesperson:'赵玉琴',orderType:'正常订单',due:12,
    route:[['平烧',1],['平洗',1],['染色',6],['定型',2],['预缩',1]],colors:[
    {code:'3#雾蓝',name:'雾蓝',family:'blue',swatch:'#8da7be',type:'浅色',kg:420,vats:1},
    {code:'8#炭灰',name:'炭灰',family:'gray',swatch:'#41464c',type:'深色',kg:260,vats:1},
  ]},
  {id:'1202',number:'DD2611300013',mark:'平开2K8573-364',client:'平开纺织',salesperson:'朱建深',orderType:'正常订单',due:36,
    route:[['酶退浆',2],['平蒸',1],['染色',7],['定型',2],['罐蒸',3]],colors:[
    {code:'耐光藏青',name:'藏青',family:'blue',swatch:'#253855',type:'深色',kg:630,vats:2},
  ]},
  {id:'1203',number:'DD2611300014',mark:'阳光1887宝',client:'阳光纺织',salesperson:'赵玉琴',orderType:'试样单',due:36,
    route:[['退煮',1],['平洗',1],['染色',6],['烘干',1],['蒸呢',2]],colors:[
    {code:'漂白',name:'漂白',family:'white',swatch:'#fbfbf7',type:'漂白',kg:350,vats:1},
  ]},
  {id:'1204',number:'DD2612020031',mark:'PX110039-Q',client:'PX纺织',salesperson:'朱建深',orderType:'厂外重修',due:60,
    route:[['冷堆',3],['丝光',1],['染色',7],['定型',2],['预缩',2]],colors:[
    {code:'2#浅灰',name:'浅灰',family:'gray',swatch:'#b4b8bc',type:'浅色',kg:520,vats:1},
  ]},
  {id:'1205',number:'DD2612020032',mark:'远帆2611-171',client:'远帆纺织',salesperson:'沈海军',orderType:'厂外改染',due:10,
    route:[['轧光',2],['染色',6],['定型',2],['预缩',2]],colors:[
    {code:'3#皮红',name:'皮红',family:'red',swatch:'#a95e55',type:'中色',kg:480,vats:1},
  ]},
  {id:'1206',number:'DD2612020038',mark:'国华900-235',client:'国华纺织',salesperson:'赵玉琴',orderType:'正常订单',due:34,
    route:[['平烧',1],['平洗',1],['染色',7],['定型',2],['预缩',1]],colors:[
    {code:'浅兰',name:'浅蓝',family:'blue',swatch:'#9eb8d0',type:'浅色',kg:380,vats:1,cardNumber:'Y261214001'},
    {code:'本白',name:'本白',family:'white',swatch:'#eee9dc',type:'本白',kg:380,vats:1,cardNumber:'Y261214002'},
  ]},
  {id:'1207',number:'DD2612020039',mark:'芹王AE',client:'芹王纺织',salesperson:'沈海军',orderType:'厂外重修',due:57,
    route:[['酶退浆',1],['平蒸',1],['染色',8],['定型',2],['罐蒸',2]],colors:[
    {code:'金棕渐变',name:'金棕',family:'gray',swatch:'#967741',type:'特殊',kg:450,vats:1,cardNumber:'Y261214003'},
  ]},
]

const palette=seedOrders.flatMap(order=>order.colors)
const orderTypeNames=['正常订单','试样单','厂外重修','厂外改染']
const deliveryOffsets=[-96,-60,-12,12,36,84,132,180,228,276,324,396,492,612,732]
// 首批已备妥、上缸同色系的空闲染缸可以直接进缸。
const immediateVats=new Set([5,8,10,11,13,15,17,18,20,22,23,25,26,29,30,32,34,36,38,40])
const generatedOrders=Array.from({length:93},(_,index)=>{
  const template=seedOrders[index%seedOrders.length]
  const scheduled=index<demoVats.length
  const vat=demoVats[index%demoVats.length]
  const immediate=scheduled && immediateVats.has(index+1)
  const number=String(index+1).padStart(3,'0')
  const colors=Array.from({length:scheduled?1:1+index%3},(_,colorIndex)=>{
    const candidates=immediate ? palette.filter(color=>color.family===vat.initialFamily) : palette
    const color=candidates[(index+colorIndex*3)%candidates.length]
    return {code:color.code,name:color.name,family:color.family,swatch:color.swatch,type:color.type,
      kg:scheduled?vat.minKg+Math.floor((vat.maxKg-vat.minKg)*0.6):200+(index*37+colorIndex*80)%450,
      vats:scheduled?1+index%3:1+(Math.floor(index/3)+colorIndex)%3}
  })
  const route=template.route.map(step=>[...step])
  if (index%6===0) route.splice(route.findIndex(([name])=>name==='染色'),0,['定型',1])
  return {id:String(1301+index),number:'DD261214'+number,mark:template.mark+'-'+number,
    client:template.client,salesperson:seedOrders[(index+2)%seedOrders.length].salesperson,
    orderType:orderTypeNames[index%orderTypeNames.length],
    due:scheduled?168+index%4*24:deliveryOffsets[(index-40)%deliveryOffsets.length],
    allocatedVatId:scheduled?vat.id:undefined,defaultScheduled:scheduled,firstDyeReadyAt:scheduled?(immediate?0:1+index%7):undefined,route,colors}
})

const fabricNames=['胜毛','T/R弹力','阳粘纬弹','全棉提花','T/R纬弹','精纺呢','涤粘斜纹']
export const demoOrders=[...seedOrders,...generatedOrders].map((order,index)=>({
  ...order,fabric:fabricNames[index%fabricNames.length],
  orderDate:demoStart.add(Math.min(order.due/24-7,-7-index%14),'day').format('YYYY-MM-DD'),
  internalDue:order.due-6,
}))

export const demoBatches = demoOrders.flatMap(order=>order.colors.flatMap((color,index)=>
  Array.from({length:color.vats},(_,vat)=>({
    id:order.id+'-'+(index+1)+'-'+(vat+1),orderId:order.id,orderNumber:order.number,mark:order.mark,client:order.client,
    salesperson:order.salesperson,orderType:order.orderType,cardNumber:color.cardNumber,allocatedVatId:order.allocatedVatId,
    fabric:order.fabric,orderDate:order.orderDate,internalDue:order.internalDue,bathRatio:color.bathRatio ?? 7,
    colorCode:color.code,colorName:color.name,colorType:color.type,family:color.family,swatch:color.swatch,kg:color.kg,due:order.due,vatSequence:vat+1,
    // Default demo batches have completed front-end work so they can dye consecutively.
    dyeReadyAt:order.defaultScheduled && vat===0?order.firstDyeReadyAt:undefined,
    route:order.route.map(([name,standardHours],stepIndex)=>({...procedures[name],name,standardHours,
      completed:Boolean(order.defaultScheduled && stepIndex<order.route.findIndex(([name])=>name==='染色'))})),
  }))
)).map((batch,index)=>({
  ...batch,flowCardNumber:batch.cardNumber || 'PD'+demoStart.format('YYMMDD')+String(index+1).padStart(4,'0'),
}))

export const planningTime = hours=>demoStart.add(Math.round(hours*60),'minute')

// 其他订单的每日占用工时，按周循环，仅用于产能预览。
export const demoDailyHours = {
  酶退机:[16,18,15,20,17,14,12],
  退煮机:[21,19,22,18,16,20,15],
  染前定型:[153,159,144,148,136,124,118],
  染后定型:[18,24,22,28,30,26,20],
}
