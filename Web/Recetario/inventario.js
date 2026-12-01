// Mi refri, catalogo, captura de productos y alertas de caducidad

// imagen de cada producto: assets/img/<nombre sin acentos ni espacios>.jpg
// en la carpeta hay una imagen provisional por producto; se reemplaza por la foto con el mismo nombre
const CARPETA_IMG = 'assets/img/';
const SIN_IMAGEN = CARPETA_IMG + 'sin-imagen.jpg'; //se muestra si falta el archivo

const UNIDADES = ['piezas', 'g', 'kg', 'ml', 'l', 'manojo', 'cabeza', 'paquete', 'lata'];
//texto y clase css de cada estado
const ESTADOS = {
  'caducado': {texto: 'Caducado', css: 'estado-caducado'},
  'urgente': {texto: 'Urgente', css: 'estado-urgente'},
  'pronto': {texto: 'Pronto', css: 'estado-pronto'},
  'en buen estado': {texto: 'En buen estado', css: 'estado-bien'}
};

// nombre del archivo de la imagen: "tortilla de maíz" -> "tortilla-de-maiz.jpg"
function archivoImagen(ingrediente){
  return normalizar(ingrediente).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') + '.jpg';
}

// etiqueta img del producto; si el archivo no existe se cambia por sin-imagen.jpg
function imagenProducto(ingrediente, clase){
  return `<img src="${CARPETA_IMG}${archivoImagen(ingrediente)}" alt="${esc(ingrediente)}" class="${clase}" loading="lazy"
               onerror="this.onerror=null; this.src='${SIN_IMAGEN}';">`;
}

function lugarTexto(lugar){
  return lugar.startsWith('alacena') ? 'Alacena' : 'Refrigerador';
}

// texto de los dias que le quedan a un producto
function diasTexto(d){
  if(d < -1) return 'caducó hace ' + (-d) + ' días';
  if(d === -1) return 'caducó ayer';
  if(d === 0) return 'caduca hoy';
  if(d === 1) return 'caduca mañana';
  return 'caduca en ' + d + ' días';
}

// version corta para chips y tarjetas
function diasCorto(d){
  if(d < 0) return 'caducado';
  if(d === 0) return 'hoy';
  if(d === 1) return 'mañana';
  return d + ' días';
}

function badgeEstado(nombreEstado){
  const p = DATOS.parametros;
  const rangos = {'caducado': 'ya caducó', 'urgente': '0 a ' + p.umbral_urgente + ' días',
                  'pronto': (p.umbral_urgente + 1) + ' a ' + p.umbral_pronto + ' días', 'en buen estado': 'más de ' + p.umbral_pronto + ' días'};
  const e = ESTADOS[nombreEstado];
  return `<span class="badge ${e.css}" title="${rangos[nombreEstado]}">${e.texto}</span>`;
}

// selects del modal de captura
function prepararInventario(){
  const sel = $('#pIngrediente').empty();
  sel.append('<option value="">Elige un producto</option>');
  DATOS.catalogo.map(c => c.ingrediente).sort(compararTexto).forEach(i => {
    sel.append(`<option value="${esc(i)}">${esc(i)}</option>`);
  });
  $('#pUnidad').html(UNIDADES.map(u => `<option value="${u}">${u}</option>`).join(''));
}

