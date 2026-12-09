import React from 'react'
import {Button,Empty,Modal} from 'antd'
import './color-palette.css'

export default function ColorPaletteDialog({title='选择颜色',options,value,onChoose,onClose,disabled,allowClear=false}) {
  const footer=allowClear && value!==undefined
    ? <Button onClick={()=>onChoose(undefined)}>全部颜色</Button> : null
  return <Modal open centered width={820} footer={footer} title={title} onCancel={onClose}>
    {options.length ? <div className="color-palette-grid">{options.map(option=>
      <button type="button" key={option.value} className="color-palette-card" disabled={disabled}
        aria-pressed={value===option.value} onClick={()=>onChoose(option.value)}>
        <span className="color-palette-chip" style={{backgroundColor:option.shade || '#9ca2ac'}} aria-hidden="true"/>
        <span><strong>{option.name}</strong><small>{option.description}</small></span>
      </button>)}</div> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无颜色可选"/>}
  </Modal>
}
