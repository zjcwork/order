// Card screens use the selected card with the order's shared fields and history.
// Keep the parent reference out of serialized records.
const parent = Symbol('trial card order')

export const owningOrder = view => view[parent] || view

export function trialCardView(order, cardId) {
  if (!cardId) return order
  if (order.card?.id === cardId) return {...order,[parent]:order}
  const entry = order.additionalTrials?.find(item=>item.card.id===cardId)
  if (!entry) throw new Error('找不到该订单的带布卡')
  return {...order,card:entry.card,review:entry.review,trialNotice:entry.trialNotice,[parent]:order}
}

export function trialCardViews(order) {
  return [trialCardView(order,order.card?.id),
    ...(order.additionalTrials || []).map(entry=>trialCardView(order,entry.card.id))]
}

export function updateSelectedTrial(order, selected, change) {
  if (!selected?.[parent]) return change(order)
  const cardId = selected.card.id
  const view = trialCardView(order,cardId)
  const next = change(view)
  if (next===view) return order
  if (order.card?.id===cardId) {
    const {[parent]:source,...updated} = next
    return updated
  }
  return {...order,history:next.history,additionalTrials:order.additionalTrials.map(entry=>
    entry.card.id===cardId ? {...entry,card:next.card,review:next.review} : entry)}
}