// ---------- alertas y cinta de resumen ----------
function renderAlertas(){
  const p = DATOS.parametros;
  const caducados = estado.tabla.filter(f => f.estado === 'caducado');
  const urgentes = estado.tabla.filter(f => f.estado === 'urgente');
  const pronto = estado.tabla.filter(f => f.estado === 'pronto');
  //lista de productos; despues de 6 solo se dice cuantos mas hay
  const lista = filas => {
    const textos = filas.slice(0, 6).map(f => `<strong>${esc(f.ingrediente)}</strong> (${diasTexto(f.dias_restantes)})`);
    if(filas.length > 6) textos.push(`y ${filas.length - 6} más`);
    return textos.join(', ');
  };
  let html = '';
  if(!inventario.length){
    html += `<div class="alert alert-info py-2 mb-2 small"><i class="fa-solid fa-circle-info"></i> Tu refri está vacío. Agrega productos desde el
             <a href="#" class="ir-tab alert-link" data-tab="catalogo">catálogo</a> o <a href="#" class="alert-link" id="link_demo">carga el refri de ejemplo</a>.</div>`;
  }
  if(caducados.length){
    html += `<div class="alert alert-danger py-2 mb-2 small d-flex flex-wrap justify-content-between align-items-center gap-2">
               <div><i class="fa-solid fa-triangle-exclamation"></i> <strong>Caducados:</strong> ${lista(caducados)}. Ya no cuentan para las recetas.</div>
               <button type="button" class="btn btn-sm btn-outline-danger" id="btn_quitar_caducados">Quitar caducados</button>
             </div>`;
  }
  if(urgentes.length){
    html += `<div class="alert alert-warning py-2 mb-2 small d-flex flex-wrap justify-content-between align-items-center gap-2">
               <div><i class="fa-solid fa-clock"></i> <strong>Urgente (0 a ${p.umbral_urgente} días):</strong> ${lista(urgentes)}.</div>
               <button type="button" class="btn btn-sm btn-warning" id="btn_ver_rescate"><i class="fa-solid fa-fire"></i> Ver recetas que los rescatan</button>
             </div>`;
  }
  if(pronto.length){
    html += `<div class="alert alert-light border py-2 mb-2 small"><i class="fa-solid fa-hourglass-half"></i>
             <strong>Pronto (${p.umbral_urgente + 1} a ${p.umbral_pronto} días):</strong> ${lista(pronto)}.</div>`;
  }
  $('#alertas').html(html);
}

function renderRibbon(){
  $('#r_productos').text(inventario.length);
  $('#r_urgentes').text(estado.tabla.filter(f => f.estado === 'urgente').length);
  $('#r_caducados').text(estado.tabla.filter(f => f.estado === 'caducado').length);
  $('#r_factibles').text(DATOS.recetas.filter(r => esFactible(r.ingredientes, estado.U)).length);
  $('#r_recetas').text(DATOS.recetas.length);
}

// ---------- mi refri ----------
function renderInventario(){
  const tb = $('#tabla_refri tbody').empty();
  $('#refri_vacio').toggleClass('d-none', inventario.length > 0);
  $('#tabla_refri').toggleClass('d-none', inventario.length === 0);
  estado.tabla.forEach(f => {
    const ajuste = inventario[f.idx].ajuste_dias || 0;
    tb.append(`<tr>
      <td><div class="d-flex align-items-center gap-2">${imagenProducto(f.ingrediente, 'miniatura')}<span>${esc(f.ingrediente)}</span></div></td>
      <td>${esc(f.cantidad)}</td>
      <td>${fechaCorta(f.fecha_compra)}</td>
      <td>${fechaCorta(f.fecha_caducidad)}</td>
      <td>${f.dias_restantes}</td>
      <td>${badgeEstado(f.estado)}</td>
      <td class="text-nowrap">
        <button type="button" class="btn btn-sm btn-outline-secondary ajuste" data-idx="${f.idx}" data-cambio="-1" title="Un día menos"><i class="fa-solid fa-minus"></i></button>
        <span class="ajuste-valor">${ajuste > 0 ? '+' : ''}${ajuste}</span>
        <button type="button" class="btn btn-sm btn-outline-secondary ajuste" data-idx="${f.idx}" data-cambio="1" title="Un día más"><i class="fa-solid fa-plus"></i></button>
      </td>
      <td><button type="button" class="btn btn-sm btn-outline-danger borrar" data-idx="${f.idx}" title="Quitar del refri"><i class="fa-solid fa-trash"></i></button></td>
    </tr>`);
  });
}

