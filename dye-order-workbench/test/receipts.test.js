import test from 'node:test'
import assert from 'node:assert/strict'
import * as receipts from '../src/receipts.js'
import {receive, supplement} from '../src/warehouse.js'

const monday = '2026-11-30T03:00:00.000Z'
const tuesday = '2026-12-01T04:00:00.000Z'
const header = {type:'正常收货', sales:'许云', receiver:'陈工', team:'乙', client:'华锦'}
const line = {unit:'匹', rolls:4, meters:50, location:'A01'}

test('收货表单将匹数、米数和估算值四舍五入后保存并回显，选填空值保持为空', () => {
  const input = {...line,rolls:'9.6',meters:100.49,rollsPerPack:1.5,metersPerRoll:'120.4'}
  const [saved] = receipts.saveReceipt([], null, header, [receipts.roundReceiptEntry(input)], 'received', monday)
  assert.deepEqual([saved.quantity,saved.rolls,saved.meters,saved.rollsPerPack,saved.metersPerRoll],[10,10,100,2,120])
  assert.deepEqual(receipts.roundReceiptEntry(saved),saved)
  const blank = {rollsPerPack:null,metersPerRoll:'',length:1.25,yards:9.75}
  assert.deepEqual(receipts.roundReceiptEntry(blank),blank)
})

test('确认收货必须有客户，每个批次沿用收货客户并可修复旧单中的空客户', () => {
  for (const client of [undefined, '', '  ', '华锦纺织', '阿联666']) {
    assert.throws(() => receipts.saveReceipt([], null, {...header,client}, [line], 'received'), /客户/)
  }
  const rows = receipts.saveReceipt([], null, header, [line,line], 'received')
  assert.deepEqual(rows.map(row => row.client), [header.client,header.client])
  const legacy = [rows[0], {...rows[1], client:''}]
  const saved = receipts.saveReceipt(legacy, legacy, header, legacy, 'received')
  assert.equal(saved[1].client, header.client)
})

test('收货业务员合并模拟名单、已有业务员和历史收货姓名，并按姓名去重', () => {
  const lots = [{sales:' 朱建军 '}, {sales:'许云',receiver:'陈工'}, {sales:'许云'}, {sales:' '}]
  const names = receipts.receiptSalesNames(lots, ['林晓', ' 林晓 ', '任建明', undefined])
  assert.deepEqual(names, ['赵玉琴','朱建深','朱建军','项峰','高建海','陆建林','任建明','施建国','林晓','许云'])
})

test('收货和批次编号分别从当天各自最大序号接续', () => {
  const earlier = [{receipt:'IA2611300003', id:'B2611300012'}, {receipt:'IA2611290022', id:'B2611290034'}]
  assert.deepEqual(receipts.receiptNumbers(earlier, monday), {receipt:'IA2611300004', lotPrefix:'B261130', firstLotNumber:13})
  const [first, second, ...rest] = receipts.saveReceipt(earlier, null, header, [line, {unit:'米', meters:'8.125'}], 'received', monday)
  assert.deepEqual([first.receipt, second.receipt, first.id, second.id], ['IA2611300004', 'IA2611300004', 'B2611300013', 'B2611300014'])
  assert.deepEqual([first.quantity, second.quantity, second.receivedAt], [4, 8.125, monday])
  assert.deepEqual(rest, earlier)
})

test('待收货保留开单日期、允许缺量，确认只登记一次实际收货时间', () => {
  const pending = receipts.saveReceipt([], null, {sales:'许云'}, [], 'pending', monday)
  assert.deepEqual([pending[0].receiptStatus, pending[0].createdAt, pending[0].receivedAt], ['pending', monday, null])
  const confirmed = receipts.saveReceipt(pending, pending, header, [{id:pending[0].id, unit:'件', packs:'3', meters:60}], 'received', tuesday)
  assert.deepEqual([confirmed[0].receipt, confirmed[0].id, confirmed[0].createdAt, confirmed[0].receivedAt, confirmed[0].quantity],
    [pending[0].receipt, pending[0].id, monday, tuesday, 3])
  assert.equal(confirmed[0].receiptStatus, 'received')
  assert.throws(() => receipts.saveReceipt(confirmed, confirmed, header, confirmed, 'pending'))
  assert.throws(() => receipts.saveReceipt([], null, {type:'正常收货'}, [{unit:'匹', packaging:'匹装'}], 'pending'))
})

