// Datos iniciales tomados del R.055 Rev.1 (Plan 2027) y del P-23 Rev.3.
// La criticidad (C/S/A) se deja vacía: completar según el R.018.
window.ITT_SEED = (function () {
  const ANIO = '2027';
  const usuarios = [
    { id: 'u1', nombre: 'Mantenimiento', rol: 'Mantenimiento', activo: '1' },
    { id: 'u2', nombre: 'Calidad', rol: 'Calidad', activo: '1' },
    { id: 'u3', nombre: 'Responsable de Fábrica', rol: 'Responsable de Fábrica', activo: '1' },
    { id: 'u4', nombre: 'Gerencia', rol: 'Gerencia', activo: '1' },
    { id: 'u5', nombre: 'Operador', rol: 'Operador', activo: '1' },
  ];

  // [id, nombre, registro, legal]
  const eq = [
    ['eq01', 'Máquinas de soldar (7)', 'R.035', ''],
    ['eq02', 'Cortador de plasma y pantógrafo', 'R.038', ''],
    ['eq03', 'Viradores (2)', 'R.037', ''],
    ['eq04', 'Horno de electrodos', 'R.055', ''],
    ['eq05', 'Cortadora de caños', 'R.055', ''],
    ['eq06', 'Cortadora basculante', 'R.055', ''],
    ['eq07', 'Taladro radial', 'R.055', ''],
    ['eq08', 'Cabina de granallado', 'R.055', ''],
    ['eq09', 'Cabina de pintura', 'R.055', ''],
    ['eq10', 'Compresor central y recipientes de aire', 'R.055', '1'],
    ['eq11', 'Autoelevador', 'R.055', '1'],
    ['eq12', 'Puentes grúa', 'R.055', '1'],
    ['eq13', 'Zorra manual de carga', 'R.055', ''],
    ['eq14', 'Instalación eléctrica y puesta a tierra', 'R.055', '1'],
    ['eq15', 'Equipo del granallador', 'R.029', ''],
    ['eq16', 'Elementos de izaje (eslingas, ganchos, pestillos)', 'R.055', '1'],
  ];
  const equipos = eq.map(([id, nombre, registro, legal], i) => ({
    id, codigo: 'EQ-' + String(i + 1).padStart(2, '0'), nombre, sector: '', marca: '', modelo: '',
    crit_c: '', crit_s: '', crit_a: '', legal, registro, estado: 'Operativo',
    fecha_alta: '', fecha_baja: '', motivo_baja: '', notas: '',
  }));

  const M = '1,2,3,4,5,6,7,8,9,10,11,12';
  // [id, equipo, ítem, tarea, frecuencia, registro, meses 2027]
  const ta = [
    ['ta01', 'eq01', 1, 'Limpieza; cables, pinzas, torcha, contactos y gas', 'Trimestral', 'R.035', '3,6,9,12'],
    ['ta02', 'eq02', 2, 'Limpieza; antorcha, boquilla, rieles, válvulas y parada de emergencia', 'Trimestral', 'R.038', '2,5,8,11'],
    ['ta03', 'eq03', 3, 'Rodamientos, aceite, motor, comandos y cables', 'Trimestral', 'R.037', '1,4,7,10'],
    ['ta04', 'eq04', 4, 'Limpieza y verificación eléctrica (control diario de temperatura: operador, I-12)', 'Semestral', 'R.055', '4,10'],
    ['ta06', 'eq06', 6, 'Conexión eléctrica, disco, resguardos y parada', 'Semestral', 'R.055', '5,11'],
    ['ta07', 'eq07', 7, 'Conexión eléctrica, resguardos y lubricación', 'Anual', 'R.055', '8'],
    ['ta08', 'eq08', 8, 'Recambio y limpieza en seco de los 12 cartuchos (I-21); revisión eléctrica', 'Semestral', 'R.055', '3,9'],
    ['ta09', 'eq09', 9, 'Limpieza del piso (I-21)', 'Mensual', 'R.055', M],
    ['ta10', 'eq09', 10, 'Recambio filtros 1.ª línea (I-21)', 'Semestral', 'R.055', '4,10'],
    ['ta11', 'eq09', 11, 'Recambio filtros 2.ª línea (I-21)', 'Anual', 'R.055', '10'],
    ['ta12', 'eq10', 12, 'Filtros de aire, aceite, correas y purga del tanque', 'Trimestral', 'R.055', '2,5,8,11'],
    ['ta13', 'eq11', 13, 'Revisión general (control diario: operador)', 'Mensual', 'R.055', M],
    ['ta14', 'eq12', 14, 'Ganchos, pestillos, cable y comandos', 'Mensual', 'R.055', M],
    ['ta15', 'eq12', 15, 'Contactos, roldanas y finales de carrera', 'Semestral', 'R.055', '1,7'],
    ['ta16', 'eq13', 16, 'Ruedas, horquillas e hidráulico', 'Trimestral', 'R.055', '3,6,9,12'],
    ['ta17', 'eq14', 17, 'Tableros, disyuntores y luminarias', 'Mensual', 'R.055', M],
    ['ta18', 'eq15', 18, 'Relevamiento de casco, capa, manguera y filtro (I-21)', 'Bimestral', 'R.029', '2,4,6,8,10,12'],
    ['ta19', 'eq15', 19, 'Recambio filtro de carbón activado (I-21)', 'Anual', 'R.029', '1'],
  ];
  const tareas = ta.map(([id, equipo_id, item, descripcion, frecuencia, registro]) => ({
    id, equipo_id, item: String(item), descripcion, frecuencia, registro, responsable: 'Mantenimiento', activa: '1',
  }));
  const plan = ta.map(([id, , , , , , meses]) => ({ id: 'pl' + ANIO + '-' + id, anio: ANIO, tarea_id: id, meses }));

  return { usuarios, equipos, tareas, plan, registros: [], inspecciones: [], aprobaciones: [], auditoria: [] };
})();
