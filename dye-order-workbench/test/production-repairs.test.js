import test from 'node:test'
import assert from 'node:assert/strict'
import dayjs from 'dayjs'
import {createRepair,demoRepairs,filterRepairs,processRepair,readRepairs,repairStates} from '../src/production-repairs.js'
import {workCards,workSteps} from '../src/work-cards.js'

const rows=demoRepairs()
const all={keyword:'',number:'',dates:null}
test('回修列表按照工卡、订字或色号和创建日期组合过滤，包含首尾日期',()=>{
  assert.deepEqual(repairStates.map(state=>rows.filter(item=>item.state===state).length),[1,4,6,4])
  assert.equal(new Set(rows.map(item=>item.id)).size,rows.length)
  const day=dayjs('2026-10-29')
  for(const keyword of [' 芹王ae ','薄荷']) {
    assert.deepEqual(filterRepairs(rows,{keyword,number:' y26063068 ',dates:[day,day]}),[rows[0]])
  }
  assert.deepEqual(filterRepairs(rows,{...all,dates:[day.add(1,'day'),day.add(2,'day')]}),[])
  assert.equal(filterRepairs(rows,all).length,15)
})
test('申请回修保留来源卡的工艺，不良和发起人不能为空',()=>{
  const card=workCards()[1]
  assert.throws(()=>createRepair(card,{initiator:'周岚',defect:'  '}))
  assert.throws(()=>createRepair(card,{initiator:'',defect:'色差'}))
  const row=createRepair(card,{initiator:' 沈悦 ',defect:' 色差 '})
  assert.equal(row.initiator,'沈悦')
  assert.equal(row.defect,'色差')
  assert.equal(row.state,'未开始')
  assert.deepEqual(workSteps(row.card),workSteps(card))
})
test('复样、带布、去处理可以记录进度，确认回修后保留全部处理记录',()=>{
  const original=rows[0]
  assert.throws(()=>processRepair(original,'去处理'))
  assert.throws(()=>processRepair(original,'完成回修'))
  for(const action of ['复样','带布','去处理']){
    const active=processRepair(original,action,{step:'定型',note:' 检查门幅 '})
    assert.equal(active.state,'处理中')
    assert.equal(active.history[0].progress,action==='去处理'?'定型回修中':action+'中')
    const done=processRepair(active,'完成回修',{note:'复检合格'})
    assert.equal(done.state,'已回修')
    assert.deepEqual(done.history.map(entry=>entry.note),['检查门幅','复检合格'])
    assert.throws(()=>processRepair(done,'无需回修'))
  }
  assert.equal(original.history.length,0)
})
test('未开始与处理中均可记录无需回修，处理后禁止重复提交',()=>{
  for(const row of rows.slice(0,2)){
    const resolved=processRepair(row,'无需回修',{note:'符合要求'})
    assert.equal(resolved.state,'无需回修')
    assert.throws(()=>processRepair(resolved,'去处理',{step:'平洗'}))
  }
})
test('刷新后仍可查看回修记录的工艺详情与计产时间',()=>{
  const saved=readRepairs({getItem:()=>JSON.stringify(rows)})
  assert.deepEqual(workSteps(saved[0].card),workSteps(rows[0].card))
  assert.deepEqual(saved[2].history,rows[2].history)
})
