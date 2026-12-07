const VARS={orp_mv:{label:'Potencial de óxido-reducción (ORP)',unit:'mV',color:'#875d9d'},tds_ppm:{label:'Sólidos disueltos totales (TDS)',unit:'ppm',color:'#59727d'},ph:{label:'pH',unit:'pH',color:'#006d77'},conductividad_us_cm:{label:'Conductividad eléctrica',unit:'µS/cm',color:'#178da0'},temperatura_agua_c:{label:'Temperatura del agua',unit:'°C',color:'#e58b35'},oxigeno_disuelto_mg_l:{label:'Oxígeno disuelto',unit:'mg/L',color:'#3f72af'},distancia_agua_m:{label:'Distancia al agua',unit:'m',color:'#176e9a'},profundidad_m:{label:'Profundidad',unit:'m',color:'#006d77'},temperatura_aire_c:{label:'Temperatura del aire',unit:'°C',color:'#e58b35'},humedad_aire_pct:{label:'Humedad del aire',unit:'%',color:'#748fb4'},temperatura_sistema_c:{label:'Temperatura del sistema',unit:'°C',color:'#875d9d'},voltaje_v:{label:'Voltaje',unit:'V',color:'#b88916'},senal_csq:{label:'Señal celular',unit:'CSQ',color:'#59727d'}};
const API='https://api-sensores.cmasccp.cl/listarDatosEstructuradosV2';
const LIVE_FIELDS={
 'AGUA':{ph:'ENV-20-pH [pH ambiental (pH)]',conductividad_us_cm:'ENV-20-EC-K1.0 [Electroconductividad (uS/cm)]',temperatura_agua_c:'DS18B20 [Grados celcius (°C)]',oxigeno_disuelto_mg_l:'ENV-40-DOX [Oxígeno Disuelto (mg/L)]',temperatura_sistema_c:'DS3231 [Grados celcius (°C)]',voltaje_v:'Divisor de Voltaje [Voltaje (V)]',senal_csq:'SIM7600G [Intensidad señal telefónica (Adimensional)]'},
 'URA':{ph:'CWT-BL-PH(T)-S [pH ambiental (pH)]',conductividad_us_cm:'CWT-BL-EC-15K-S [Electroconductividad (uS/cm)]',temperatura_agua_c:'CWT-BL-PH(T)-S [Grados celcius (°C)]',temperatura_sistema_c:'DS3231 [Grados celcius (°C)]',voltaje_v:'Divisor de Voltaje [Voltaje (V)]',senal_csq:'SIM7600G [Intensidad señal telefónica (Adimensional)]'},
 'LVAG':{distancia_agua_m:'A01NYUB [Distancia (m)]',profundidad_m:'LIQ-136 [Profundidad (m)]',temperatura_aire_c:'SHT40 [Grados celcius (°C)]',humedad_aire_pct:'SHT40 [Humedad (%)]',temperatura_sistema_c:'DS3231 [Grados celcius (°C)]',voltaje_v:'Divisor de Voltaje [Voltaje (V)]',senal_csq:'SIM7600G [Intensidad señal telefónica (Adimensional)]'}};
let manifest,stations=[],selected=0,chart,map,markers=[],markerBySite={},cache={},latest={},renderVersion=0;
const $=id=>document.getElementById(id), num=v=>{let n=parseFloat(v);return Number.isFinite(n)?n:null};
function csv(text){let lines=text.trim().split(/\r?\n/);if(lines.length<2)return[];let h=lines.shift().split(',');return lines.map(line=>{let c=line.split(','),o={};h.forEach((k,i)=>o[k]=c[i]||'');return o})}
const DAY = 86_400_000;
const PERIOD_DAYS = {'24h': 1, '7d': 7, '30d': 30};
const santiagoClock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Santiago', dateStyle: 'short', timeStyle: 'medium',
});
const dateLabel = new Intl.DateTimeFormat('es-CL', {dateStyle: 'medium', timeZone: 'UTC'});
// Published timestamps are local Chilean clock readings without an offset.
const clockTime = value => value ? Date.parse(value.replace(' ', 'T') + 'Z') : NaN;

function markerIcon() {
  return L.divIcon({
    className: 'station-marker',
    html: '<span></span>',
    iconSize: [18, 18],
    iconAnchor: [9, 9],
    popupAnchor: [0, -9],
  });
}

