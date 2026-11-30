import test from 'node:test'
import assert from 'node:assert/strict'

const orders = [
  {fabric:'棉布', color:'海蓝', colorCode:'B-01', client:'华锦', shade:'#435981', id:'1'},
  {fabric:'棉布', color:'海蓝', colorCode:'B-01', client:'华锦', id:'2'},
  {fabric:'棉布', color:'海蓝', colorCode:'B-01', client:'嘉禾', id:'3'},
  {fabric:'棉布', color:'海蓝', colorCode:'B-02', client:'华锦', id:'4'},
  {fabric:'棉布加厚', color:'海蓝', colorCode:'B-01', client:'华锦', id:'5'},
  {fabric:'棉布', color:'深海蓝', colorCode:'B-01', client:'华锦', id:'6'},
  {fabric:'棉布', colorCode:'CUSTOM-07', client:'华锦', id:'7'},
  {fabric:'棉布', client:'嘉禾', id:'8'},
]
const archive = () => import('../src/color-archive.js')

test('色样以品名、颜色、色号及客户区分，计数与下钻订单完全一致',async()=>{
  const {collectSamples, sampleKey} = await archive()
  const samples = collectSamples(orders)
  assert.equal(samples.length,6)
  const selected = samples.find(s => s.key === sampleKey(orders[0]))
  assert.equal(selected.count,2)
  assert.deepEqual(orders.filter(o => sampleKey(o) === selected.key).map(o=>o.id),['1','2'])
  assert.equal(samples.find(s=>s.colorCode==='CUSTOM-07').count,1)
})
test('按品名分组，并组合筛选客户、颜色及关键字',async()=>{
  const {collectSamples, groupSamples, colorKey} = await archive()
  const samples = collectSamples(orders)
  const groups = groupSamples(samples, {fabric:'棉布',client:'华锦',color:colorKey(orders[0]),query:'棉布 b-01 华锦'})
  assert.equal(groups.length,1)
  assert.deepEqual(groups[0].samples.map(s=>[s.fabric,s.color,s.client,s.count]),[['棉布','海蓝','华锦',2]])
  assert.equal(groupSamples(samples, {query:'不存在'}).length,0)
  assert.equal(groupSamples(samples, {}).length,2)
})
