// Declaraciones iniciales
const ARCHIVOS = ['catalogo', 'recetas', 'grafo_vecinos', 'modelo_arbol', 'parametros', 'inventario_demo'];
const DATOS = {}; //json de la carpeta exports
const INDICE = {vida: {}, catalogo: {}, recetas: {}, grupos: {}}; //busquedas por nombre
let inventario = []; //registros del refri, con el mismo formato que inventario_demo.json
let hoy = hoyLocal(); //fecha de hoy; se puede cambiar para ver otro dia
let estado = {tabla: [], U: new Set(), w: {}, dias: {}}; //caducidad del refri (se recalcula con cada cambio)

// ---------- utilidades ----------
// fecha local de hoy en 'AAAA-MM-DD' (toISOString daria la fecha en UTC, que en la noche ya es el dia siguiente)
function hoyLocal(){
  const h = new Date();
  return h.getFullYear() + '-' + String(h.getMonth() + 1).padStart(2, '0') + '-' + String(h.getDate()).padStart(2, '0');
}

// 'AAAA-MM-DD' -> 'DD/MM/AAAA'
function fechaCorta(iso){
  const [a, m, d] = iso.split('-');
  return d + '/' + m + '/' + a;
}

// escapa un texto antes de meterlo en el html (evita XSS con textos del dataset o del inventario)
function esc(texto){
  return String(texto).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
}

// singular o plural segun la cantidad ("1 día", "3 días")
function plural(n, uno, varios){
  return n === 1 ? uno : varios;
}

