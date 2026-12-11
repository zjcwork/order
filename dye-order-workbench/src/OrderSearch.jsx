import React from 'react'
import {Button,DatePicker,Form,Input,Select} from 'antd'
import dayjs from 'dayjs'

export default function OrderSearch({value,onChange,onQuery,onReset,label='订单搜索与筛选',children,salesNames,customerNames}) {
  const change=(key,next)=>onChange({...value,[key]:next})

  return <Form className="order-search order-filter-bar" role="search"
    aria-label={label} onFinish={()=>onQuery(value)}>
    <label className="query-field order-keyword"><span>查询内容</span>
      <Input allowClear aria-label="查询内容" placeholder="搜索订字或报色单号" value={value.term}
        onChange={event=>change('term',event.target.value)}/>
    </label>
    {children}
    <div className="query-field query-dates" role="group" aria-label="报单日期"><span>报单日期</span>
      <DatePicker aria-label="报单开始日期" placeholder="开始日期" value={value.start?dayjs(value.start):null}
        disabledDate={date=>!!value.end && date.isAfter(value.end,'day')} onChange={(_,date)=>change('start',date)}/>
      <DatePicker aria-label="报单结束日期" placeholder="结束日期" value={value.end?dayjs(value.end):null}
        disabledDate={date=>!!value.start && date.isBefore(value.start,'day')} onChange={(_,date)=>change('end',date)}/>
    </div>
    {salesNames && <label className="query-field"><span>业务员</span>
      <Select aria-label="业务员" allowClear showSearch placeholder="全部" value={value.sales}
        options={salesNames.map(name=>({value:name,label:name}))} onChange={next=>change('sales',next)}/>
    </label>}
    {customerNames && <label className="query-field"><span>客户</span>
      <Select aria-label="客户" allowClear showSearch placeholder="全部" value={value.client}
        options={customerNames.map(name=>({value:name,label:name}))} onChange={next=>change('client',next)}/>
    </label>}
    <div className="query-actions">
      <Button type="primary" htmlType="submit">查询</Button>
      <Button onClick={onReset}>重置</Button>
    </div>
  </Form>
}
