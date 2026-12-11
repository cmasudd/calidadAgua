const VARS={orp_mv:{label:'Potencial de óxido-reducción (ORP)',unit:'mV',color:'#875d9d'},tds_ppm:{label:'Sólidos disueltos totales (TDS)',unit:'ppm',color:'#59727d'},ph:{label:'pH',unit:'pH',color:'#006d77'},conductividad_us_cm:{label:'Conductividad eléctrica',unit:'µS/cm',color:'#178da0'},temperatura_agua_c:{label:'Temperatura del agua',unit:'°C',color:'#e58b35'},oxigeno_disuelto_mg_l:{label:'Oxígeno disuelto',unit:'mg/L',color:'#3f72af'},distancia_agua_m:{label:'Distancia al agua',unit:'m',color:'#176e9a'},profundidad_m:{label:'Profundidad',unit:'m',color:'#006d77'},temperatura_aire_c:{label:'Temperatura del aire',unit:'°C',color:'#e58b35'},humedad_aire_pct:{label:'Humedad del aire',unit:'%',color:'#748fb4'},temperatura_sistema_c:{label:'Temperatura del sistema',unit:'°C',color:'#875d9d'},voltaje_v:{label:'Voltaje',unit:'V',color:'#b88916'},senal_csq:{label:'Señal celular',unit:'CSQ',color:'#59727d'}};
const REFERENCE_VARS = {
  ph: VARS.ph,
  temperatura_agua_c: VARS.temperatura_agua_c,
  conductividad_us_cm: VARS.conductividad_us_cm,
  orp_mv: VARS.orp_mv,
  tds_ppm: VARS.tds_ppm,
  oxigeno_disuelto_pct: {label: 'Saturación de oxígeno disuelto', unit: '%'},
  oxigeno_disuelto_ppm: {label: 'Oxígeno disuelto', unit: 'ppm'},
};
const DOWNLOAD_NOTICE = 'Datos preliminares. El licenciamiento propuesto continúa en revisión. ¿Deseas descargar?';
const API='https://api-sensores.cmasccp.cl/listarDatosEstructuradosV2';
const LIVE_FIELDS={
 'AGUA':{ph:'ENV-20-pH [pH ambiental (pH)]',conductividad_us_cm:'ENV-20-EC-K1.0 [Electroconductividad (uS/cm)]',temperatura_agua_c:'DS18B20 [Grados celcius (°C)]',oxigeno_disuelto_mg_l:'ENV-40-DOX [Oxígeno Disuelto (mg/L)]',temperatura_sistema_c:'DS3231 [Grados celcius (°C)]',voltaje_v:'Divisor de Voltaje [Voltaje (V)]',senal_csq:'SIM7600G [Intensidad señal telefónica (Adimensional)]'},
 'URA':{ph:'CWT-BL-PH(T)-S [pH ambiental (pH)]',conductividad_us_cm:'CWT-BL-EC-15K-S [Electroconductividad (uS/cm)]',temperatura_agua_c:'CWT-BL-PH(T)-S [Grados celcius (°C)]',temperatura_sistema_c:'DS3231 [Grados celcius (°C)]',voltaje_v:'Divisor de Voltaje [Voltaje (V)]',senal_csq:'SIM7600G [Intensidad señal telefónica (Adimensional)]'},
 'LVAG':{distancia_agua_m:'A01NYUB [Distancia (m)]',profundidad_m:'LIQ-136 [Profundidad (m)]',temperatura_aire_c:'SHT40 [Grados celcius (°C)]',humedad_aire_pct:'SHT40 [Humedad (%)]',temperatura_sistema_c:'DS3231 [Grados celcius (°C)]',voltaje_v:'Divisor de Voltaje [Voltaje (V)]',senal_csq:'SIM7600G [Intensidad señal telefónica (Adimensional)]'}};
