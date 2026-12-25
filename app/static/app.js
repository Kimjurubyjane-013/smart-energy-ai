import { drawSeries } from './charts.js';
import { createProductViews } from './product.js';
const $ = id => document.getElementById(id);
const icons = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.3"/><rect x="14" y="3" width="7" height="7" rx="1.3"/><rect x="3" y="14" width="7" height="7" rx="1.3"/><rect x="14" y="14" width="7" height="7" rx="1.3"/>',
  pulse: '<path d="M2 12h5l3-8 4 16 3-8h5"/>',
  activity: '<path d="M3 19V5m0 14h18M6 15l4-5 4 3 6-8"/>',
  bolt: '<path d="m13 2-9 13h7l-1 7 10-14h-7z"/>',
  layers: '<path d="m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5"/>',
  code: '<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-2-15-4 18"/>',
  panel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>'
};
document.querySelectorAll('[data-icon]').forEach(el => {
  el.innerHTML = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">' + icons[el.dataset.icon] + '</svg>';
});
$('overview-charts').append($('charts-template').content.cloneNode(true));
let sample = [], observations = [], range = 24, currentForecast = null, inputRevision = 0;
let chartForecast = null, chartWidth = 0, activeView = '';
const format = n => Number(n).toFixed(2);
const dateLabel = s => new Date(s).toLocaleString(undefined, {year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
const shortDate = s => new Date(s).toLocaleDateString(undefined, {month:'short',day:'numeric'});
const themeButton=$('theme-toggle');
const themeIcons={
  light:'<svg class="icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2"/></svg>',
  dark:'<svg class="icon" viewBox="0 0 24 24"><path d="M20 15.5A9 9 0 0 1 8.5 4 9 9 0 1 0 20 15.5z"/></svg>'
};
function syncTheme() {
  const next=document.documentElement.dataset.theme==='light'?'dark':'light';
  const label='Switch to '+next+' theme';
  themeButton.setAttribute('aria-label',label); themeButton.title=label;
  $('theme-label').textContent=next==='light'?'Light theme':'Dark theme';
  $('theme-icon').innerHTML=themeIcons[next];
  document.querySelector('meta[name="theme-color"]').content=next==='light'?'#17130F':'#FFF9EF';
}
themeButton.addEventListener('click',()=>{
  const theme=document.documentElement.dataset.theme==='light'?'dark':'light';
  document.documentElement.dataset.theme=theme;
  try { localStorage.setItem('energy-theme',theme); } catch {}
  syncTheme();
});
syncTheme();
async function api(path, payload) {
  let response;
  try {
    response=await fetch(path, payload ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)} : {});
  } catch {
    throw new Error('Cannot reach the API. Please try again.');
  }
  const data = await response.json();
  if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'The API could not process this request.');
  return data;
}
function setMetric(id, value) {
  $(id).innerHTML = format(value) + ' <small>kWh</small>';
}
function drawChart(motion='') {
  const actual=observations.slice(-range);
  if(actual.length) {
    $('history-range').textContent='Hourly observations · kWh · '+shortDate(actual[0].timestamp)+' – '+dateLabel(actual.at(-1).timestamp);
    $('forecast-legend').hidden=!chartForecast;
  }
  drawSeries($('history-chart'),actual,{forecast:chartForecast,motion});
}
function renderOverview() {
  const latest=observations.at(-1);
  if (!latest) return;
  setMetric('latest-value',latest.energy_kwh);
  $('latest-time').textContent=dateLabel(latest.timestamp);
  setMetric('average-value',observations.slice(-24).reduce((s,d)=>s+d.energy_kwh,0)/24);
  product.renderDonut(observations);
  if (currentForecast) {
    setMetric('next-value',currentForecast.predicted_energy_kwh);
    $('next-time').textContent=dateLabel(currentForecast.forecast_for);
  }
  drawChart();
}
function payloadFrom(rows) {
  return {last_observation_timestamp:rows.at(-1).timestamp,recent_energy_kwh:rows.map(d=>d.energy_kwh)};
}
function comparison(actual,predicted,timestamp) {
  const host=$('comparison-chart'); host.replaceChildren();
  $('comparison-time').textContent='Historical one-hour comparison · '+dateLabel(timestamp);
  const max=Math.max(actual,predicted,0.001);
  for (const [label,value,cls] of [['Actual',actual,''],['Predicted',predicted,'predicted']]) {
    const row=document.createElement('div'); row.className='bar-row';
    const name=document.createElement('span'); name.textContent=label;
    const track=document.createElement('div'); track.className='bar-track';
    const fill=document.createElement('div'); fill.className='bar-fill '+cls;
    fill.style.width=value/max*100+'%'; track.append(fill);
    const val=document.createElement('span'); val.textContent=format(value)+' kWh';
    row.append(name,track,val); host.append(row);
  }
}
function countReadings() {
  const parts=$('readings').value.trim().split(/[\s,]+/).filter(Boolean);
  $('reading-count').textContent=parts.length+' / 168 readings';
  return parts;
}
function restoreSample() {
  if (sample.length<168) return;
  const rows=sample.slice(-168);
  $('timestamp').value=rows.at(-1).timestamp.slice(0,16);
  $('readings').value=rows.map(d=>String(d.energy_kwh)).join(', ');
  countReadings();
}
$('readings').addEventListener('input',countReadings);
$('reset-sample').addEventListener('click',restoreSample);
for (const id of ['readings','timestamp']) $(id).addEventListener('input',()=>{
  inputRevision++; product.clearForecast();
  if(!$('submit-forecast').disabled) $('form-result').textContent='';
});
$('reset-sample').addEventListener('click',()=>{
  inputRevision++; product.clearForecast(); $('form-result').textContent='';
});
document.querySelectorAll('[data-range]').forEach(button=>button.addEventListener('click',()=>{
  range=Number(button.dataset.range);
  $('history-chart').dataset.selected=String(range-1);
  document.querySelectorAll('[data-range]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
  drawChart('range');
}));
$('forecast-form').addEventListener('submit',async event=>{
  event.preventDefault();
  const result=$('form-result'), button=$('submit-forecast');
  const parts=countReadings(), values=parts.map(Number), timestamp=$('timestamp').value;
  const revision=inputRevision;
  product.clearForecast();
  result.className='form-result';
  if (parts.length!==168||values.some(v=>!Number.isFinite(v)||v<0)||!timestamp||!timestamp.endsWith(':00')) {
    result.classList.add('error'); result.textContent='Enter an exact hour and 168 nonnegative, finite readings.'; return;
  }
  button.disabled=true; result.innerHTML='<span class="loading-spinner"></span> Generating forecast…';
  try {
    const response=await api('/predict-from-history',{last_observation_timestamp:timestamp+':00',recent_energy_kwh:values});
    if(revision!==inputRevision) {
      result.textContent='Inputs changed while forecasting. Generate again.'; return;
    }
    result.classList.add('success');
    result.textContent='Forecast for '+dateLabel(response.forecast_for)+' · '+format(response.predicted_energy_kwh)+' kWh';
    product.renderForecast(values,timestamp,response);
    if(matchMedia('(max-width: 900px)').matches) {
      const output=$('forecast-output');
      output.focus({preventScroll:true});
      output.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
    }
    currentForecast=response;
    setMetric('next-value',response.predicted_energy_kwh);
    $('next-time').textContent=dateLabel(response.forecast_for);
    const matches=observations.length===168 && timestamp===observations.at(-1).timestamp.slice(0,16) &&
      values.every((v,i)=>v===observations[i].energy_kwh);
    if (matches && !chartForecast) { chartForecast=response; drawChart(); }
    $('forecast-legend-label').textContent=matches?'Next-hour forecast':'Sample forecast';
    $('notice').textContent=matches?'Forecast generated from the displayed observations.':'Latest forecast uses custom inputs. The chart retains the bundled sample and its forecast.';
  } catch(error) { result.classList.add('error'); result.textContent=error.message; }
  finally { button.disabled=false; }
});

const views = {
  overview:'Overview', forecast:'Forecast', consumption:'Consumption', model:'Model Insights'
};
const shell=$('app-shell'), toggle=$('sidebar-toggle'), mobileToggle=$('mobile-toggle'), mobile=matchMedia('(max-width: 760px)');
const product=createProductViews({api,drawSeries,format,dateLabel});
let drawerOpen=false, collapsed=false;
function setDrawer(open, restoreFocus=true) {
  drawerOpen=open && mobile.matches;
  shell.classList.toggle('drawer-open',drawerOpen);
  $('drawer-backdrop').hidden=!drawerOpen;
  document.querySelector('.main-shell').inert=drawerOpen;
  toggle.setAttribute('aria-expanded',String(!collapsed));
  toggle.setAttribute('aria-label',collapsed ? 'Expand sidebar' : 'Collapse sidebar');
  toggle.title=collapsed ? 'Expand sidebar' : 'Collapse sidebar';
  mobileToggle.setAttribute('aria-expanded',String(drawerOpen));
  mobileToggle.setAttribute('aria-label',drawerOpen ? 'Close navigation' : 'Open navigation');
  if(drawerOpen) $('sidebar').querySelector('.nav-link').focus();
  else if(restoreFocus && mobile.matches) mobileToggle.focus();
}
function updateShell() {
  shell.classList.toggle('collapsed',collapsed && !mobile.matches);
  setDrawer(false,false);
}
toggle.addEventListener('click',()=>{
    collapsed=!collapsed;
    shell.classList.toggle('collapsed',collapsed);
    toggle.setAttribute('aria-expanded',String(!collapsed));
    toggle.setAttribute('aria-label',collapsed?'Expand sidebar':'Collapse sidebar');
    toggle.title=collapsed?'Expand sidebar':'Collapse sidebar';
});
mobileToggle.addEventListener('click',()=>setDrawer(!drawerOpen));
$('drawer-close').addEventListener('click',()=>setDrawer(false));
$('drawer-backdrop').addEventListener('click',()=>setDrawer(false));
mobile.addEventListener('change',updateShell);
document.addEventListener('keydown',event=>{
  if(!drawerOpen) return;
  if(event.key==='Escape') { event.preventDefault(); setDrawer(false); }
  if(event.key==='Tab') {
    const items=[...$('sidebar').querySelectorAll('button, a[href]')].filter(el=>el.getClientRects().length);
    if(event.shiftKey && document.activeElement===items[0]) { event.preventDefault(); items.at(-1).focus(); }
    else if(!event.shiftKey && document.activeElement===items.at(-1)) { event.preventDefault(); items[0].focus(); }
  }
});
function showView(name, focus=false) {
  if(!Object.hasOwn(views,name)) name='overview';
  const changed=activeView!==name;
  activeView=name;
  document.querySelectorAll('.view').forEach(view=>{
    view.hidden=view.id!==name;
    view.classList.toggle('enter',view.id===name && changed);
  });
  document.querySelectorAll('[data-view]').forEach(link=>{
    const current=link.dataset.view===name;
    link.classList.toggle('active',current);
    if(current) link.setAttribute('aria-current','page'); else link.removeAttribute('aria-current');
  });
  $('current-page').textContent=views[name];
  product.onView(name);
  if(drawerOpen) setDrawer(false,false);
  if(changed) window.scrollTo({top:0,behavior:'instant'});
  if(focus) {
    const heading=$(name).querySelector('h1');
    heading.tabIndex=-1; heading.focus({preventScroll:true});
  }
  requestAnimationFrame(()=>drawChart());
}
window.addEventListener('hashchange',()=>{
  const name=location.hash.slice(1);
  if(Object.hasOwn(views,name)) showView(name,true);
});
document.querySelectorAll('[data-view]').forEach(link=>link.addEventListener('click',()=>{
  if(drawerOpen) setDrawer(false,false);
  if(link.dataset.view===activeView) showView(activeView,true);
}));
updateShell();
showView(Object.hasOwn(views,location.hash.slice(1)) ? location.hash.slice(1) : 'overview');
const resizeObserver=new ResizeObserver(entries=>{
  const width=entries[0].contentRect.width;
  if(width && width!==chartWidth) {
    chartWidth=width;
    requestAnimationFrame(()=>drawChart());
  }
});
resizeObserver.observe($('history-chart'));

async function start() {
  try {
    const data=await api('/dashboard-data'); sample=data.observations;
    if(sample.length<169) throw new Error('A continuous historical sample is unavailable.');
    observations=sample.slice(-168); $('history-chart').dataset.selected='23'; restoreSample(); renderOverview();
    $('notice').textContent='Bundled household observations · historical sample';
    const backtest=api('/predict-from-history',payloadFrom(sample.slice(0,168))).then(p=>{
      comparison(sample.at(-1).energy_kwh,p.predicted_energy_kwh,sample.at(-1).timestamp);
    }).catch(()=>{ $('comparison-chart').textContent='Historical comparison unavailable.'; });
    const forecast=api('/predict-from-history',payloadFrom(observations)).then(p=>{
      if(currentForecast) return;
      currentForecast=p; chartForecast=p; renderOverview();
      drawChart('initial');
    }).catch(()=>{ $('next-time').textContent='Forecast unavailable'; });
    await Promise.all([backtest,forecast]);
  } catch(error) {
    $('notice').className='notice error'; $('notice').textContent=error.message;
    $('history-chart').textContent='Historical data unavailable.';
    $('next-time').textContent='Forecast unavailable';
    $('comparison-chart').textContent='Historical comparison unavailable.';
    $('reset-sample').disabled=true;
  }
}
start();
