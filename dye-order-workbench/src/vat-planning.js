import {gramsPerLinearMeter} from './warehouse.js'

const demoVats=[
  {name:'小缸',maxKg:100,bath:'1:10'},
  {name:'中缸',maxKg:300,bath:'1:8'},
  {name:'大缸',maxKg:Infinity,bath:'1:6'},
]
const positive=value=>Number.isFinite(value) && value>0
const validVats=value=>Number.isInteger(value) && value>0
const reportedTotal=line=>line.colorRolls ?? ({米:line.reportedMeters,匹:line.reportedRolls}[line.colorQtyUnit])

function metersPerRoll(order,line) {
  if(positive(line.reportedMeters) && positive(line.reportedRolls)) return line.reportedMeters/line.reportedRolls
  if(positive(order.metersPerRoll)) return order.metersPerRoll
  const lots=order.reportLots || []
  const rate=lots[0]?.metersPerRoll
  return positive(rate) && lots.every(lot=>lot.metersPerRoll===rate) ? rate : null
}

export function planVatLines(order,lines) {
  const grams=gramsPerLinearMeter({width:order.width,widthUnit:order.widthUnit || 'cm',
    weight:order.weight,weightUnit:order.weightUnit || 'g/m²'})
  // Older orders have a total in kg and same-unit quantities per colour.
  const sharedUnit=lines[0]?.colorQtyUnit
  const canApportion=(order.qtyUnit || 'kg')==='kg' && positive(order.qty) &&
    lines.every(row=>row.colorQtyUnit===sharedUnit && positive(reportedTotal(row)))
  const kgPerUnit=canApportion ? order.qty/lines.reduce((sum,row)=>sum+reportedTotal(row),0) : null
  return lines.map(line=>{
    const vats=line.vats ?? line.colorVats
    const rolls=line.rolls ?? reportedTotal(line)
    const unit=line.planQtyUnit
    let unitKg
    if(unit==='kg') unitKg=1
    else if(grams) {
      const meters={米:1,码:0.9144,匹:metersPerRoll(order,line)}[unit]
      if(positive(meters)) unitKg=meters*grams/1000
    }
    if(!unitKg && unit===sharedUnit) unitKg=kgPerUnit
    const ready=validVats(vats) && positive(rolls)
    const estimated=ready && positive(unitKg) ? Number((rolls*unitKg/vats).toFixed(2)) : null
    const vatWeight=line.vatWeight ?? (positive(estimated)?estimated:null)
    const vatType=line.vatType || (ready && positive(vatWeight) ? demoVats.find(rule=>vatWeight<=rule.maxKg)?.name : null)
    const recommended=ready && positive(vatWeight) && vatType ? demoVats.find(rule=>rule.name===vatType)?.bath : null
    return {...line,vats,rolls,vatType,vatWeight,recommendedBath:recommended,bathRaw:line.bathRaw || recommended}
  })
}

export function displayPlanBath(line) {
  if(!validVats(line.vats) || !positive(line.rolls) || !line.vatType || !positive(line.vatWeight)) return null
  if(line.bathResult) return line.bathResult
  return line.recommendedBath || (/^1\s*[:：]\s*\d+(?:\.\d+)?$/.test(line.bathRaw||'') ? line.bathRaw : null)
}

export function dependentVatFields(key) {
  if(key==='rolls' || key==='vats') return ['vatWeight','vatType']
  return key==='vatWeight' ? ['vatType'] : []
}