let manifest,stations=[],selected=0,chart,map,markers=[],markerBySite={},latest={},renderVersion=0;
const $=id=>document.getElementById(id), num=v=>{let n=parseFloat(v);return Number.isFinite(n)?n:null};
function csv(text) {
  const [header, ...lines] = text.trim().split(/\r?\n/);
  const keys = header.split(',');
  return lines.filter(line => line.trim()).map(line => {
    const fields = line.includes('"')
      ? Array.from((',' + line).matchAll(/,(?:"((?:[^"]|"")*)"|([^,]*))/g),
        ([, quoted, plain]) => quoted?.replaceAll('""', '"') ?? plain)
      : line.split(',');
    const row = {};
    keys.forEach((key, index) => row[key] = fields[index] ?? '');
    return row;
  });
}
const DAY = 86_400_000;
const PERIOD_DAYS = {'24h': 1, '7d': 7, '30d': 30};
const FULL_HISTORY = {from: -Infinity, to: Infinity};
const CACHE_FILES = 24;
const FILES_PER_BATCH = 4;
const MEASUREMENTS_PER_PAGE = 30;
const monthCache = new Map();
let measurementSeries = {points: [], page: 0, selection: ''};
const referenceRowsBySite = new Map();
let referenceChart;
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
      button.textContent = station.pilot ? 'Ver mediciones' : stationDescription(stations[index]);
      button.onclick = () => {
        map.closePopup();
        choose(index, false);
        $('station-title').focus({preventScroll: true});
        $('station-measurements').scrollIntoView({
          block: 'start',
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
        });
      };
      popup.append(button);
    }
    marker.bindPopup(popup);
    markerBySite[site] = marker;
    markers.push(marker);
  }
  map.fitBounds(L.featureGroup(markers).getBounds().pad(.15));
}

function choose(index, openMarker = true) {
  const station = stations[index];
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
  const list = $('station-list');
  const card = list.children[index];
  const listRect = list.getBoundingClientRect();
  const cardRect = card.getBoundingClientRect();
  if (cardRect.left < listRect.left || cardRect.right > listRect.right) {
    list.scrollBy({left: cardRect.left - listRect.left, behavior: 'smooth'});
  }
  if (openMarker) markerBySite[station.site].openPopup();
  renderStation();
}

function latestDate(station) {
  return [station.last_at, ...Object.values(latest[station.code] ?? {}).map(row => row.fecha)]
    .filter(Boolean).sort().at(-1);
}

function pathsFor(station, {from, to}) {
  return Object.entries(station.months ?? {}).sort()
    .filter(([month]) => {
      const [year, number] = month.split('-').map(Number);
      return Date.UTC(year, number, 1) > from && Date.UTC(year, number - 1, 1) <= to;
    }).flatMap(([, paths]) => paths);
}

async function rowsAt(path) {
  let request = monthCache.get(path);
  if (request) {
    monthCache.delete(path);
  } else {
    request = fetch(path + '?v=' + encodeURIComponent(manifest.updated_at))
      .then(response => {
        if (!response.ok) throw Error(response.status);
        return response.text();
      }).then(csv).catch(error => {
        if (monthCache.get(path) === request) monthCache.delete(path);
        throw error;
      });
  }
  monthCache.set(path, request);
  if (monthCache.size > CACHE_FILES) monthCache.delete(monthCache.keys().next().value);
  return request;
}

async function periodFor(station, key, period) {
  if (period === 'all') return FULL_HISTORY;
  let last = latest[station.code]?.[key]?.fecha ?? '';
  for (const [month, paths] of Object.entries(station.months ?? {}).sort().reverse()) {
    if (last.slice(0, 7) > month) break;
    const files = await Promise.all(paths.map(rowsAt));
    for (const row of files.flat()) {
      if (row.fecha > last && num(row[key]) !== null) last = row.fecha;
    }
    if (last.slice(0, 7) >= month) break;
  }
  const to = clockTime(last);
  return {from: to - PERIOD_DAYS[period] * DAY, to};
}

async function rowsFor(station, {from, to} = FULL_HISTORY, version = null) {
  const paths = pathsFor(station, {from, to});
  const rows = [];
  for (let index = 0; index < paths.length; index += FILES_PER_BATCH) {
    if (version !== null && version !== renderVersion) return [];
    const batch = await Promise.all(paths.slice(index, index + FILES_PER_BATCH).map(rowsAt));
    for (const file of batch) {
      for (const row of file) {
        const time = clockTime(row.fecha);
        if (time >= from && time <= to) rows.push(row);
      }
    }
  }
  return rows.sort((a, b) => a.fecha.localeCompare(b.fecha));
}

function selectedVariable() {
  return $('variable-options').querySelector('input:checked')?.value ?? '';
}

