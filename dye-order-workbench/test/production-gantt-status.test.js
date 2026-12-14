import assert from 'node:assert/strict'
import test from 'node:test'
import {planningTaskStatuses} from '../src/production-gantt-status.js'

test('only the first dye task after an empty-vat interval is abnormal on the same machine',()=>{
  const tasks=[
    {id:'later',resourceId:'D1',stage:'dye',start:13,end:19},
    {id:'first',resourceId:'D1',stage:'dye',start:7,end:13},
    {id:'before',resourceId:'D1',stage:'dye',start:0,end:6},
    {id:'other',resourceId:'D2',stage:'dye',start:7,end:13},
  ]
  const states=planningTaskStatuses(tasks,[],[{resourceId:'D1',start:6,end:7}])
  assert.equal(states.get('first'),'abnormal')
  assert.equal(states.get('later'),'normal')
  assert.equal(states.get('before'),'normal')
  assert.equal(states.get('other'),'normal')
})

test('PD card numbers use plan gray regardless of casing or a preceding empty-vat interval',()=>{
  const tasks=[
    {id:'a',batchId:'A',resourceId:'D1',stage:'dye',start:2,end:8},
    {id:'b',batchId:'B',resourceId:'D2',stage:'dye',start:2,end:8,cardNumber:'pd261214002'},
    {id:'c',batchId:'A',resourceId:'D3',stage:'dye',start:2,end:8,cardNumber:'Y261214003'},
  ]
  const batches=[{id:'A',flowCardNumber:'PD261214001'}]
  const states=planningTaskStatuses(tasks,batches,[{resourceId:'D1',start:1,end:2}])
  assert.equal(states.get('a'),'planned')
  assert.equal(states.get('b'),'planned')
  assert.equal(states.get('c'),'normal')
})
