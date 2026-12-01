// Menu de varios dias: el camino mas corto entre dos recetas parecidas

let ultimoMenu = null; //[primera, ultima] del ultimo menu armado (se vuelve a pintar si cambia el refri)

function prepararMenu(){
  const nombres = DATOS.recetas.map(r => r.nombre).sort(compararTexto);
  $('#lista_recetas').html(nombres.map(n => `<option value="${esc(n)}"></option>`).join(''));
}

function armarMenu(origen, destino){
  if(!INDICE.recetas[origen] || !INDICE.recetas[destino]){
    $('#resultado_menu').html('<div class="alert alert-warning">Elige las dos recetas de la lista (escribe y selecciona el nombre).</div>');
    ultimoMenu = null;
    return;
  }
  if(origen === destino){
    $('#resultado_menu').html('<div class="alert alert-warning">Elige dos recetas distintas.</div>');
    ultimoMenu = null;
    return;
  }
  ultimoMenu = [origen, destino];
  renderMenu();
}

function renderMenu(){
  if(!ultimoMenu) return;
  const [origen, destino] = ultimoMenu;
  const resultado = dijkstra(DATOS.grafo_vecinos.vecinos, origen, destino);
  if(!resultado.camino){
    $('#resultado_menu').html('<div class="alert alert-warning">No se pudo armar un menú con esas dos recetas.</div>');
    return;
  }
  const N = nombre => INDICE.recetas[nombre].ingredientes;
  const dias = resultado.camino.map((nombre, k) => {
    const r = INDICE.recetas[nombre];
    const aprovecha = k > 0
      ? `<div class="small text-muted">Aprovecha del día anterior: ${comparten(N(resultado.camino[k - 1]), N(nombre)).map(esc).join(', ')}</div>`
      : '';
    const puedes = esFactible(r.ingredientes, estado.U) ? '<span class="badge text-bg-success">la puedes hacer</span>' : '';
    return `<li class="list-group-item d-flex flex-wrap justify-content-between align-items-start gap-2">
      <div><div class="small text-muted">Día ${k + 1}</div>
        <a href="#" class="ver-receta fw-semibold" data-nombre="${esc(nombre)}">${esc(nombre)}</a>${aprovecha}</div>
      <div>${badgeClase(r)} ${puedes}</div>
    </li>`;
  }).join('');
  $('#resultado_menu').html(`<p class="fw-semibold mb-2">Menú de ${resultado.camino.length} días</p><ul class="list-group">${dias}</ul>`);
}

function bindMenu(){
  $('#btn_menu').on('click', () => armarMenu($('#m_origen').val().trim(), $('#m_destino').val().trim()));
  $('#btn_menu_demo').on('click', () => {
    const p = DATOS.parametros;
    $('#m_origen').val(p.origen_demo);
    $('#m_destino').val(p.destino_demo);
    armarMenu(p.origen_demo, p.destino_demo);
  });
}