function setMarkerState(marker, active, pilot) {
  const element = marker.getElement();
  element.classList.toggle('pilot', pilot);
  element.classList.toggle('selected', active);
}

function setupMap() {
  map = L.map('map', {scrollWheelZoom: false}).setView([-33.25, -71.05], 9);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    {attribution: '© OpenStreetMap'}).addTo(map);
  const sites = {};
  stations.forEach((station, index) => (sites[station.site] ??= []).push(index));
  for (const [site, indexes] of Object.entries(sites)) {
    const station = stations[indexes[0]];
    const marker = L.marker([station.lat, station.lng], {
      icon: markerIcon(), title: station.pilot ? station.name : station.context,
    }).addTo(map);
    const popup = document.createElement('div');
    popup.className = 'map-stations';
    const heading = document.createElement('strong');
    heading.textContent = station.pilot ? station.name : station.context;
    popup.append(heading);
    if (station.pilot) {
      const note = document.createElement('small');
      note.textContent = 'Piloto finalizado · Ubicación aproximada';
      popup.append(note);
    }
    for (const index of indexes) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = station.pilot ? 'Ver mediciones' : stations[index].name.split(' · ').at(-1);
      button.onclick = () => choose(index);
      popup.append(button);
    }
    marker.bindPopup(popup);
    markerBySite[site] = marker;
    markers.push(marker);
    setMarkerState(marker, false, station.pilot === true);
  }
  map.fitBounds(L.featureGroup(markers).getBounds().pad(.15));
}

function choose(index, openMarker = true) {
  const station = stations[index];
  if (station.pilot !== stations[selected].pilot) {
    $('period-select').value = station.pilot ? 'all' : '30d';
  }
  selected = index;
  $('station-select').value = index;
  for (const [site, marker] of Object.entries(markerBySite)) {
    marker.getElement().classList.toggle('selected', site === station.site);
  }
  document.querySelectorAll('.station-item').forEach((element, i) => {
    element.classList.toggle('active', i === index);
    if (i === index) element.setAttribute('aria-current', 'true');
    else element.removeAttribute('aria-current');
  });
  if (openMarker) {
    const list = $('station-list');
    const card = list.children[index];
    const listRect = list.getBoundingClientRect();
    const cardRect = card.getBoundingClientRect();
    if (cardRect.left < listRect.left || cardRect.right > listRect.right) {
      list.scrollBy({left: cardRect.left - listRect.left, behavior: 'smooth'});
    }
    markerBySite[station.site].openPopup();
  }
  renderStation();
}

function latestDate(station) {
  return [station.last_at, ...Object.values(latest[station.code] ?? {}).map(row => row.fecha)]
    .filter(Boolean).sort().at(-1);
}

function cutoffFor(station, period) {
  if (period === 'all') return -Infinity;
  const base = station.pilot ? latestDate(station) : manifest.updated_at || latestDate(station);
  return clockTime(base) - PERIOD_DAYS[period] * DAY;
}

function pathsFor(station, period) {
  const cutoff = cutoffFor(station, period);
  return Object.entries(station.months ?? {}).sort()
    .filter(([month]) => {
      const [year, number] = month.split('-').map(Number);
      return period === 'all' || Date.UTC(year, number, 1) > cutoff;
    }).flatMap(([, paths]) => paths);
}

async function rowsAt(path) {
  cache[path] ??= fetch(path + '?v=' + encodeURIComponent(manifest.updated_at))
    .then(response => {
      if (!response.ok) throw Error(response.status);
      return response.text();
    }).then(csv).catch(error => {
      delete cache[path];
      throw error;
    });
  return cache[path];
}

async function rowsFor(station, period) {
  const cutoff = cutoffFor(station, period);
  const files = await Promise.all(pathsFor(station, period).map(rowsAt));
  return files.flat().filter(row => clockTime(row.fecha) >= cutoff)
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
}