test('改为按米收货时只计米数，空白米数不会沿用旧匹数', () => {
  const previous = receive([], header, [{unit:'匹', quantity:8}], monday)
  const changed = {...previous[0], unit:'米'}
  assert.throws(() => receipts.saveReceipt(previous, previous, header, [changed], 'received', tuesday))
  const [next] = receipts.saveReceipt(previous, previous, header, [{...changed, meters:10}], 'received', tuesday)
  assert.equal(receipts.receiptQuantity(next), '10 米')
  assert.equal(next.quantity, 10)
  assert.equal(Object.hasOwn(next, 'yards'), false)
})

test('按件、按匹确认均须填正数米数，暂存可缺量', () => {
  for (const count of [{unit:'件',packs:2},{unit:'匹',rolls:3}]) {
    const draft=receipts.saveReceipt([],null,header,[count],'pending',monday)
    for (const meters of [undefined,0]) {
      assert.throws(()=>receipts.saveReceipt(draft,draft,header,[{...draft[0],meters}],'received',tuesday),/米数/)
    }
    assert.equal(receipts.saveReceipt(draft,draft,header,[{...draft[0],meters:12.5}],'received',tuesday)[0].meters,12.5)
  }
})

test('按行只登记当前单位的实收数量，切换单位不累计旧数量', () => {
  const draft=receipts.saveReceipt([],null,header,[
    {unit:'件',packs:2,rolls:9,meters:18}, {unit:'匹',packs:6,rolls:3,meters:20}, {unit:'米',packs:4,rolls:2,meters:11}
  ],'pending',monday)
  assert.deepEqual(draft.map(receipts.receiptQuantity),['2 件 / 18 米','3 匹 / 20 米','11 米'])
  const updated=receipts.saveReceipt(draft,draft,header,[{...draft[0],unit:'匹',rolls:4},draft[1],draft[2]],'received',tuesday)
  assert.deepEqual(updated.map(row=>row.quantity),[4,3,11])
  assert.equal(receipts.receiptTotals(updated),'7 匹 / 49 米')
})

test('100 码旧批次以 91.44 米收货后独立保留两种实收量，再切回码仍可保存', () => {
  const original = receive([], header, [{unit:'码', quantity:100}], monday)
  const meterReceipt = receipts.saveReceipt(original, original, header,
    [{...original[0], unit:'米', meters:91.44, quantity:91.44}], 'received', tuesday)
  const reopened = JSON.parse(JSON.stringify(meterReceipt))
  assert.deepEqual([reopened[0].quantity, reopened[0].yards], [91.44, 100])
  assert.equal(receipts.receiptQuantity(reopened[0]), '91.44 米 / 100 码')
  assert.equal(receipts.receiptTotals([...reopened, {unit:'码', quantity:20}]), '91.44 米 / 120 码')
  const [restored] = receipts.saveReceipt(reopened, reopened, header, [{...reopened[0], unit:'码'}], 'received', tuesday)
  assert.deepEqual([restored.quantity, restored.yards, restored.meters], [100, 100, 91.44])
})

test('码数可通过新字段和旧实收数量更正，也可以明确清除', () => {
  const legacy = receive([], header, [{unit:'码', quantity:100}], monday)
  const corrected = receipts.saveReceipt(legacy, legacy, header, [{id:legacy[0].id, quantity:95}], 'received', tuesday)
  assert.deepEqual([corrected[0].yards, corrected[0].quantity], [95,95])
  const [edited] = receipts.saveReceipt(corrected, corrected, header, [{...corrected[0], quantity:98}], 'received', tuesday)
  assert.deepEqual([edited.yards,edited.quantity], [98,98])
  const [revised] = receipts.saveReceipt([edited], [edited], header, [{...edited, yards:90}], 'received', tuesday)
  assert.deepEqual([revised.yards,revised.quantity], [90,90])
  const [cleared] = receipts.saveReceipt([revised], [revised], header,
    [{...revised, unit:'米', meters:15, yards:null}], 'received', tuesday)
  assert.equal(receipts.receiptQuantity(cleared), '15 米')
})

