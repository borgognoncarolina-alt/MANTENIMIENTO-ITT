/**
 * Mantenimiento ITT — base de datos en Google Sheets.
 * Pegar este archivo en Extensiones > Apps Script de la planilla y publicarlo
 * como "Aplicación web" (ver README del repositorio).
 * Cada tabla es una hoja; la primera columna es "id". Los valores se guardan como texto.
 */
var TABLES = ['usuarios', 'equipos', 'tareas', 'plan', 'registros', 'inspecciones', 'aprobaciones', 'auditoria'];

function doGet(e) {
  try {
    var op = (e && e.parameter && e.parameter.op) || 'all';
    if (op === 'ping') return json({ ok: true, ts: new Date().toISOString() });
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var data = {};
    TABLES.forEach(function (t) { data[t] = readTable(ss, t); });
    return json({ ok: true, data: data });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var req = JSON.parse(e.postData.contents);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (req.op === 'bulk') {
      // Agrupa por tabla para escribir rápido.
      var byTable = {};
      req.items.forEach(function (it) { (byTable[it.table] = byTable[it.table] || []).push(it.row); });
      Object.keys(byTable).forEach(function (t) { upsertMany(ss, t, byTable[t]); });
      return json({ ok: true });
    }
    return json({ ok: false, error: 'Operación desconocida' });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

/** Ejecutar una vez a mano (opcional): crea todas las hojas. */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  TABLES.forEach(function (t) { sheetFor(ss, t); });
}

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function sheetFor(ss, t) {
  var sh = ss.getSheetByName(t);
  if (!sh) {
    sh = ss.insertSheet(t);
    sh.getRange('A1').setValue('id');
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, 40).setFontWeight('bold');
  }
  return sh;
}

function readTable(ss, t) {
  var sh = ss.getSheetByName(t);
  if (!sh || sh.getLastRow() < 2) return [];
  var v = sh.getDataRange().getDisplayValues();
  var h = v[0];
  var out = [];
  for (var r = 1; r < v.length; r++) {
    if (v[r][0] === '') continue;
    var o = {};
    for (var c = 0; c < h.length; c++) if (h[c]) o[h[c]] = v[r][c];
    out.push(o);
  }
  return out;
}

function upsertMany(ss, t, rows) {
  if (TABLES.indexOf(t) < 0) throw new Error('Tabla inválida: ' + t);
  var sh = sheetFor(ss, t);
  var lastCol = Math.max(1, sh.getLastColumn());
  var h = sh.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
  // Agrega columnas nuevas si hace falta.
  rows.forEach(function (row) {
    Object.keys(row).forEach(function (k) {
      if (h.indexOf(k) < 0) { h.push(k); sh.getRange(1, h.length).setValue(k).setFontWeight('bold'); }
    });
  });
  var n = sh.getLastRow() - 1;
  var data = n > 0 ? sh.getRange(2, 1, n, h.length).getDisplayValues() : [];
  var index = {};
  data.forEach(function (r, i) { index[r[0]] = i; });
  rows.forEach(function (row) {
    var id = String(row.id);
    var i = index[id];
    if (i === undefined) { data.push(h.map(function () { return ''; })); i = data.length - 1; index[id] = i; }
    h.forEach(function (k, c) { if (row.hasOwnProperty(k)) data[i][c] = row[k] == null ? '' : String(row[k]); });
  });
  if (data.length) {
    var rg = sh.getRange(2, 1, data.length, h.length);
    rg.setNumberFormat('@');
    rg.setValues(data);
  }
}
