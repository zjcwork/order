import test from 'node:test'
import assert from 'node:assert/strict'
import {trialDifferenceRows} from '../src/trial-differences.js'

test('异常参数按名称配对，省略单位并保留零值、缺项和工艺说明',()=>{
  const rows=trialDifferenceRows({
    planned:'温度 205℃，车速：80 m/min，落布门幅 150 cm，单面',
    actual:'落布门幅 148 cm；温度 205℃；浓度 0 g/L；双面',
  })
  assert.deepEqual(rows,[
    {label:'车速(±2)',planned:'80',actual:undefined},
    {label:'浓度(±5)',planned:undefined,actual:'0'},
    {label:'落布门幅(±1.5)',planned:'150',actual:'148'},
    {label:'工艺说明',planned:'单面',actual:'双面'},
  ])
})

test('仅显示不同项目，隐藏相同参数、双方缺项和单位写法差异',()=>{
  assert.deepEqual(trialDifferenceRows({planned:'车速 55，落布门幅 157',actual:'车速 58，落布门幅 157'}),[
    {label:'车速(±2)',planned:'55',actual:'58'},
  ])
  assert.deepEqual(trialDifferenceRows({planned:'温度205℃，车速30 m/min',actual:'温度205摄氏度，车速30米/分钟'}),[])
  assert.deepEqual(trialDifferenceRows({planned:'温度 -',actual:'温度 -'}),[])
  assert.deepEqual(trialDifferenceRows({planned:'按来样处理',actual:'按来样处理'}),[])
})

test('数值范围、小数和正负号保留，中文计量单位也可省略',()=>{
  const rows=trialDifferenceRows({
    planned:'温度 -2 °C，车速 30～35 米/分钟，浓度 2.5%，落布门幅 145.5 厘米',
    actual:'温度 +3℃，车速 36 m/min，浓度 3.2%，落布门幅 146 cm',
  })
  assert.deepEqual(rows.map(({planned,actual})=>[planned,actual]),[
    ['-2','+3'],['30～35','36'],['2.5','3.2'],['145.5','146'],
  ])
})

test('自由工艺中的计量值省略单位，保留工艺名称和浴比',()=>{
  const [row]=trialDifferenceRows({planned:'保温 30 分钟，浴比 1:8',actual:'保温 35 分钟，浴比 1:10'})
  assert.equal(row.planned,'保温 30，浴比 1:8')
  assert.equal(row.actual,'保温 35，浴比 1:10')
})

test('旧卡的自由文本按设定和实际原样显示',()=>{
  const text={planned:'水洗，柔软定型',actual:'水洗，二次定型'}
  assert.deepEqual(trialDifferenceRows(text),[{label:'',...text}])
})