function fillVariables(s){let sel=$('variable-select'),current=sel.value;sel.innerHTML='';s.variables.forEach(k=>{if(VARS[k])sel.add(new Option(VARS[k].label,k))});if(s.variables.includes(current))sel.value=current;else if(s.code.startsWith('LVAG'))sel.value='profundidad_m'}
function chartData(points,period,color,label){if(period==='24h'||period==='7d')return{labels:points.map(p=>p.x),datasets:[{label:'Mediciones',data:points.map(p=>p.y),borderColor:color,backgroundColor:color+'18',fill:true,pointRadius:points.length>180?0:2,tension:.18}],daily:false};let groups={};points.forEach(p=>{let day=p.x.slice(0,10);(groups[day]??=[]).push(p.y)});let days=Object.keys(groups).sort(),avg=days.map(day=>groups[day].reduce((a,b)=>a+b,0)/groups[day].length),mins=days.map(day=>Math.min(...groups[day])),maxs=days.map(day=>Math.max(...groups[day]));return{labels:days,daily:true,datasets:[{label:'Mínimo diario',data:mins,borderColor:'transparent',pointRadius:0,fill:false},{label:'Rango diario',data:maxs,borderColor:'transparent',backgroundColor:color+'2b',pointRadius:0,fill:'-1'},{label:'Promedio diario',data:avg,borderColor:color,backgroundColor:'transparent',pointRadius:avg.length>100?0:2,tension:.18,borderWidth:2}]}}
async function renderStation(){let version=++renderVersion,s=stations[selected];$('station-title').textContent=s.name;$('station-context').textContent = stationDescription(s);
const note = $('historical-note');
note.hidden = !s.pilot;
note.textContent = s.pilot ? 'Piloto finalizado · Ubicación aproximada. Los períodos se cuentan desde la última lectura del piloto.' : '';
fillVariables(s);let key=$('variable-select').value,period=$('period-select').value,v=VARS[key];if(!v){$('chart-empty').hidden=false;$('chart-empty').textContent='Aún no hay variables disponibles para esta estación.';return}try{let rows=await rowsFor(s,period);if(version!==renderVersion)return;let points=rows.map(r=>({x:r.fecha,y:num(r[key])})).filter(p=>p.y!==null),live=latest[s.code]?.[key],cut=cutoffFor(s,period);if(live&&clockTime(live.fecha)>=cut&&!points.some(p=>p.x===live.fecha))points.push({x:live.fecha,y:live.valor});points.sort((a,b)=>a.x.localeCompare(b.x));let last=points.at(-1),display=chartData(points,period,v.color,v.label);$('last-value').textContent=last?`${last.y.toLocaleString('es-CL',{maximumFractionDigits:2})} ${v.unit}`:'—';$('last-time').textContent=last?new Date(clockTime(last.x)).toLocaleString('es-CL',{timeZone:'UTC'}):'Sin medición válida';$('availability').textContent=points.length?'Con datos':'Sin datos';$('record-count').textContent=`${points.length.toLocaleString('es-CL')} observaciones válidas`;$('chart-empty').hidden=!!points.length;if(chart)chart.destroy();chart=new Chart($('chart'),{type:'line',data:{labels:display.labels,datasets:display.datasets},options:{responsive:true,maintainAspectRatio:false,scales:{x:{type:'category',ticks:{maxTicksLimit:8,callback(i){let raw=display.labels[i];return raw?new Date(clockTime(raw.length===10?raw+'T00:00:00':raw)).toLocaleDateString('es-CL',{timeZone:'UTC'}):''}},grid:{display:false}},y:{title:{display:true,text:v.unit}}},plugins:{legend:{display:display.daily,labels:{filter:item=>item.text!=='Mínimo diario'}},title:{display:true,text:display.daily?'Promedio diario y rango mínimo–máximo':'Mediciones individuales'},tooltip:{callbacks:{title(items){let raw=items[0].label;return new Date(clockTime(raw.length===10?raw+'T00:00:00':raw)).toLocaleString('es-CL',{timeZone:'UTC'})}}}}}})}catch(e){console.error(e);$('chart-empty').hidden=false;$('chart-empty').textContent='No fue posible cargar los datos.'}}
function cleanLive(key,value,type){value=num(value);if(value===null)return null;if(key==='ph'&&(value<=0||value>=14))return null;if(key==='conductividad_us_cm'&&value<=0)return null;if(key==='temperatura_agua_c'&&type==='AGUA'&&(value<=0||value>60))return null;if(key==='temperatura_sistema_c'&&(value<=-30||value>85))return null;if(key==='temperatura_aire_c'&&(value<=-30||value>60))return null;if(key==='humedad_aire_pct'&&(value<0||value>100))return null;if((key==='distancia_agua_m'||key==='profundidad_m')&&(value<0||value>100))return null;return value}
function stationDescription(station) {
  return station.pilot ? station.context : station.name.split(' · ').at(-1).replace(/^./, c => c.toUpperCase());
}

