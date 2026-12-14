// The card itself is the time bar. Text must never lengthen or shift its interval.
export function layoutGanttTasks(tasks,windowStart,windowEnd,timelineWidth) {
  const pixelsPerHour=timelineWidth/(windowEnd-windowStart)
  const tracks=[]
  for (const op of [...tasks].filter(op=>op.end>windowStart && op.start<windowEnd)
    .sort((a,b)=>a.start-b.start || a.end-b.end)) {
    const left=(Math.max(windowStart,op.start)-windowStart)*pixelsPerHour
    const width=(Math.min(windowEnd,op.end)-Math.max(windowStart,op.start))*pixelsPerHour
    const item={op,left,width}
    const track=tracks.find(track=>track.at(-1).op.end<=op.start)
    if (track) track.push(item)
    else tracks.push([item])
  }
  return tracks.length?tracks:[[]]
}

export function findDyeIdleIntervals(tasks, runningUntil = []) {
  const occupiedUntil = new Map(runningUntil)
  const intervals = []
  const dyeTasks = tasks.filter(task => task.stage === 'dye').sort((a,b) => a.start - b.start)
  for (const {id, resourceId, start, end} of dyeTasks) {
    const previousEnd = occupiedUntil.get(resourceId) ?? 0
    if (start > previousEnd) {
      intervals.push({operationId: id, resourceId, start: previousEnd, end: start})
    }
    occupiedUntil.set(resourceId, Math.max(previousEnd, end))
  }
  return intervals
}