// ---------- catalogo ----------
function renderCatalogo(){
  const texto = normalizar($('#cat_buscar').val());
  const lugar = $('#cat_lugar').val();
  const orden = $('#cat_orden').val();
  const lista = DATOS.catalogo.filter(c => (!texto || normalizar(c.ingrediente).includes(texto))
                                           && (!lugar || c.lugar.startsWith(lugar)));
  if(orden === 'recetas') lista.sort((a, b) => (b.recetas - a.recetas) || compararTexto(a.ingrediente, b.ingrediente));
  else if(orden === 'vida') lista.sort((a, b) => (a.vida_util_dias - b.vida_util_dias) || compararTexto(a.ingrediente, b.ingrediente));
  else lista.sort((a, b) => compararTexto(a.ingrediente, b.ingrediente));

  $('#grid_catalogo').html(lista.length ? lista.map(c => {
    let enRefri = '';
    if(estado.dias[c.ingrediente] !== undefined){
      const d = estado.dias[c.ingrediente];
      enRefri = `<span class="badge ${ESTADOS[estadoProducto(d, DATOS.parametros.umbral_urgente, DATOS.parametros.umbral_pronto)].css}">En tu refri: ${diasCorto(d)}</span>`;
    }else if(inventario.some(reg => reg.ingrediente === c.ingrediente)){
      enRefri = '<span class="badge estado-caducado">En tu refri: caducado</span>';
    }
    return `<div class="col"><div class="card h-100 producto text-center">
      ${imagenProducto(c.ingrediente, 'card-img-top')}
      <div class="card-body p-2">
        <div class="fw-semibold nombre-producto">${esc(c.ingrediente)}</div>
        <div class="small text-muted">${c.vida_util_dias} ${plural(c.vida_util_dias, 'día', 'días')} · ${lugarTexto(c.lugar)}</div>
        <div class="small text-muted">En ${c.recetas} ${plural(c.recetas, 'receta', 'recetas')}${c.aproximacion ? ` · <span class="aprox" title="${esc(c.nota)}">aprox.</span>` : ''}</div>
        <div class="mt-1">${enRefri}</div>
      </div>
      <div class="card-footer bg-transparent border-0 p-2 pt-0">
        <button type="button" class="btn btn-sm btn-type1 w-100 agregar" data-ingrediente="${esc(c.ingrediente)}"><i class="fa-solid fa-plus"></i> Agregar</button>
      </div>
    </div></div>`;
  }).join('') : '<p class="text-muted">No hay productos con esa búsqueda.</p>');
}

// ---------- captura de producto por catalogo ----------
function abrirCaptura(ingrediente){
  $('#pIngrediente').val(ingrediente || '');
  $('#pCantidad').val(1);
  $('#pUnidad').val('piezas');
  $('#pFechaCompra').val(hoy);
  $('#pAjuste').val(0);
  actualizarVistaPrevia();
  bootstrap.Modal.getOrCreateInstance('#modalProducto').show();
}

// vida util por default y fecha de caducidad del producto elegido
function actualizarVistaPrevia(){
  const p = DATOS.parametros;
  const ingrediente = $('#pIngrediente').val();
  const compra = $('#pFechaCompra').val();
  if(!ingrediente || !compra){
    $('#pVistaPrevia').html('<span class="text-muted">Elige un producto y la fecha de compra para ver cuándo caduca.</span>');
    return;
  }
  const c = INDICE.catalogo[ingrediente];
  const ajuste = parseInt($('#pAjuste').val(), 10) || 0;
  const f = calcularCaducidad([{ingrediente: ingrediente, fecha_compra: compra, ajuste_dias: ajuste}], INDICE.vida, hoy, p.umbral_urgente, p.umbral_pronto)[0];
  $('#pVistaPrevia').html(`
    <div class="d-flex gap-3 align-items-start">
    ${imagenProducto(ingrediente, 'foto-producto')}
    <div>
    <div><strong>Vida útil por default:</strong> ${c.vida_util_dias} ${plural(c.vida_util_dias, 'día', 'días')} (${lugarTexto(c.lugar)}; FoodKeeper: ${esc(c.producto_foodkeeper)})
      ${c.aproximacion ? '<span class="badge text-bg-light border">aproximación</span>' : ''}</div>
    ${c.nota ? `<div class="small text-muted">${esc(c.nota)}</div>` : ''}
    <div class="mt-2"><strong>Caduca:</strong> ${fechaCorta(f.fecha_caducidad)} (${diasTexto(f.dias_restantes)}) ${badgeEstado(f.estado)}</div>
    </div>
    </div>`);
}