function updateStationStatus() {
  const now = clockTime(santiagoClock.format(new Date()));
  const recentSites = new Set();
  stations.forEach((station, index) => {
    const date = latestDate(station);
    const hours = (now - clockTime(date)) / 3_600_000;
    const recent = !station.pilot && hours >= 0 && hours < 24;
    if (recent) recentSites.add(station.site);
    const card = $('station-list').children[index];
    card.querySelector('.reading-date').textContent = date
      ? 'Última lectura · ' + dateLabel.format(clockTime(date))
      : 'Sin lecturas publicadas';
    card.querySelector('.station-status').textContent = station.pilot
      ? 'Piloto finalizado' : recent ? 'Con datos recientes' : '';
  });
  for (const figure of $('site-carousel').querySelectorAll('figure')) {
    const label = figure.querySelector('.site-status');
    label.textContent = figure.dataset.site.startsWith('emr-') ? 'Estación piloto'
      : recentSites.has(figure.dataset.site) ? 'Monitoreo actual' : '';
  }
  const newest = stations.filter(station => !station.pilot).map(latestDate).filter(Boolean).sort().at(-1);
  $('updated').textContent = newest
    ? new Date(clockTime(newest)).toLocaleString('es-CL', {timeZone: 'UTC'}) : '—';
  $('live-label').textContent = recentSites.size ? 'Con datos recientes' : 'Series publicadas';
  $('live-dot').classList.toggle('recent', recentSites.size > 0);
}

async function liveStation(station) {
  const type = station.code.split('-')[0];
  const url = `${API}?tabla=datos&disp.id_proyecto=${station.project_id}&disp.codigo_interno=${encodeURIComponent(station.code)}&order_by=fecha_insercion&limite=1`;
  const response = await fetch(url, {cache: 'no-store', signal: AbortSignal.timeout(15000)});
  if (!response.ok) throw Error(response.status);
  const result = await response.json();
  const row = result?.data?.tableData?.[0];
  if (!row?.fecha) return;
  latest[station.code] ??= {};
  for (const [key, field] of Object.entries(LIVE_FIELDS[type])) {
    const value = cleanLive(key, row[field], type);
    if (value !== null && row.fecha >= (latest[station.code][key]?.fecha ?? '')) {
      latest[station.code][key] = {fecha: row.fecha, valor: value};
    }
  }
}

async function refreshLive() {
  const connected = stations.filter(station => station.project_id != null && !station.pilot);
  const results = await Promise.allSettled(connected.map(liveStation));
  results.forEach((result, index) => {
    if (result.status === 'rejected') console.warn('Consulta de la estación', connected[index].code, result.reason);
  });
  updateStationStatus();
  if (!stations[selected].pilot) renderStation();
}

