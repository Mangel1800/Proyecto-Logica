// Recetario, modo prioridad por caducidad, filtros de busqueda y detalle de cada receta

// Declaraciones iniciales
//arreglos para los select multiples (chips)
const filtros = {
  texto: '',
  clase: null,
  con: [],
  sin: [],
  tiempo: null,
  dificultad: null,
  disponibilidad: null,
  grupo: null
};
const selects = ['clase', 'tiempo', 'dificultad', 'disponibilidad'];
const ETIQUETAS = {texto: 'Buscar', clase: 'Tipo', con: 'Con', sin: 'Sin', tiempo: 'Tiempo', dificultad: 'Dificultad',
                   disponibilidad: 'Disponibilidad', grupo: 'Grupo de recetas parecidas'};
const OPCIONES_TIEMPO = [['15', 'hasta 15 min'], ['30', 'hasta 30 min'], ['45', 'hasta 45 min'], ['60', 'hasta 1 hora'], ['120', 'hasta 2 horas']];
const OPCIONES_DISPONIBILIDAD = [['factibles', 'Tengo todo'], ['max1', 'Me falta máximo 1'], ['caducar', 'Rescata algo urgente']];
const PASO = 24; //tarjetas que se agregan con "Ver mas"
let modo = 'recetario'; //'prioridad' o 'recetario'
let mostrar = PASO;

function fillSelect(id, items, texto){
  const sel = $('#' + id).empty();
  sel.append(`<option value="">${texto}</option>`);
  items.forEach(([valor, etiqueta]) => sel.append(`<option value="${esc(valor)}">${esc(etiqueta)}</option>`));
}

function prepararFiltros(){
  const ingredientes = DATOS.catalogo.map(c => c.ingrediente).sort(compararTexto).map(i => [i, i]);
  fillSelect('clase', DATOS.modelo_arbol.clases.map(c => [c, c]), 'Todos');
  fillSelect('con', ingredientes, 'Añadir ingrediente');
  fillSelect('sin', ingredientes, 'Añadir ingrediente');
  fillSelect('tiempo', OPCIONES_TIEMPO, 'Cualquiera');
  fillSelect('dificultad', Object.keys(DATOS.modelo_arbol.orden_dificultad).map(d => [d, d]), 'Cualquiera');
  fillSelect('disponibilidad', OPCIONES_DISPONIBILIDAD, 'Todas');
}

// texto del chip de cada filtro
function textoFiltro(k, valor){
  if(k === 'tiempo') return OPCIONES_TIEMPO.find(o => o[0] === valor)[1];
  if(k === 'disponibilidad') return OPCIONES_DISPONIBILIDAD.find(o => o[0] === valor)[1];
  if(k === 'grupo') return '#' + valor;
  return valor;
}

function updateListado(){
  // chips de los filtros activos; la 'x' quita el filtro
  const lbl = $('#lbl_filtros').empty();
  let hay = false;
  for(const [k, v] of Object.entries(filtros)){
    const valores = Array.isArray(v) ? v : (v ? [v] : []);
    valores.forEach((item, idx) => {
      hay = true;
      const chip = $('<span class="chip-inline"></span>').text(ETIQUETAS[k] + ': ' + textoFiltro(k, item));
      const x = $('<span class="x" title="Quitar">×</span>').on('click', () => {
        if(Array.isArray(filtros[k])) filtros[k].splice(idx, 1);
        else filtros[k] = (k === 'texto') ? '' : null;
        applyStateToUI();
        renderRecetas(true);
      });
      chip.append(x);
      lbl.append(chip);
    });
  }
  if(!hay) lbl.text('—');
}

function applyStateToUI(){
  $('#f_texto').val(filtros.texto);
  for(const s of selects){ $('#' + s).val(filtros[s] || ''); }
  $('#con, #sin').val('');
  $('#modo_' + modo).prop('checked', true);
  $('#campo_orden').toggleClass('d-none', modo !== 'recetario');
  updateListado();
}

// ingredientes urgentes (0 a 2 dias) que usa la receta, del mas urgente al menos urgente
function rescataDe(receta){
  const p = DATOS.parametros;
  return receta.ingredientes.filter(i => estado.dias[i] !== undefined && estado.dias[i] <= p.umbral_urgente)
                            .sort((a, b) => (estado.dias[a] - estado.dias[b]) || compararTexto(a, b));
}

