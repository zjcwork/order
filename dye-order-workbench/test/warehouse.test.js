import test from 'node:test'
import assert from 'node:assert/strict'
import * as wh from '../src/warehouse.js'

const header = {type:'正常收货',sales:'林晓',team:'甲',receiver:'仓管',client:'芹王'}
const lines = [{unit:'码',quantity:100,location:'A01'},{unit:'匹',quantity:8,location:'A02'}]
function received() {return wh.receive([],header,lines)}
function stored() {
  const [pending]=received()
  return wh.putAway(wh.supplement(pending,{fabric:'棉布',width:150,weight:210,mark:'A10'}))
}
const allocate=(lot,qty,id='D1')=>({id,client:header.client,fabric:'棉布',allocations:[{lotId:lot.id,quantity:qty}]})
test('多行收货共用收货编号，每行有独立批次，品名、克重、门幅齐全后才可入库',()=>{
  const [a,b]=received()
  assert.equal(a.receipt,b.receipt)
  assert.notEqual(a.id,b.id)
  assert.deepEqual([a.unit,b.unit],['码','匹'])
  for(const missing of ['fabric','width','weight']){
    const partial=wh.supplement(a,{fabric:'棉布',width:150,weight:210,[missing]:null})
    assert.throws(()=>wh.putAway(partial))
  }
  assert.throws(()=>wh.putAway(stored()))
  assert.throws(()=>wh.receive([],header,[...lines,{unit:'米',quantity:0}]))
})
test('报单保存后预配量立即占用，再次保存按差量更新，禁止跨客户、未入库及超配',()=>{
  const lot=stored()
  const order=allocate(lot,30)
  wh.validateAllocations(order,[lot],[])
  assert.deepEqual(wh.balance(lot,[order]),{stock:100,locked:30,available:70,issued:0,returned:0})
  wh.validateAllocations(allocate(lot,95),[lot],[order])
  assert.throws(()=>wh.validateAllocations(allocate(lot,71,'D2'),[lot],[order]))
  assert.throws(()=>wh.validateAllocations({...order,client:'其他客户'},[lot],[]))
  assert.throws(()=>wh.validateAllocations(allocate(received()[0],1),received(),[]))
})
test('销账按实配核销并释放余量，禁止重复销账、超额用布和退回已锁定库存',()=>{
  const lot=stored(),order=allocate(lot,30),other=allocate(lot,65,'D2')
  const closed=wh.settle(order,lot.id,{actual:26,card:'Y001'},[lot],[order,other])
  assert.deepEqual(wh.balance(lot,[closed,other]),{stock:74,locked:65,available:9,issued:26,returned:0})
  assert.throws(()=>wh.settle(closed,lot.id,{actual:26,card:'Y001'},[lot],[closed]))
  assert.throws(()=>wh.settle(order,lot.id,{actual:36,card:'Y001'},[lot],[order,other]))
  assert.throws(()=>wh.returnStock(lot,{quantity:10,reason:'退料'},[closed,other]))
  const returned=wh.returnStock(lot,{quantity:9,reason:'退料'},[closed,other])
  assert.equal(wh.balance(returned,[closed,other]).available,0)
})
test('锁库与报单同写，库存不足不会写入订单，刷新保留两类记录',async()=>{
  const data=await import('../src/data.js')
  const saved=new Map([[data.storeKey,'[]']])
  const storage={getItem:key=>saved.get(key)??null,setItem:(key,value)=>saved.set(key,value)}
  const lot=stored()
  await data.persistLots(()=>[lot],storage)
  const first=await data.persistOrder(null,()=>allocate(lot,70),storage)
  await assert.rejects(data.persistOrder(null,()=>allocate(lot,40,'D2'),storage))
  assert.equal(wh.balance(wh.readLots(storage)[0],data.readOrders(storage)).available,30)
  const closed=await data.persistOrder(first.order,(o,all)=>wh.settle(o,lot.id,{card:'Y',actual:60},[lot],all),storage)
  assert.equal(wh.balance(lot,closed.records).available,40)
})
test('仓库报单按实际批次及原单位核对领用量',()=>{
  const lot=stored(),order=allocate(lot,12.5)
  assert.equal(lot.unit,'码')
  wh.validateAllocations(order,[lot],[])
  assert.throws(()=>wh.validateAllocations({...order,allocations:[{lotId:lot.id}]},[lot],[]),/报单用量/)
})
test('收货须有客户，历史批次可先填订字，补齐客户后才可入库',()=>{
  assert.throws(()=>wh.receive([],{...header,client:'  '},lines),/客户/)
  const lot=wh.supplement({...received()[0],client:''},{mark:'YD-32'})
  assert.equal(lot.mark,'YD-32')
  const ready=wh.supplement(lot,{fabric:'棉布',width:155,weight:180})
  assert.throws(()=>wh.putAway(ready))
  const corrected=wh.supplement(ready,{client:header.client})
  assert.throws(()=>wh.supplement(corrected,{client:'  '}),/客户/)
  assert.ok(wh.putAway(corrected).storedAt)
})

