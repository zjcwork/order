import React from 'react'
import {Button,DatePicker,Form,Input,Select} from 'antd'
import {SearchOutlined} from '@ant-design/icons'
import dayjs from 'dayjs'

export default function OrderSearch({value,onChange,onQuery,onReset,salesNames,customers,processReview=false}) {
  const change=(key,next)=>onChange({...value,[key]:next})
  const options=names=>names.map(name=>({value:name,label:name}))
  return <Form className="order-search" role="search"
    aria-label={processReview?'工艺审核查询':'订单搜索与筛选'} onFinish={onQuery}>
    <label className="query-field"><span>查询内容</span>
      <Input prefix={<SearchOutlined aria-hidden="true"/>} value={value.term} onChange={event=>change('term',event.target.value)} allowClear placeholder="搜索订字/报色单号" aria-label="查询内容"/>
    </label>
    <div className="query-field query-dates" role="group" aria-label="报单日期"><span>报单日期</span>
      <DatePicker aria-label="报单开始日期" placeholder="开始日期" value={value.start?dayjs(value.start):null}
        disabledDate={date=>!!value.end && date.isAfter(value.end,'day')} onChange={(_,date)=>change('start',date)}/>
      <span className="query-range-separator" aria-hidden="true">至</span>
      <DatePicker aria-label="报单结束日期" placeholder="结束日期" value={value.end?dayjs(value.end):null}
        disabledDate={date=>!!value.start && date.isBefore(value.start,'day')} onChange={(_,date)=>change('end',date)}/>
    </div>
    <label className="query-field"><span>业务员</span><Select aria-label="业务员" placeholder="全部" allowClear showSearch
      options={options(salesNames)} value={value.sales} onChange={name=>change('sales',name)}/></label>
    <label className="query-field"><span>客户</span><Select aria-label="客户" placeholder="全部" allowClear showSearch disabled={processReview && !value.sales}
      options={options(customers)} value={value.client} onChange={name=>change('client',name)}/></label>
    <div className="query-actions"><Button type="primary" htmlType="submit">查询</Button><Button onClick={onReset}>重置</Button></div>
  </Form>
}
