import React,{useMemo} from 'react'
import {Empty,Modal} from 'antd'
import {buildOrderTracking} from './order-management'
import {buildRecipeRegister,findRecipeDetails} from './recipe-register'
import RecipeVersionDetail from './RecipeVersionDetail'
import './recipe-history.css'

export default function RecipeDetailsModal({number,orders,markForOrder,onClose}) {
  const {group,versionKey}=useMemo(()=>{
    if (!number) return {}
    const searchInfo=new Map(orders.map(order=>[order.id,{marks:markForOrder(order)}]))
    return findRecipeDetails(buildRecipeRegister(buildOrderTracking(orders,searchInfo)),number)
  },[number,orders,markForOrder])
  return <Modal open={Boolean(number)} title={'配方详情 · '+(number || '')} onCancel={onClose}
    width="min(1350px, calc(100vw - 48px))" footer={null} destroyOnHidden>
    {group ? <RecipeVersionDetail key={number} group={group} initialVersionKey={versionKey}/>
      : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无该配方的登记详情"/>}
  </Modal>
}