function fillVariables(station) {
  const options = $('variable-options');
  const current = selectedVariable();
  const supported = station.variables.filter(key => VARS[key]);
  if (options.children.length === supported.length &&
      supported.every((key, index) => options.children[index].firstElementChild.value === key)) return;
  const defaultKey = supported.includes(current) ? current
    : supported.includes('profundidad_m') ? 'profundidad_m' : supported[0];
  const labels = supported.map(key => {
    const variable = VARS[key];
    const label = document.createElement('label');
    label.className = 'variable-option';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'station-variable';
    input.value = key;
    input.checked = key === defaultKey;
    const text = document.createElement('span');
    text.textContent = variable.label;
    if (variable.unit && variable.unit !== variable.label) {
      const unit = document.createElement('small');
      unit.textContent = ` · ${variable.unit}`;
      text.append(unit);
    }
    label.append(input, text);
    return label;
  });
  options.replaceChildren(...labels);
}

function renderMeasurementPage() {
  const table = $('measurement-table');
  const {points, page} = measurementSeries;
  const total = points.length;
  if (table.hidden || !table.open) return;
  const offset = page * MEASUREMENTS_PER_PAGE;
  const end = Math.min(offset + MEASUREMENTS_PER_PAGE, total);
  const rows = document.createDocumentFragment();
  for (let index = total - 1 - offset; index >= total - end; index--) {
    const point = points[index];
    const row = document.createElement('tr');
    row.insertCell().textContent = new Date(clockTime(point.x)).toLocaleString('es-CL', {timeZone: 'UTC'});
    row.insertCell().textContent = String(point.raw).replace('.', ',');
    rows.append(row);
  }
  $('measurement-rows').replaceChildren(rows);
  $('measurement-range').textContent = `${(offset + 1).toLocaleString('es-CL')}–${end.toLocaleString('es-CL')} de ${total.toLocaleString('es-CL')}`;
  $('measurement-prev').disabled = offset === 0;
  $('measurement-next').disabled = end === total;
  table.querySelector('.measurement-scroll').scrollTop = 0;
}

function showMeasurements(points, variable, selection) {
  const table = $('measurement-table');
  const maxPage = Math.max(0, Math.ceil(points.length / MEASUREMENTS_PER_PAGE) - 1);
  const page = measurementSeries.selection === selection ? Math.min(measurementSeries.page, maxPage) : 0;
  measurementSeries = {points, page, selection};
  table.hidden = points.length === 0;
  $('measurement-rows').replaceChildren();
  if (table.hidden) return;
  $('measurement-summary').textContent = `Ver lecturas individuales (${points.length.toLocaleString('es-CL')})`;
  $('measurement-label').textContent = variable.unit && variable.unit !== variable.label
    ? `${variable.label} (${variable.unit})` : variable.label;
  renderMeasurementPage();
}
function chartData(points,period,color){if(period==='24h'||period==='7d')return{labels:points.map(p=>p.x),datasets:[{label:'Mediciones',data:points.map(p=>p.y),borderColor:color,backgroundColor:color+'18',fill:true,pointRadius:points.length>180?0:2,tension:.18}],daily:false};let groups={};points.forEach(p=>{let day=p.x.slice(0,10);(groups[day]??=[]).push(p.y)});let days=Object.keys(groups).sort(),avg=days.map(day=>groups[day].reduce((a,b)=>a+b,0)/groups[day].length),mins=days.map(day=>Math.min(...groups[day])),maxs=days.map(day=>Math.max(...groups[day]));return{labels:days,daily:true,datasets:[{label:'Mínimo diario',data:mins,borderColor:'transparent',pointRadius:0,fill:false},{label:'Rango diario',data:maxs,borderColor:'transparent',backgroundColor:color+'2b',pointRadius:0,fill:'-1'},{label:'Promedio diario',data:avg,borderColor:color,backgroundColor:'transparent',pointRadius:avg.length>100?0:2,tension:.18,borderWidth:2}]}}
function showPlotMessage(message) {
  if (chart) {
    chart.destroy();
    chart = undefined;
  }
  $('last-value').textContent = '—';
  $('last-time').textContent = '—';
  $('availability').textContent = '—';
  $('record-count').textContent = '';
  $('period-note').hidden = true;
  showMeasurements([], null, '');
  $('chart-empty').textContent = message;
  $('chart-empty').hidden = false;
}

