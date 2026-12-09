export function orderDetailRow(open, busy) {
  return {
    className:'order-detail-row',tabIndex:busy?-1:0,
    onClick:event=>{
      if (busy || !event.currentTarget.contains(event.target)) return
      if (event.target.closest('button,a,input,select,textarea,label,[role="button"],[role="combobox"],.ant-select,.ant-input-number,.ant-table-selection-column,.order-plan-inputs,.order-plan-field,.trial-requirement-control')) return
      open()
    },
    onKeyDown:event=>{
      if (!busy && event.target===event.currentTarget && event.key==='Enter') open()
    },
  }
}
