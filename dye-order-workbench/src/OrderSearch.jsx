import React, {useState} from 'react'
import {Button,DatePicker,Drawer,Form,Input,Select,Space} from 'antd'
import {FilterOutlined,ReloadOutlined,SearchOutlined} from '@ant-design/icons'
import dayjs from 'dayjs'

const nameOptions=names=>names.map(name=>({value:name,label:name}))

export default function OrderSearch({value,onChange,onQuery,onReset,salesNames,customers,customersForSales,children}) {
  const [draft,setDraft]=useState(null)
  const processReview=Boolean(customersForSales)
  const activeFilters=[
    (value.start || value.end) && `报单日期 ${value.start || '不限'} 至 ${value.end || '不限'}`,
    value.sales && '业务员 '+value.sales,
    value.client && '客户 '+value.client,
  ].filter(Boolean)
  const changeDraft=(key,next)=>setDraft(previous=>({...previous,[key]:next}))
  const close=()=>setDraft(null)
  const apply=()=>{
    onQuery({...draft,term:value.term})
    close()
  }

  return <>
    <Form className="order-search order-filter-bar" role="search"
      aria-label={processReview?'工艺审核查询':'订单搜索与筛选'} onFinish={()=>onQuery(value)}>
      <Input className="order-keyword" prefix={<SearchOutlined aria-hidden="true"/>} allowClear
        aria-label="查询内容" placeholder="搜索订字或报色单号" value={value.term}
        onChange={event=>onChange({...value,term:event.target.value})}/>
      {children}
      <Button className="order-more-filters" icon={<FilterOutlined aria-hidden="true"/>}
        aria-haspopup="dialog" aria-expanded={Boolean(draft)} aria-label={`更多筛选，已应用 ${activeFilters.length} 项`}
        title={activeFilters.join(' · ') || '更多筛选'} onClick={()=>setDraft({...value})}>
        <span className="more-filter-text">更多筛选</span>
        {activeFilters.length>0 && <span className="filter-count">{activeFilters.length}</span>}
      </Button>
      <div className="query-actions">
        <Button type="primary" htmlType="submit">查询</Button>
        <Button type="text" aria-label="重置" title="重置" icon={<ReloadOutlined aria-hidden="true"/>}
          onClick={onReset}><span className="reset-text">重置</span></Button>
      </div>
    </Form>
    <Drawer title="更多筛选" open={Boolean(draft)} onClose={close} width="min(380px, 100vw)"
      footer={<Space><Button onClick={close}>取消</Button><Button type="primary" onClick={apply}>应用筛选</Button></Space>}
      styles={{footer:{textAlign:'right'}}}>
      {draft && <div className="order-advanced-fields">
        <div role="group" aria-label="报单日期"><span>报单日期</span>
          <div className="advanced-date-range">
            <DatePicker aria-label="报单开始日期" placeholder="开始日期" value={draft.start?dayjs(draft.start):null}
              disabledDate={date=>!!draft.end && date.isAfter(draft.end,'day')} onChange={(_,date)=>changeDraft('start',date)}/>
            <span>至</span>
            <DatePicker aria-label="报单结束日期" placeholder="结束日期" value={draft.end?dayjs(draft.end):null}
              disabledDate={date=>!!draft.start && date.isBefore(draft.start,'day')} onChange={(_,date)=>changeDraft('end',date)}/>
          </div>
        </div>
        <label><span>业务员</span><Select aria-label="业务员" placeholder="全部业务员" allowClear showSearch
          options={nameOptions(salesNames)} value={draft.sales}
          onChange={sales=>setDraft({...draft,sales,client:processReview?undefined:draft.client})}/></label>
        <label><span>客户</span><Select aria-label="客户" placeholder={processReview && !draft.sales?'请先选择业务员':'全部客户'}
          allowClear showSearch disabled={processReview && !draft.sales} value={draft.client} onChange={client=>changeDraft('client',client)}
          options={nameOptions(processReview?customersForSales(draft.sales):customers)}/></label>
      </div>}
    </Drawer>
  </>
}
