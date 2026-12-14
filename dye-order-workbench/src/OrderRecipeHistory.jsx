import React,{useMemo,useState} from 'react'
import {Button,Table,Tag} from 'antd'
import {relatedPriorOrder} from './order-management'
import {buildRecipeRegister} from './recipe-register'
import {RecipeTabs,rate,stamp} from './RecipeVersionDetail'
import './recipe-history.css'

export default function OrderRecipeHistory({row,rows}) {
  const versions=useMemo(()=>{
    const related=[row,...rows.filter(other=>relatedPriorOrder(row,other))]
    return buildRecipeRegister(related).flatMap(group=>group.versions.map(version=>({
      key:JSON.stringify([group.key,version.key]),group,version,
    })))
  },[row,rows])
  const [key,setKey]=useState(null)
  const [tab,setTab]=useState('materials')
  const selected=versions.find(item=>item.key===key) || versions[0]
  const columns=[
    {title:'配方版本',width:'30%',render:(_,item)=><div className="managed-version-name">
      <Button type="link" size="small" className="managed-order-link" aria-pressed={item===selected}
        onClick={()=>setKey(item.key)}>{item.group.number} {item.version.label}</Button>
      {item.version.available && <Tag color="green">当前可用</Tag>}
    </div>},
    {title:'确认人',width:'15%',render:(_,{version})=>version.confirmation?.by || (version.confirmation?.time?'—':'待确认')},
    {title:'确认时间',width:'25%',render:(_,{version})=>stamp(version.confirmation?.time)},
    {title:'回修率',width:'15%',align:'right',render:(_,{version})=>rate(version.reworkRate)},
    {title:'加料率',width:'15%',align:'right',render:(_,{version})=>rate(version.additionRate)},
  ]
  return <section className="managed-recipe-history" aria-label="配方履历">
    <Table className="managed-version-list" aria-label="配方版本" size="small" bordered tableLayout="fixed"
      rowKey="key" dataSource={versions} columns={columns} locale={{emptyText:'暂无配方版本'}}
      pagination={versions.length>8?{pageSize:8,showSizeChanger:false}:false}
      onRow={item=>({onClick:()=>setKey(item.key)})}
      rowClassName={item=>item===selected?'managed-version-selected':''}/>
    {selected && <section className="managed-version-detail" aria-label={selected.group.number}>
      <RecipeTabs embedded versions={selected.group.versions} version={selected.version} tab={tab} setTab={setTab}/>
    </section>}
  </section>
}
