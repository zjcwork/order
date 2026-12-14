export const planningTaskStyles = {
  normal:{label:'正常',fill:'#e6f4ea',ink:'#256342'},
  abnormal:{label:'异常',fill:'#fde8e7',ink:'#a53430'},
  planned:{label:'计划',fill:'#edf0f4',ink:'#4c596c'},
}

export function planningTaskStatuses(tasks,batches,emptyIntervals) {
  const batchesById=new Map(batches.map(batch=>[batch.id,batch]))
  const afterEmpty=new Set()
  const dyeTasks=tasks.filter(task=>task.stage==='dye').sort((a,b)=>a.start-b.start || a.end-b.end)
  for (const interval of emptyIntervals) {
    const next=dyeTasks.find(task=>task.resourceId===interval.resourceId && task.start>=interval.end)
    if (next) afterEmpty.add(next.id)
  }
  return new Map(tasks.map(task=>{
    const batch=batchesById.get(task.batchId)
    const number=task.cardNumber || batch?.cardNumber || batch?.flowCardNumber || ''
    const state=/^pd/i.test(number.trim())?'planned':afterEmpty.has(task.id)?'abnormal':'normal'
    return [task.id,state]
  }))
}
