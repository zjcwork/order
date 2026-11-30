import test from 'node:test'
import assert from 'node:assert/strict'
import dayjs from 'dayjs'
import {openWriteoffDemo,openStockDemo} from '../src/writeoff-demo.js'
import {settlementCards,findSettlementCards,saveSettlement} from '../src/writeoff.js'
import {persistLots,persistOrder,storeKey} from '../src/data.js'
import {warehouseKey,balance,returnStock,validateAllocations} from '../src/warehouse.js'
import {queryStock,stockAgeGroups} from '../src/stock-query.js'

test('示例卡覆盖待销、已销和多批次，模拟销账可刷新且独立于业务库存',async()=>{
  const records=new Map([[storeKey,'正式订单'],[warehouseKey,'正式库存']])
  const storage={getItem:key=>records.get(key)??null,setItem:(key,value)=>records.set(key,value)}
  const {orders,lots,storage:demoStorage}=openWriteoffDemo(storage,'2026-11-30')
  const cards=settlementCards(orders,lots)
  const visible=findSettlementCards(cards,{range:['2026-10-30','2026-11-30']})
  assert.equal(visible.length,7)
  assert.equal(visible.filter(card=>card.settled).length,2)
  for(const order of orders) validateAllocations(order,lots,orders)
  const card=visible.find(card=>!card.settled && card.rows.length>1)
  const {lot,line}=card.rows[0]
  const before=balance(lot,orders)
  const selection=[{lotId:lot.id,actual:line.quantity-1,note:'核对示例'}]
  await persistOrder(card.order,(live,all)=>saveSettlement(live,card.number,selection,lots,all,'跟单员'),demoStorage)
  const reopened=openWriteoffDemo(storage,'2026-12-01')
  assert.deepEqual(reopened.lots,lots)
  assert.equal(reopened.orders.length,orders.length)
  assert.equal(balance(lot,reopened.orders).stock,before.stock-selection[0].actual)
  assert.equal(reopened.orders.find(row=>row.id===card.order.id).allocations[0].note,'核对示例')
  assert.equal(storage.getItem(storeKey),'正式订单')
  assert.equal(storage.getItem(warehouseKey),'正式库存')
})

test('库存示例覆盖三个库龄，保留已有销账并独立保存退仓',async()=>{
  const values=new Map([[warehouseKey,'正式库存'],[storeKey,'正式订单']])
  const storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)}
  const today=dayjs('2026-11-30')
  const previous=openWriteoffDemo(storage,today)
  const demo=openStockDemo(storage,today)
  assert.deepEqual(demo.orders,previous.orders)
  const visible=queryStock(demo.lots,{term:'',range:[today.subtract(3,'month'),today]},today)
  for(const group of stockAgeGroups.slice(1)) assert.ok(visible.some(row=>row.group===group))
  assert.ok(demo.lots.some(lot=>balance(lot,demo.orders).locked>0))
  const lot=demo.lots.find(lot=>lot.returns.length)
  const before=balance(lot,demo.orders)
  await persistLots((lots,orders)=>lots.map(row=>row.id===lot.id?returnStock(row,{quantity:1,reason:'示例退仓',by:'林晓'},orders):row),demo.storage)
  const reopened=openStockDemo(storage,today.add(1,'day'))
  assert.equal(reopened.lots.length,demo.lots.length)
  assert.equal(balance(reopened.lots.find(row=>row.id===lot.id),reopened.orders).available,before.available-1)
  assert.equal(storage.getItem(warehouseKey),'正式库存')
  assert.equal(storage.getItem(storeKey),'正式订单')
})
