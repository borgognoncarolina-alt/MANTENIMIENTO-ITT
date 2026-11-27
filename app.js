'use strict';
/* Mantenimiento ITT — web de gestión del P-23 (R.018 equipos, R.055 plan anual y registros).
   Sin dependencias ni compilación: se publica tal cual en GitHub Pages.
   Datos: Google Sheets vía Apps Script (ver apps-script/Code.gs) o, sin conexión configurada, modo local. */

const TABLES = ['usuarios', 'equipos', 'tareas', 'plan', 'registros', 'inspecciones', 'aprobaciones', 'auditoria'];
const MESES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
const FREQ = {
  Mensual: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  Bimestral: [2, 4, 6, 8, 10, 12],
  Trimestral: [3, 6, 9, 12],
  Cuatrimestral: [4, 8, 12],
  Semestral: [6, 12],
  Anual: [12],
  Otra: [],
};
const ROLES = ['Mantenimiento', 'Calidad', 'Responsable de Fábrica', 'Gerencia', 'Operador', 'Consulta'];
const ETAPAS = [
  { etapa: 'Elaboró', rol: 'Mantenimiento / Gerencia' },
  { etapa: 'Revisó', rol: 'Calidad' },
  { etapa: 'Aprobó', rol: 'Responsable de Fábrica' },
];
const LS_DB = 'itt-mant-db-v1', LS_API = 'itt-mant-api', LS_USER = 'itt-mant-user';

let db = {};
TABLES.forEach(t => (db[t] = []));
const state = { anio: null, editPlan: false, hist: { anio: '', equipo: '', tipo: '' }, eqFiltro: 'activos', loadError: '' };

/* ---------- utilidades ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const nowISO = () => new Date().toISOString();
const fmt = d => (d && /^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(0, 10).split('-').reverse().join('/') : esc(d || ''));
const fmtTs = ts => { if (!ts) return ''; const d = new Date(ts); return isNaN(d) ? esc(ts) : d.toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }); };
const pctTxt = p => (p == null ? '—' : Math.round(p * 100) + '%');
const now = () => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() + 1 }; };
const yes = v => v === '1' || v === 'TRUE' || v === 'true' || v === true;
const byId = (t, id) => db[t].find(r => r.id === id);
const apiUrl = () => (localStorage.getItem(LS_API) ?? ((window.ITT_CONFIG || {}).API_URL || '')).trim();
const currentUser = () => localStorage.getItem(LS_USER) || '';

function toast(msg, err) {
  const t = $('#toast');
  t.textContent = msg; t.className = 'show' + (err ? ' err' : '');
  clearTimeout(toast._t); toast._t = setTimeout(() => (t.className = ''), err ? 5000 : 2200);
}
function strRow(row) { const o = {}; Object.keys(row).forEach(k => (o[k] = row[k] == null ? '' : String(row[k]))); return o; }
function upsertMem(table, row) {
  const i = db[table].findIndex(r => r.id === row.id);
  if (i >= 0) db[table][i] = { ...db[table][i], ...row }; else db[table].push(row);
}

/* ---------- almacenamiento ---------- */
const backend = {
  remote() { return !!apiUrl(); },
  async load() {
    if (this.remote()) {
      const r = await fetch(apiUrl() + (apiUrl().includes('?') ? '&' : '?') + 'op=all', { redirect: 'follow' });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || 'Error del servidor');
      TABLES.forEach(t => (db[t] = (j.data[t] || []).map(strRow)));
    } else {
      const raw = localStorage.getItem(LS_DB);
      if (raw) { const d = JSON.parse(raw); TABLES.forEach(t => (db[t] = d[t] || [])); }
      else { TABLES.forEach(t => (db[t] = JSON.parse(JSON.stringify(window.ITT_SEED[t] || [])))); this.persistLocal(); }
    }
  },
  persistLocal() { localStorage.setItem(LS_DB, JSON.stringify(db)); },
  async write(ops) {
    ops = ops.map(o => ({ table: o.table, row: strRow(o.row) }));
    ops.forEach(o => upsertMem(o.table, o.row));
    if (this.remote()) {
      const r = await fetch(apiUrl(), { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ op: 'bulk', items: ops }) });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || 'Error del servidor');
    } else this.persistLocal();
  },
  async uploadFoto(data, nombre) {
    const r = await fetch(apiUrl(), { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ op: 'foto', data, nombre, mime: 'image/jpeg' }) });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || 'Error del servidor');
    return j.id;
  },
};

/* ---------- fotos ---------- */
// Achica la foto en el celular (lado mayor 1600 px, JPEG) antes de subirla. Devuelve base64 sin encabezado.
function reducirFoto(file, max = 1600, calidad = 0.75) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', calidad).split(',')[1]);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No se pudo leer la imagen ' + file.name)); };
    img.src = url;
  });
}
const fotoIds = r => (r && r.fotos ? r.fotos.split(',').filter(Boolean) : []);
const fotoVer = id => 'https://drive.google.com/file/d/' + encodeURIComponent(id) + '/view';
const fotoMini = (id, sz = 240) => 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w' + sz;
function fotosHtml(r, sz = 160) {
  const ids = fotoIds(r);
  return ids.length ? `<div class="fotos">${ids.map(id => `<a href="${fotoVer(id)}" target="_blank" rel="noopener" title="Ver foto"><img src="${fotoMini(id, sz * 2)}" alt="Foto" loading="lazy" style="width:${sz}px;height:${sz}px"></a>`).join('')}</div>` : '';
}

function requireUser() {
  if (!currentUser()) { toast('Elegí tu usuario arriba a la derecha antes de cargar datos.', true); $('#userSel').focus(); return false; }
  return true;
}
// Guarda una o varias filas y deja constancia en la auditoría.
async function save(ops, accion, detalle) {
  if (!requireUser()) return false;
  if (!Array.isArray(ops)) ops = [ops];
  ops.forEach(o => { if (!o.row.id) o.row.id = uid(); });
  const audit = { id: uid(), ts: nowISO(), usuario: currentUser(), accion, tabla: ops[0].table, ref: ops.map(o => o.row.id).join(' '), detalle: detalle || '' };
  try {
    await backend.write([...ops, { table: 'auditoria', row: audit }]);
    toast('Guardado ✓');
    render();
    return true;
  } catch (e) {
    toast('No se pudo guardar: ' + e.message + '. Recargá la página y probá de nuevo.', true);
    return false;
  }
}

/* ---------- cálculos del plan ---------- */
const equipoActivo = e => e && e.estado !== 'Baja';
const tareasActivas = () => db.tareas.filter(t => yes(t.activa) && equipoActivo(byId('equipos', t.equipo_id)))
  .sort((a, b) => (Number(a.item) || 999) - (Number(b.item) || 999) || a.descripcion.localeCompare(b.descripcion));
const planOf = (anio, tareaId) => db.plan.find(p => String(p.anio) === String(anio) && p.tarea_id === tareaId);
const mesesOf = p => (p && p.meses ? p.meses.split(',').filter(Boolean).map(Number) : []);
const regValido = r => !yes(r.anulado);
const regPrev = (anio, tareaId, mes) => db.registros.find(r => regValido(r) && r.tipo === 'Preventivo' && r.tarea_id === tareaId && String(r.anio) === String(anio) && Number(r.mes_plan) === mes);
const correctivosMes = (anio, equipoId, mes) => db.registros.filter(r => regValido(r) && r.tipo === 'Correctivo' && r.equipo_id === equipoId && r.fecha && r.fecha.startsWith(anio + '-' + pad(mes)));

function cellStatus(anio, mes, reg) {
  const { y, m } = now(); anio = Number(anio);
  if (reg) {
    const [ry, rm] = reg.fecha.split('-').map(Number);
    return ry < anio || (ry === anio && rm <= mes) ? 'ok' : 'atraso';
  }
  if (anio < y || (anio === y && mes < m)) return 'vencida';
  if (anio === y && mes === m) return 'pendiente';
  return 'futura';
}
function cumplimiento(anio, opts = {}) {
  const { y, m } = now(); anio = Number(anio);
  let plan = 0, hechas = 0, aTiempo = 0, vencidas = 0;
  const tareas = opts.tareaId ? db.tareas.filter(t => t.id === opts.tareaId) : tareasActivas();
  tareas.forEach(t => mesesOf(planOf(anio, t.id)).forEach(mes => {
    const alcanzado = anio < y || (anio === y && mes <= m);
    if (opts.hastaHoy && !alcanzado) return;
    plan++;
    const r = regPrev(anio, t.id, mes);
    const st = cellStatus(anio, mes, r);
    if (r) { hechas++; if (st === 'ok') aTiempo++; }
    if (st === 'vencida') vencidas++;
  }));
  return { plan, hechas, aTiempo, vencidas, pct: plan ? hechas / plan : null };
}
function aniosDisponibles() {
  const s = new Set(db.plan.map(p => Number(p.anio)));
  const { y } = now(); s.add(y); s.add(y + 1);
  return [...s].filter(Boolean).sort();
}
function anioPorDefecto() {
  const { y } = now();
  if (db.plan.some(p => Number(p.anio) === y)) return y;
  const a = db.plan.map(p => Number(p.anio)).filter(Boolean);
  return a.length ? Math.max(...a) : y;
}
function estadoInspeccion(e) {
  const ins = db.inspecciones.filter(i => i.equipo_id === e.id && regValido(i)).sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  const ult = ins[0];
  if (!ult || !ult.vencimiento) return { ult, st: 'grey', txt: 'Sin datos' };
  const dias = Math.round((new Date(ult.vencimiento) - new Date(today())) / 86400000);
  if (dias < 0) return { ult, st: 'bad', txt: 'Vencida', dias };
  if (dias <= 30) return { ult, st: 'warn', txt: 'Vence en ' + dias + ' días', dias };
  return { ult, st: 'ok', txt: 'Vigente', dias };
}
const critTxt = e => ['c', 's', 'a'].filter(k => yes(e['crit_' + k])).map(k => k.toUpperCase()).join(' ') || '<span class="muted">—</span>';
const nombreEq = id => { const e = byId('equipos', id); return e ? e.nombre : '(equipo eliminado)'; };

