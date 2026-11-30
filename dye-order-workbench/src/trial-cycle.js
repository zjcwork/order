// Older cards identify each completion in the order's append-only workflow history.
export function completionIndex(order) {
  return (order.history || []).findLastIndex(event =>
    event.cardId === order.card?.id && event.action === '登记带布完工')
}

export function currentInspection(order) {
  const card = order.card
  if (!card?.finishedAt || card.orderId !== order.id) return null
  const record = card.inspections?.at(-1)
  const round = record?.snapshot
  if (!round || record.supersededAt || round.cardId !== card.id ||
      round.finishedAt !== card.finishedAt || round.completionIndex !== completionIndex(order)) return null
  return record
}
