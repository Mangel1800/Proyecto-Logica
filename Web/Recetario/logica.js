// ---------- utilidades ----------
// orden alfabetico igual al de sorted() en Python (localeCompare ordena distinto)
function compararTexto(a, b){
  return a < b ? -1 : (a > b ? 1 : 0);
}

// round(x, decimales) de Python: igual que toFixed salvo en un empate exacto (0.125), que Python redondea al par
function redondearPy(x, decimales){
  const k = x * 2 ** (decimales + 1); //multiplicar por una potencia de 2 es exacto
  if(Number.isInteger(k) && k % 2 !== 0){ //x esta justo a la mitad
    const n = Math.floor(x * 10 ** decimales);
    return (n % 2 === 0 ? n : n + 1) / 10 ** decimales;
  }
  return Number(x.toFixed(decimales));
}

// 'AAAA-MM-DD' -> numero de dia (dias desde 1970-01-01, en UTC para que no influya el horario de verano)
function diaNumero(fechaISO){
  const [a, m, d] = fechaISO.split('-').map(Number);
  return Math.round(Date.UTC(a, m - 1, d) / 86400000);
}

// numero de dia -> 'AAAA-MM-DD'
function diaISO(n){
  return new Date(n * 86400000).toISOString().slice(0, 10);
}


// ---------- caducidad ----------
// dias que le quedan a un producto (negativo si ya caduco)
function diasRestantes(fechaCaducidad, hoy){
  return diaNumero(fechaCaducidad) - diaNumero(hoy);
}

// estado del producto segun sus dias restantes
function estadoProducto(d, umbralUrgente, umbralPronto){
  if(d < 0) return 'caducado';
  if(d <= umbralUrgente) return 'urgente';
  if(d <= umbralPronto) return 'pronto';
  return 'en buen estado';
}

// urgencia: 1 el dia que caduca y baja conforme faltan mas dias; un caducado vale 0
function urgencia(d){
  return d >= 0 ? 1 / (1 + d) : 0;
}

// tabla del refri con fecha de caducidad, dias restantes, estado y urgencia, del mas urgente al menos urgente
// idx es la posicion del registro en el inventario (para borrarlo o ajustarlo desde la tabla)
function calcularCaducidad(registros, vidaUtil, hoy, umbralUrgente, umbralPronto){
  const filas = registros.map((reg, idx) => {
    if(vidaUtil[reg.ingrediente] === undefined){
      throw new Error("'" + reg.ingrediente + "' no esta en el catalogo");
    }
    const v = vidaUtil[reg.ingrediente] + (reg.ajuste_dias || 0); //ajuste de + o - dias del usuario
    const fechaCaducidad = diaISO(diaNumero(reg.fecha_compra) + v);
    const d = diasRestantes(fechaCaducidad, hoy);
    return {
      idx: idx,
      ingrediente: reg.ingrediente,
      cantidad: ((reg.cantidad !== undefined && reg.cantidad !== null ? reg.cantidad : '') + ' ' + (reg.unidad || '')).trim(),
      fecha_compra: reg.fecha_compra,
      vida_util_dias: v,
      fecha_caducidad: fechaCaducidad,
      dias_restantes: d,
      estado: estadoProducto(d, umbralUrgente, umbralPronto),
      urgencia: urgencia(d)
    };
  });
  return filas.sort((a, b) => (a.dias_restantes - b.dias_restantes) || compararTexto(a.ingrediente, b.ingrediente));
}

// ingredientes que se pueden usar (sin caducados), su urgencia y sus dias; si hay dos paquetes manda el que caduca primero
function inventarioUtil(tablaInventario){
  const dias = {};
  tablaInventario.forEach(fila => {
    if(fila.dias_restantes < 0) return; //los caducados no se usan
    const actual = dias[fila.ingrediente];
    dias[fila.ingrediente] = actual === undefined ? fila.dias_restantes : Math.min(actual, fila.dias_restantes);
  });
  const U = new Set(Object.keys(dias));
  const w = {};
  U.forEach(i => { w[i] = urgencia(dias[i]); });
  return {U: U, w: w, dias: dias};
}


// ---------- que recetas se pueden hacer ----------
// la receta se puede hacer si tienes todos sus ingredientes
function esFactible(Nr, U){
  return Nr.every(i => U.has(i));
}

// fraccion de los ingredientes de la receta que tienes
function cobertura(Nr, U){
  return Nr.length ? Nr.filter(i => U.has(i)).length / Nr.length : 1;
}

// ingredientes que faltan (lo que habria que comprar)
function faltantes(Nr, U){
  return Nr.filter(i => !U.has(i)).sort(compararTexto);
}

// modo recetario: primero las que puedes hacer y luego las que tienen mas ingredientes
function recomendar(recetas, U){
  const filas = recetas.map(r => ({
    receta: r,
    factible: esFactible(r.ingredientes, U),
    cobertura: cobertura(r.ingredientes, U),
    faltan: faltantes(r.ingredientes, U)
  }));
  filas.forEach(f => { f.cobertura2 = redondearPy(f.cobertura, 2); });
  return filas.sort((a, b) => (b.factible - a.factible) || (b.cobertura2 - a.cobertura2)
                              || (b.receta.ingredientes.length - a.receta.ingredientes.length)
                              || compararTexto(a.receta.nombre, b.receta.nombre));
}


