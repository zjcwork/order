import React,{useMemo} from 'react'
import {relatedPriorOrder} from './order-management'
import {RecipeRegister} from './RecipeHistoryBoard'

export default function OrderRecipeHistory({row,rows}) {
  const related=useMemo(()=>[row,...rows.filter(other=>relatedPriorOrder(row,other))],[row,rows])
  return <RecipeRegister rows={related} embedded/>
}
