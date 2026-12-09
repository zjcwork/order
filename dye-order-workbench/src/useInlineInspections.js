import {useEffect,useRef,useState} from 'react'
import {prepareInlineInspection} from './inline-inspection.js'

const blank=row=>({order:row.order,fields:{width:null,ph:null,checks:{},note:''},errors:{}})
export default function useInlineInspections(rows,onSave,onSaveBatch) {
  const [drafts,setDrafts]=useState({})
  const [saving,setSaving]=useState(false)
  const lock=useRef(false)
  useEffect(()=>{
    const available=new Set(rows.map(row=>row.key))
    setDrafts(previous=>Object.keys(previous).some(key=>!available.has(key))
      ? Object.fromEntries(Object.entries(previous).filter(([key])=>available.has(key))) : previous)
  },[rows])
  function get(row) {
    const draft=drafts[row.key] || blank(row)
    const stale=draft.order!==row.order && JSON.stringify(draft.order)!==JSON.stringify(row.order)
    return {...draft,stale,errors:stale?{...draft.errors,save:'流程卡已更新，请重置后重新填写'}:draft.errors}
  }
  function update(row,key,value) {
    if(lock.current)return
    setDrafts(previous=>{
      const draft=previous[row.key] || blank(row)
      return {...previous,[row.key]:{...draft,fields:{...draft.fields,[key]:value},
        errors:{...draft.errors,[key]:undefined,save:undefined}}}
    })
  }
  function reset(row) {
    if(!lock.current)setDrafts(previous=>{const next={...previous};delete next[row.key];return next})
  }
  async function submit(selected,batch=false) {
    if(lock.current || !selected.length)return false
    const entries=selected.map(row=>({row,draft:get(row)}))
    const results=entries.map(({draft})=>draft.stale?{fields:null,errors:draft.errors}:prepareInlineInspection(draft.fields))
    setDrafts(previous=>{
      const next={...previous}
      entries.forEach(({row,draft},index)=>{next[row.key]={...draft,errors:results[index].errors}})
      return next
    })
    if(results.some(result=>!result.fields))return false
    lock.current=true
    setSaving(true)
    try {
      const saved=batch
        ? await onSaveBatch(entries.map(({draft})=>({order:draft.order})),results.map(result=>result.fields))
        : await onSave(entries[0].draft.order,results[0].fields)
      if(saved)setDrafts(previous=>{
        const next={...previous}
        entries.forEach(({row})=>delete next[row.key])
        return next
      })
      return Boolean(saved)
    } catch(error) {
      setDrafts(previous=>{
        const next={...previous}
        entries.forEach(({row,draft})=>{next[row.key]={...draft,errors:{save:error.message || '保存失败，请重试'}}})
        return next
      })
      return false
    } finally {lock.current=false;setSaving(false)}
  }
  return {get,update,reset,saving,save:row=>submit([row]),saveBatch:rows=>submit(rows,true)}
}
