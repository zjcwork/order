import test from 'node:test'
import assert from 'node:assert/strict'
import {balance} from '../src/warehouse.js'
import {settlementCards,findSettlementCards,saveSettlement} from '../src/writeoff.js'

const lots=['A','B'].map((id,i)=>({id,mark:'华锦'+id,fabric:'全棉',client:'华锦',storedAt:'2026-11-01',quantity:100,unit:i?'米':'匹'}))
const order={id:'R001',client:'华锦',fabric:'全棉',created:'2026-11-01',card:{id:'Y42',time:'2026-11-29T13:00:00'},
  allocations:[{lotId:'A',quantity:10},{lotId:'B',quantity:50}]}

test('实配匹数四舍五入后核对库存和记账，米数保留小数',()=>{
  const saved=saveSettlement(order,'Y42',[{lotId:'A',actual:9.5},{lotId:'B',actual:49.625}],lots,[order],'仓管')
  assert.deepEqual(saved.allocations.map(line=>line.actual),[10,49.625])
  assert.equal(balance(lots[0],[saved]).stock,90)
  assert.equal(settlementCards([saved],lots)[0].actual,'10 匹 / 49.625 米')
  assert.throws(()=>saveSettlement(order,'Y42',[{lotId:'A',actual:-0.1}],lots,[order],'仓管'))
  const fractionalStock=[{...lots[0],quantity:9.6}]
  assert.throws(()=>saveSettlement(order,'Y42',[{lotId:'A',actual:9.6}],fractionalStock,[order],'仓管'),/超过/)
})

test('流程卡按销账状态和原单位汇总，可按订字、卡号及开卡日期查询',()=>{
  const [pending]=settlementCards([order],lots)
  assert.equal(pending.number,'Y42')
  assert.equal(pending.planned,'10 匹 / 50 米')
  assert.equal(pending.actual,'—')
  assert.equal(findSettlementCards([pending],{term:'华锦B',range:['2026-11-29','2026-11-29']}).length,1)
  assert.equal(findSettlementCards([pending],{term:'y42',range:['2026-11-30','2026-11-30']}).length,0)
  const partial=saveSettlement(order,'Y42',[{lotId:'A',actual:8,note:'短配'}],lots,[order],'仓管')
  const cards=settlementCards([partial],lots)
  assert.equal(cards.find(card=>card.settled).actual,'8 匹')
  assert.equal(cards.find(card=>!card.settled).planned,'50 米')
  assert.equal(partial.allocations[0].note,'短配')
  assert.equal(balance(lots[0],[partial]).stock,92)
})

test('多批次一起保存，任一行不合法时整单不改，已销批次不能再次扣库',()=>{
  const rows=[{lotId:'A',actual:8,note:''},{lotId:'B',actual:45,note:'实测'}]
  const stored=saveSettlement(order,'Y42',rows,lots,[order],'仓管')
  assert.deepEqual(stored.allocations.map(line=>line.actual),[8,45])
  assert.equal(settlementCards([stored],lots)[0].actual,'8 匹 / 45 米')
  assert.throws(()=>saveSettlement(stored,'Y42',rows,lots,[stored],'仓管'),/重复/)
  assert.throws(()=>saveSettlement(order,'Y42',[rows[0],{...rows[1],actual:101}],lots,[order],'仓管'),/超过/)
  assert.ok(order.allocations.every(line=>!line.settledAt))
})

test('无流程卡的领布记录可手工登记，历史上同一单的不同卡号分别查询',()=>{
  const unissued={...order,card:null}
  assert.equal(settlementCards([unissued],lots)[0].number,'')
  const one=saveSettlement(unissued,'Y1',[{lotId:'A',actual:0}],lots,[unissued],'仓管')
  const two=saveSettlement(one,'Y2',[{lotId:'B',actual:42}],lots,[one],'仓管')
  const cards=settlementCards([two],lots)
  assert.deepEqual(findSettlementCards(cards,{term:'Y1'}).map(card=>card.actual),['0 匹'])
  assert.equal(cards.length,2)
})