async function renderStation() {
  const version = ++renderVersion;
  const station = stations[selected];
  $('station-title').textContent = station.name;
  $('station-context').textContent = stationDescription(station);
  $('station-reference').hidden = !referenceRowsBySite.has(station.site);
  $('historical-note').hidden = !station.pilot;
  $('historical-note').textContent = 'Piloto finalizado · Ubicación aproximada';
  fillVariables(station);
  const key = selectedVariable();
  const period = $('period-select').value;
  const variable = VARS[key];
  if (!variable) {
    showPlotMessage('Aún no hay variables disponibles para esta estación.');
    return;
  }

  try {
    const range = await periodFor(station, key, period);
    const rows = await rowsFor(station, range, version);
    if (version !== renderVersion) return;
    const points = rows.map(row => ({x: row.fecha, y: num(row[key]), raw: row[key]}))
      .filter(point => point.y !== null);
    const live = latest[station.code]?.[key];
    const liveTime = clockTime(live?.fecha);
    if (liveTime >= range.from && liveTime <= range.to && !points.some(point => point.x === live.fecha)) {
      points.push({x: live.fecha, y: live.valor, raw: live.valor});
      points.sort((a, b) => a.x.localeCompare(b.x));
    }
    const last = points.at(-1);
    if (!last) {
      showPlotMessage('No hay lecturas válidas para esta variable.');
      $('availability').textContent = 'Sin datos';
      return;
    }

    const start = period === 'all' ? clockTime(points[0].x) : range.from;
    const end = period === 'all' ? clockTime(last.x) : range.to;
    $('period-note').textContent = `Del ${dateLabel.format(start)} al ${dateLabel.format(end)}` +
      (period === 'all' ? ' · Todo el historial disponible' : ' · Período hasta la última lectura de esta variable');
    $('period-note').hidden = false;
    $('last-value').textContent = `${last.y.toLocaleString('es-CL', {maximumFractionDigits: 2})} ${variable.unit}`;
    $('last-time').textContent = new Date(clockTime(last.x)).toLocaleString('es-CL', {timeZone: 'UTC'});
    $('availability').textContent = 'Con datos';
    $('record-count').textContent = `${points.length.toLocaleString('es-CL')} observaciones válidas`;
    showMeasurements(points, variable, `${station.code}/${key}/${period}`);
    $('chart-empty').hidden = true;
    if (chart) chart.destroy();
    const display = chartData(points, period, variable.color);
    chart = new Chart($('chart'), {
      type: 'line',
      data: {labels: display.labels, datasets: display.datasets},
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: {
            type: 'category',
            ticks: {maxTicksLimit: 8, callback(index) {
              const label = display.labels[index];
              return label ? dateLabel.format(clockTime(display.daily ? label + 'T00:00:00' : label)) : '';
            }},
            grid: {display: false},
          },
          y: {title: {display: true, text: variable.unit}},
        },
        plugins: {
          legend: {display: display.daily, labels: {filter: item => item.text !== 'Mínimo diario'}},
          title: {display: true, text: display.daily ? 'Promedio diario y rango mínimo–máximo' : 'Mediciones individuales'},
          tooltip: {callbacks: {title(items) {
            const label = items[0].label;
            return display.daily ? dateLabel.format(clockTime(label + 'T00:00:00'))
              : new Date(clockTime(label)).toLocaleString('es-CL', {timeZone: 'UTC'});
          }}},
        },
      },
    });
  } catch (error) {
    if (version !== renderVersion) return;
    console.error(error);
    showPlotMessage('No fue posible cargar los datos.');
  }
}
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

function exportRows(station, rows, key) {
  if (!key) return rows.map(row => ({estacion: station.code, ...row}));
  return rows.filter(row => num(row[key]) !== null)
    .map(row => ({estacion: station.code, fecha: row.fecha, [key]: row[key]}));
}

async function downloadSelection(byVariable) {
  const station = stations[selected];
  const key = selectedVariable();
  const period = $('period-select').value;
  if (byVariable && !key) return false;
  const range = await periodFor(station, key, period);
  const rows = exportRows(station, await rowsFor(station, range), byVariable ? key : '');
  if (rows.length) {
    const name = byVariable ? `${station.code}_${key}` : station.code;
    download(`${name}_${period}.csv`, rows);
  }
  return rows.length > 0;
}

