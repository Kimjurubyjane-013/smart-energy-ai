export function createProductViews({api,drawSeries,format,dateLabel}) {
  const $=id=>document.getElementById(id);
  let forecastData=null, consumptionData=null, consumptionLoaded=false, modelLoaded=false, request=0;
  const chartObserver=new ResizeObserver(entries=>{
    for(const entry of entries) if(entry.contentRect.width) redraw(entry.target.id);
  });
  chartObserver.observe($('forecast-chart'));
  chartObserver.observe($('consumption-chart'));
  function redraw(id) {
    if(id==='forecast-chart' && forecastData) drawSeries($(id),forecastData.rows,{forecast:forecastData.response});
    if(id==='consumption-chart' && consumptionData?.trend.length) {
      drawSeries($(id),consumptionData.trend,{stepHours:consumptionData.resolution==='daily_mean'?24:1});
    }
  }
  function renderDonut(rows) {
    const recent=rows.slice(-24).reduce((s,r)=>s+r.energy_kwh,0);
    const earlier=rows.slice(0,-24).reduce((s,r)=>s+r.energy_kwh,0);
    const total=recent+earlier, host=$('overview-donut');
    if(!total) {host.textContent='Consumption share unavailable for a zero total.'; return;}
    const share=recent/total*100;
    host.innerHTML='<div class="donut-ring"><svg viewBox="0 0 120 120" aria-hidden="true">'+
      '<defs><mask id="donut-reveal"><circle class="donut-mask" cx="60" cy="60" r="47" pathLength="100" fill="none" stroke="white" stroke-width="16" transform="rotate(-90 60 60)"/></mask></defs>'+
      '<circle cx="60" cy="60" r="47" fill="none" stroke="var(--donut-track)" stroke-width="13"/>'+
      '<circle class="donut-segment" cx="60" cy="60" r="47" pathLength="100" fill="none" stroke="var(--accent)" stroke-width="13" stroke-dasharray="'+share+' 100" transform="rotate(-90 60 60)" mask="url(#donut-reveal)"/></svg>'+
      '<strong>'+share.toFixed(1)+'%</strong></div><div class="donut-caption"><strong>Last 24h share</strong><span>Of 7-day observed consumption</span>'+
      '<span class="donut-key"><i></i>Last 24h · '+format(recent)+' kWh</span>'+
      '<span class="donut-key earlier"><i></i>Prior 144h · '+format(earlier)+' kWh</span></div>';
    host.setAttribute('aria-label','Last 24 hours: '+format(recent)+' kWh, prior 144 hours: '+format(earlier)+' kWh. '+share.toFixed(1)+' percent of the seven-day total.');
    host.setAttribute('role','img');
  }
  function clearForecast() {
    forecastData=null; $('result-content').hidden=true; $('result-empty').hidden=false;
    $('forecast-chart').replaceChildren();
    delete $('forecast-chart').dataset.selected;
  }
  function renderForecast(values,timestamp,response) {
    const end=Date.parse(timestamp+'Z');
    const rows=values.map((value,i)=>({
      timestamp:new Date(end-(values.length-1-i)*3600000).toISOString().slice(0,19),
      energy_kwh:value
    }));
    forecastData={rows,response};
    $('result-empty').hidden=true; $('result-content').hidden=false;
    $('result-value').textContent=format(response.predicted_energy_kwh)+' kWh';
    $('result-time').textContent='Forecast hour · '+dateLabel(response.forecast_for);
    const last=values.at(-1), delta=response.predicted_energy_kwh-last;
    $('result-last').textContent=format(last)+' kWh';
    $('result-delta').textContent=(delta>0?'+':'')+format(delta)+' kWh';
    delete $('forecast-chart').dataset.selected;
    drawSeries($('forecast-chart'),rows,{forecast:response,motion:'initial'});
  }
  function bars(host,items,maxValue=null) {
    host.replaceChildren();
    if(!items.length) {host.textContent='No observations available.'; return;}
    const max=maxValue ?? Math.max(...items.map(i=>i.value),0.001);
    for(const item of items) {
      const row=document.createElement('div'); row.className='profile-row';
      const name=document.createElement('span'); name.textContent=item.label;
      const track=document.createElement('div'); track.className='bar-track';
      const fill=document.createElement('div'); fill.className='bar-fill'; fill.style.width=(max?item.value/max*100:0)+'%'; track.append(fill);
      const value=document.createElement('span'); value.textContent=item.display ?? format(item.value)+' kWh';
      row.append(name,track,value); host.append(row);
    }
  }
  async function loadConsumption(start='',end='') {
    const token=++request, status=$('consumption-status');
    status.className='caption'; status.textContent='Loading historical observations…';
    try {
      const query=new URLSearchParams();
      if(start) query.set('start',start);
      if(end) query.set('end',end);
      const data=await api('/consumption-data'+(query.size?'?'+query:''));
      if(token!==request) return;
      consumptionLoaded=true; consumptionData=data;
      for(const id of ['date-start','date-end']) {
        $(id).min=data.bounds.start; $(id).max=data.bounds.end;
      }
      $('date-start').value=data.range.start; $('date-end').value=data.range.end;
      $('consumption-results').hidden=!data.count;
      status.textContent=data.count?data.count.toLocaleString()+' complete hourly observations':'No complete hours in the selected period.';
      if(!data.count) return;
      $('consumption-mean').textContent=format(data.mean_kwh)+' kWh';
      $('consumption-max').textContent=format(data.max_kwh)+' kWh';
      $('consumption-count').textContent=data.count.toLocaleString();
      $('consumption-resolution').textContent=data.resolution==='daily_mean'
        ? 'Daily mean hourly consumption · kWh' : 'Hourly observations · kWh';
      delete $('consumption-chart').dataset.selected;
      redraw('consumption-chart');
      bars($('hour-profile'),data.hourly_profile.map(d=>({label:String(d.hour).padStart(2,'0')+':00',value:d.mean_kwh})));
      const days=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
      bars($('weekday-profile'),data.weekday_profile.map(d=>({label:days[d.weekday],value:d.mean_kwh})));
      bars($('peak-hours'),data.peaks.map(d=>({label:dateLabel(d.timestamp),value:d.energy_kwh})));
    } catch(error) {
      if(token!==request) return;
      status.className='caption error'; status.textContent=error.message;
      $('consumption-results').hidden=true; consumptionLoaded=false;
    }
  }
  $('consumption-filter').addEventListener('submit',event=>{
    event.preventDefault();
    const start=$('date-start').value,end=$('date-end').value;
    if(start>end) { $('consumption-status').className='caption error'; $('consumption-status').textContent='From must be on or before Through.'; return; }
    void loadConsumption(start,end);
  });
  async function loadModel() {
    try {
      const data=await api('/model-insights');
      if(data.importance_type!=='gain') throw new Error('Feature importance is unavailable.');
      const max=Math.max(...data.features.map(d=>d.gain),0);
      bars($('feature-importance'),data.features.map(d=>({
        label:d.name,value:d.gain,display:d.gain.toLocaleString(undefined,{maximumSignificantDigits:5})
      })),max);
      modelLoaded=true;
    } catch(error) { $('feature-importance').textContent=error.message; modelLoaded=false; }
  }
  return {
    renderDonut,clearForecast,renderForecast,
    onView(name) {
      if(name==='consumption' && !consumptionLoaded) void loadConsumption();
      if(name==='model' && !modelLoaded) void loadModel();
      if(name==='forecast') requestAnimationFrame(()=>redraw('forecast-chart'));
      if(name==='consumption') requestAnimationFrame(()=>redraw('consumption-chart'));
    }
  };
}
