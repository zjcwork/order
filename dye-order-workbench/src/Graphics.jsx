import React, {useLayoutEffect, useRef} from 'react'

// Draw the warp and weft individually so the textile stays crisp at every display density.
function drawCloth(canvas) {
  const dpr=Math.min(window.devicePixelRatio || 1, 2)
  const w=600, h=178
  canvas.width=w*dpr; canvas.height=h*dpr
  const ctx=canvas.getContext('2d')
  if(!ctx) return
  ctx.scale(dpr,dpr)
  function cloth(layer){
    const point=(u,v)=>{
      const wave = Math.sin(u*6.0 - .65 + v*1.30 + layer*.58)
      const twist = Math.sin(u*7.0 + .5)
      return [
        12 + u*628 + v*(34 + 20*Math.sin(u*5.5)) - 15*layer,
        90 - u*30 + (v-.5)*(66+22*twist) + wave*(35+v*13) + Math.sin(u*12+v*.8)*8 + layer*30
      ]
    }
    for(let j=0;j<126;j++){
      const v=j/125
      ctx.beginPath()
      for(let i=0;i<=210;i++){const [x,y]=point(i/210,v); if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y)}
      const gradient=ctx.createLinearGradient(0,0,600,0)
      const hue=layer ? 237:232
      for(const [at,l] of [[0,70],[.22,52],[.39,39],[.54,60],[.66,72],[.81,45],[1,36]]){
        gradient.addColorStop(at,'hsl('+hue+' 67% '+(l+(v-.5)*8+(j%3===0?9:0)+(layer?8:0))+'%)')
      }
      ctx.strokeStyle=gradient;ctx.lineWidth=j%3===0 ? 1.12:1.32;ctx.stroke()
    }
    for(let i=0;i<=380;i++){
      ctx.beginPath()
      for(let j=0;j<=40;j++){const [x,y]=point(i/380,j/40);if(!j) ctx.moveTo(x,y);else ctx.lineTo(x,y)}
      ctx.strokeStyle=i%3===0?'rgba(255,255,255,.45)':'rgba(20,36,99,.22)';ctx.lineWidth=i%3===0?.52:.4;ctx.stroke()
    }
  }
  cloth(1);cloth(0)
}
export function FabricArt(){
  const ref=useRef(null)
  useLayoutEffect(()=>{drawCloth(ref.current)},[])
  return <div className="fabric-art" aria-hidden="true"><div className="art-grid"/><canvas ref={ref}/></div>
}
export function MiniChart({values,color}){
  const largest=Math.max(1,...values), smallest=Math.min(...values,0)
  const points=values.map((n,i)=>[2+i*13.4,29-((n-smallest)/(largest-smallest||1))*23])
  const path=points.reduce((line,[x,y],i)=>i===0?'M'+x+' '+y:line+' C'+(x-7)+' '+points[i-1][1]+' '+(x-5)+' '+y+' '+x+' '+y,'')
  return <svg viewBox="0 0 86 34" className="spark" aria-hidden="true"><defs><linearGradient id={'grad'+color.slice(1)} x1="0" y1="0" x2="0" y2="1"><stop stopColor={color} stopOpacity=".22"/><stop offset="1" stopColor={color} stopOpacity="0"/></linearGradient></defs><path d={path+' L82.4 34 L2 34Z'} fill={'url(#grad'+color.slice(1)+')'}/><path d={path} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round"/></svg>
}
export function Swatch({shade,large=false}){
  return <span aria-hidden="true" className={'swatch'+(large?' large':'')} style={{'--shade':shade||'#9ca2ac'}}/>
}