async function downloadAll(byVariable) {
  const zip = new JSZip();
  for (const station of stations) {
    const rows = await rowsFor(station);
    if (byVariable) {
      for (const key of station.variables) {
        const samples = exportRows(station, rows, key);
        if (samples.length) zip.file(`${station.code}/${key}.csv`, '\ufeff' + csvText(samples));
      }
    } else if (rows.length) {
      zip.file(`${station.code}.csv`, '\ufeff' + csvText(exportRows(station, rows)));
    }
  }
  if (!Object.keys(zip.files).length) return false;
  const blob = await zip.generateAsync({type: 'blob', compression: 'DEFLATE'});
  saveBlob(byVariable ? 'calidad_agua_por_variable.zip' : 'calidad_agua_por_estacion.zip', blob);
  return true;
}

function updateDownloadLabel() {
  const allStations = $('download-all-stations').checked;
  const byVariable = $('download-by-variable').checked;
  $('download-variable-label').textContent = allStations
    ? 'Un CSV por variable' : 'Solo la variable seleccionada';
  $('download-data').textContent = allStations ? 'Descargar todas las estaciones (ZIP)'
    : byVariable ? 'Descargar variable (CSV)' : 'Descargar estación (CSV)';
  $('download-status').textContent = '';
}

async function downloadData() {
  const option = $('download-all-stations');
  const variable = $('download-by-variable');
  const button = $('download-data');
  const status = $('download-status');
  const allStations = option.checked;
  const byVariable = variable.checked;
  const notice = allStations
    ? `Descargarás el historial completo en un ZIP con ${byVariable ? 'un CSV por variable en cada estación' : 'un CSV por estación'}. `
    : '';
  if (!confirm(notice + DOWNLOAD_NOTICE)) return;
  option.disabled = variable.disabled = button.disabled = true;
  status.textContent = '';
  button.textContent = allStations ? 'Preparando ZIP…' : 'Preparando CSV…';
  let message = '';
  try {
    const downloaded = await (allStations ? downloadAll(byVariable) : downloadSelection(byVariable));
    if (!downloaded) message = 'No hay datos para descargar en esta selección.';
  } catch (error) {
    console.error('Descarga de datos', error);
    message = 'No se pudo preparar la descarga. Vuelve a intentarlo.';
  } finally {
    option.disabled = variable.disabled = button.disabled = false;
    updateDownloadLabel();
    status.textContent = message;
  }
}
async function getFile(path, format) {
  const response = await fetch(path + '?v=' + Date.now());
  if (!response.ok) throw Error(response.status);
  return response[format]();
}

function referenceValue(row, key) {
  const raw = row[key]?.trim();
  const value = Number(raw);
  return raw && Number.isFinite(value) ? value : null;
}

function showReferenceSite(site) {
  $('reference-site').value = site;
  const variableSelect = $('reference-variable');
  const previous = variableSelect.value;
  const rows = referenceRowsBySite.get(site);
  const options = Object.entries(REFERENCE_VARS)
    .filter(([key]) => rows.some(row => referenceValue(row, key) !== null))
    .map(([key, {label, unit}]) => new Option(unit === label ? label : `${label} (${unit})`, key));
  variableSelect.replaceChildren(...options);
  if (options.some(option => option.value === previous)) variableSelect.value = previous;
  renderReference();
}

function renderReference() {
  const key = $('reference-variable').value;
  const variable = REFERENCE_VARS[key];
  const numberLabel = new Intl.NumberFormat('es-CL', {maximumFractionDigits: 20});
  const points = referenceRowsBySite.get($('reference-site').value)
    .filter(row => referenceValue(row, key) !== null)
    .map(row => {
      const date = dateLabel.format(row.day * DAY);
      return {
        x: row.day, y: referenceValue(row, key), equipment: row.equipo,
        date: row.hora ? `${date} · ${row.hora.replace(/^(\d{2}:\d{2}):00$/, '$1')}` : date,
      };
    });
  const rows = document.createDocumentFragment();
  for (const point of [...points].reverse()) {
    const row = document.createElement('tr');
    row.insertCell().textContent = point.date;
    row.insertCell().textContent = point.equipment || '—';
    row.insertCell().textContent = numberLabel.format(point.y);
    rows.append(row);
  }
  $('reference-rows').replaceChildren(rows);
  $('reference-value').textContent = `Valor (${variable.unit})`;
  $('reference-status').textContent = points.length === 1 ? '1 medición disponible'
    : `${points.length.toLocaleString('es-CL')} mediciones disponibles`;
  const canvas = $('reference-chart');
  const siteSelect = $('reference-site');
  canvas.setAttribute('aria-label', `${variable.label} · ${siteSelect.selectedOptions[0].text}`);
  if (referenceChart) referenceChart.destroy();
  const color = getComputedStyle(canvas).getPropertyValue('--reference').trim();
  const firstDay = points[0].x;
  const lastDay = points.at(-1).x;
  const padding = Math.max(1, Math.ceil((lastDay - firstDay) * .06));
  referenceChart = new Chart(canvas, {
    type: 'scatter',
    data: {datasets: [{
      label: 'Multiparámetro', data: points, backgroundColor: color,
      pointStyle: 'rectRot', pointRadius: 6, pointHoverRadius: 8,
    }]},
    options: {
      responsive: true,
      maintainAspectRatio: false,
      locale: 'es-CL',
      scales: {
        x: {
          suggestedMin: firstDay - padding, suggestedMax: lastDay + padding,
          ticks: {precision: 0, maxTicksLimit: 6, callback: value => dateLabel.format(value * DAY)},
        },
        y: {title: {display: true, text: variable.unit}},
      },
      plugins: {
        legend: {display: false},
        tooltip: {callbacks: {
          title: ([{raw}]) => raw.date,
          label: ({raw}) => `${numberLabel.format(raw.y)} ${variable.unit}`,
          afterLabel: ({raw}) => raw.equipment,
        }},
      },
    },
  });
}

