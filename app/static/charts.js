const NS = 'http://www.w3.org/2000/svg';
const HOUR = 3600000;
const time = s => Date.parse(s.endsWith('Z') ? s : s + 'Z');
const label = s => new Date(time(s)).toLocaleString(undefined, {
  timeZone:'UTC', year:'numeric', month:'short', day:'numeric', hour:'2-digit', minute:'2-digit'
});

function curve(points) {
  let path='M'+points[0].join(',');
  const slopes=points.slice(1).map((p,i)=>(p[1]-points[i][1])/(p[0]-points[i][0]));
  const tangents=points.map((_,i)=>{
    if(i===0) return slopes[0] || 0;
    if(i===points.length-1) return slopes.at(-1) || 0;
    const a=slopes[i-1], b=slopes[i];
    return a*b>0 ? 2*a*b/(a+b) : 0;
  });
  for(let i=1;i<points.length;i++) {
    const [x0,y0]=points[i-1], [x1,y1]=points[i], dx=(x1-x0)/3;
    path+=' C'+(x0+dx)+','+(y0+tangents[i-1]*dx)+' '+(x1-dx)+','+(y1-tangents[i]*dx)+' '+x1+','+y1;
  }
  return path;
}

export function drawSeries(host, rows, {forecast=null, motion='', stepHours=1}={}) {
  if(!host || !host.clientWidth) return;
  host.replaceChildren();
  if(!rows.length) { host.textContent='No observations in this period.'; return; }
  const data=forecast ? [...rows,{timestamp:forecast.forecast_for,energy_kwh:forecast.predicted_energy_kwh,predicted:true}] : rows;
  const width=Math.max(220,host.clientWidth), height=matchMedia('(max-width: 760px)').matches ? 220 : 260;
  const left=47, right=14, top=17, bottom=34, plotH=height-top-bottom;
  const actualW=width-left-right-(forecast?20:0);
  const start=time(rows[0].timestamp), duration=Math.max(HOUR*stepHours,time(rows.at(-1).timestamp)-start);
  const max=Math.max(1,...data.map(d=>d.energy_kwh))*1.12;
  const x=i=>i===rows.length && forecast ? width-right : left+(time(data[i].timestamp)-start)/duration*actualW;
  const y=v=>top+plotH*(1-v/max);
  const svg=document.createElementNS(NS,'svg');
  svg.setAttribute('viewBox','0 0 '+width+' '+height);
  svg.setAttribute('aria-hidden','true');
  let markup='';
  for(let i=0;i<=4;i++) {
    const v=max*i/4, yy=y(v);
    markup+='<line x1="'+left+'" x2="'+(width-right)+'" y1="'+yy+'" y2="'+yy+'" stroke="var(--chart-grid)" stroke-dasharray="3 5"/>';
    markup+='<text x="'+(left-8)+'" y="'+(yy+4)+'" text-anchor="end">'+v.toFixed(1)+'</text>';
  }
  const ticks=Math.min(width<500?3:5,rows.length);
  for(let i=0;i<ticks;i++) {
    const index=ticks===1?0:Math.round(i*(rows.length-1)/(ticks-1));
    const d=new Date(time(rows[index].timestamp));
    const text=duration<=24*HOUR
      ? d.toLocaleTimeString(undefined,{timeZone:'UTC',hour:'2-digit',minute:'2-digit'})
      : d.toLocaleDateString(undefined,{timeZone:'UTC',month:'short',day:'numeric',...(duration>365*24*HOUR?{year:'2-digit'}:{})});
    markup+='<text x="'+x(index)+'" y="'+(height-8)+'" text-anchor="'+(i===0?'start':i===ticks-1?'end':'middle')+'">'+text+'</text>';
  }
  const segments=[];
  rows.forEach((d,i)=>{
    if(!i || time(d.timestamp)-time(rows[i-1].timestamp)>stepHours*HOUR*1.5) segments.push([]);
    segments.at(-1).push([x(i),y(d.energy_kwh)]);
  });
  const gradient=host.id+'-wash';
  markup+='<defs><linearGradient id="'+gradient+'" x1="0" y1="0" x2="0" y2="1"><stop stop-color="var(--brand-orange)" stop-opacity=".17"/><stop offset="1" stop-color="var(--brand-orange)" stop-opacity="0"/></linearGradient></defs>';
  for(const points of segments) {
    if(points.length===1) {
      markup+='<circle cx="'+points[0][0]+'" cy="'+points[0][1]+'" r="2.5" fill="var(--accent)"/>';
      continue;
    }
    const path=curve(points);
    const area=path+' L'+points.at(-1)[0]+','+(top+plotH)+' L'+points[0][0]+','+(top+plotH)+' Z';
    markup+='<path d="'+area+'" fill="url(#'+gradient+')"/>';
    markup+='<path class="chart-line '+(motion==='initial'?'draw':'')+'" pathLength="1" d="'+path+'" fill="none" stroke="var(--accent)" stroke-width="2.3" stroke-linecap="round" vector-effect="non-scaling-stroke"/>';
  }
  if(forecast) {
    const i=rows.length, xx=x(i), yy=y(forecast.predicted_energy_kwh);
    markup+='<g class="forecast-point '+(motion==='initial'?'reveal':'')+'"><line x1="'+x(i-1)+'" y1="'+y(rows.at(-1).energy_kwh)+'" x2="'+xx+'" y2="'+yy+'" stroke="var(--forecast)" stroke-dasharray="3 3"/><circle class="forecast-glow" cx="'+xx+'" cy="'+yy+'" r="8"/><circle cx="'+xx+'" cy="'+yy+'" r="4" fill="var(--forecast)" stroke="var(--surface)" stroke-width="1.5"/></g>';
  }
  markup+='<line class="chart-cursor-line" y1="'+top+'" y2="'+(top+plotH)+'" stroke="var(--muted)" stroke-dasharray="3 4"/><circle class="chart-cursor-dot" r="4" fill="var(--accent)" stroke="var(--surface)" stroke-width="2"/>';
  svg.innerHTML=markup; host.append(svg);
  const tip=document.createElement('div'); tip.className='chart-tooltip'; host.append(tip);
  const live=document.createElement('span'); live.className='sr-only'; live.setAttribute('role','status'); host.append(live);
  let selected=Math.max(0,Math.min(data.length-1,Number(host.dataset.selected ?? data.length-1)));
  function inspect(i,announce=false) {
    selected=Math.max(0,Math.min(data.length-1,i)); host.dataset.selected=String(selected);
    const xx=x(selected), yy=y(data[selected].energy_kwh);
    const line=svg.querySelector('.chart-cursor-line'), dot=svg.querySelector('.chart-cursor-dot');
    line.setAttribute('x1',xx); line.setAttribute('x2',xx); dot.setAttribute('cx',xx); dot.setAttribute('cy',yy);
    tip.textContent=(data[selected].predicted?'Forecast · ':'')+label(data[selected].timestamp)+' · '+data[selected].energy_kwh.toFixed(2)+' kWh';
    tip.style.left=Math.max(0,Math.min(host.clientWidth-tip.offsetWidth,xx+8))+'px'; tip.style.top='0px';
    if(announce) live.textContent=tip.textContent;
  }
  host.classList.remove('inspecting');
  svg.addEventListener('pointermove',event=>{
    const rect=svg.getBoundingClientRect(), px=(event.clientX-rect.left)/rect.width*width;
    let nearest=0;
    for(let i=1;i<data.length;i++) if(Math.abs(x(i)-px)<Math.abs(x(nearest)-px)) nearest=i;
    host.classList.add('inspecting'); inspect(nearest);
  });
  svg.addEventListener('pointerleave',()=>host.classList.remove('inspecting'));
  host.onfocus=()=>{host.classList.add('inspecting'); inspect(selected,true);};
  host.onblur=()=>host.classList.remove('inspecting');
  host.onkeydown=event=>{
    if(event.key==='ArrowLeft'||event.key==='ArrowRight') {
      event.preventDefault(); inspect(selected+(event.key==='ArrowRight'?1:-1),true);
    }
  };
  inspect(selected);
  if(motion==='range') svg.classList.add('chart-refresh');
}
