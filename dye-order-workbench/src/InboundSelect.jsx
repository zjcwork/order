import React, {useState} from 'react'
import {Select} from 'antd'
import {SearchOutlined} from '@ant-design/icons'

export default function InboundSelect({choices, allowNew=false, onChange, ...props}) {
  const [search,setSearch] = useState('')
  const term = search.trim()
  const matches = choices.filter(value=>value.toLowerCase().includes(term.toLowerCase()))
  if (allowNew && term && !matches.length) matches.push(term)
  return <Select {...props} showSearch searchValue={search} onSearch={setSearch} filterOption={false}
    suffixIcon={<SearchOutlined/>} listHeight={256} popupClassName="inbound-choice-menu"
    options={matches.map(value=>({value,label:value}))} notFoundContent="无匹配选项"
    onDropdownVisibleChange={open=>{if(!open)setSearch('')}}
    onChange={value=>{setSearch('');onChange?.(value)}}/>
}
