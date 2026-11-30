import React, {useEffect, useRef, useState} from 'react'
import {ArrowRightOutlined, ArrowUpOutlined, CaretRightOutlined, EditOutlined} from '@ant-design/icons'
import {gramsPerLinearMeter} from './warehouse'
import './fabric-specimen.css'

const W = 360, H = 216
const limit = (value, min, max) => Math.max(min, Math.min(max, value))

// A plain weave is a schematic. Only an explicit single English yarn count changes
// the illustrated thread size; other notations stay exactly as the operator entered them.
function threadPitch(notation) {
  const match = String(notation || '').trim().match(/^(?:Ne\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:Ne|S))$/i)
  const count = Number(match?.[1] || match?.[2])
  return count > 0 ? limit(6 * Math.sqrt(32 / count), 3.8, 10) : 6
}

function drawThread(ctx, startX, startY, endX, endY, width, lightness, tone) {
  ctx.strokeStyle = tone ? 'hsl('+tone+' '+(lightness-32)+'%)' : 'hsl(40 24% '+lightness+'%)'
  ctx.lineWidth = width
  ctx.beginPath()
  ctx.moveTo(startX,startY)
  ctx.lineTo(endX,endY)
  ctx.stroke()
}

function paintSwatch(warpCanvas, clothCanvas, pitchX, pitchY, markDirections) {
  const warp = warpCanvas.getContext('2d'), cloth = clothCanvas.getContext('2d')
  if (!warp || !cloth) return
  for (const ctx of [warp,cloth]) {
    ctx.setTransform(2,0,0,2,0,0)
    ctx.clearRect(0,0,W,H)
    ctx.lineCap='round'
  }
  const margin=7
  const warpTone=x=>markDirections && Math.abs(x-W*.34)<=pitchX*1.4 ? '232 53%' : undefined
  let column=0
  for (let x=margin;x<W-margin;x+=pitchX,column++) {
    const fringe=1.5+Math.sin(column*31)*1.3
    drawThread(warp,x,fringe,x,H-fringe,pitchX*.71,70+Math.sin(column*7)*5,warpTone(x))
    drawThread(warp,x-0.7,fringe,x-0.7,H-fringe,pitchX*.19,89,warpTone(x))
  }
  cloth.drawImage(warpCanvas,0,0,W,H)
  let row=0
  for (let y=margin;y<H-margin;y+=pitchY,row++) {
    const fringe=2+Math.sin(row*17)*1.5
    const weftTone=markDirections && Math.abs(y-H*.55)<=pitchY*1.4 ? '173 55%' : undefined
    drawThread(cloth,fringe,y,W-fringe,y,pitchY*.85,77+Math.sin(row*9)*3,weftTone)
    drawThread(cloth,fringe,y-0.7,W-fringe,y-0.7,pitchY*.27,91,weftTone)
    let column=0
    for (let x=margin;x<W-margin;x+=pitchX,column++) {
      if ((row+column)%2) continue
      drawThread(cloth,x,y-pitchY*.37,x,y+pitchY*.37,pitchX*.73,84+Math.sin(row+column*2)*3,warpTone(x))
      drawThread(cloth,x-.6,y-pitchY*.34,x-.6,y+pitchY*.32,pitchX*.21,94,warpTone(x))
    }
  }
}

export function SwatchCanvases({warpPitch,weftPitch,markDirections=false,onAnimationEnd}) {
  const warpCanvas=useRef(null),clothCanvas=useRef(null)
  useEffect(()=>{paintSwatch(warpCanvas.current,clothCanvas.current,warpPitch,weftPitch,markDirections)},[warpPitch,weftPitch,markDirections])
  return <>
    <canvas width={W*2} height={H*2} ref={warpCanvas} aria-hidden="true"/>
    <canvas className="woven-cloth" width={W*2} height={H*2} ref={clothCanvas} aria-hidden="true" onAnimationEnd={onAnimationEnd}/>
  </>
}