test('正式收货验证必填资料、单位和逐行有效实收量', () => {
  for (const key of ['type', 'sales', 'receiver', 'team']) {
    assert.throws(() => receipts.saveReceipt([], null, {...header, [key]:''}, [line], 'received'))
  }
  for (const invalid of [
    {unit:'箱', quantity:1}, {unit:'匹', rolls:0, quantity:10},
    {unit:'匹', rolls:'', quantity:10}, {unit:'码', yards:null, quantity:10},
    {unit:'米', meters:-1}, {unit:'米', meters:0.00001}, {unit:'匹', rolls:2, packs:-1},
  ]) assert.throws(() => receipts.saveReceipt([], null, header, [line, invalid], 'received'))
  assert.throws(() => receipts.saveReceipt([], null, header, [], 'received'))
})

test('旧码数和实收数可独立汇总，输入框清零不会复用之前的实收数量', () => {
  assert.equal(receipts.receiptQuantity({unit:'件', quantity:2, rolls:3, meters:18}), '2 件 / 3 匹 / 18 米')
  assert.equal(receipts.receiptQuantity({unit:'匹', rolls:null, quantity:8}), '—')
  assert.equal(receipts.receiptQuantity({unit:'米', meters:0, quantity:8}), '—')
  assert.equal(receipts.receiptTotals([
    {unit:'件', packs:2, quantity:2, rolls:3, meters:0.1}, {unit:'米', quantity:0.2}, {unit:'码', quantity:'9.5'},
  ]), '2 件 / 3 匹 / 0.3 米 / 9.5 码')
})

test('旧单编辑保留原收货时间、入库补充资料、退仓记录和其余批次的客户', () => {
  const [a, b] = receive([], header, [{unit:'码', quantity:5}, {unit:'匹', quantity:7}], monday)
  const before = [supplement(a,{fabric:'针织', width:160, weight:210}), supplement(b,{client:'阿联'})]
  const next = receipts.saveReceipt(before, before, header, [
    {id:a.id, note:'核对', storedAt:tuesday, fabric:'不覆盖', returns:[{}], receipt:'手工号'},
    {id:b.id, meters:35}, {unit:'米', meters:10},
  ], 'received', tuesday)
  assert.deepEqual(next.map(row => row.receivedAt), [monday, monday, monday])
  assert.deepEqual(next.map(row => row.quantity), [5, 7, 10])
  assert.deepEqual(next.map(row => row.id), [a.id,b.id,'B2612010001'])
  assert.deepEqual(next.map(row => row.receipt), [a.receipt,a.receipt,a.receipt])
  assert.deepEqual([next[0].fabric,next[0].width,next[0].weight,next[0].returns,next[0].storedAt], ['针织',160,210,[],undefined])
  assert.equal(next[1].client, '阿联')
  assert.throws(() => receipts.saveReceipt(before, before, header, before, 'pending'))
})

test('调换、移除、新增明细时保留原批次身份，新增批次不会冒用刚移除的批次号', () => {
  const original = receipts.saveReceipt([], null, header, [line,line,line], 'received', monday)
  const [a,b,c] = original
  const next = receipts.saveReceipt(original, original, header, [{id:b.id},{id:a.id},line], 'received', monday)
  assert.deepEqual(next.map(row => row.id), [b.id, a.id, 'B2611300004'])
  assert.equal(next.some(row => row.id === c.id), false)
  for (const bad of [[{id:a.id},{id:a.id}], [{id:'其他批次号'}]]) {
    assert.throws(() => receipts.saveReceipt(original, original, header, bad, 'received'))
  }
})

test('整单编辑和删除拒绝快照缺失、修改、行数变化和任何已入库批次', () => {
  const original = receipts.saveReceipt([], null, header, [line,line], 'received', monday)
  const [a,b] = original
  for (const live of [[a], [a,{...b,note:'已复核'}], [a,b,{...b,id:'额外批次'}]]) {
    assert.throws(() => receipts.saveReceipt(live, original, header, original, 'received'))
    assert.throws(() => receipts.deleteReceipt(live, original))
  }
  const stored = [a, {...b,storedAt:tuesday}]
  assert.throws(() => receipts.saveReceipt(stored, stored, header, [a], 'received'))
  assert.throws(() => receipts.deleteReceipt(stored, stored))
  const other = receipts.saveReceipt(original, null, header, [line], 'pending', tuesday)[0]
  assert.deepEqual(receipts.deleteReceipt([other,...original], original), [other])
})
