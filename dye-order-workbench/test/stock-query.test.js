import test from 'node:test'
import assert from 'node:assert/strict'
import dayjs from 'dayjs'
import {queryStock} from '../src/stock-query.js'

const today=dayjs('2026-11-30')
const lots=[1,74,75,85,86].map(days=>({
  id:'B'+days,mark:'芹李22',fabric:'涤棉',sales:'赵玉琴',client:'芹李',type:'正常收货',
  receivedAt:today.subtract(days-1,'day').hour(20).toISOString(),storedAt:today.toISOString()
}))

test('库存按进仓首日计龄，75天和85天均属于中间分组',()=>{
  const rows=queryStock(lots.slice().reverse(),{term:''},today)
  assert.deepEqual(rows.map(({days,group})=>[days,group]),[[1,'<75天'],[74,'<75天'],[75,'75–85天'],[85,'75–85天'],[86,'>85天']])
})

test('进仓查询包含截止当天，兼容只有入库时间的旧批次',()=>{
  const query={term:' 芹李22 ',client:'芹李',sales:'赵玉琴',type:'正常收货',range:[today,today]}
  const legacy={...lots[0],id:'OLD',receivedAt:null}
  const differentCustomer={...lots[0],client:'阿联'}
  assert.deepEqual(queryStock([...lots,legacy,differentCustomer],query,today).map(row=>row.lot.id),['B1','OLD'])
  assert.equal(queryStock(lots,{...query,sales:'其他'},today).length,0)
  assert.equal(queryStock(lots,{...query,type:'试样布'},today).length,0)
})