async function initReferences() {
  const csvPath = $('reference-download').getAttribute('href');
  for (const row of csv(await getFile(csvPath, 'text'))) {
    const day = Date.parse(row.fecha + 'T00:00:00Z') / DAY;
    if (!row.sitio || !Number.isFinite(day) ||
        !Object.keys(REFERENCE_VARS).some(key => referenceValue(row, key) !== null)) continue;
    if (!referenceRowsBySite.has(row.sitio)) referenceRowsBySite.set(row.sitio, []);
    referenceRowsBySite.get(row.sitio).push({...row, day});
  }
  if (!referenceRowsBySite.size) {
    $('reference-status').textContent = 'Aún no hay mediciones de referencia disponibles.';
    return;
  }
  const options = [];
  for (const [site, rows] of referenceRowsBySite) {
    rows.sort((a, b) => a.day - b.day || a.hora.localeCompare(b.hora));
    const station = stations.find(item => item.site === site);
    options.push(new Option(station?.pilot ? station.name : station?.context ?? site, site));
  }
  options.sort((a, b) => a.text.localeCompare(b.text, 'es-CL'));
  $('reference-site').replaceChildren(...options);
  $('reference-data').hidden = false;
  $('reference-download').hidden = false;
  const selectedSite = stations[selected].site;
  $('station-reference').hidden = !referenceRowsBySite.has(selectedSite);
  showReferenceSite(referenceRowsBySite.has(selectedSite) ? selectedSite : options[0].value);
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
  initReferences().catch(error => {
    $('reference-data').hidden = true;
    $('reference-status').textContent = 'No fue posible cargar las mediciones de referencia.';
    console.error(error);
  });
  $('download-all-stations').checked = false;
  $('download-by-variable').checked = false;
  $('download-all-stations').disabled = $('download-by-variable').disabled = $('download-data').disabled = false;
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
$('variable-options').onchange = renderStation;
$('measurement-table').ontoggle = renderMeasurementPage;
$('measurement-prev').onclick = () => {
  measurementSeries.page--;
  renderMeasurementPage();
};
$('measurement-next').onclick = () => {
  measurementSeries.page++;
  renderMeasurementPage();
};
$('period-select').onchange = renderStation;
$('reference-site').onchange = event => showReferenceSite(event.target.value);
$('reference-variable').onchange = renderReference;
$('station-reference').onclick = () => showReferenceSite(stations[selected].site);
$('reference-download').onclick = event => {
  if (!confirm(DOWNLOAD_NOTICE)) event.preventDefault();
};
$('download-all-stations').onchange = updateDownloadLabel;
$('download-by-variable').onchange = updateDownloadLabel;
$('download-data').onclick = downloadData;
$('photos-prev').onclick = () => scrollCarousel('site-carousel', -1);
$('photos-next').onclick = () => scrollCarousel('site-carousel', 1);
$('stations-prev').onclick = () => scrollCarousel('station-list', -1);
$('stations-next').onclick = () => scrollCarousel('station-list', 1);
init().catch(error => {
  $('live-label').textContent = 'Datos no disponibles';
  console.error(error);
});
