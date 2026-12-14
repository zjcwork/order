import assert from 'node:assert/strict'
import test from 'node:test'
import {layoutGanttTasks,findDyeIdleIntervals} from '../src/production-gantt-layout.js'

test('consecutive vats stay on one row and their widths follow hours at every zoom',()=>{
  const tasks=[{id:'A',start:14,end:21},{id:'B',start:21,end:28},{id:'C',start:28,end:34}]
  for (const days of [1,2,3,7]) {
    const tracks=layoutGanttTasks(tasks,0,days*24,days*720)
    assert.equal(tracks.length,1)
    for (const item of tracks[0]) {
      assert.equal(item.left,item.op.start*30)
      assert.equal(item.width,(Math.min(item.op.end,days*24)-item.op.start)*30)
    }
    const [first,second]=tracks[0]
    assert.equal(first.left+first.width,second.left)
  }
})

test('a clipped card stays at its real boundary without shifting over the previous card',()=>{
  const [track]=layoutGanttTasks([{id:'A',start:20,end:27},{id:'B',start:27,end:34}],24,48,720)
  assert.deepEqual(track.map(({left,width})=>({left,width})),[{left:0,width:90},{left:90,width:210}])
  const [edge]=layoutGanttTasks([{id:'C',start:47,end:53}],24,48,720)
  assert.equal(edge[0].left,690)
  assert.equal(edge[0].width,30)
})

test('only actual overlapping times use a second track',()=>{
  const tracks=layoutGanttTasks([{id:'A',start:2,end:8},{id:'B',start:4,end:10},{id:'C',start:8,end:14}],0,24,720)
  assert.deepEqual(tracks.map(track=>track.map(item=>item.op.id)),[['A','C'],['B']])
})

test('idle intervals fill gaps between dye cards without marking occupied time', () => {
  const tasks = [
    {id: 'D', start: 11, end: 13},
    {id: 'A', start: 1, end: 7},
    {id: 'B', start: 4, end: 6},
    {id: 'C', start: 7, end: 9},
  ].map(task => ({...task, stage: 'dye', resourceId: 'D02'}))
  assert.deepEqual(findDyeIdleIntervals(tasks).map(({start,end}) => [start,end]), [[0,1],[9,11]])
})
