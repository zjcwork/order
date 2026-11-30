import dayjs from 'dayjs'
import {storeKey} from './data.js'
import {warehouseKey} from './warehouse.js'

export const demoWriteoffKey='dyeflow.writeoff-demo.v1'

function seedDemo(date) {
  const base=dayjs(date).startOf('day')
  const received=base.subtract(7,'day').hour(9)
  const lotSpecs=[
    // 客户、订字、品名、单位、收货数量、每匹米数
    ['王欧','王欧27016','全棉斜纹','匹',60,137],
    ['王欧','王欧27016','全棉斜纹','米',3200,135],
    ['统隆','统隆LMP2251','棉氨弹力布','匹',85,130],
    ['嘉禾','嘉禾26082','双面针织布','米',5600,98],
    ['华锦','华锦26142','精梳汗布','件',24,112],
  ]
  const lots=lotSpecs.map(([client,mark,fabric,unit,quantity,metersPerRoll],i)=>({
    id:'B'+received.format('YYMMDD')+'00'+(i+1),receipt:'IA'+received.format('YYMMDD')+'00'+(i+1),
    client,mark,fabric,unit,quantity,metersPerRoll,...(unit==='件' && {rollsPerPack:6}),
    type:'正常收货',receiver:'周岚',team:'甲',sales:'林晓',location:'A-0'+(i+1),
    spec:['32S × 32S','32S × 32S','40S + 30D','32S 双面','40S 精梳'][i],
    width:[160,160,155,152,165][i],weight:[210,210,195,220,180][i],
    receivedAt:received.toISOString(),storedAt:received.add(2,'hour').toISOString(),returns:[],
  }))
  const cards=[
    {days:0,suffix:'1208',lines:[[0,10,10],[1,140,137]]},
    {days:0,suffix:'0207',lines:[[0,10,9.5]]},
    {days:1,suffix:'2207',lines:[[2,16,16]]},
    {days:1,suffix:'3208',lines:[[3,2100,2121]]},
    {days:2,suffix:'2203',lines:[[4,3,3]]},
    {days:3,suffix:'1106',lines:[[0,12,11]],note:'按实配匹数出库'},
    {days:4,suffix:'0309',lines:[[3,860,852]],note:'按复尺米数销账'},
  ]
  const orders=cards.map(({days,suffix,lines,note},index)=>{
    const opened=base.subtract(days,'day').hour(13).minute(16-index)
    const card='Y'+opened.format('YYMMDD')+suffix
    const first=lots[lines[0][0]]
    return {id:'R'+opened.format('YYMMDD')+'0'+(29+index),client:first.client,fabric:first.fabric,mark:first.mark,
      created:opened.subtract(1,'hour').toISOString(),card:{id:card,time:opened.toISOString()},
      allocations:lines.map(([lotIndex,quantity,actual])=>({lotId:lots[lotIndex].id,quantity,actual,
        ...(note && {card,note,settledAt:opened.add(2,'hour').toISOString()})})),history:[]}
  })
  return {orders,lots}
}

function stockExamples(date) {
  const base=dayjs(date).startOf('day')
  // 库龄、订字、品名、实收数量、主单位、实测米数、收货类型、已退数量
  const rows=[
    [2,'阳光1982厚A','T/R纬弹',60,'匹',7200,'正常收货',0],
    [24,'芹王AE','全棉斜纹',2400,'米',2400,'加工布',160],
    [74,'嘉禾26086','精梳汗布',12,'件',5184,'正常收货',0],
    [75,'王欧522A','涤棉裤料',48,'匹',5520,'正常收货',0],
    [78,'兵成2058','T/R纬弹',70,'匹',8400,'车间退回',5],
    [85,'阿联999','涤纶四面弹',360,'码',null,'试样布',0],
    [86,'芹李8789','短纤与棉',10,'件',4390,'外退改色',2],
    [88,'张达1617','全涤平纹',920,'米',920,'外退回修',0],
  ]
  return rows.map(([age,mark,fabric,quantity,unit,meters,type,returned],index)=>{
    const received=base.subtract(age-1,'day').hour(9).minute(index*5)
    const serial=received.format('YYMMDD')+(8001+index)
    const receiver=['周岚','林晓','陈敏'][index%3]
    return {id:'B'+serial,receipt:'IA'+serial,receiptStatus:'received',receivedAt:received.toISOString(),
      storedAt:received.add(1,'hour').toISOString(),client:mark.slice(0,2),mark,fabric,quantity,unit,meters,type,
      sales:['俞海军','朱建军','赵玉琴'][index%3],receiver,team:['甲','乙','丙'][index%3],location:'B-0'+(index+1),
      width:[150,155,160,165][index%4],widthUnit:'cm',weight:[180,210,195,220][index%4],weightUnit:'g/m²',
      spec:['32S × 32S','40S × 40S','32S 双面','40S 精梳'][index%4],packaging:'匹装',
      returns:returned?[{quantity:returned,reason:'客户退回余布',at:received.add(1,'day').toISOString(),by:receiver}]:[]}
  })
}

// Demo stock and write-offs share balances while keeping business records separate.
function openDemo(local=localStorage,date=dayjs(),withStock=false) {
  const read=()=>JSON.parse(local.getItem(demoWriteoffKey))
  const saved=read()
  let initial=saved || seedDemo(date)
  if(withStock && !initial.stockSeeded) initial={...initial,lots:[...initial.lots,...stockExamples(date)],stockSeeded:true}
  if(initial!==saved) local.setItem(demoWriteoffKey,JSON.stringify(initial))
  const storage={
    getItem(key) {
      const data=read()
      if(key===storeKey) return JSON.stringify(data.orders)
      if(key===warehouseKey) return JSON.stringify(data.lots)
      return null
    },
    setItem(key,value) {
      if(key!==storeKey && key!==warehouseKey) throw new Error('不支持的模拟数据记录')
      const field=key===storeKey?'orders':'lots'
      local.setItem(demoWriteoffKey,JSON.stringify({...read(),[field]:JSON.parse(value)}))
    },
  }
  return {...initial,storage}
}

export const openWriteoffDemo=(local,date)=>openDemo(local,date)
export const openStockDemo=(local,date)=>openDemo(local,date,true)
