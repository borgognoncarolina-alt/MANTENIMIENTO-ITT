# Mantenimiento ITT

Web para gestionar el mantenimiento de equipos e infraestructura según el **P-23 Rev.3**:
inventario de equipos (**R.018**), plan anual con P/R por mes (**R.055**), registros preventivos y correctivos,
equipos fuera de servicio, inspecciones legales de terceros, firmas del plan e historial con auditoría.

- **Web:** archivos estáticos (`index.html`, `app.js`, `styles.css`), publicados con GitHub Pages.
- **Datos:** una planilla de Google Sheets, a la que la web accede mediante un script de Apps Script (`apps-script/Code.gs`).
- Sin la planilla conectada, la web funciona en **modo local**: los datos quedan solo en ese navegador (sirve para probar).

## 1. Publicar la web (GitHub Pages)
1. En el repositorio: **Settings → Pages**.
2. En *Source* elegir **Deploy from a branch**, rama **main**, carpeta **/ (root)**, y **Save**.
3. En 1–2 minutos la web queda en `https://borgognoncarolina-alt.github.io/MANTENIMIENTO-ITT/`.

> GitHub Pages gratis requiere que el repositorio sea **público**. Lo que queda a la vista es el código, no los datos, que están en la planilla.

## 2. Crear la base de datos (Google Sheets)
1. Crear una planilla nueva en Google Drive, por ejemplo **"Mantenimiento ITT – Datos"**.
2. En la planilla: **Extensiones → Apps Script**.
3. Borrar el contenido del editor y pegar todo el archivo `apps-script/Code.gs`. Guardar.
4. **Implementar → Nueva implementación** → tipo **Aplicación web**:
   - *Ejecutar como:* **Yo**
   - *Quién tiene acceso:* **Cualquier usuario**
5. **Implementar**, autorizar los permisos con tu cuenta de Google y copiar la **URL de la aplicación web** (termina en `/exec`).

## 3. Conectar la web con la planilla
1. Editar `config.js` en el repositorio y pegar la URL: `API_URL: 'https://script.google.com/macros/s/…/exec'`.
2. Abrir la web → **Configuración** → **Cargar datos iniciales del R.055 2027**. Esto carga los equipos, las tareas, el plan y los usuarios.
3. En **Configuración → Usuarios**, cargar las personas reales (nombre y rol).

Cada persona elige su nombre en el selector **Usuario** (arriba a la derecha). Ese nombre queda en cada registro y en cada firma.

> Si después cambiás `Code.gs`, hay que publicar una **nueva versión** desde *Implementar → Administrar implementaciones → editar → Nueva versión*. Así la URL se mantiene.

## Cómo se usa
| Pantalla | Para qué |
|---|---|
| **Inicio** | % de cumplimiento, tareas vencidas y pendientes, equipos fuera de servicio, vencimientos legales |
| **Plan anual (R.055)** | Grilla P/R por mes. Clic en una **P** para registrar. "Editar meses" cambia la planificación. Firmas Elaboró/Revisó/Aprobó. Imprimir/PDF y exportar a Excel |
| **Registrar** | Formulario para el celular: preventivo (cumple una tarea del plan) o correctivo |
| **Equipos (R.018)** | Alta, edición, baja con motivo (se conserva el historial), fuera de servicio / vuelta a servicio, tareas de cada equipo |
| **Inspecciones legales** | Inspecciones de terceros con vencimiento y enlace al certificado |
| **Historial** | Todos los registros con filtros. Se anulan con motivo; no se borran |
| **Configuración** | Conexión, usuarios, respaldo y auditoría de cambios |

### Reglas que aplica la web
- El **% de cumplimiento** cuenta solo los preventivos planificados (realizados / planificados). Los correctivos se muestran aparte (marca **C**) y no suman.
- Un preventivo hecho después del mes planificado se marca **con atraso** (amarillo).
- Si el plan se modifica después de aprobado, la web avisa que hay que volver a firmarlo.
- Los registros, las inspecciones y las firmas no se borran: se **anulan** con motivo, usuario y fecha. Todos los cambios quedan en la hoja `auditoria`.

## Estructura de la planilla
Hojas (las crea el script automáticamente): `usuarios`, `equipos`, `tareas`, `plan`, `registros`, `inspecciones`, `aprobaciones`, `auditoria`.
Se pueden consultar o filtrar en Google Sheets, pero conviene cargar todo desde la web para que quede la auditoría.

## Pendientes de completar con datos reales
- Criticidad C/S/A de cada equipo (según el R.018).
- Tarea y frecuencia de la **cortadora de caños** (en el R.055 figura "Completar").
- Fechas de las inspecciones legales de terceros (en el R.055 figura "Definir").
- Lista completa de equipos y usuarios reales.