test('收货与入库使用两字符左订字，更换历史客户仅修改所选批次',()=>{
  for (const client of ['华锦纺织','阿','阿联999']) {
    assert.throws(()=>wh.receive([],{...header,client},lines),/左订字/)
    assert.throws(()=>wh.supplement(received()[0],{client}),/左订字/)
  }
  const [first,second]=received()
  const legacy={...first,client:'华锦纺织',mark:'原订字666'}
  assert.equal(wh.supplement(legacy,{fabric:'全棉布'}).client,'华锦纺织')
  for (const client of ['JS','阿联']) {
    const updated=wh.supplement(legacy,{client})
    assert.deepEqual([updated.client,updated.mark,second.client],[client,'原订字666','芹王'])
  }
})

test('按批次补录白坯信息，经纬向成分与纱支分别保存',()=>{
  const lot={...received()[0],warp:'32S',weft:'40S'}
  const fields={fabric:'T/R纬弹',weight:180,width:165,sizing:'未上浆',edge:'无',blend:'65/35',
    warpComposition:'涤纶',weftComposition:'粘胶'}
  const saved=wh.supplement(lot,fields)
  for (const [key,value] of Object.entries(fields)) assert.equal(saved[key],value)
  assert.deepEqual([saved.warp,saved.weft,wh.readyToStore(saved)],['32S','40S',true])
  assert.equal(wh.supplement(saved,{spec:'另一规格'}).warpComposition,'涤纶')
})

test('白坯克重四舍五入，门幅保留实测精度',()=>{
  const lot=received()[0]
  for (const [weight,expected] of [[30,30],[30.49,30],[30.5,31],[null,null]]) {
    const saved=wh.supplement(lot,{weight,width:150.125})
    assert.equal(saved.weight,expected)
    assert.equal(saved.width,150.125)
  }
})

test('成分比例按经纬向的去重顺序保存，移除成分后同步移除其比例',()=>{
  const saved=wh.supplement(received()[0],{warpComposition:'莱赛尔、PET',weftComposition:'PET、棉',
    blend:'PET 29.5%、莱赛尔 70.5%、棉 0%'})
  assert.equal(saved.blend,'莱赛尔 70.5%、PET 29.5%、棉 0%')
  const changed=wh.supplement(saved,{warpComposition:'莱赛尔',weftComposition:'粘胶'})
  assert.equal(changed.blend,'莱赛尔 70.5%')
  assert.equal(wh.supplement(changed,{warpComposition:'',weftComposition:''}).blend,'')
  assert.equal(wh.supplement({...saved,blend:'70/30'},{edge:'是'}).blend,'70/30')
})

test('待收货单进入入库队列前须先确认收货；入库后保留批次号和计量单位',async()=>{
  const {saveReceipt}=await import('../src/receipts.js')
  const draft=saveReceipt([],null,header,[{unit:'匹',rolls:3,meters:120}],'pending')
  const info={fabric:'棉布',width:160,weight:200}
  assert.equal(wh.readyToStore({...draft[0],...info}),false)
  assert.throws(()=>wh.putAway({...draft[0],...info}),/收货/)
  const [confirmed]=saveReceipt(draft,draft,header,draft,'received')
  const stocked=wh.putAway(wh.supplement(confirmed,info))
  assert.equal(stocked.id,draft[0].id)
  assert.equal(stocked.unit,'匹')
  assert.equal(wh.balance(stocked,[]).available,3)
})
test('白坯布样按实际门幅与平方米克重推算一延米重量，样片克数不参与推算',()=>{
  const values={width:150,widthUnit:'cm',weight:210,weightUnit:'g/m²'}
  assert.equal(wh.gramsPerLinearMeter(values),315)
  assert.equal(wh.gramsPerLinearMeter({...values,width:60,widthUnit:'英寸'}),320.04)
  assert.equal(wh.gramsPerLinearMeter({...values,weightUnit:'g'}),null)
  assert.equal(wh.gramsPerLinearMeter({...values,width:null}),null)
})
test('库存明细按时间逐笔计算结余，仅实际出入库改变库存',()=>{
  const lot={id:'B1',quantity:20.3,unit:'米',storedAt:'2026-11-02T08:00:00Z',returns:[
    {quantity:1.1,at:'2026-11-04T08:00:00Z'},{quantity:2,at:'2026-11-02T09:00:00Z'}
  ]}
  const orders=[{allocations:[
    {lotId:'B1',quantity:3},{lotId:'B1',quantity:5,actual:4.2,settledAt:'2026-11-03T08:00:00Z'},
    {lotId:'B2',actual:2,settledAt:'2026-11-03T07:00:00Z'}
  ]}]
  const movements=wh.stockMovements(lot,orders)
  assert.deepEqual(movements.map(({type,change,remaining})=>[type,change,remaining]),[
    ['白坯入库',20.3,20.3],['退仓',-2,18.3],['销账出库',-4.2,14.1],['退仓',-1.1,13]
  ])
  assert.equal(movements.at(-1).remaining,wh.balance(lot,orders).stock)
})
