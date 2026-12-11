import React from 'react'
import {Button,Descriptions,Modal,Table} from 'antd'
import dayjs from 'dayjs'
import {stockMovements} from './warehouse'
import {stockAgeDays} from './stock-query'
import {receiptQuantity} from './receipts'

export default function StockDetail({lot,orders,onClose}) {
  const movements=stockMovements(lot,orders)
  const quantity=value=>value+' '+lot.unit
  const fabric=[
    ['坯布批次',lot.id],['订字',lot.mark],['库位',lot.location],
    ['收货数量',receiptQuantity(lot)],['收货单位',lot.unit],['包装方式',lot.packaging],
    ['门幅',lot.width && lot.width+' '+(lot.widthUnit || 'cm')],
    ['克重',lot.weight && lot.weight+' '+(lot.weightUnit || 'g/m²')],['规格',lot.spec]
  ]
  const stock=[
    ['库存数量',quantity(movements.at(-1)?.remaining ?? 0)],
    ['在库天数',stockAgeDays(lot.receivedAt || lot.storedAt)+' 天']
  ]
  const columns=[
    {title:'序号',dataIndex:'sequence',width:60},
    {title:'坯布批次',key:'batch',render:()=>lot.id},
    {title:'时间',dataIndex:'at',width:180,render:at=>dayjs(at).format('YYYY-MM-DD HH:mm:ss')},
    {title:'库存变动',dataIndex:'change',render:value=>(value>0?'+':'')+quantity(value)},
    {title:'结余',dataIndex:'remaining',render:quantity},
    {title:'类型',dataIndex:'type'}
  ]
  return <Modal open centered title="详情" width={1000} className="stock-detail-modal" onCancel={onClose}
    footer={<Button type="primary" onClick={onClose}>关闭</Button>}>
    {[['坯布信息',fabric],['库存信息',stock]].map(([heading,fields])=>
      <section key={heading}><h3>{heading}</h3><Descriptions size="small" column={{xs:1,sm:2,md:3}}
        items={fields.map(([label,value])=>({key:label,label,children:value || '—'}))}/></section>)}
    <section><h3>库存变动明细</h3><Table bordered size="small" rowKey="sequence" columns={columns}
      dataSource={movements} pagination={false} scroll={{x:680}}/></section>
  </Modal>
}