// ---------- prioridad por caducidad ----------
// puntaje: suma la urgencia de los ingredientes que tienes y premia las recetas casi completas
function puntaje(Nr, U, w, alfa, beta){
  const usados = Nr.filter(i => U.has(i)).sort(compararTexto); //en orden para que la suma salga igual siempre
  let suma = 0;
  usados.forEach(i => { suma += w[i]; });
  return alfa * suma + beta * cobertura(Nr, U);
}

// recetas a las que les faltan a lo mas maxFaltantes ingredientes, de mayor a menor puntaje (en empate por nombre)
function recomendarPorCaducidad(recetas, U, w, dias, alfa, beta, maxFaltantes, umbralUrgente){
  const filas = [];
  recetas.forEach(r => {
    const falta = faltantes(r.ingredientes, U);
    if(falta.length > maxFaltantes) return; //fuera las que piden comprar demasiado
    const usados = r.ingredientes.filter(i => U.has(i));
    const s = puntaje(r.ingredientes, U, w, alfa, beta);
    filas.push({
      receta: r,
      puntaje: s,
      orden: redondearPy(s, 9), //para que los empates exactos se ordenen por nombre
      factible: falta.length === 0,
      cobertura: cobertura(r.ingredientes, U),
      rescata: usados.filter(i => dias[i] <= umbralUrgente).sort((a, b) => (dias[a] - dias[b]) || compararTexto(a, b)),
      faltan: falta
    });
  });
  return filas.sort((a, b) => (b.orden - a.orden) || compararTexto(a.receta.nombre, b.receta.nombre));
}


// ---------- arbol de decision ----------
// datos de la receta en el orden que usa el modelo
function variablesReceta(receta, modelo){
  const relleno = modelo.relleno;
  const x = modelo.ingredientes.map(i => (receta.ingredientes.includes(i) ? 1 : 0));
  modelo.basicos.forEach(b => x.push(receta.basicos.includes(b) ? 1 : 0));
  x.push(receta.duracion_min !== null ? receta.duracion_min : relleno.duracion_min);
  x.push(receta.n_pasos);
  x.push(receta.comensales !== null ? receta.comensales : relleno.comensales);
  x.push(receta.ingredientes.length);
  x.push(receta.dificultad in modelo.orden_dificultad ? modelo.orden_dificultad[receta.dificultad] : relleno.dificultad);
  return x;
}

// recorre el arbol desde la raiz hasta una hoja: en cada nodo va a la izquierda si x[variable] <= umbral
// regresa la clase y las preguntas del camino
function predecirArbol(modelo, x){
  let nodo = 0;
  const camino = [];
  while(modelo.izquierdo[nodo] !== -1){ //mientras no sea hoja
    const v = modelo.variable[nodo];
    const u = modelo.umbral[nodo];
    const vaIzquierda = Math.fround(x[v]) <= u; //scikit-learn compara los valores en float32
    camino.push({variable: modelo.variables[v], umbral: u, vaIzquierda: vaIzquierda});
    nodo = vaIzquierda ? modelo.izquierdo[nodo] : modelo.derecho[nodo];
  }
  return {clase: modelo.clases[modelo.clase[nodo]], camino: camino};
}


// ---------- recetas parecidas y menu ----------
// ingredientes que comparten dos recetas, en orden alfabetico
function comparten(Nr, Ns){
  const conjunto = new Set(Ns);
  return Nr.filter(i => conjunto.has(i)).sort(compararTexto);
}

// Dijkstra: camino mas corto entre dos recetas; vecinos = {receta: [[vecina, peso], ...]}
// la cola guarda [costo, orden, nodo]; en empate de costo sale el que entro primero
function dijkstra(vecinos, inicio, fin){
  if(!(inicio in vecinos)) throw new Error("La receta de inicio '" + inicio + "' no existe.");
  if(!(fin in vecinos)) throw new Error("La receta final '" + fin + "' no existe.");
  let orden = 0;
  const cola = [[0, orden++, inicio]];
  const distancias = new Map([[inicio, 0]]);
  const predecesores = new Map();
  const visitados = new Set();

  const reconstruirCamino = destino => {
    const camino = [destino];
    while(predecesores.has(camino[camino.length - 1])) camino.push(predecesores.get(camino[camino.length - 1]));
    return camino.reverse();
  };

  while(cola.length){
    let k = 0; //posicion del menor (costo, orden) en la cola
    for(let j = 1; j < cola.length; j++){
      if(cola[j][0] < cola[k][0] || (cola[j][0] === cola[k][0] && cola[j][1] < cola[k][1])) k = j;
    }
    const [costo, , nodoActual] = cola.splice(k, 1)[0];
    if(visitados.has(nodoActual) || costo !== distancias.get(nodoActual)) continue;
    visitados.add(nodoActual);
    if(nodoActual === fin) return {camino: reconstruirCamino(nodoActual), costo: costo};
    vecinos[nodoActual].forEach(([vecino, peso]) => {
      if(visitados.has(vecino)) return;
      const nuevoCosto = costo + peso;
      if(nuevoCosto < (distancias.has(vecino) ? distancias.get(vecino) : Infinity)){
        distancias.set(vecino, nuevoCosto);
        predecesores.set(vecino, nodoActual);
        cola.push([nuevoCosto, orden++, vecino]);
      }
    });
  }
  return {camino: null, costo: null};
}
