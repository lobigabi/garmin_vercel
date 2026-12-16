const $ = s => document.querySelector(s);
const charts = {};
const fmtDate = s => s ? new Date(`${String(s).slice(0,10)}T12:00:00`).toLocaleDateString('hu-HU') : '—';
const num = (v, d=0) => Number.isFinite(Number(v)) ? Number(v) : d;
const fmtKm = m => (num(m)/1000).toLocaleString('hu-HU',{maximumFractionDigits:2})+' km';
const fmtDuration = sec => {
  sec=Math.max(0,Math.round(num(sec)));
  const h=Math.floor(sec/3600),m=Math.floor(sec%3600/60),s=sec%60;
  return h ? `${h} ó ${String(m).padStart(2,'0')} p ${String(s).padStart(2,'0')} mp` : `${m} p ${String(s).padStart(2,'0')} mp`;
};
const paceSeconds = speed => speed>0 ? 1000/speed : Infinity;
const fmtPace = speed => speed>0 ? (()=>{const sec=Math.round(paceSeconds(speed));return `${Math.floor(sec/60)}:${String(sec%60).padStart(2,'0')} /km`})() : '—';
function chart(id,label,labels,sets,type='line',extra={}){
  const el=document.getElementById(id); if(!el || !window.Chart) return;
  if(charts[id]) charts[id].destroy();
  charts[id]=new Chart(el,{type,data:{labels,datasets:sets.map(x=>({label:x.label,data:x.data,borderWidth:2,tension:.25,fill:false,pointRadius:type==='bar'?0:2,...(type==='bar'?{borderRadius:5}:{})}))},
    options:{responsive:true,maintainAspectRatio:true,plugins:{legend:{display:sets.length>1},...extra.plugins},scales:{y:{beginAtZero:false,...extra.y},...(extra.scales||{})}}});
}
const barValueLabels={id:'barValueLabels',afterDatasetsDraw(c){
  if(c.config.type!=='bar')return;
  const {ctx}=c;ctx.save();ctx.font='11px Segoe UI, Arial';ctx.fillStyle='#33424d';ctx.textAlign='center';ctx.textBaseline='bottom';
  c.data.datasets.forEach((ds,di)=>{const meta=c.getDatasetMeta(di);meta.data.forEach((bar,i)=>{const v=ds.data[i];if(v==null||!Number.isFinite(Number(v)))return;const text=Number(v).toLocaleString('hu-HU',{maximumFractionDigits:1});ctx.fillText(text,bar.x,bar.y-5);});});ctx.restore();
}};
if(window.Chart)Chart.register(barValueLabels);
function setCellRows(id,rows,emptyCols,emptyText='Nincs megjeleníthető adat.'){
  const body=document.getElementById(id); if(!body)return;
  body.replaceChildren();
  if(!rows.length){const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=emptyCols;td.textContent=emptyText;tr.append(td);body.append(tr);return;}
  rows.forEach(row=>{const tr=document.createElement('tr');row.forEach(value=>{const td=document.createElement('td');td.textContent=value??'—';tr.append(td)});body.append(tr)});
}
function getDaily(ds){const arr=ds.daily_summaries?.data;return Array.isArray(arr)?arr:[];}
function withinDays(date,days){const d=new Date(`${String(date).slice(0,10)}T23:59:59`);const cutoff=new Date();cutoff.setDate(cutoff.getDate()-days);return !Number.isNaN(+d)&&d>=cutoff;}
function renderHealth(ds){
  const daily=getDaily(ds).filter(x=>withinDays(x.calendarDate||x.date,21)).sort((a,b)=>(a.calendarDate||a.date).localeCompare(b.calendarDate||b.date));
  const dateOf=x=>String(x.date||x.calendarDate||'').slice(0,10);

  // Body Battery: show only the daily minimum and maximum. Some Garmin
  // responses provide these directly; otherwise derive them from the values array.
  const bbRows=(Array.isArray(ds.body_battery)?ds.body_battery:[])
    .map(x=>{
      const values=Array.isArray(x.bodyBatteryValuesArray)
        ? x.bodyBatteryValuesArray.map(v=>Array.isArray(v)?Number(v[1]):Number(v?.value)).filter(Number.isFinite)
        : [];
      const min=x.minValue??x.minimum??(values.length?Math.min(...values):null);
      const max=x.maxValue??x.maximum??(values.length?Math.max(...values):null);
      return {date:dateOf(x),min,max};
    })
    .filter(x=>x.date&&withinDays(x.date,21))
    .sort((a,b)=>a.date.localeCompare(b.date));
  const bbFallback=daily.map(x=>({date:dateOf(x),min:x.bodyBattery?.minValue??null,max:x.bodyBattery?.maxValue??null})).filter(x=>x.date);
  const bb=bbRows.length?bbRows:bbFallback;
  chart('bbChart','Body Battery',bb.map(x=>fmtDate(x.date)),[
    {label:'Minimum',data:bb.map(x=>x.min)},
    {label:'Maximum',data:bb.map(x=>x.max)}
  ]);

  const sleeps=Array.isArray(ds.sleep_summaries)?ds.sleep_summaries:[];
  const sleepRecent=sleeps.filter(x=>withinDays(x.calendarDate||x.date,21)).sort((a,b)=>(a.calendarDate||a.date||'').localeCompare(b.calendarDate||b.date||''));
  chart('sleepChart','Alvás pontszám',sleepRecent.map(x=>fmtDate(x.calendarDate||x.date)),[{label:'Alvás pontszám',data:sleepRecent.map(x=>x.sleepScores?.overall?.value??null)}]);

  const spo=(Array.isArray(ds.daily_spo2)?ds.daily_spo2:[])
    .map(x=>({date:dateOf(x),data:x.data||x}))
    .filter(x=>x.date&&withinDays(x.date,21))
    .sort((a,b)=>a.date.localeCompare(b.date));
  chart('spo2Chart','SpO₂',spo.map(x=>fmtDate(x.date)),[
    {label:'Átlag SpO₂',data:spo.map(x=>x.data.averageSpO2??x.data.averageSpO2Value??null)},
    {label:'Legalacsonyabb',data:spo.map(x=>x.data.lowestSpO2??x.data.lowestSpO2Value??null)}
  ]);

  const hr=(Array.isArray(ds.daily_heart_rate)?ds.daily_heart_rate:[])
    .map(x=>({date:dateOf(x),data:x.data||x}))
    .filter(x=>x.date&&withinDays(x.date,21))
    .sort((a,b)=>a.date.localeCompare(b.date));
  const hrFallback=daily.map(x=>({date:dateOf(x),data:{restingHeartRate:x.heartRate?.restingValue}})).filter(x=>x.date);
  const hrRows=hr.length?hr:hrFallback;
  chart('hrChart','Nyugalmi pulzus',hrRows.map(x=>fmtDate(x.date)),[
    {label:'Nyugalmi pulzus',data:hrRows.map(x=>x.data.restingHeartRate??x.data.restingValue??null)}
  ]);

  const vo2=(Array.isArray(ds.vo2_max)?ds.vo2_max:[]).map(x=>x.generic||x).filter(x=>(x.calendarDate||x.date)&&withinDays(x.calendarDate||x.date,365)).sort((a,b)=>(a.calendarDate||a.date).localeCompare(b.calendarDate||b.date));
  chart('vo2Chart','VO₂ max',vo2.map(x=>fmtDate(x.calendarDate||x.date)),[
    {label:'VO₂ max',data:vo2.map(x=>x.vo2MaxPreciseValue??x.vo2MaxValue??x.vo2Max??null)}
  ],'line',{y:{ticks:{stepSize:0.1,precision:1,callback:v=>Number(v).toLocaleString('hu-HU',{minimumFractionDigits:1,maximumFractionDigits:1})}}});

  const weights=(ds.weight?.dailyWeightSummaries||[]).map(x=>({date:x.summaryDate||x.calendarDate||x.date,weight:x.latestWeight?.weight??x.latestWeight?.weightInGrams??x.weight})).filter(x=>x.weight!=null&&x.date&&withinDays(x.date,365)).sort((a,b)=>a.date.localeCompare(b.date));
  chart('weightChart','Testsúly',weights.map(x=>fmtDate(x.date)),[
    {label:'Testsúly (kg)',data:weights.map(x=>num(x.weight)/1000)}
  ]);

  const hrv=Array.isArray(ds.hrv_summaries)?ds.hrv_summaries.filter(x=>withinDays(x.calendarDate||x.date,21)):[];
  chart('hrvChart','HRV',hrv.map(x=>fmtDate(x.calendarDate||x.date)),[
    {label:'HRV',data:hrv.map(x=>x.lastNightAvg??x.weeklyAvg??x.avg??null)}
  ]);
}
function activityDate(a){return (a.startTimeLocal||a.startTimeGMT||'').slice(0,10);}
function gearName(a){
  const candidates=[a.gearName,a.gear?.name,a.gear?.displayName,a.equipment?.name,a.equipmentName,a.shoeName,a.shoe?.name,a.gear?.[0]?.name];
  return candidates.find(x=>typeof x==='string'&&x.trim())||'—';
}
function renderRunning(ds){
  const all=Array.isArray(ds.activities)?ds.activities:[];
  const runs=all.filter(a=>['running','treadmill_running'].includes(a.activityType?.typeKey)||a.activityType?.parentTypeId===17)
    .sort((a,b)=>new Date(b.startTimeLocal||b.startTimeGMT)-new Date(a.startTimeLocal||a.startTimeGMT));
  const cutoff=new Date();cutoff.setFullYear(cutoff.getFullYear()-1);
  const yearRuns=runs.filter(a=>new Date(a.startTimeLocal||a.startTimeGMT)>=cutoff);
  const totalM=yearRuns.reduce((s,a)=>s+num(a.distance),0),totalSec=yearRuns.reduce((s,a)=>s+num(a.duration),0);
  const avgSpeed=totalSec>0?totalM/totalSec:0, stats=document.querySelectorAll('#running .stats strong');
  [fmtKm(totalM),String(yearRuns.length),fmtDuration(totalSec),fmtPace(avgSpeed)].forEach((v,i)=>{if(stats[i])stats[i].textContent=v});
  const byYear=new Map();
  runs.forEach(a=>{const year=activityDate(a).slice(0,4);if(!/^\d{4}$/.test(year))return;const entry=byYear.get(year)||{km:0,count:0};entry.km+=num(a.distance)/1000;entry.count++;byYear.set(year,entry)});
  const years=[...byYear].sort((a,b)=>a[0].localeCompare(b[0]));
  chart('annualKmChart','Éves futások kilométerei',years.map(x=>x[0]),[{label:'Kilométer',data:years.map(x=>+x[1].km.toFixed(1))}],'bar');
  chart('annualCountChart','Éves futások száma',years.map(x=>x[0]),[{label:'Futások',data:years.map(x=>x[1].count)}],'bar');
  const byWeek=new Map(),byMonth=new Map();
  yearRuns.forEach(a=>{const d=new Date(a.startTimeLocal||a.startTimeGMT);if(Number.isNaN(+d))return;const day=new Date(d);day.setHours(0,0,0,0);day.setDate(day.getDate()-((day.getDay()+6)%7));const wk=day.toISOString().slice(0,10);byWeek.set(wk,(byWeek.get(wk)||0)+num(a.distance)/1000);const mo=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;byMonth.set(mo,(byMonth.get(mo)||0)+num(a.distance)/1000)});
  const weeks=[...byWeek].sort((a,b)=>a[0].localeCompare(b[0])),months=[...byMonth].sort((a,b)=>a[0].localeCompare(b[0]));
  chart('weeklyChart','Heti km',weeks.map(x=>x[0]),[{label:'Kilométer',data:weeks.map(x=>+x[1].toFixed(1))}],'bar');
  chart('monthlyChart','Havi km',months.map(x=>x[0]),[{label:'Kilométer',data:months.map(x=>+x[1].toFixed(1))}],'bar');
  const recent=yearRuns.slice().reverse().slice(-60);
  chart('paceChart','Tempó',recent.map(a=>fmtDate(activityDate(a))),[{label:'Perc / km',data:recent.map(a=>a.averageSpeed>0?1000/a.averageSpeed/60:null)}]);
  const scatterEl=$('#paceHrChart'),scatterRows=yearRuns.filter(a=>a.averageSpeed>0&&a.averageHR>0);
  if(scatterEl&&window.Chart){if(charts.paceHrChart)charts.paceHrChart.destroy();charts.paceHrChart=new Chart(scatterEl,{type:'scatter',data:{datasets:[{label:'Pulzus és tempó',data:scatterRows.map(a=>({x:num(a.averageHR),y:1000/a.averageSpeed/60})),pointRadius:3}]},options:{responsive:true,plugins:{legend:{display:true}},scales:{x:{title:{display:true,text:'Átlagpulzus (bpm)'}},y:{title:{display:true,text:'Tempó (perc/km)'},reverse:false}}}})}
  setCellRows('activityRows',runs.slice(0,100).map(a=>[fmtDate(activityDate(a)),fmtKm(a.distance),fmtDuration(a.duration),fmtPace(a.averageSpeed),a.averageHR?`${Math.round(a.averageHR)} bpm`:'—']),5);
  const shoeData=Array.isArray(ds.gear)?ds.gear:Array.isArray(ds.gear_stats)?ds.gear_stats:[];
  const shoeRows=shoeData.filter(g=>g.isRunningGear!==false).map(g=>({name:g.name||g.gearName||g.displayName,first:g.firstUseDate||g.firstUsed||g.firstActivityDate,last:g.lastUseDate||g.lastUsed||g.lastActivityDate,meters:g.totalDistance??g.distance??g.totalDistanceInMeters})).filter(g=>g.name).sort((a,b)=>String(b.first||'').localeCompare(String(a.first||'')));
  setCellRows('shoeRows',shoeRows.map(g=>[g.name,fmtDate(g.first),fmtDate(g.last),g.meters!=null?fmtKm(g.meters):'—']),4,'A Garmin-adatok között jelenleg nincs lekérhető cipő-hozzárendelés.');
  const raceRuns=runs.filter(a=>a.eventType?.typeKey==='race');
  const raceRows=(min,max)=>raceRuns.filter(a=>num(a.distance)/1000>=min&&num(a.distance)/1000<=max).sort((a,b)=>paceSeconds(a.averageSpeed)-paceSeconds(b.averageSpeed)).map(a=>[
    fmtDate(activityDate(a)),a.activityName||'—',fmtKm(a.distance),fmtPace(a.averageSpeed),fmtDuration(a.duration),
    a.averageHR?`${Math.round(a.averageHR)} bpm`:'—',a.maxHR?`${Math.round(a.maxHR)} bpm`:'—',a.calories!=null?`${Math.round(a.calories)} kcal`:'—',a.elevationGain!=null?`${Math.round(a.elevationGain)} m`:'—',gearName(a)
  ]);
  setCellRows('halfMarathonRows',raceRows(20,22),10);
  setCellRows('marathonRows',raceRows(40,44),10);
}
async function api(path,opts={}){const r=await fetch(path,{credentials:'same-origin',headers:{'Content-Type':'application/json',...(opts.headers||{})},...opts});let j={};try{j=await r.json()}catch{}if(!r.ok)throw new Error(j.detail||'Hiba történt');return j;}
function showApp(){$('#login').hidden=true;$('#app').hidden=false;}
function showLogin(){$('#login').hidden=false;$('#app').hidden=true;}
async function loadData(){try{const d=await api('/api/data');if(!d.available){$('#dataNotice').textContent=d.message;$('#syncInfo').textContent='Még nincs szinkronizált Garmin-adat.';return;}const ds=d.datasets||{},names=Object.keys(ds),activityCount=Array.isArray(ds.activities)?ds.activities.length:0;$('#dataNotice').textContent=`Sikeres XML-betöltés · ${names.length} adatkör · ${activityCount} tevékenység. Utolsó frissítés: ${d.generatedAt||'—'}`;$('#syncInfo').textContent=`Utolsó szinkronizálás: ${d.generatedAt||'ismeretlen'}`;$('#footerStatus').textContent='Garmin XML betöltve';renderHealth(ds);renderRunning(ds);}catch(e){$('#dataNotice').textContent=e.message;$('#footerStatus').textContent='Adatbetöltési hiba';}}
$('#loginForm').addEventListener('submit',async e=>{e.preventDefault();$('#loginError').textContent='';try{await api('/api/login',{method:'POST',body:JSON.stringify({password:$('#password').value})});$('#password').value='';showApp();await loadData()}catch(err){$('#loginError').textContent=err.message}});
$('#logout').onclick=async()=>{await api('/api/logout',{method:'POST'});showLogin()};
document.querySelectorAll('.tab').forEach(b=>b.onclick=()=>{document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('active',x===b));document.querySelectorAll('.tab-panel').forEach(x=>x.hidden=x.id!==b.dataset.tab)});
$('#refresh').onclick=loadData;
async function check(){try{const s=await api('/api/status');if(s.authenticated){showApp();await loadData()}else showLogin()}catch(e){showLogin()}}
check();
