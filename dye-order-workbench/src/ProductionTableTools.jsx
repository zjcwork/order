import React from 'react'
import {Button,Checkbox,Popover,Tooltip} from 'antd'
import {FullscreenExitOutlined,FullscreenOutlined,ReloadOutlined,SettingOutlined,ColumnHeightOutlined} from '@ant-design/icons'
import './production-table-tools.css'

export default function ProductionTableTools({fields,expanded,onExpand,onRefresh,roomy,onDensity,hidden,onColumns}){
  const tool=(label,icon,onClick)=><Tooltip title={label}><Button type="text" size="small" aria-label={label} icon={icon} onClick={onClick}/></Tooltip>
  return <div className="work-tools">
    {tool(expanded?'退出全屏':'全屏',expanded?<FullscreenExitOutlined/>:<FullscreenOutlined/>,onExpand)}
    {tool('刷新',<ReloadOutlined/>,onRefresh)}
    {tool(roomy?'紧凑行高':'宽松行高',<ColumnHeightOutlined/>,onDensity)}
    <Popover trigger="click" placement="bottomRight" title="显示列" content={<div className="work-column-options">
      {fields.map(([title,key])=><Checkbox key={key} checked={!hidden.includes(key)} disabled={key==='number'}
        onChange={event=>onColumns(event.target.checked?hidden.filter(item=>item!==key):[...hidden,key])}>{title}</Checkbox>)}
      <Button type="link" size="small" onClick={()=>onColumns([])}>恢复默认</Button>
    </div>}><Button type="text" size="small" aria-label="列设置" icon={<SettingOutlined/>}/></Popover>
  </div>
}