// minusculas y sin acentos, para buscar ("limon" encuentra "limón")
function normalizar(texto){
  return String(texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

// aviso chico en la esquina (toast de Bootstrap)
function aviso(texto, tipo = 'success'){
  const t = $(`<div class="toast align-items-center text-bg-${tipo} border-0" role="status" aria-live="polite" aria-atomic="true">
                 <div class="d-flex"><div class="toast-body"></div>
                 <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="Cerrar"></button></div>
               </div>`);
  t.find('.toast-body').text(texto);
  $('#avisos').append(t);
  t.on('hidden.bs.toast', () => t.remove());
  new bootstrap.Toast(t[0], {delay: 3500}).show();
}

// ---------- inventario y fecha guardados en el navegador ----------
function guardarInventario(){
  try{ localStorage.setItem('refri_inventario', JSON.stringify(inventario)); }
  catch(e){ console.warn('No se pudo guardar el inventario en el navegador', e); }
}

function leerInventario(){
  try{
    const lista = JSON.parse(localStorage.getItem('refri_inventario') || '[]');
    return Array.isArray(lista) ? lista : [];
  }catch(e){ return []; }
}

function guardarHoy(){
  try{
    if(hoy === hoyLocal()) localStorage.removeItem('refri_hoy'); //la fecha real no se guarda
    else localStorage.setItem('refri_hoy', hoy);
  }catch(e){ console.warn('No se pudo guardar la fecha en el navegador', e); }
}

function leerHoy(){
  try{
    const valor = localStorage.getItem('refri_hoy');
    return /^\d{4}-\d{2}-\d{2}$/.test(valor || '') ? valor : null;
  }catch(e){ return null; }
}

// ---------- carga de exports ----------
function load(){
  Promise.all(ARCHIVOS.map(n => fetch('exports/' + n + '.json').then(resp => {
    if(!resp.ok) throw new Error(n + '.json (' + resp.status + ')');
    return resp.json();
  }))).then(lista => {
    ARCHIVOS.forEach((n, k) => { DATOS[n] = lista[k]; });
    iniciar();
  }).catch(error => {
    console.warn('No se pudieron leer las exportaciones:', error);
    $('#cargando').addClass('d-none');
    $('#cargaManual').removeClass('d-none');
  });
}

// sin servidor: el usuario selecciona los json de la carpeta exports
function cargarArchivos(archivos){
  const lecturas = Array.from(archivos).map(a => a.text().then(t => [a.name.replace(/\.json$/i, ''), JSON.parse(t)]));
  Promise.all(lecturas).then(pares => {
    pares.forEach(([nombre, datos]) => { if(ARCHIVOS.includes(nombre)) DATOS[nombre] = datos; });
    const faltan = ARCHIVOS.filter(n => !(n in DATOS));
    if(faltan.length){
      $('#faltanArchivos').html('Faltan: ' + faltan.map(n => '<code>' + n + '.json</code>').join(', '));
      return;
    }
    $('#cargaManual').addClass('d-none');
    iniciar();
  }).catch(error => { $('#faltanArchivos').text('No se pudo leer un archivo: ' + error.message); });
}

// ---------- arranque ----------
function iniciar(){
  DATOS.catalogo.forEach(c => { INDICE.vida[c.ingrediente] = c.vida_util_dias; INDICE.catalogo[c.ingrediente] = c; });
  DATOS.recetas.forEach(r => {
    INDICE.recetas[r.nombre] = r;
    if(r.grupo !== null) INDICE.grupos[r.grupo] = (INDICE.grupos[r.grupo] || 0) + 1;
  });

  //el arbol de decision corre aqui: clase de las recetas sin tipo de platillo y revision contra lo que dio Python
  let iguales = 0;
  DATOS.recetas.forEach(r => {
    const prediccion = predecirArbol(DATOS.modelo_arbol, variablesReceta(r, DATOS.modelo_arbol));
    if(prediccion.clase === r.clase_arbol) iguales++;
    if(r.clase_origen === 'arbol') r.clase = prediccion.clase;
  });
  DATOS.verificacion = {iguales: iguales, total: DATOS.recetas.length};
  console.log('Arbol de decision en el navegador: ' + iguales + ' de ' + DATOS.recetas.length + ' predicciones iguales a scikit-learn');

  inventario = leerInventario().filter(reg => INDICE.vida[reg.ingrediente] !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(reg.fecha_compra || ''));
  hoy = leerHoy() || hoyLocal();
  modo = inventario.length ? 'prioridad' : 'recetario';

  $('#cargando').addClass('d-none');
  $('#app').removeClass('d-none');
  prepararInventario();
  prepararFiltros();
  prepararMenu();
  bindInputs();
  bindInventario();
  bindFiltros();
  bindMenu();
  applyStateToUI();
  renderPie();
  renderTodo();
}

// recalcula la caducidad del refri y vuelve a pintar todo
function renderTodo(){
  const p = DATOS.parametros;
  const tabla = calcularCaducidad(inventario, INDICE.vida, hoy, p.umbral_urgente, p.umbral_pronto);
  const util = inventarioUtil(tabla);
  estado = {tabla: tabla, U: util.U, w: util.w, dias: util.dias};
  renderHoy();
  renderAlertas();
  renderRibbon();
  renderInventario();
  renderCatalogo();
  renderRecetas(false);
  renderMenu();
}

function renderHoy(){
  $('#f_hoy').val(hoy);
  const simulada = hoy !== hoyLocal();
  $('#badge_simulada, #btn_hoy_real').toggleClass('d-none', !simulada);
}

function renderPie(){
  $('#pie').text('Datos: RecetasDeLaAbuela (SomosNLP) y FoodKeeper (USDA).');
}

function abrirTab(nombre){
  $('.tab').removeClass('active');
  $('.tab[data-tab="' + nombre + '"]').addClass('active');
  $('.tabcontent').removeClass('active');
  $('#tab_' + nombre).addClass('active');
}

function bindInputs(){
  $('.tab').on('click', function(){ abrirTab($(this).data('tab')); });
  $(document).on('click', '.ir-tab', function(e){ e.preventDefault(); abrirTab($(this).attr('data-tab')); });

  $('#f_hoy').on('change', e => {
    if(!e.target.value) return;
    hoy = e.target.value;
    guardarHoy();
    renderTodo();
  });
  $('#btn_hoy_real').on('click', () => { hoy = hoyLocal(); guardarHoy(); renderTodo(); });
}

$(function(){
  $('#archivosExports').on('change', e => cargarArchivos(e.target.files));
  load();
});