// la receta se muestra si cumple todos los filtros activos
function pasaFiltros(fila){
  const r = fila.receta;
  const t = normalizar(filtros.texto);
  if(t && !(normalizar(r.nombre).includes(t) || r.ingredientes.some(i => normalizar(i).includes(t)))) return false;
  if(filtros.clase && r.clase !== filtros.clase) return false;
  if(filtros.con.length && !filtros.con.every(i => r.ingredientes.includes(i))) return false; //lleva todos
  if(filtros.sin.some(i => r.ingredientes.includes(i))) return false; //no lleva ninguno
  if(filtros.tiempo && !(r.duracion_min !== null && r.duracion_min <= Number(filtros.tiempo))) return false;
  if(filtros.dificultad && r.dificultad !== filtros.dificultad) return false;
  if(filtros.grupo !== null && r.grupo !== filtros.grupo) return false;
  if(filtros.disponibilidad === 'factibles' && !fila.factible) return false;
  if(filtros.disponibilidad === 'max1' && fila.faltan.length > 1) return false;
  if(filtros.disponibilidad === 'caducar' && rescataDe(r).length === 0) return false;
  return true;
}

// orden del modo recetario; las recetas sin el dato van al final
function ordenarRecetario(filas, orden){
  const porNombre = (a, b) => compararTexto(a.receta.nombre, b.receta.nombre);
  const sinDato = (a, b) => (a === null) - (b === null); //1 si solo a no tiene el dato
  if(orden === 'nombre') return filas.sort(porNombre);
  if(orden === 'tiempo'){
    return filas.sort((a, b) => sinDato(a.receta.duracion_min, b.receta.duracion_min)
                               || (a.receta.duracion_min - b.receta.duracion_min) || porNombre(a, b));
  }
  if(orden === 'valoracion'){
    return filas.sort((a, b) => sinDato(a.receta.valoracion, b.receta.valoracion)
                               || (b.receta.valoracion - a.receta.valoracion) || (b.receta.votos - a.receta.votos) || porNombre(a, b));
  }
  return filas;
}

function renderRecetas(reiniciar){
  if(reiniciar) mostrar = PASO;
  const p = DATOS.parametros;
  let filas;
  if(modo === 'prioridad'){
    filas = inventario.length ? recomendarPorCaducidad(DATOS.recetas, estado.U, estado.w, estado.dias, p.alfa, p.beta, p.max_faltantes, p.umbral_urgente) : [];
  }else{
    filas = ordenarRecetario(recomendar(DATOS.recetas, estado.U), $('#orden').val());
  }
  const visibles = filas.filter(pasaFiltros);
  const factibles = visibles.filter(f => f.factible).length;
  const puedes = `${factibles} ${plural(factibles, 'la puedes hacer ya', 'las puedes hacer ya')}`;
  $('#conteo').text(visibles.length === filas.length
    ? `${filas.length} ${plural(filas.length, 'receta', 'recetas')} · ${puedes}`
    : `${visibles.length} de ${filas.length} recetas ${plural(visibles.length, 'cumple', 'cumplen')} los filtros · ${puedes}`);

  if(modo === 'prioridad' && !inventario.length){
    $('#sin_resultados').removeClass('d-none').html('Agrega productos a tu refri (o carga el refri de ejemplo) para ver qué cocinar primero.');
    $('#conteo').text('');
  }else{
    $('#sin_resultados').toggleClass('d-none', visibles.length > 0).html('Ninguna receta cumple todos los filtros.');
  }
  $('#grid_recetas').html(visibles.slice(0, mostrar).map(tarjetaReceta).join(''));
  $('#btn_mas').toggleClass('d-none', visibles.length <= mostrar).text(`Ver más (${Math.min(mostrar, visibles.length)} de ${visibles.length})`);
}

function badgeClase(r){
  let html = `<span class="badge clase-${normalizar(r.clase).replace(/[^a-z0-9]+/g, '-')}">${esc(r.clase)}</span>`;
  if(r.clase_origen === 'arbol'){
    html += ' <span class="badge text-bg-light border" title="La receta no traía tipo de platillo; lo puso el modelo"><i class="fa-solid fa-sitemap"></i> modelo</span>';
  }
  return html;
}

// tiempo, comensales, dificultad y valoracion (solo los que la receta trae)
function datosReceta(r){
  const partes = [];
  if(r.duracion_min !== null) partes.push(`<i class="fa-regular fa-clock"></i> ${r.duracion_min} min`);
  if(r.comensales !== null) partes.push(`<i class="fa-solid fa-users"></i> ${r.comensales}`);
  if(r.dificultad !== null) partes.push(`<i class="fa-solid fa-signal"></i> ${esc(r.dificultad)}`);
  if(r.valoracion !== null) partes.push(`<i class="fa-solid fa-star text-warning"></i> ${r.valoracion} (${r.votos})`);
  return partes.join(' · ');
}

