import test from 'node:test'
import assert from 'node:assert/strict'
import {trialCardDetailRows,trialCardHistory} from '../src/trial-card-details.js'
import {trialCardView} from '../src/trial-card-context.js'

test('流程卡详情保留成品指标和额外实际参数，缺失实际值不以设定值替代',()=>{
  const card={owner:'负责人',steps:[{name:'预定型',parameters:[
    {label:'温度(±2°C)',setting:'205',finishedItem:'落布门幅',finishedSetting:'150'},
    {label:'车速',setting:'30'},
  ],actual:'温度 201℃，落布门幅 149 cm，硅油 5 g/L',by:'操作人'}]}
  const before=structuredClone(card)
  const rows=trialCardDetailRows(card)
  assert.deepEqual(rows.map(row=>[row.label,row.setting,row.actual]),[
    ['温度(±2°C)','205','201'],['落布门幅(±1.5cm)','150','149'],['车速(±2m/min)','30',''],['硅油(g/L)','','5'],
  ])
  assert.deepEqual(rows.map(row=>row.span),[4,0,0,0])
  assert.equal(rows[0].operator,'操作人')
  assert.equal(rows[0].owner,'负责人')
  assert.equal(rows[0].startedAt,undefined)
  assert.deepEqual(card,before)
})

test('详情按选中的附加卡读取工艺及记录，不串入同订单其他卡',()=>{
  const order={card:{id:'T1',steps:[{name:'冷堆',planned:'8 小时'}]},
    additionalTrials:[{card:{id:'T2',steps:[{name:'平蒸',planned:'温度 100℃'}]}}],
    history:[{action:'订单确认'},{cardId:'T1',action:'开卡'},{cardId:'T2',action:'开卡'},{cardId:'T2',action:'执行工序'}]}
  const selected=trialCardView(order,'T2')
  assert.deepEqual(trialCardHistory(selected).map(event=>event.action),['开卡','执行工序'])
  assert.equal(trialCardDetailRows(selected.card)[0].name,'平蒸')
  assert.deepEqual(trialCardHistory({}),[])
  assert.deepEqual(trialCardDetailRows({}),[])
})