export function FiberDirectionDiagram({values,renderMissing,children}) {
  const detail=(key,value,fallback='—')=>String(value ?? '').trim() ? value : renderMissing?.(key) ?? fallback
  const previewRows=[
    [['fabric','品名',values.fabric?.trim()],['blend','总比例',values.blend]],
    [['weight','克重',values.weight>0 ? values.weight+' '+(values.weightUnit || 'g/m²') : null],
      ['sizing','浆料',values.sizing],['edge','丙纶边',values.edge]]
  ].map(row=>children ? row.filter(([, ,value])=>String(value ?? '').trim()) : row)
  return <figure className={'fiber-directions'+(children?' fiber-directions-editable':'')} aria-label="经纬向成分示意图">
    <div className="fiber-direction-stage">
      {previewRows.some(row=>row.length) && <div className="fiber-preview-values">
        {previewRows.map((row,index)=>row.length>0 && <ul key={index} className={index===0?'fiber-name-blend':undefined}>
          {row.map(([key,label,value])=><li key={key} className={key==='fabric'?'fiber-preview-name':undefined}>
            <span className="fiber-value-label">{label}：</span>{detail(key,value)}
          </li>)}
        </ul>)}
      </div>}
      <div className="fiber-direction-swatch">
        <SwatchCanvases warpPitch={4.5} weftPitch={6} markDirections/>
        <div className="fiber-annotation fiber-warp-note"><small><ArrowUpOutlined/> 经向成分</small><b>{detail('warp',values.warpComposition,'待选择')}</b></div>
        <div className="fiber-annotation fiber-weft-note"><small><ArrowRightOutlined/> 纬向成分</small><b>{detail('weft',values.weftComposition,'待选择')}</b></div>
        {(values.width>0 || renderMissing) && <div className="width-ruler fiber-width"><i/><span>白坯门幅 {values.width>0 ? values.width+' '+(values.widthUnit || 'cm') : renderMissing('width')}</span><i/></div>}
      </div>
    </div>
    {children && <figcaption className="fiber-specs">{children}</figcaption>}
  </figure>
}

export default function FabricSpecimen({values,onEdit}) {
  const [weaving,setWeaving]=useState(false)
  const warpPitch=threadPitch(values.warp), weftPitch=threadPitch(values.weft)
  const widthCm = values.width * (values.widthUnit==='英寸'?2.54:1)
  const displayWidth = widthCm>0 ? limit(78*Math.sqrt(widthCm/150),46,94) : 78
  const perMeter = gramsPerLinearMeter(values)
  const widthLabel = values.width>0 ? values.width+' '+values.widthUnit : '填写门幅'
  const weightLabel = values.weight>0 ? values.weight+' '+values.weightUnit : '填写克重'
  return <section className="specimen-card" aria-label="白坯布样预览">
    <header><div><small>平纹织造示意</small><h3>{values.fabric?.trim()||'白坯布样'}</h3></div>
      <button type="button" className="weave-play" disabled={weaving} onClick={()=>setWeaving(true)}><CaretRightOutlined/>{weaving?'织造中':'模拟织造'}</button></header>
    <div className="specimen-stage">
      <div className="sample-piece" style={{width:displayWidth+'%'}}>
        <div className={'sample-threads'+(weaving?' is-weaving':'')}>
          <SwatchCanvases warpPitch={warpPitch} weftPitch={weftPitch} onAnimationEnd={()=>setWeaving(false)}/>
          {weaving && <i className="weaving-edge" aria-hidden="true"/>}
        </div>
        <button type="button" className="width-ruler" aria-label={'编辑门幅 · '+widthLabel} onClick={()=>onEdit('width')}>
          <i/><span>{widthLabel}</span><i/></button>
      </div>
    </div>
    <div className="specimen-yarns">{[['warp','经纱',<ArrowUpOutlined/>],['weft','纬纱',<ArrowRightOutlined/>]].map(([key,title,icon])=>
      <button key={key} type="button" aria-label={'编辑'+title+'支数'} onClick={()=>onEdit(key)}>{icon}<span><small>{title}支数</small><b>{values[key]||'待填写'}</b></span><EditOutlined/></button>)}</div>
    <dl className="specimen-notes"><div><dt>布面克重</dt><dd><button type="button" onClick={()=>onEdit('weight')}>{weightLabel} <EditOutlined/></button></dd></div>
      <div><dt>成分构成</dt><dd><button type="button" onClick={()=>onEdit('composition')}>{values.composition||'填写成分'} <EditOutlined/></button></dd></div>
      {perMeter!==null&&<div><dt>每延米估重</dt><dd>{perMeter.toLocaleString('zh-CN',{maximumFractionDigits:4})} g</dd></div>}
    </dl>
  </section>
}