function tarjetaReceta(f){
  const r = f.receta;
  const rescata = f.rescata || rescataDe(r);
  const porcentaje = Math.round(f.cobertura * 100);
  let disponible;
  if(f.factible) disponible = '<span class="text-success"><i class="fa-solid fa-circle-check"></i> Tienes todo</span>';
  else if(f.faltan.length === 1) disponible = `<span class="falta-uno"><i class="fa-solid fa-cart-shopping"></i> Te falta: ${esc(f.faltan[0])}</span>`;
  else disponible = `<span class="text-muted"><i class="fa-solid fa-cart-shopping"></i> Te faltan ${f.faltan.length} de ${r.ingredientes.length}</span>`;
  return `<div class="col"><div class="card h-100 receta-card">
    <div class="card-body">
      <div class="d-flex justify-content-between align-items-start gap-2 mb-2">
        <div>${badgeClase(r)}</div>
      </div>
      <h5 class="card-title">${esc(r.nombre)}</h5>
      <div class="small text-muted mb-2">${datosReceta(r)}</div>
      <div class="progress mb-1" role="progressbar" aria-label="Ingredientes que tienes" aria-valuenow="${porcentaje}" aria-valuemin="0" aria-valuemax="100"
           title="Tienes ${porcentaje}% de los ingredientes">
        <div class="progress-bar ${f.factible ? 'bg-success' : 'bg-warning'}" style="width: ${porcentaje}%"></div>
      </div>
      <div class="small mb-1">${disponible}</div>
      ${rescata.length ? `<div class="small rescata"><i class="fa-solid fa-fire"></i> Rescata: ${rescata.map(i => esc(i) + ' (' + diasCorto(estado.dias[i]) + ')').join(', ')}</div>` : ''}
    </div>
    <div class="card-footer bg-transparent border-0 pt-0">
      <button type="button" class="btn btn-sm btn-type1 ver-receta" data-nombre="${esc(r.nombre)}">Ver receta</button>
    </div>
  </div></div>`;
}

// chip de un ingrediente de la receta con su estado en el refri
function chipIngrediente(i){
  const p = DATOS.parametros;
  if(estado.dias[i] !== undefined){
    const d = estado.dias[i];
    return `<span class="chip-ing ${ESTADOS[estadoProducto(d, p.umbral_urgente, p.umbral_pronto)].css}">${esc(i)} · ${diasCorto(d)}</span>`;
  }
  if(inventario.some(reg => reg.ingrediente === i)){
    return `<span class="chip-ing estado-caducado tachado">${esc(i)} · caducado</span>`;
  }
  return `<span class="chip-ing falta">${esc(i)} · falta</span>`;
}

const NIVELES_DIFICULTAD = ['muy baja', 'baja', 'media', 'alta', 'muy alta'];

// una pregunta del arbol en palabras ("lleva cebolla", "8 ingredientes o menos")
function preguntaEnPalabras(variable, umbral, vaIzquierda){
  const n = Math.floor(umbral);
  if(variable.startsWith('ing_') || variable.startsWith('bas_')) return (vaIzquierda ? 'no lleva ' : 'lleva ') + variable.slice(4);
  if(variable === 'duracion_min') return vaIzquierda ? `tarda ${n} min o menos` : `tarda más de ${n} min`;
  if(variable === 'n_pasos') return vaIzquierda ? `${n} ${plural(n, 'paso', 'pasos')} o menos` : `más de ${n} ${plural(n, 'paso', 'pasos')}`;
  if(variable === 'comensales') return vaIzquierda ? `para ${n} ${plural(n, 'persona', 'personas')} o menos` : `para más de ${n} ${plural(n, 'persona', 'personas')}`;
  if(variable === 'n_ingredientes') return vaIzquierda ? `${n} ${plural(n, 'ingrediente', 'ingredientes')} o menos` : `más de ${n} ${plural(n, 'ingrediente', 'ingredientes')}`;
  if(variable === 'dificultad'){
    const [desde, hasta] = vaIzquierda ? [0, n] : [n + 1, 4];
    return 'dificultad ' + (desde === hasta ? NIVELES_DIFICULTAD[desde] : `de ${NIVELES_DIFICULTAD[desde]} a ${NIVELES_DIFICULTAD[hasta]}`);
  }
  return variable;
}