// guarda el producto en el refri (en el navegador, porque Netlify no corre PHP)
function saveProduct(){
  const ingrediente = $('#pIngrediente').val();
  const compra = $('#pFechaCompra').val();
  if(!ingrediente){ aviso('Elige un producto del catálogo', 'danger'); return; }
  if(!compra){ aviso('Escribe la fecha de compra', 'danger'); return; }
  const cantidad = parseFloat($('#pCantidad').val());
  const reg = {ingrediente: ingrediente, cantidad: isNaN(cantidad) ? 1 : cantidad, unidad: $('#pUnidad').val(), fecha_compra: compra};
  const ajuste = parseInt($('#pAjuste').val(), 10) || 0;
  if(ajuste !== 0) reg.ajuste_dias = ajuste;
  inventario.push(reg);
  guardarInventario();
  $('#btnCerrar').click();
  renderTodo();
  aviso('Se agregó ' + ingrediente + ' al refri');
}

function cargarDemo(){
  if(inventario.length && !confirm('Esto reemplaza lo que tienes en el refri. ¿Continuar?')) return;
  inventario = JSON.parse(JSON.stringify(DATOS.inventario_demo.inventario));
  hoy = DATOS.parametros.hoy_demo;
  guardarInventario();
  guardarHoy();
  modo = 'prioridad';
  applyStateToUI();
  renderTodo();
  aviso('Se cargó el refri de ejemplo con la fecha ' + fechaCorta(hoy));
}

// descarga el refri como json (mismo formato que inventario_demo.json)
function descargarInventario(){
  const blob = new Blob([JSON.stringify({inventario: inventario}, null, 2)], {type: 'application/json'});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'inventario.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function bindInventario(){
  $('#btn_agregar, #btn_agregar2').on('click', () => abrirCaptura(''));
  $('#grid_catalogo').on('click', '.agregar', function(){ abrirCaptura($(this).attr('data-ingrediente')); });
  $('#cat_buscar').on('input', renderCatalogo);
  $('#cat_lugar, #cat_orden').on('change', renderCatalogo);

  $('#pIngrediente, #pFechaCompra, #pAjuste').on('change input', actualizarVistaPrevia);
  $('#pMenos').on('click', () => { $('#pAjuste').val((parseInt($('#pAjuste').val(), 10) || 0) - 1); actualizarVistaPrevia(); });
  $('#pMas').on('click', () => { $('#pAjuste').val((parseInt($('#pAjuste').val(), 10) || 0) + 1); actualizarVistaPrevia(); });
  $('#formProducto').on('submit', e => { e.preventDefault(); saveProduct(); });

  $('#tabla_refri').on('click', '.ajuste', function(){
    const reg = inventario[Number($(this).attr('data-idx'))];
    reg.ajuste_dias = (reg.ajuste_dias || 0) + Number($(this).attr('data-cambio'));
    if(reg.ajuste_dias === 0) delete reg.ajuste_dias;
    guardarInventario();
    renderTodo();
  });
  $('#tabla_refri').on('click', '.borrar', function(){
    const idx = Number($(this).attr('data-idx'));
    const nombre = inventario[idx].ingrediente;
    inventario.splice(idx, 1);
    guardarInventario();
    renderTodo();
    aviso('Se quitó ' + nombre + ' del refri', 'secondary');
  });

  $('#btn_demo').on('click', cargarDemo);
  $(document).on('click', '#link_demo', e => { e.preventDefault(); cargarDemo(); });
  $('#btn_descargar').on('click', descargarInventario);
  $('#btn_vaciar').on('click', () => {
    if(!inventario.length || !confirm('¿Vaciar el refri?')) return;
    inventario = [];
    guardarInventario();
    renderTodo();
  });
  $(document).on('click', '#btn_quitar_caducados', () => {
    const caducados = new Set(estado.tabla.filter(f => f.estado === 'caducado').map(f => f.idx));
    inventario = inventario.filter((reg, idx) => !caducados.has(idx));
    guardarInventario();
    renderTodo();
    aviso(caducados.size === 1 ? 'Se quitó 1 producto caducado' : 'Se quitaron ' + caducados.size + ' productos caducados', 'secondary');
  });
  $(document).on('click', '#btn_ver_rescate', () => {
    modo = 'prioridad';
    filtros.disponibilidad = 'caducar';
    applyStateToUI();
    renderRecetas(true);
    abrirTab('recetas');
    document.getElementById('tabs').scrollIntoView({behavior: 'smooth'});
  });
}