function csvText(rows){let keys=Object.keys(rows[0]||{});return keys.join(',')+'\n'+rows.map(r=>keys.map(k=>r[k]??'').join(',')).join('\n')}
function saveBlob(name,blob){let a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
function download(name,rows){saveBlob(name,new Blob(['\ufeff'+csvText(rows)],{type:'text/csv'}))}

async function downloadSelection() {
  const station = stations[selected];
  const period = $('period-select').value;
  const rows = (await rowsFor(station, period)).map(row => ({estacion: station.code, ...row}));
  if (rows.length) download(`${station.code}_${period}.csv`, rows);
  return rows.length > 0;
}

async function downloadAll() {
  const zip = new JSZip();
  for (const station of stations) {
    const rows = (await rowsFor(station, 'all')).map(row => ({estacion: station.code, ...row}));
    if (rows.length) zip.file(`${station.code}.csv`, '\ufeff' + csvText(rows));
  }
  if (!Object.keys(zip.files).length) return false;
  const blob = await zip.generateAsync({type: 'blob', compression: 'DEFLATE'});
  saveBlob('calidad_agua_por_estacion.zip', blob);
  return true;
}

function updateDownloadLabel() {
  $('download-data').textContent = $('download-all-stations').checked
    ? 'Descargar todas las estaciones (ZIP)' : 'Descargar selección (CSV)';
  $('download-status').textContent = '';
}

async function downloadData() {
  const option = $('download-all-stations');
  const button = $('download-data');
  const status = $('download-status');
  const allStations = option.checked;
  const notice = allStations
    ? 'Descargarás el historial completo en un ZIP con un CSV por estación. '
    : '';
  if (!confirm(notice + 'Datos preliminares. El licenciamiento propuesto continúa en revisión. ¿Deseas descargar?')) return;
  option.disabled = button.disabled = true;
  status.textContent = '';
  button.textContent = allStations ? 'Preparando ZIP…' : 'Preparando CSV…';
  let message = '';
  try {
    const downloaded = await (allStations ? downloadAll() : downloadSelection());
    if (!downloaded) message = 'No hay datos para descargar en esta selección.';
  } catch (error) {
    console.error('Descarga de datos', error);
    message = 'No se pudo preparar la descarga. Vuelve a intentarlo.';
  } finally {
    option.disabled = button.disabled = false;
    updateDownloadLabel();
    status.textContent = message;
  }
}
async function getFile(path, format) {
  const response = await fetch(path + '?v=' + Date.now());
  if (!response.ok) throw Error(response.status);
  return response[format]();
}

async function init() {
  const [published, recent, pilots] = await Promise.all([
    getFile('data/manifest.json', 'json'),
    getFile('data/latest.csv', 'text'),
    getFile('data/emr-historico.json', 'json'),
  ]);
  manifest = published;
  stations = [...published.stations, ...pilots.stations];
  for (const row of csv(recent)) {
    const value = num(row.valor);
    if (value === null) continue;
    latest[row.codigo] ??= {};
    latest[row.codigo][row.variable] = {fecha: row.fecha, valor: value};
  }
  stations.forEach((station, index) => {
    $('station-select').add(new Option(`${station.name} · ${station.code}`, index));
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'station-item';
    button.innerHTML = '<b></b><small class="reading-date"></small><small class="station-status"></small>';
    button.querySelector('b').textContent = station.name;
    button.onclick = () => choose(index);
    $('station-list').append(button);
  });
  for (const caption of $('site-carousel').querySelectorAll('figcaption')) {
    const label = document.createElement('small');
    label.className = 'site-status';
    caption.append(label);
  }
  updateStationArrows();
  setupMap();
  updateStationStatus();
  choose(0, false);
  $('download-all-stations').checked = false;
  $('download-all-stations').disabled = $('download-data').disabled = false;
  updateDownloadLabel();
  const missingDates = stations.filter(station => !latestDate(station));
  await Promise.allSettled(missingDates.map(async station => {
    for (const [, paths] of Object.entries(station.months).sort().reverse()) {
      const rows = (await Promise.all(paths.map(rowsAt))).flat();
      const lastDate = rows.map(row => row.fecha).sort().at(-1);
      if (lastDate) {
        station.last_at = lastDate;
        break;
      }
    }
  }));
  updateStationStatus();
  refreshLive();
  setInterval(refreshLive, 600_000);
}

function scrollCarousel(id, direction) {
  const track = $(id);
  const [first, second] = track.children;
  if (!second) return;
  track.scrollBy({left: direction * (second.offsetLeft - first.offsetLeft), behavior: 'smooth'});
}

function updateStationArrows() {
  const track = $('station-list');
  $('stations-prev').disabled = track.scrollLeft <= 1;
  $('stations-next').disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 1;
}

$('station-list').addEventListener('scroll', updateStationArrows, {passive: true});
window.addEventListener('resize', updateStationArrows);
$('station-select').onchange = event => choose(+event.target.value);
$('variable-select').onchange = renderStation;
$('period-select').onchange = renderStation;
$('download-all-stations').onchange = updateDownloadLabel;
$('download-data').onclick = downloadData;
$('photos-prev').onclick = () => scrollCarousel('site-carousel', -1);
$('photos-next').onclick = () => scrollCarousel('site-carousel', 1);
$('stations-prev').onclick = () => scrollCarousel('station-list', -1);
$('stations-next').onclick = () => scrollCarousel('station-list', 1);
init().catch(error => {
  $('live-label').textContent = 'Datos no disponibles';
  console.error(error);
});