/* ---------- navegación ---------- */
const NAV = [
  ['inicio', 'Inicio'], ['plan', 'Plan anual (R.055)'], ['registrar', 'Registrar'], ['equipos', 'Equipos (R.018)'],
  ['inspecciones', 'Inspecciones legales'], ['historial', 'Historial'], ['config', 'Configuración'],
];
function renderChrome() {
  const view = (location.hash.slice(1).split('/')[0]) || 'inicio';
  $('#nav').innerHTML = NAV.map(([k, l]) => `<a href="#${k}" class="${view === k || (view === 'equipo' && k === 'equipos') ? 'active' : ''}">${l}</a>`).join('');
  const c = $('#conn');
  if (state.loadError) { c.className = 'pill bad'; c.textContent = 'Sin conexión'; }
  else if (backend.remote()) { c.className = 'pill ok'; c.textContent = 'Conectado · Google Sheets'; }
  else { c.className = 'pill warn'; c.textContent = 'Modo local (solo este navegador)'; c.title = 'Configurá la conexión a Google Sheets para compartir los datos'; }
  const u = currentUser();
  const activos = db.usuarios.filter(x => yes(x.activo));
  $('#userSel').innerHTML = '<option value="">— elegir —</option>' + activos.map(x => `<option ${x.nombre === u ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('');
}
function render() {
  renderChrome();
  const [view, arg] = location.hash.slice(1).split('/');
  const app = $('#app');
  if (state.loadError) { app.innerHTML = viewError(); return; }
  const views = { inicio: viewInicio, plan: viewPlan, registrar: viewRegistrar, equipos: viewEquipos, equipo: viewEquipo, inspecciones: viewInspecciones, historial: viewHistorial, config: viewConfig };
  app.innerHTML = (views[view] || viewInicio)(arg);
  if (view === 'registrar') bindRegistroForm($('#regPage'));
  $('#nav').classList.remove('open');
}

function viewError() {
  return `<div class="card"><h1>No se pudo conectar con la base de datos</h1>
    <div class="alert bad">${esc(state.loadError)}</div>
    <p>Revisá la conexión a internet o la URL configurada.</p>
    <div class="row"><button class="btn primary" data-act="reload">Reintentar</button>
    <button class="btn" data-act="useLocal">Usar modo local</button></div></div>`;
}

/* ---------- INICIO ---------- */
function viewInicio() {
  const anio = state.anio;
  const { y, m } = now();
  const hoy = cumplimiento(anio, { hastaHoy: true });
  const tot = cumplimiento(anio);
  const fuera = db.equipos.filter(e => e.estado === 'Fuera de servicio');
  const legales = db.equipos.filter(e => equipoActivo(e) && yes(e.legal)).map(e => ({ e, s: estadoInspeccion(e) }));
  const insAlert = legales.filter(x => x.s.st !== 'ok');
  const pend = [];
  tareasActivas().forEach(t => mesesOf(planOf(anio, t.id)).forEach(mes => {
    const st = cellStatus(anio, mes, regPrev(anio, t.id, mes));
    if (st === 'vencida' || st === 'pendiente') pend.push({ t, mes, st });
  }));
  const proxMes = Number(anio) > y ? 1 : m + 1;
  const proximas = [];
  if (Number(anio) >= y && proxMes <= 12) tareasActivas().forEach(t => { if (mesesOf(planOf(anio, t.id)).includes(proxMes)) proximas.push(t); });
  const sinPlan = tareasActivas().filter(t => !planOf(anio, t.id));
  const recientes = [...db.registros].filter(regValido).sort((a, b) => (b.creado || '').localeCompare(a.creado || '')).slice(0, 6);
  const kcls = p => (p == null ? '' : p >= 0.9 ? 'ok' : p >= 0.7 ? 'warn' : 'bad');

  return `
  <div class="row"><h1>Tablero de mantenimiento</h1><span class="spacer"></span>${anioSelect()}</div>
  ${!backend.remote() ? `<div class="alert warn">Estás en <b>modo local</b>: lo que cargues queda solo en este navegador. Para que todos compartan los datos, configurá Google Sheets en <a href="#config">Configuración</a>.</div>` : ''}
  ${sinPlan.length ? `<div class="alert info">${sinPlan.length} tarea(s) no tienen meses planificados para ${anio}. <a href="#plan">Ir al plan</a> y usar “Generar plan ${anio}”.</div>` : ''}
  <div class="kpis">
    <div class="kpi ${kcls(hoy.pct)}"><div class="l">Cumplimiento a la fecha ${anio}</div><div class="v">${pctTxt(hoy.pct)}</div><div class="small muted">${hoy.hechas} de ${hoy.plan} planificadas</div></div>
    <div class="kpi"><div class="l">Avance anual ${anio}</div><div class="v">${pctTxt(tot.pct)}</div><div class="small muted">${tot.hechas} de ${tot.plan} del año</div></div>
    <div class="kpi ${hoy.vencidas ? 'bad' : 'ok'}"><div class="l">Tareas vencidas</div><div class="v">${hoy.vencidas}</div><div class="small muted">planificadas en meses anteriores</div></div>
    <div class="kpi ${fuera.length ? 'bad' : 'ok'}"><div class="l">Equipos fuera de servicio</div><div class="v">${fuera.length}</div></div>
    <div class="kpi ${insAlert.some(x => x.s.st === 'bad') ? 'bad' : insAlert.length ? 'warn' : 'ok'}"><div class="l">Inspecciones legales a atender</div><div class="v">${insAlert.length}</div><div class="small muted">vencidas, por vencer o sin datos</div></div>
  </div>
  <div class="grid">
    <div class="card wide"><h2>Pendientes y vencidas (${pend.length})</h2>
      ${pend.length ? `<ul class="clean scroll">${pend.map(p => `<li><span><span class="pill ${p.st === 'vencida' ? 'bad' : 'warn'}">${MESES[p.mes - 1]}</span> <b>${esc(nombreEq(p.t.equipo_id))}</b> — ${esc(p.t.descripcion)}</span>
        <button class="btn sm primary" data-act="regCell" data-tarea="${p.t.id}" data-mes="${p.mes}" data-anio="${anio}">Registrar</button></li>`).join('')}</ul>` : '<p class="muted">Nada pendiente. 👍</p>'}
    </div>
    <div class="card"><h2>Próximo mes ${proxMes <= 12 ? '(' + MESES[proxMes - 1] + ')' : ''}</h2>
      ${proximas.length ? `<ul class="clean">${proximas.map(t => `<li><span><b>${esc(nombreEq(t.equipo_id))}</b> — ${esc(t.descripcion)}</span></li>`).join('')}</ul>` : '<p class="muted">Sin tareas planificadas.</p>'}
    </div>
    <div class="card"><h2>Fuera de servicio</h2>
      ${fuera.length ? `<ul class="clean">${fuera.map(e => `<li><a href="#equipo/${e.id}">${esc(e.nombre)}</a><button class="btn sm" data-act="volverServicio" data-id="${e.id}">Volver a servicio</button></li>`).join('')}</ul>` : '<p class="muted">Todos los equipos operativos.</p>'}
    </div>
    <div class="card"><h2>Inspecciones legales</h2>
      ${legales.length ? `<ul class="clean">${legales.map(x => `<li><a href="#equipo/${x.e.id}">${esc(x.e.nombre)}</a><span class="pill ${x.s.st}">${x.s.txt}${x.s.ult && x.s.ult.vencimiento ? ' · ' + fmt(x.s.ult.vencimiento) : ''}</span></li>`).join('')}</ul>` : '<p class="muted">No hay equipos marcados con requisito legal.</p>'}
    </div>
    <div class="card"><h2>Últimos registros</h2>
      ${recientes.length ? `<ul class="clean">${recientes.map(r => `<li><span>${fmt(r.fecha)} · <b>${esc(nombreEq(r.equipo_id))}</b> · ${esc(r.tipo)}${fotoIds(r).length ? ' · 📷 ' + fotoIds(r).length : ''}</span><span class="small muted">${esc(r.cargado_por)}</span></li>`).join('')}</ul>` : '<p class="muted">Todavía no hay registros.</p>'}
    </div>
  </div>`;
}
function anioSelect() {
  return `<label class="no-print">Año <select data-change="anio">${aniosDisponibles().map(a => `<option ${a === Number(state.anio) ? 'selected' : ''}>${a}</option>`).join('')}</select></label>`;
}

/* ---------- PLAN ANUAL ---------- */
function viewPlan() {
  const anio = state.anio;
  const tareas = tareasActivas();
  const tot = cumplimiento(anio);
  const apr = db.aprobaciones.filter(a => String(a.anio) === String(anio) && regValido(a));
  const ultCambio = db.auditoria.filter(a => a.tabla === 'plan' && (a.ref || '').includes('pl' + anio)).map(a => a.ts).sort().pop() || '';
  const aprobado = apr.find(a => a.etapa === 'Aprobó');
  const modificadoTrasAprobar = aprobado && ultCambio && ultCambio > aprobado.ts;
  const sinPlan = tareas.filter(t => !planOf(anio, t.id));

  const rows = tareas.map(t => {
    const meses = mesesOf(planOf(anio, t.id));
    const c = cumplimiento(anio, { tareaId: t.id });
    const cells = MESES.map((_, i) => {
      const mes = i + 1;
      const corr = correctivosMes(anio, t.equipo_id, mes);
      const corrTag = corr.length ? `<span class="corr" title="${corr.length} correctivo(s) del equipo">C${corr.length > 1 ? corr.length : ''}</span>` : '';
      if (state.editPlan) {
        return `<td class="m"><span class="cell ${meses.includes(mes) ? 'pendiente' : 'vacia'}" data-act="togglePlan" data-tarea="${t.id}" data-mes="${mes}">${meses.includes(mes) ? 'P' : '+'}</span></td>`;
      }
      if (!meses.includes(mes)) return `<td class="m">${corr.length ? `<span class="cell solo-corr" data-act="verCorr" data-equipo="${t.equipo_id}" data-mes="${mes}">${corrTag}</span>` : ''}</td>`;
      const r = regPrev(anio, t.id, mes);
      const st = cellStatus(anio, mes, r);
      const txt = r ? 'R ' + Number(r.fecha.slice(8, 10)) + (st === 'atraso' ? '/' + Number(r.fecha.slice(5, 7)) : '') : 'P';
      return `<td class="m"><span class="cell ${st}" data-act="${r ? 'verReg' : 'regCell'}" data-id="${r ? r.id : ''}" data-tarea="${t.id}" data-mes="${mes}" data-anio="${anio}" title="${r ? 'Realizado ' + fmt(r.fecha) + ' por ' + esc(r.realizado_por) : 'Planificado – clic para registrar'}">${txt}${corrTag}</span></td>`;
    }).join('');
    return `<tr><td>${esc(t.item)}</td><td><a href="#equipo/${t.equipo_id}">${esc(nombreEq(t.equipo_id))}</a></td>
      <td class="tarea">${esc(t.descripcion)} <button class="btn sm ghost no-print" data-act="editTarea" data-id="${t.id}" title="Editar tarea">✎</button></td>
      <td>${esc(t.frecuencia)}</td>${cells}<td class="pct">${pctTxt(c.pct)}</td><td>${esc(t.registro)}</td></tr>`;
  }).join('');

  return `
  <div class="print-only print-head"><div><b>ITT</b></div><div style="text-align:center"><b>PLAN ANUAL DE MANTENIMIENTO PREVENTIVO ${anio}</b></div><div>R.055 · P-23</div></div>
  <div class="row no-print"><h1>Plan anual de mantenimiento ${anio}</h1><span class="spacer"></span>${anioSelect()}</div>
  ${modificadoTrasAprobar ? `<div class="alert warn no-print">El plan se modificó después de la aprobación (${fmtTs(ultCambio)}). Corresponde volver a firmarlo.</div>` : ''}
  ${sinPlan.length && !state.editPlan ? `<div class="alert info no-print">${sinPlan.length} tarea(s) sin meses planificados en ${anio}. Usá “Generar plan ${anio}” (copia el año anterior o usa la frecuencia).</div>` : ''}
  <div class="card">
    <div class="row no-print">
      <button class="btn ${state.editPlan ? 'on' : ''}" data-act="toggleEdit">${state.editPlan ? '✓ Terminar edición' : '✎ Editar meses planificados'}</button>
      <button class="btn" data-act="nuevaTarea">+ Nueva tarea</button>
      ${sinPlan.length ? `<button class="btn" data-act="genPlan">Generar plan ${anio}</button>` : ''}
      <span class="spacer"></span>
      <button class="btn" data-act="exportPlan">Exportar Excel (CSV)</button>
      <button class="btn" data-act="print">Imprimir / PDF</button>
    </div>
    <div class="legend">
      <span class="cell futura">P</span> planificado
      <span class="cell pendiente">P</span> este mes
      <span class="cell vencida">P</span> vencido
      <span class="cell ok">R 12</span> realizado (día)
      <span class="cell atraso">R 3/5</span> realizado con atraso (día/mes)
      <span class="cell solo-corr"><span class="corr">C</span></span> correctivo (no suma al %)
    </div>
    <div class="tbl-wrap ${state.editPlan ? 'editing' : ''}">
    <table class="plan"><thead><tr><th>Ítem</th><th>Equipo</th><th>Tarea</th><th>Frecuencia</th>${MESES.map(x => `<th class="m">${x}</th>`).join('')}<th>% cumpl.</th><th>Registro</th></tr></thead>
    <tbody>${rows || `<tr><td colspan="18" class="muted">No hay tareas cargadas.</td></tr>`}</tbody>
    <tfoot><tr><td colspan="16" style="text-align:right"><b>CUMPLIMIENTO DEL PLAN (realizadas / planificadas)</b> — ${tot.hechas} / ${tot.plan}</td><td class="pct">${pctTxt(tot.pct)}</td><td></td></tr></tfoot></table>
    </div>
    <p class="small muted">Equipos y tareas según el R.018. El correctivo no se planifica: se registra aparte y no suma al cumplimiento. El cumplimiento se informa en la revisión por la dirección (P-04).</p>
  </div>
  <div class="card"><h2>Aprobación del plan ${anio}</h2><div class="approvals">
    ${ETAPAS.map(({ etapa, rol }) => {
      const a = apr.filter(x => x.etapa === etapa).sort((p, q) => q.ts.localeCompare(p.ts))[0];
      return `<div class="approval ${a ? 'signed' : ''}"><div><b>${etapa}</b> <span class="small muted">(${rol})</span></div>
        ${a ? `<div>${esc(a.usuario)}</div><div class="small muted">${fmtTs(a.ts)}</div>` : '<div class="muted">Pendiente</div>'}
        <button class="btn sm no-print" style="margin-top:6px" data-act="firmar" data-etapa="${etapa}">${a ? 'Volver a firmar' : 'Firmar'}</button></div>`;
    }).join('')}
  </div></div>`;
}

/* ---------- REGISTRAR ---------- */
function registroFormHtml(p = {}) {
  const eqs = db.equipos.filter(equipoActivo).sort((a, b) => a.nombre.localeCompare(b.nombre));
  const anio = p.anio || now().y;
  const tipo = p.tipo || 'Preventivo';
  return `<div class="form">
    <label class="full">Equipo<select name="equipo_id" required><option value="">— elegir —</option>${eqs.map(e => `<option value="${e.id}" ${e.id === p.equipo_id ? 'selected' : ''}>${esc(e.nombre)}${e.estado === 'Fuera de servicio' ? ' (fuera de servicio)' : ''}</option>`).join('')}</select></label>
    <label>Tipo<select name="tipo"><option ${tipo === 'Preventivo' ? 'selected' : ''}>Preventivo</option><option ${tipo === 'Correctivo' ? 'selected' : ''}>Correctivo</option></select></label>
    <label>Fecha de realización<input type="date" name="fecha" value="${p.fecha || today()}" required max="${today()}"></label>
    <label class="full prev">Tarea del plan<select name="tarea_id"></select></label>
    <label class="prev">Mes del plan que cumple<select name="mes_plan">${MESES.map((x, i) => `<option value="${i + 1}" ${Number(p.mes || now().m) === i + 1 ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
    <label class="prev">Año del plan<input type="number" name="anio" value="${anio}" min="2020" max="2100"></label>
    <label>Realizado por<input name="realizado_por" value="${esc(p.realizado_por || currentUser())}" required placeholder="Nombre de quien lo hizo"></label>
    <label class="full"><span class="lbl-det">Observaciones</span><textarea name="detalle" placeholder="Qué se hizo, repuestos, hallazgos…"></textarea></label>
    <label class="chk corr-only full"><input type="checkbox" name="afecta_producto" value="1"> La falla pudo afectar el producto (avisar a Calidad)</label>
    <label class="corr-only">Estado del equipo después<select name="estado_final"><option>Operativo</option><option>Fuera de servicio</option></select></label>
    ${backend.remote() ? `<label class="full">Fotos (opcional)<input type="file" name="fotos" accept="image/*" multiple><span class="small muted">Podés sacar la foto con la cámara o elegirla de la galería. Hasta ${MAX_FOTOS} fotos.</span></label>
    <div class="full fotos foto-prev"></div>` : ''}
  </div>`;
}
function bindRegistroForm(f, pref = {}) {
  if (!f) return;
  const upd = () => {
    const eqId = f.equipo_id.value, tipo = f.tipo.value;
    const ts = db.tareas.filter(t => t.equipo_id === eqId && yes(t.activa));
    const prevSel = f.tarea_id.value || pref.tarea_id || '';
    f.tarea_id.innerHTML = ts.length ? ts.map(t => `<option value="${t.id}" ${t.id === prevSel ? 'selected' : ''}>${esc(t.descripcion)} (${esc(t.frecuencia)})</option>`).join('') : '<option value="">(el equipo no tiene tareas en el plan)</option>';
    f.querySelectorAll('.prev').forEach(el => (el.style.display = tipo === 'Preventivo' ? '' : 'none'));
    f.querySelectorAll('.corr-only').forEach(el => (el.style.display = tipo === 'Correctivo' ? '' : 'none'));
    f.querySelector('.lbl-det').textContent = tipo === 'Correctivo' ? 'Falla detectada y reparación realizada' : 'Observaciones';
    f.detalle.required = tipo === 'Correctivo';
  };
  f.equipo_id.addEventListener('change', () => { f.tarea_id.value = ''; upd(); });
  f.tipo.addEventListener('change', upd);
  if (f.fotos) f.fotos.addEventListener('change', () => {
    const prev = f.querySelector('.foto-prev');
    prev.querySelectorAll('img').forEach(i => URL.revokeObjectURL(i.src));
    const fs = [...f.fotos.files];
    if (fs.length > MAX_FOTOS) toast(`Se van a subir solo las primeras ${MAX_FOTOS} fotos.`, true);
    prev.innerHTML = fs.slice(0, MAX_FOTOS).map(x => `<img src="${URL.createObjectURL(x)}" alt="">`).join('');
  });
  if (!pref.tarea_id) f.fecha.addEventListener('change', () => { if (f.fecha.value) { f.anio.value = f.fecha.value.slice(0, 4); f.mes_plan.value = String(Number(f.fecha.value.slice(5, 7))); } });
  upd();
}
const MAX_FOTOS = 6;
async function submitRegistro(f) {
  const d = Object.fromEntries(new FormData(f));
  delete d.fotos;
  if (d.tipo === 'Preventivo' && !d.tarea_id) { toast('Elegí la tarea del plan (o registrá como correctivo).', true); return false; }
  if (!requireUser()) return false;
  const ops = [];
  const reg = {
    id: uid(), fecha: d.fecha, tipo: d.tipo, equipo_id: d.equipo_id, realizado_por: d.realizado_por, detalle: d.detalle || '',
    cargado_por: currentUser(), creado: nowISO(), anulado: '', motivo_anulacion: '',
  };
  if (d.tipo === 'Preventivo') {
    Object.assign(reg, { tarea_id: d.tarea_id, mes_plan: d.mes_plan, anio: d.anio });
    const ya = regPrev(d.anio, d.tarea_id, Number(d.mes_plan));
    if (ya && !confirm(`Ya hay un registro para esa tarea en ${MESES[d.mes_plan - 1]} ${d.anio} (${fmt(ya.fecha)}). ¿Cargar otro igual?`)) return false;
    if (!mesesOf(planOf(d.anio, d.tarea_id)).includes(Number(d.mes_plan)) && !confirm(`La tarea no está planificada en ${MESES[d.mes_plan - 1]} ${d.anio}. El registro no sumará al cumplimiento de ese mes. ¿Continuar?`)) return false;
  } else {
    Object.assign(reg, { tarea_id: '', mes_plan: '', anio: d.fecha.slice(0, 4), afecta_producto: d.afecta_producto ? '1' : '', estado_final: d.estado_final });
    const eq = byId('equipos', d.equipo_id);
    if (eq && eq.estado !== d.estado_final) ops.push({ table: 'equipos', row: { id: eq.id, estado: d.estado_final } });
  }
  const archivos = f.fotos ? [...f.fotos.files].slice(0, MAX_FOTOS) : [];
  let avisoFotos = '';
  if (archivos.length) {
    const btns = [...f.querySelectorAll('button')]; btns.forEach(b => (b.disabled = true));
    // Las fotos son opcionales: si alguna no sube, el registro se guarda igual con las que sí subieron.
    const ids = []; let fallidas = 0;
    for (let i = 0; i < archivos.length; i++) {
      toast(`Subiendo foto ${i + 1} de ${archivos.length}…`);
      try {
        const data = await reducirFoto(archivos[i]);
        ids.push(await backend.uploadFoto(data, `${d.fecha}_${nombreEq(d.equipo_id)}_${i + 1}.jpg`.replace(/[\\/:*?"<>|]/g, '-')));
      } catch (e) { fallidas++; console.warn('Foto no subida', e); }
    }
    btns.forEach(b => (b.disabled = false));
    reg.fotos = ids.join(',');
    avisoFotos = fallidas ? (fallidas === archivos.length ? 'No se pudieron subir las fotos, pero el registro se guardó igual.' : `No se pudieron subir ${fallidas} de ${archivos.length} fotos; el registro se guardó con las demás.`) : '';
  }
  ops.unshift({ table: 'registros', row: reg });
  const ok = await save(ops, 'Registro ' + d.tipo.toLowerCase(), nombreEq(d.equipo_id) + ' · ' + fmt(d.fecha));
  if (ok && d.afecta_producto) toast('Registrado. Avisá a Calidad para evaluar el producto afectado.');
  if (ok && avisoFotos) toast(avisoFotos, true);
  return ok;
}
// #registrar/<id del equipo> abre el formulario con el equipo ya elegido (QR pegado en cada máquina).
function viewRegistrar(eqId) {
  const eq = eqId && byId('equipos', decodeURIComponent(eqId));
  return `<h1>Registrar mantenimiento${eq ? ' · ' + esc(eq.nombre) : ''}</h1>
  <div class="card"><form id="regPage" data-form="registro">${registroFormHtml(eq ? { equipo_id: eq.id } : {})}
    <div class="dlg-actions"><button class="btn primary">Guardar registro</button></div></form></div>
  <p class="small muted">Preventivo: cumple una tarea del plan (R.055). Correctivo: reparación de una falla; queda en el historial del equipo y no suma al % de cumplimiento.</p>`;
}

/* ---------- EQUIPOS ---------- */
function viewEquipos() {
  const f = state.eqFiltro;
  const list = db.equipos.filter(e => (f === 'activos' ? equipoActivo(e) : f === 'baja' ? e.estado === 'Baja' : true))
    .sort((a, b) => (a.codigo || '').localeCompare(b.codigo || ''));
  const ultimo = id => db.registros.filter(r => r.equipo_id === id && regValido(r) && (r.tipo === 'Preventivo' || r.tipo === 'Correctivo')).map(r => r.fecha).sort().pop();
  const estPill = e => `<span class="pill ${e.estado === 'Operativo' ? 'ok' : e.estado === 'Baja' ? 'grey' : 'bad'}">${esc(e.estado)}</span>`;
  return `<div class="row"><h1>Equipos (R.018)</h1><span class="spacer"></span>
    <select data-change="eqFiltro"><option value="activos" ${f === 'activos' ? 'selected' : ''}>En planta</option><option value="baja" ${f === 'baja' ? 'selected' : ''}>Dados de baja</option><option value="todos" ${f === 'todos' ? 'selected' : ''}>Todos</option></select>
    <button class="btn" data-act="exportEquipos">Exportar CSV</button>
    <button class="btn primary" data-act="nuevoEquipo">+ Nuevo equipo</button></div>
  <div class="card tbl-wrap"><table><thead><tr><th>Código</th><th>Equipo</th><th>Sector</th><th>Marca / modelo</th><th>Criticidad</th><th>Req. legal</th><th>Registro</th><th>Estado</th><th>Último mant.</th></tr></thead><tbody>
  ${list.map(e => `<tr class="${e.estado === 'Baja' ? 'baja' : ''}"><td>${esc(e.codigo)}</td><td><a href="#equipo/${e.id}">${esc(e.nombre)}</a></td><td>${esc(e.sector)}</td>
    <td>${esc([e.marca, e.modelo].filter(Boolean).join(' / '))}</td><td>${critTxt(e)}</td><td>${yes(e.legal) ? 'Sí' : ''}</td><td>${esc(e.registro)}</td><td>${estPill(e)}</td><td>${fmt(ultimo(e.id))}</td></tr>`).join('') || '<tr><td colspan="9" class="muted">Sin equipos.</td></tr>'}
  </tbody></table></div>
  <p class="small muted">Criticidad: C = calidad del producto, S = seguridad de las personas, A = ambiente (P-23 §4).</p>`;
}
function viewEquipo(id) {
  const e = byId('equipos', id);
  if (!e) return '<p>Equipo no encontrado. <a href="#equipos">Volver</a></p>';
  const tareas = db.tareas.filter(t => t.equipo_id === id);
  const regs = db.registros.filter(r => r.equipo_id === id).sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  const ins = db.inspecciones.filter(i => i.equipo_id === id).sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  const s = yes(e.legal) ? estadoInspeccion(e) : null;
  return `<p class="no-print"><a href="#equipos">← Equipos</a></p>
  <div class="row"><h1>${esc(e.codigo)} · ${esc(e.nombre)}</h1>
    <span class="pill ${e.estado === 'Operativo' ? 'ok' : e.estado === 'Baja' ? 'grey' : 'bad'}">${esc(e.estado)}</span><span class="spacer"></span>
    ${e.estado !== 'Baja' ? `<button class="btn" data-act="editEquipo" data-id="${id}">✎ Editar</button>
      ${e.estado === 'Fuera de servicio' ? `<button class="btn primary" data-act="volverServicio" data-id="${id}">Volver a servicio</button>` : `<button class="btn danger" data-act="fueraServicio" data-id="${id}">Fuera de servicio</button>`}
      <button class="btn" data-act="regEquipo" data-id="${id}">+ Registrar</button>
      <button class="btn danger" data-act="bajaEquipo" data-id="${id}">Dar de baja</button>` : ''}
  </div>
  <div class="card"><div class="form">
    <div><div class="small muted">Sector / ubicación</div>${esc(e.sector) || '—'}</div>
    <div><div class="small muted">Marca / modelo</div>${esc([e.marca, e.modelo].filter(Boolean).join(' / ')) || '—'}</div>
    <div><div class="small muted">Criticidad</div>${critTxt(e)}</div>
    <div><div class="small muted">Requisito legal (P-23 §5.6)</div>${yes(e.legal) ? 'Sí — ' + `<span class="pill ${s.st}">${s.txt}</span>` : 'No'}</div>
    <div><div class="small muted">Registro</div>${esc(e.registro)}</div>
    <div><div class="small muted">Alta</div>${fmt(e.fecha_alta) || '—'}</div>
    ${e.estado === 'Baja' ? `<div><div class="small muted">Baja</div>${fmt(e.fecha_baja)} — ${esc(e.motivo_baja)}</div>` : ''}
    ${e.notas ? `<div class="full"><div class="small muted">Notas</div>${esc(e.notas)}</div>` : ''}
  </div></div>
  <div class="card"><div class="row"><h2>Tareas de mantenimiento preventivo</h2><span class="spacer"></span><button class="btn sm" data-act="nuevaTarea" data-equipo="${id}">+ Tarea</button></div>
    <table><thead><tr><th>Ítem</th><th>Tarea</th><th>Frecuencia</th><th>Meses ${state.anio}</th><th>Responsable</th><th></th></tr></thead><tbody>
    ${tareas.map(t => `<tr class="${yes(t.activa) ? '' : 'baja'}"><td>${esc(t.item)}</td><td>${esc(t.descripcion)}</td><td>${esc(t.frecuencia)}</td><td>${mesesOf(planOf(state.anio, t.id)).map(m => MESES[m - 1]).join(', ') || '—'}</td><td>${esc(t.responsable)}</td><td><button class="btn sm" data-act="editTarea" data-id="${t.id}">✎</button></td></tr>`).join('') || '<tr><td colspan="6" class="muted">Sin tareas. Agregá una para que aparezca en el plan.</td></tr>'}
    </tbody></table></div>
  ${yes(e.legal) ? `<div class="card"><div class="row"><h2>Inspecciones de terceros</h2><span class="spacer"></span><button class="btn sm" data-act="nuevaInspeccion" data-equipo="${id}">+ Inspección</button></div>${tablaInspecciones(ins, false)}</div>` : ''}
  <div class="card"><h2>Historial del equipo</h2>${tablaRegistros(regs, false)}</div>`;
}

/* ---------- INSPECCIONES ---------- */
function tablaInspecciones(ins, conEquipo) {
  if (!ins.length) return '<p class="muted">Sin inspecciones cargadas.</p>';
  return `<div class="tbl-wrap"><table><thead><tr><th>Fecha</th>${conEquipo ? '<th>Equipo</th>' : ''}<th>Inspección</th><th>Entidad / profesional</th><th>Resultado</th><th>Vence</th><th>Certificado</th><th>Cargó</th><th></th></tr></thead><tbody>
  ${ins.map(i => `<tr class="${regValido(i) ? '' : 'anulado'}"><td>${fmt(i.fecha)}</td>${conEquipo ? `<td><a href="#equipo/${i.equipo_id}">${esc(nombreEq(i.equipo_id))}</a></td>` : ''}<td>${esc(i.descripcion)}</td><td>${esc(i.entidad)}</td><td>${esc(i.resultado)}</td><td>${fmt(i.vencimiento)}</td>
    <td>${i.certificado ? (/^https?:\/\//.test(i.certificado) ? `<a href="${esc(i.certificado)}" target="_blank" rel="noopener">Ver</a>` : esc(i.certificado)) : ''}</td><td class="small">${esc(i.cargado_por)}</td>
    <td>${regValido(i) ? `<button class="btn sm danger" data-act="anular" data-tabla="inspecciones" data-id="${i.id}">Anular</button>` : `<span class="small muted">Anulado: ${esc(i.motivo_anulacion)}</span>`}</td></tr>`).join('')}
  </tbody></table></div>`;
}
function viewInspecciones() {
  const legales = db.equipos.filter(e => equipoActivo(e) && yes(e.legal));
  const ins = db.inspecciones.slice().sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  return `<div class="row"><h1>Inspecciones legales de terceros</h1><span class="spacer"></span><button class="btn primary" data-act="nuevaInspeccion">+ Cargar inspección</button></div>
  <p class="muted">Puentes grúa y elementos de izaje, autoelevador, compresor y recipientes de aire, instalación eléctrica y puesta a tierra (P-23 §5.6). Archivá el certificado (por ejemplo en Google Drive) y pegá el enlace.</p>
  <div class="card tbl-wrap"><table><thead><tr><th>Equipo</th><th>Última inspección</th><th>Entidad</th><th>Vencimiento</th><th>Estado</th><th></th></tr></thead><tbody>
  ${legales.map(e => { const s = estadoInspeccion(e); return `<tr><td><a href="#equipo/${e.id}">${esc(e.nombre)}</a></td><td>${s.ult ? fmt(s.ult.fecha) : '—'}</td><td>${s.ult ? esc(s.ult.entidad) : ''}</td><td>${s.ult ? fmt(s.ult.vencimiento) : ''}</td><td><span class="pill ${s.st}">${s.txt}</span></td><td><button class="btn sm" data-act="nuevaInspeccion" data-equipo="${e.id}">+ Cargar</button></td></tr>`; }).join('') || '<tr><td colspan="6" class="muted">No hay equipos con requisito legal. Marcalos en la ficha del equipo.</td></tr>'}
  </tbody></table></div>
  <div class="card"><h2>Historial de inspecciones</h2>${tablaInspecciones(ins, true)}</div>`;
}

/* ---------- HISTORIAL ---------- */
function tablaRegistros(regs, conEquipo) {
  if (!regs.length) return '<p class="muted">Sin registros.</p>';
  return `<div class="tbl-wrap"><table><thead><tr><th>Fecha</th>${conEquipo ? '<th>Equipo</th>' : ''}<th>Tipo</th><th>Tarea / plan</th><th>Detalle</th><th>Realizó</th><th>Cargó</th><th></th></tr></thead><tbody>
  ${regs.map(r => { const t = byId('tareas', r.tarea_id); return `<tr class="${regValido(r) ? '' : 'anulado'}"><td>${fmt(r.fecha)}</td>${conEquipo ? `<td><a href="#equipo/${r.equipo_id}">${esc(nombreEq(r.equipo_id))}</a></td>` : ''}
    <td>${esc(r.tipo)}${yes(r.afecta_producto) ? ' <span class="pill bad">Afecta producto</span>' : ''}</td>
    <td>${t ? esc(t.descripcion) + ` <span class="small muted">(${MESES[Number(r.mes_plan) - 1] || ''} ${esc(r.anio)})</span>` : ''}</td>
    <td>${esc(r.detalle)}${fotosHtml(r, 56)}</td><td>${esc(r.realizado_por)}</td><td class="small">${esc(r.cargado_por)}<br><span class="muted">${fmtTs(r.creado)}</span></td>
    <td>${regValido(r) ? `<button class="btn sm danger" data-act="anular" data-tabla="registros" data-id="${r.id}">Anular</button>` : `<span class="small muted">Anulado por ${esc(r.anulado_por)}: ${esc(r.motivo_anulacion)}</span>`}</td></tr>`; }).join('')}
  </tbody></table></div>`;
}
function filtrarHist() {
  const h = state.hist;
  return db.registros.filter(r => (!h.anio || (r.fecha || '').startsWith(h.anio)) && (!h.equipo || r.equipo_id === h.equipo) && (!h.tipo || r.tipo === h.tipo))
    .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '') || (b.creado || '').localeCompare(a.creado || ''));
}
function viewHistorial() {
  const h = state.hist;
  const anios = [...new Set(db.registros.map(r => (r.fecha || '').slice(0, 4)).filter(Boolean))].sort().reverse();
  const tipos = [...new Set(db.registros.map(r => r.tipo))];
  return `<div class="row"><h1>Historial de registros</h1><span class="spacer"></span><button class="btn" data-act="exportRegistros">Exportar CSV</button></div>
  <div class="card row">
    <label>Año <select data-change="hist.anio"><option value="">Todos</option>${anios.map(a => `<option ${a === h.anio ? 'selected' : ''}>${a}</option>`).join('')}</select></label>
    <label>Equipo <select data-change="hist.equipo"><option value="">Todos</option>${db.equipos.map(e => `<option value="${e.id}" ${e.id === h.equipo ? 'selected' : ''}>${esc(e.nombre)}</option>`).join('')}</select></label>
    <label>Tipo <select data-change="hist.tipo"><option value="">Todos</option>${tipos.map(t => `<option ${t === h.tipo ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
  </div>
  <div class="card">${tablaRegistros(filtrarHist(), true)}</div>
  <p class="small muted">Los registros no se borran: se anulan con motivo, y queda constancia de quién y cuándo (ISO 7.5.3).</p>`;
}

/* ---------- CONFIGURACIÓN ---------- */
function viewConfig() {
  const aud = db.auditoria.slice().sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, 150);
  const fromFile = (window.ITT_CONFIG || {}).API_URL || '';
  return `<h1>Configuración</h1>
  <div class="card"><h2>Conexión a Google Sheets</h2>
    <p class="muted">Con la conexión configurada, todos los usuarios ven y cargan los mismos datos. Los pasos están en el README del repositorio.</p>
    <div class="row"><input id="apiInput" style="flex:1;min-width:280px" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(apiUrl())}">
      <button class="btn" data-act="testApi">Probar</button><button class="btn primary" data-act="saveApi">Guardar en este navegador</button></div>
    <p class="small muted">${fromFile ? 'La URL está fijada en config.js para todos los usuarios.' : 'Recomendado: pegar la URL también en <code>config.js</code> del repositorio, así no hay que configurarla en cada navegador.'}</p>
    ${backend.remote() && !db.equipos.length ? `<div class="alert info">La planilla está vacía. <button class="btn sm primary" data-act="seedRemote">Cargar datos iniciales del R.055 2027</button></div>` : ''}
    ${backend.remote() ? '' : `<p><button class="btn" data-act="pushLocal">Subir los datos de este navegador a Google Sheets</button> <span class="small muted">(usar una sola vez, al conectar por primera vez)</span></p>`}
  </div>
  <div class="card"><div class="row"><h2>Usuarios</h2><span class="spacer"></span><button class="btn sm" data-act="nuevoUsuario">+ Usuario</button></div>
    <p class="small muted">Cada persona elige su nombre arriba a la derecha; queda registrado en cada carga y firma.</p>
    <table><thead><tr><th>Nombre</th><th>Rol</th><th>Activo</th><th></th></tr></thead><tbody>
    ${db.usuarios.map(u => `<tr class="${yes(u.activo) ? '' : 'baja'}"><td>${esc(u.nombre)}</td><td>${esc(u.rol)}</td><td>${yes(u.activo) ? 'Sí' : 'No'}</td><td><button class="btn sm" data-act="editUsuario" data-id="${u.id}">✎</button></td></tr>`).join('')}
    </tbody></table></div>
  <div class="card"><h2>Respaldo</h2><div class="row">
    <button class="btn" data-act="backup">Descargar respaldo completo (JSON)</button>
    ${backend.remote() ? '' : `<label class="btn">Restaurar respaldo… <input type="file" accept=".json" data-change="restore" hidden></label>
    <button class="btn danger" data-act="resetLocal">Borrar datos de este navegador</button>`}
  </div></div>
  <div class="card"><h2>Auditoría (últimos 150 cambios)</h2><div class="tbl-wrap"><table><thead><tr><th>Fecha y hora</th><th>Usuario</th><th>Acción</th><th>Detalle</th></tr></thead><tbody>
    ${aud.map(a => `<tr><td>${fmtTs(a.ts)}</td><td>${esc(a.usuario)}</td><td>${esc(a.accion)}</td><td>${esc(a.detalle)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Sin cambios registrados.</td></tr>'}
  </tbody></table></div></div>`;
}

/* ---------- diálogos ---------- */
function openDialog(title, body, onSubmit, submitLabel = 'Guardar', after) {
  const f = $('#dlgForm');
  f.innerHTML = `<h3>${esc(title)}</h3><div>${body}</div><div class="dlg-actions"><button value="cancel" formnovalidate class="btn ghost">${onSubmit ? 'Cancelar' : 'Cerrar'}</button>${onSubmit ? `<button value="ok" class="btn primary">${submitLabel}</button>` : ''}</div>`;
  f.onsubmit = async ev => {
    if (ev.submitter && ev.submitter.value === 'cancel') return;
    ev.preventDefault();
    const btn = ev.submitter; if (btn) btn.disabled = true;
    const ok = await onSubmit(f);
    if (btn) btn.disabled = false;
    if (ok !== false) $('#dlg').close();
  };
  $('#dlg').showModal();
  if (after) after(f);
}
const fd = f => Object.fromEntries(new FormData(f));
const mesesChecks = (sel = []) => `<div class="months">${MESES.map((x, i) => `<label><input type="checkbox" name="mes" value="${i + 1}" ${sel.includes(i + 1) ? 'checked' : ''}>${x}</label>`).join('')}</div>`;

function dlgTarea(t, equipoId) {
  const nuevo = !t;
  t = t || { equipo_id: equipoId || '', frecuencia: 'Trimestral', registro: 'R.055', responsable: 'Mantenimiento', activa: '1', item: String(Math.max(0, ...db.tareas.map(x => Number(x.item) || 0)) + 1) };
  const meses = nuevo ? FREQ[t.frecuencia] : mesesOf(planOf(state.anio, t.id));
  const eqs = db.equipos.filter(equipoActivo).sort((a, b) => a.nombre.localeCompare(b.nombre));
  openDialog(nuevo ? 'Nueva tarea de mantenimiento' : 'Editar tarea', `<div class="form">
    <label class="full">Equipo<select name="equipo_id" required><option value="">— elegir —</option>${eqs.map(e => `<option value="${e.id}" ${e.id === t.equipo_id ? 'selected' : ''}>${esc(e.nombre)}</option>`).join('')}</select></label>
    <label class="full">Tarea<input name="descripcion" value="${esc(t.descripcion)}" required></label>
    <label>Ítem (orden)<input name="item" value="${esc(t.item)}"></label>
    <label>Frecuencia<select name="frecuencia">${Object.keys(FREQ).map(k => `<option ${k === t.frecuencia ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
    <label>Registro<input name="registro" value="${esc(t.registro)}"></label>
    <label>Responsable<input name="responsable" value="${esc(t.responsable)}"></label>
    <div class="full"><div class="small muted" style="margin-bottom:4px">Meses planificados ${state.anio} <button type="button" class="btn sm" id="sugerir">Sugerir según frecuencia</button></div>${mesesChecks(meses)}</div>
    ${nuevo ? '' : `<label class="chk full"><input type="checkbox" name="activa" value="1" ${yes(t.activa) ? 'checked' : ''}> Tarea activa (desmarcar para quitarla del plan sin borrar su historial)</label>`}
  </div>`, async f => {
    const d = fd(f);
    const ms = [...f.querySelectorAll('input[name=mes]:checked')].map(i => i.value).join(',');
    const row = { id: t.id || 'ta' + uid(), equipo_id: d.equipo_id, descripcion: d.descripcion, item: d.item, frecuencia: d.frecuencia, registro: d.registro, responsable: d.responsable, activa: nuevo ? '1' : (d.activa ? '1' : '') };
    const p = planOf(state.anio, row.id);
    return save([{ table: 'tareas', row }, { table: 'plan', row: { id: p ? p.id : 'pl' + state.anio + '-' + row.id, anio: state.anio, tarea_id: row.id, meses: ms } }],
      nuevo ? 'Alta de tarea' : 'Modificación de tarea', `${nombreEq(d.equipo_id)} · ${d.descripcion} · ${state.anio}: ${ms.split(',').filter(Boolean).map(m => MESES[m - 1]).join(' ') || 'sin meses'}`);
  }, 'Guardar', f => {
    f.querySelector('#sugerir').onclick = () => { const s = FREQ[f.frecuencia.value] || []; f.querySelectorAll('input[name=mes]').forEach(i => (i.checked = s.includes(Number(i.value)))); };
  });
}
function dlgEquipo(e) {
  const nuevo = !e;
  e = e || { codigo: 'EQ-' + pad(db.equipos.length + 1), estado: 'Operativo', registro: 'R.055', fecha_alta: today() };
  openDialog(nuevo ? 'Alta de equipo' : 'Editar equipo', `<div class="form">
    <label>Código<input name="codigo" value="${esc(e.codigo)}" required></label>
    <label class="full">Nombre del equipo<input name="nombre" value="${esc(e.nombre)}" required></label>
    <label>Sector / ubicación<input name="sector" value="${esc(e.sector)}"></label>
    <label>Marca<input name="marca" value="${esc(e.marca)}"></label>
    <label>Modelo / N.º serie<input name="modelo" value="${esc(e.modelo)}"></label>
    <label>Registro de mantenimiento<input name="registro" value="${esc(e.registro)}"></label>
    <label>Fecha de alta<input type="date" name="fecha_alta" value="${esc(e.fecha_alta)}"></label>
    <div class="full"><div class="small muted">Criticidad</div><div class="row">
      <label class="chk"><input type="checkbox" name="crit_c" value="1" ${yes(e.crit_c) ? 'checked' : ''}> C – Calidad</label>
      <label class="chk"><input type="checkbox" name="crit_s" value="1" ${yes(e.crit_s) ? 'checked' : ''}> S – Seguridad</label>
      <label class="chk"><input type="checkbox" name="crit_a" value="1" ${yes(e.crit_a) ? 'checked' : ''}> A – Ambiente</label></div></div>
    <label class="chk full"><input type="checkbox" name="legal" value="1" ${yes(e.legal) ? 'checked' : ''}> Tiene requisito legal de inspección por terceros (P-23 §5.6)</label>
    <label class="full">Notas<textarea name="notas">${esc(e.notas)}</textarea></label>
  </div>`, async f => {
    const d = fd(f);
    const row = { id: e.id || 'eq' + uid(), codigo: d.codigo, nombre: d.nombre, sector: d.sector, marca: d.marca, modelo: d.modelo, registro: d.registro, fecha_alta: d.fecha_alta,
      crit_c: d.crit_c ? '1' : '', crit_s: d.crit_s ? '1' : '', crit_a: d.crit_a ? '1' : '', legal: d.legal ? '1' : '', notas: d.notas, estado: e.estado || 'Operativo' };
    const ok = await save({ table: 'equipos', row }, nuevo ? 'Alta de equipo' : 'Modificación de equipo', d.codigo + ' · ' + d.nombre);
    if (ok && nuevo) location.hash = 'equipo/' + row.id;
    return ok;
  });
}

/* ---------- acciones ---------- */
function downloadFile(name, content, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
}
function csv(rows) {
  const cell = v => { v = String(v ?? ''); return /[";\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  return '﻿' + rows.map(r => r.map(cell).join(';')).join('\r\n');
}
const ACTIONS = {
  reload: () => init(),
  useLocal: () => { localStorage.setItem(LS_API, ''); init(); },
  print: () => window.print(),
  toggleEdit: () => { state.editPlan = !state.editPlan; render(); },
  regCell: d => openDialog('Registrar mantenimiento', registroFormHtml({ equipo_id: byId('tareas', d.tarea).equipo_id, mes: d.mes, anio: d.anio }), submitRegistro, 'Guardar', f => bindRegistroForm(f, { tarea_id: d.tarea })),
  regEquipo: d => openDialog('Registrar mantenimiento', registroFormHtml({ equipo_id: d.id }), submitRegistro, 'Guardar', f => bindRegistroForm(f)),
  verReg: d => {
    const r = byId('registros', d.id), t = byId('tareas', r.tarea_id);
    openDialog('Registro de mantenimiento', `<p><b>${esc(nombreEq(r.equipo_id))}</b><br>${esc(t ? t.descripcion : '')}</p>
      <p>Plan: ${MESES[r.mes_plan - 1]} ${esc(r.anio)} · Realizado: <b>${fmt(r.fecha)}</b> por ${esc(r.realizado_por)}</p>
      <p>${esc(r.detalle) || '<span class="muted">Sin observaciones</span>'}</p>${fotosHtml(r, 110)}<p class="small muted">Cargado por ${esc(r.cargado_por)} el ${fmtTs(r.creado)}</p>
      <button type="button" class="btn sm danger" data-act="anular" data-tabla="registros" data-id="${r.id}">Anular este registro</button>`, null);
  },
  verCorr: d => {
    const cs = correctivosMes(state.anio, d.equipo, Number(d.mes));
    openDialog('Correctivos ' + MESES[d.mes - 1] + ' ' + state.anio + ' · ' + nombreEq(d.equipo), tablaRegistros(cs, false), null);
  },
  togglePlan: async d => {
    const anio = state.anio, p = planOf(anio, d.tarea);
    let ms = mesesOf(p); const m = Number(d.mes);
    ms = ms.includes(m) ? ms.filter(x => x !== m) : [...ms, m].sort((a, b) => a - b);
    const ap = db.aprobaciones.some(a => String(a.anio) === String(anio) && a.etapa === 'Aprobó');
    if (ap && !togglePlan.avisado) { if (!confirm('El plan ' + anio + ' ya está aprobado. Si lo modificás, quedará registrado y habrá que volver a firmarlo. ¿Continuar?')) return; togglePlan.avisado = true; }
    const t = byId('tareas', d.tarea);
    await save({ table: 'plan', row: { id: p ? p.id : 'pl' + anio + '-' + d.tarea, anio, tarea_id: d.tarea, meses: ms.join(',') } }, 'Modificación del plan', `${anio} · ${nombreEq(t.equipo_id)} · ${t.descripcion}: ${ms.map(x => MESES[x - 1]).join(' ') || 'sin meses'}`);
  },
  genPlan: async () => {
    const anio = Number(state.anio);
    const ops = tareasActivas().filter(t => !planOf(anio, t.id)).map(t => {
      const prev = planOf(anio - 1, t.id);
      return { table: 'plan', row: { id: 'pl' + anio + '-' + t.id, anio, tarea_id: t.id, meses: prev ? prev.meses : (FREQ[t.frecuencia] || []).join(',') } };
    });
    if (!ops.length) return;
    if (!confirm(`Se generarán los meses de ${ops.length} tarea(s) para ${anio}, copiando ${anio - 1} cuando exista o según la frecuencia. Después podés ajustarlos. ¿Continuar?`)) return;
    await save(ops, 'Generación del plan', `Plan ${anio}: ${ops.length} tareas`);
  },
  firmar: d => {
    if (!requireUser()) return;
    const anio = state.anio, c = cumplimiento(anio);
    openDialog(`${d.etapa} — Plan ${anio}`, `<p>Vas a firmar como <b>${esc(currentUser())}</b> la etapa <b>${d.etapa}</b> del plan anual de mantenimiento ${anio} (${c.plan} tareas planificadas).</p><p class="small muted">Queda registrada la fecha y hora. Equivale a la firma del R.055.</p>`,
      () => save({ table: 'aprobaciones', row: { anio, etapa: d.etapa, usuario: currentUser(), ts: nowISO(), anulado: '' } }, 'Firma del plan', `${d.etapa} · plan ${anio}`), 'Firmar');
  },
  nuevaTarea: d => dlgTarea(null, d.equipo),
  editTarea: d => dlgTarea(byId('tareas', d.id)),
  nuevoEquipo: () => dlgEquipo(null),
  editEquipo: d => dlgEquipo(byId('equipos', d.id)),
  fueraServicio: d => {
    const e = byId('equipos', d.id);
    openDialog('Dejar fuera de servicio: ' + e.nombre, `<div class="form"><label class="full">Motivo / falla detectada<textarea name="detalle" required></textarea></label>
      <label>Fecha<input type="date" name="fecha" value="${today()}" required></label>
      <label class="chk full"><input type="checkbox" name="cartel" value="1" required> Se colocó el cartel «Equipo en reparación» o «Fuera de uso»</label>
      <label class="chk full"><input type="checkbox" name="afecta_producto" value="1"> La falla pudo afectar el producto (avisar a Calidad)</label></div>`,
    f => { const x = fd(f); return save([{ table: 'equipos', row: { id: e.id, estado: 'Fuera de servicio' } },
      { table: 'registros', row: { fecha: x.fecha, tipo: 'Fuera de servicio', equipo_id: e.id, detalle: x.detalle + ' · Cartel colocado', afecta_producto: x.afecta_producto ? '1' : '', realizado_por: currentUser(), cargado_por: currentUser(), creado: nowISO(), anulado: '' } }],
      'Equipo fuera de servicio', e.nombre + ' · ' + x.detalle); }, 'Dejar fuera de servicio');
  },
  volverServicio: d => {
    const e = byId('equipos', d.id);
    openDialog('Volver a servicio: ' + e.nombre, `<div class="form"><label class="full">Verificación realizada (qué se comprobó)<textarea name="detalle" required></textarea></label>
      <label>Verificado por<input name="realizado_por" value="${esc(currentUser())}" required></label>
      <label>Fecha<input type="date" name="fecha" value="${today()}" required></label></div>
      <p class="small muted">P-23 §5.5: el equipo vuelve a usarse cuando Mantenimiento verifica que funciona bien y lo registra.</p>`,
    f => { const x = fd(f); return save([{ table: 'equipos', row: { id: e.id, estado: 'Operativo' } },
      { table: 'registros', row: { fecha: x.fecha, tipo: 'Vuelta a servicio', equipo_id: e.id, detalle: x.detalle, realizado_por: x.realizado_por, cargado_por: currentUser(), creado: nowISO(), anulado: '' } }],
      'Equipo vuelve a servicio', e.nombre); }, 'Volver a servicio');
  },
  bajaEquipo: d => {
    const e = byId('equipos', d.id);
    openDialog('Dar de baja: ' + e.nombre, `<p>El equipo sale del plan, pero se conserva todo su historial.</p><div class="form">
      <label>Fecha de baja<input type="date" name="fecha_baja" value="${today()}" required></label>
      <label class="full">Motivo<input name="motivo_baja" required placeholder="Vendido, desguazado, reemplazado por…"></label></div>`,
    f => { const x = fd(f); return save({ table: 'equipos', row: { id: e.id, estado: 'Baja', fecha_baja: x.fecha_baja, motivo_baja: x.motivo_baja } }, 'Baja de equipo', e.nombre + ' · ' + x.motivo_baja); }, 'Dar de baja');
  },
  nuevaInspeccion: d => {
    const legales = db.equipos.filter(e => equipoActivo(e) && yes(e.legal));
    openDialog('Cargar inspección de tercero', `<div class="form">
      <label class="full">Equipo<select name="equipo_id" required><option value="">— elegir —</option>${legales.map(e => `<option value="${e.id}" ${e.id === d.equipo ? 'selected' : ''}>${esc(e.nombre)}</option>`).join('')}</select></label>
      <label class="full">Inspección<input name="descripcion" required placeholder="Ej.: Inspección anual de puente grúa / Medición de puesta a tierra"></label>
      <label>Entidad / profesional<input name="entidad" required></label>
      <label>Fecha<input type="date" name="fecha" value="${today()}" required></label>
      <label>Resultado<select name="resultado"><option>Apto</option><option>Apto con observaciones</option><option>No apto</option></select></label>
      <label>Próximo vencimiento<input type="date" name="vencimiento" required></label>
      <label class="full">Certificado (enlace o ubicación del archivo)<input name="certificado" placeholder="https://drive.google.com/… o carpeta"></label>
      <label class="full">Observaciones<textarea name="observaciones"></textarea></label></div>`,
    f => { const x = fd(f); return save({ table: 'inspecciones', row: { ...x, cargado_por: currentUser(), creado: nowISO(), anulado: '' } }, 'Inspección legal', nombreEq(x.equipo_id) + ' · ' + x.descripcion); });
  },
  anular: d => {
    const tabla = d.tabla, r = byId(tabla, d.id);
    const motivo = prompt('Motivo de la anulación (queda registrado):');
    if (!motivo) return;
    $('#dlg').open && $('#dlg').close();
    save({ table: tabla, row: { id: r.id, anulado: '1', motivo_anulacion: motivo, anulado_por: currentUser(), anulado_ts: nowISO() } }, 'Anulación', `${tabla} · ${nombreEq(r.equipo_id)} · ${fmt(r.fecha)} · ${motivo}`);
  },
  nuevoUsuario: () => ACTIONS.editUsuario({}),
  editUsuario: d => {
    const u = byId('usuarios', d.id) || { activo: '1', rol: 'Operador' };
    openDialog(d.id ? 'Editar usuario' : 'Nuevo usuario', `<div class="form">
      <label>Nombre y apellido<input name="nombre" value="${esc(u.nombre)}" required></label>
      <label>Rol<select name="rol">${ROLES.map(r => `<option ${r === u.rol ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
      <label class="chk full"><input type="checkbox" name="activo" value="1" ${yes(u.activo) ? 'checked' : ''}> Activo</label></div>`,
    f => { const x = fd(f); return save({ table: 'usuarios', row: { id: u.id || 'u' + uid(), nombre: x.nombre.trim(), rol: x.rol, activo: x.activo ? '1' : '' } }, d.id ? 'Modificación de usuario' : 'Alta de usuario', x.nombre); });
  },
  testApi: async () => {
    const url = $('#apiInput').value.trim();
    if (!url) return toast('Pegá la URL primero', true);
    try { const r = await fetch(url + (url.includes('?') ? '&' : '?') + 'op=ping'); const j = await r.json(); toast(j.ok ? 'Conexión correcta ✓' : 'Respuesta con error: ' + j.error, !j.ok); }
    catch (e) { toast('No responde: ' + e.message, true); }
  },
  saveApi: () => { localStorage.setItem(LS_API, $('#apiInput').value.trim()); toast('Guardado. Recargando…'); init(); },
  seedRemote: async () => {
    if (!confirm('Se cargarán los equipos, tareas y plan 2027 del R.055 en la planilla. ¿Continuar?')) return;
    const S = window.ITT_SEED, ops = [];
    ['usuarios', 'equipos', 'tareas', 'plan'].forEach(t => S[t].forEach(row => ops.push({ table: t, row })));
    toast('Cargando… puede tardar un minuto');
    await save(ops, 'Carga inicial', 'Datos del R.055 Rev.1 (plan 2027)');
  },
  pushLocal: async () => {
    const url = $('#apiInput').value.trim();
    if (!url) return toast('Pegá la URL de Google Sheets primero', true);
    if (!confirm('Se subirán todos los datos de este navegador a la planilla y la web quedará conectada. ¿Continuar?')) return;
    const ops = [];
    TABLES.forEach(t => db[t].forEach(row => ops.push({ table: t, row })));
    localStorage.setItem(LS_API, url);
    toast('Subiendo… puede tardar un minuto');
    try { await backend.write(ops); toast('Datos subidos ✓'); init(); } catch (e) { toast('Error: ' + e.message, true); }
  },
  backup: () => downloadFile('mantenimiento-itt-respaldo-' + today() + '.json', JSON.stringify(db, null, 1), 'application/json'),
  resetLocal: () => { if (confirm('Se borran todos los datos cargados en este navegador y se vuelve a los datos iniciales. ¿Seguro?')) { localStorage.removeItem(LS_DB); init(); } },
  exportPlan: () => {
    const anio = state.anio;
    const rows = [['R.055 – Plan anual de mantenimiento preventivo ' + anio], ['Ítem', 'Equipo', 'Tarea', 'Frecuencia', ...MESES, '% cumpl.', 'Registro']];
    tareasActivas().forEach(t => {
      const ms = mesesOf(planOf(anio, t.id));
      rows.push([t.item, nombreEq(t.equipo_id), t.descripcion, t.frecuencia, ...MESES.map((_, i) => { if (!ms.includes(i + 1)) return ''; const r = regPrev(anio, t.id, i + 1); return r ? 'R ' + fmt(r.fecha) : 'P'; }), pctTxt(cumplimiento(anio, { tareaId: t.id }).pct), t.registro]);
    });
    const c = cumplimiento(anio); rows.push([], ['Cumplimiento del plan', '', '', '', c.hechas + ' / ' + c.plan, pctTxt(c.pct)]);
    db.aprobaciones.filter(a => String(a.anio) === String(anio)).forEach(a => rows.push([a.etapa, a.usuario, fmtTs(a.ts)]));
    downloadFile('R055-plan-' + anio + '.csv', csv(rows), 'text/csv');
  },
  exportRegistros: () => {
    const rows = [['Fecha', 'Equipo', 'Tipo', 'Tarea', 'Mes plan', 'Año plan', 'Detalle', 'Realizó', 'Cargó', 'Cargado el', 'Afecta producto', 'Anulado', 'Motivo anulación', 'Fotos']];
    filtrarHist().forEach(r => rows.push([fmt(r.fecha), nombreEq(r.equipo_id), r.tipo, (byId('tareas', r.tarea_id) || {}).descripcion || '', MESES[r.mes_plan - 1] || '', r.anio, r.detalle, r.realizado_por, r.cargado_por, fmtTs(r.creado), yes(r.afecta_producto) ? 'Sí' : '', yes(r.anulado) ? 'Sí' : '', r.motivo_anulacion, fotoIds(r).map(fotoVer).join(' ')]));
    downloadFile('registros-mantenimiento-' + today() + '.csv', csv(rows), 'text/csv');
  },
  exportEquipos: () => {
    const rows = [['Código', 'Equipo', 'Sector', 'Marca', 'Modelo', 'C', 'S', 'A', 'Req. legal', 'Registro', 'Estado', 'Alta', 'Baja', 'Motivo baja']];
    db.equipos.forEach(e => rows.push([e.codigo, e.nombre, e.sector, e.marca, e.modelo, yes(e.crit_c) ? 'X' : '', yes(e.crit_s) ? 'X' : '', yes(e.crit_a) ? 'X' : '', yes(e.legal) ? 'Sí' : '', e.registro, e.estado, fmt(e.fecha_alta), fmt(e.fecha_baja), e.motivo_baja]));
    downloadFile('R018-equipos-' + today() + '.csv', csv(rows), 'text/csv');
  },
};
const togglePlan = ACTIONS.togglePlan;

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  e.preventDefault();
  const fn = ACTIONS[b.dataset.act];
  if (fn) fn(b.dataset, b);
});
document.addEventListener('change', async e => {
  const k = e.target.dataset && e.target.dataset.change;
  if (!k) return;
  if (k === 'anio') { state.anio = Number(e.target.value); render(); }
  else if (k === 'eqFiltro') { state.eqFiltro = e.target.value; render(); }
  else if (k.startsWith('hist.')) { state.hist[k.slice(5)] = e.target.value; render(); }
  else if (k === 'restore') {
    const file = e.target.files[0]; if (!file) return;
    try { const d = JSON.parse(await file.text()); if (!d.equipos) throw new Error('Archivo no válido'); if (!confirm('Se reemplazan los datos de este navegador por el respaldo. ¿Continuar?')) return; TABLES.forEach(t => (db[t] = d[t] || [])); backend.persistLocal(); toast('Respaldo restaurado'); render(); }
    catch (err) { toast(err.message, true); }
  }
});
document.addEventListener('submit', async e => {
  if (e.target.dataset.form === 'registro') {
    e.preventDefault();
    const ok = await submitRegistro(e.target);
    if (ok) { location.hash = 'inicio'; }
  }
});
$('#userSel').addEventListener('change', e => { localStorage.setItem(LS_USER, e.target.value); toast(e.target.value ? 'Usuario: ' + e.target.value : 'Sin usuario'); });
$('#menuBtn').addEventListener('click', () => $('#nav').classList.toggle('open'));
window.addEventListener('hashchange', () => { state.editPlan = false; render(); window.scrollTo(0, 0); });

async function init() {
  state.loadError = '';
  $('#app').innerHTML = '<p class="muted">Cargando datos…</p>';
  try { await backend.load(); }
  catch (e) { state.loadError = e.message; }
  if (!state.anio || !aniosDisponibles().includes(Number(state.anio))) state.anio = anioPorDefecto();
  render();
}
init();