function abrirReceta(nombre){
  const r = INDICE.recetas[nombre];
  if(!r) return;
  const modelo = DATOS.modelo_arbol;
  const prediccion = predecirArbol(modelo, variablesReceta(r, modelo));
  const tiene = r.ingredientes.filter(i => estado.U.has(i)).length;
  const falta = faltantes(r.ingredientes, estado.U);
  const url = /^https?:\/\//.test(r.url) ? r.url : null;

  let resumen = `Tienes ${tiene} de ${r.ingredientes.length}.`;
  resumen += falta.length ? ` Te falta: ${falta.map(esc).join(', ')}.` : ' <strong>La puedes hacer ya.</strong>';

  let notaClase = '';
  if(r.clase_origen === 'arbol') notaClase = 'La receta no traía tipo de platillo, por eso se usa el del modelo.';
  else if(prediccion.clase !== r.clase) notaClase = `En el recetario original aparece como <strong>${esc(r.clase)}</strong>.`;

  const parecidas = r.parecidas.map(([otra]) => {
    const s = INDICE.recetas[otra];
    return `<li class="list-group-item">
      <a href="#" class="ver-receta" data-nombre="${esc(otra)}">${esc(otra)}</a>
      <div class="small text-muted">Comparten: ${comparten(r.ingredientes, s.ingredientes).map(esc).join(', ')}</div></li>`;
  }).join('');

  const grupo = r.grupo !== null
    ? `Es parte de un grupo de ${INDICE.grupos[r.grupo]} recetas parecidas.
       <button type="button" class="btn btn-sm btn-outline-success ms-1 ver-grupo" data-grupo="${r.grupo}">Ver el grupo</button>`
    : 'No se parece mucho a ninguna otra receta del recetario.';

  $('#modalRecetaTitulo').text(r.nombre);
  $('#modalRecetaCuerpo').html(`
    <div class="d-flex flex-wrap align-items-center gap-2 mb-2">${badgeClase(r)} <span class="small text-muted">${datosReceta(r)}</span></div>
    ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" class="small">Ver la receta original <i class="fa-solid fa-arrow-up-right-from-square"></i></a>` : ''}

    <h6 class="mt-3">Ingredientes principales</h6>
    <div class="mb-1">${r.ingredientes.map(chipIngrediente).join(' ')}</div>
    <p class="small text-muted">${resumen}</p>

    <div class="row g-3">
      <div class="col-md-5">
        <h6>Ingredientes</h6>
        <ul class="small ps-3">${r.ingredientes_texto.map(t => `<li>${esc(t)}</li>`).join('')}</ul>
      </div>
      <div class="col-md-7">
        <h6>Pasos</h6>
        <ol class="small ps-3">${r.pasos.map(t => `<li>${esc(t.replace(/^\d+\s*/, ''))}</li>`).join('')}</ol>
      </div>
    </div>

    <h6 class="mt-2"><i class="fa-solid fa-sitemap"></i> El modelo la clasifica como ${esc(prediccion.clase)} porque:</h6>
    <ul class="small ps-3 mb-1 por-que">${prediccion.camino.map(p => `<li>${esc(preguntaEnPalabras(p.variable, p.umbral, p.vaIzquierda))}</li>`).join('')}</ul>
    ${notaClase ? `<p class="small text-muted">${notaClase}</p>` : ''}

    <h6 class="mt-3">Recetas parecidas</h6>
    <ul class="list-group list-group-flush small mb-2">${parecidas}</ul>
    <p class="small text-muted">${grupo}</p>`);
  $('#modalRecetaCuerpo').scrollTop(0);
  bootstrap.Modal.getOrCreateInstance('#modalReceta').show();
}

function bindFiltros(){
  $('#f_texto').on('input', e => { filtros.texto = e.target.value.trim(); updateListado(); renderRecetas(true); });
  for(const s of selects){
    $('#' + s).on('change', e => { filtros[s] = e.target.value || null; updateListado(); renderRecetas(true); });
  }
  ['con', 'sin'].forEach(id => {
    $('#' + id).on('change', e => {
      const val = e.target.value;
      if(val && !filtros[id].includes(val)) filtros[id].push(val);
      $('#' + id).val('');
      updateListado();
      renderRecetas(true);
    });
  });
  $('#btn_limpiar').on('click', () => {
    for(const k in filtros){ filtros[k] = Array.isArray(filtros[k]) ? [] : (k === 'texto' ? '' : null); }
    applyStateToUI();
    renderRecetas(true);
  });
  $('input[name=modo]').on('change', e => { modo = e.target.value; applyStateToUI(); renderRecetas(true); });
  $('#orden').on('change', () => renderRecetas(true));
  $('#btn_mas').on('click', () => { mostrar += PASO; renderRecetas(false); });

  $(document).on('click', '.ver-receta', function(e){ e.preventDefault(); abrirReceta($(this).attr('data-nombre')); });
  $(document).on('click', '.ver-grupo', function(){
    filtros.grupo = Number($(this).attr('data-grupo'));
    modo = 'recetario';
    bootstrap.Modal.getOrCreateInstance('#modalReceta').hide();
    applyStateToUI();
    renderRecetas(true);
    abrirTab('recetas');
  });
}
