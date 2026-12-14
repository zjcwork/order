import assert from 'node:assert/strict'
import test from 'node:test'
import {suggestChangeType, reviewDiff, reviewCards, filterReviewCards, reviewCardUpdate, resolveReview, reviewChangeRows} from '../src/production-review.js'

test('review queue filters both query fields and reflects saved approvals', () => {
  const [card] = reviewCards
  assert.equal(filterReviewCards(reviewCards, {number:'  y2606305801 ',mark:'阳光'}).length, 1)
  assert.equal(filterReviewCards(reviewCards, {number:card.number,mark:'不存在'}).length, 0)
  const values={'dry-temperature':'175','oil-speed':'33'}
  const time='2026-12-12T10:00:00'
  const details={type:'预定调整',reason:'调整温度和车速'}
  assert.equal(reviewCardUpdate(card,values,'approve',time),null)
  const update=reviewCardUpdate(card,{},'approve',time)
  assert.equal(update.status,'进行中')
  assert.equal(update.values['dry-temperature'],'170')
  assert.equal(reviewCardUpdate({...card,...update},{},'approve'),null)
  for(const current of [card,{...card,...update}]){
    assert.equal(reviewCardUpdate(current,values,'request',time,{reason:'调整'}),null)
    assert.equal(reviewCardUpdate(current,values,'request',time,{...details,reason:' '}),null)
    const pending=reviewCardUpdate(current,values,'request',time,details)
    assert.equal(reviewCardUpdate({...current,...pending},values,'request',time,details),null)
    const rows=record=>reviewChangeRows({[card.number]:record})
    const [row]=rows(pending)
    assert.equal(row.state,'待确认')
    assert.deepEqual(row.items.map(i=>[i.step,i.before,i.after]),[['烘干定型','170','175'],['上油定型','30','33']])
    const approved=resolveReview(pending,row,'确认',time)
    assert.equal(approved.values['dry-temperature'],'175')
    assert.equal(rows(approved)[0].items[1].confirmed,'33')
    assert.equal(resolveReview(approved,row,'确认',time),null)
    const kept=resolveReview(pending,row,'无需变更',time)
    assert.equal(kept.values,current.values)
    assert.equal(rows(kept)[0].items[0].confirmed,'170')
  }
})

test('change type follows edited parameters and ignores reverted values',()=>{
  const suggest=values=>suggestChangeType(reviewDiff(reviewCards[0],values))
  assert.equal(suggest({'dry-speed':'555'}),'预定调整')
  assert.equal(suggest({'oil-speed':'32'}),'后整理工艺调整')
  assert.equal(suggest({'dry-speed-product':'230'}),'客户品质调整')
  assert.equal(suggest({'oil-density':'58','dry-speed':'55'}),'助剂调整')
  assert.equal(suggest({'oil-silicone':'柔软硅油','oil-temperature':'175'}),'上油温度调整')
  assert.equal(suggest({'oil-temperature':'170','oil-softener':'亲水柔软剂'}),'助剂调整')
})

test('defects preserve pending review and never apply draft values',()=>{
  const card={...reviewCards[75],request:{time:'pending'}}
  assert.equal(reviewCardUpdate(card,{},'defect','now',{reason:' '}),null)
  const result=reviewCardUpdate(card,{'dry-speed':'99'},'defect','now',{reason:' 色差 '})
  assert.equal(result.defects[0].reason,'色差')
  assert.equal(result.request,card.request)
  assert.equal(result.values,card.values)
  assert.equal(result.status,'进行中')
})
