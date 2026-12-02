const parameters = [
  ['温度','±2'], ['车速','±2'], ['浓度','±5'], ['落布门幅','±1.5'],
]

// Only change the comparison text. Process records retain their original units.
const measurementUnit = /(\d)[ \t]*(?:[米m]\s*[/／]\s*(?:分钟|分|min)|(?:克|g)\s*[/／]\s*(?:升|l)|(?:升|l)\s*[/／]\s*(?:小时|h)|摄氏度|℃|°\s*C|厘米|公分|cm|分钟|小时|[%％])(?![a-z\d/])/gi

function splitParameters(record = '') {
  const values = new Map()
  const notes = []
  for (const part of record.split(/[,，;；\n]+/).map(text=>text.trim()).filter(Boolean)) {
    const match = part.match(/^(温度|车速|浓度|落布门幅)\s*[:：=]?\s*([+-]?\d.*|[-—])$/)
    if (match && !values.has(match[1])) values.set(match[1],match[2])
    else notes.push(part)
  }
  return {values,notes}
}

export function trialDifferenceRows(step) {
  const planned = step.planned?.replace(measurementUnit,'$1')
  const actual = step.actual?.replace(measurementUnit,'$1')
  const plan = splitParameters(planned)
  const result = splitParameters(actual)
  const rows = !plan.values.size && !result.values.size ? [{label:'',planned,actual}] : parameters.map(([name,tolerance])=>({
    label:name+'('+tolerance+')', planned:plan.values.get(name), actual:result.values.get(name),
  }))
  if ((plan.values.size || result.values.size) && (plan.notes.length || result.notes.length)) {
    rows.push({label:'工艺说明',planned:plan.notes.join('，'),actual:result.notes.join('，')})
  }
  return rows.filter(row=>(row.planned || '-')!==(row.actual || '-'))
}
