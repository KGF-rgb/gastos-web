// La app web de gastos para iPhone (plan del 2026-12-08): anotar a mano, clasificar lo que llega por
// Atajos y ver lo reciente, contra el puente de la hoja de quien la usa. Sin dependencias.

import * as C from './catalogo.js';
import { ErrorPuente, emparejar, enviar, esUrlDePuente, hexAleatorio, leerEnlace, mensajeDe } from './puente.js';

const VERSION_APP = '1.0';
const CLAVE_PUENTE = 'gastos.puente';
const CLAVE_COLA = 'gastos.cola';
const CLAVE_RECHAZADOS = 'gastos.rechazados';
const CLAVE_CONFIGURACION = 'gastos.configuracion';
const MAXIMO_POR_ENVIO = 200;
// Errores de un dato: el movimiento no va a pasar aunque se reintente; los demás sí.
const ERRORES_DE_DATO = ['campo_invalido', 'valor_no_permitido', 'campo_obligatorio', 'campo_muy_largo'];
const URL_GUIA_ATAJOS = 'atajos.html';

const estado = {
  puente: leerGuardado(CLAVE_PUENTE, null),
  cola: leerGuardado(CLAVE_COLA, []),
  rechazados: leerGuardado(CLAVE_RECHAZADOS, []),
  configuracion: leerGuardado(CLAVE_CONFIGURACION, { para_quien: ['hogar', 'prestamo'] }),
  pestana: 'anotar',
  pendientes: [],
  recientes: [],
  cargando: false,
  enviando: false,
  enEdicion: null,
  tokenNuevo: '',
  borrador: borradorVacio(),
};

function leerGuardado(clave, porDefecto) {
  try {
    const texto = localStorage.getItem(clave);
    return texto === null ? porDefecto : JSON.parse(texto);
  } catch (error) {
    return porDefecto;
  }
}

function guardar(clave, valor) {
  if (valor === null) localStorage.removeItem(clave);
  else localStorage.setItem(clave, JSON.stringify(valor));
}

function borradorVacio() {
  const { fecha } = C.ahoraLocal();
  return { monto: '', descripcion: '', fecha, categoria: '', paraQuien: '', persona: '', nota: '', error: '' };
}

// --- Elementos -----------------------------------------------------------------------------------

function el(etiqueta, atributos = {}, ...hijos) {
  const nodo = document.createElement(etiqueta);
  Object.entries(atributos).forEach(([clave, valor]) => {
    if (valor === undefined || valor === null || valor === false) return;
    if (clave.startsWith('on') && typeof valor === 'function') nodo.addEventListener(clave.slice(2), valor);
    else if (clave === 'clase') nodo.className = valor;
    else if (clave === 'estilo') nodo.style.cssText = valor;
    else if (clave === 'value' || clave === 'checked') nodo[clave] = valor;
    else nodo.setAttribute(clave, valor === true ? '' : valor);
  });
  hijos.flat().forEach((hijo) => {
    if (hijo === null || hijo === undefined || hijo === false) return;
    nodo.append(hijo instanceof Node ? hijo : document.createTextNode(String(hijo)));
  });
  return nodo;
}

function titulo(texto) {
  return el('h2', { clase: 'titulo' }, texto);
}

function avisar(texto) {
  const zona = document.getElementById('mensajes');
  const mensaje = el('div', { clase: 'mensaje', role: 'status' }, texto);
  zona.append(mensaje);
  setTimeout(() => mensaje.remove(), 5000);
}

function chips(opciones, elegida, alElegir) {
  return el('div', { clase: 'chips' }, opciones.map((opcion) => {
    const color = C.COLORES_CATEGORIA[opcion.clave];
    const activa = opcion.clave === elegida;
    const estilo = color ? (activa ? `background:${color};border-color:${color};color:var(--fondo)` : `color:${color};border-color:${color}`) : '';
    return el('button', { type: 'button', clase: activa ? 'chip activa' : 'chip', estilo, onclick: () => alElegir(opcion.clave) }, opcion.etiqueta);
  }));
}

function campo(etiqueta, control) {
  return el('label', { clase: 'campo' }, el('span', {}, etiqueta), control);
}

// --- Pintar --------------------------------------------------------------------------------------

function pintar() {
  const raiz = document.getElementById('app');
  raiz.replaceChildren(estado.puente ? pantallaPrincipal() : pantallaEmparejar());
  const hoja = document.getElementById('hoja');
  hoja.replaceChildren(estado.enEdicion ? hojaDeClasificar() : '');
  hoja.hidden = !estado.enEdicion;
}

function pantallaEmparejar() {
  let url = '';
  let codigo = '';
  return el('main', { clase: 'contenido' },
    el('h1', { clase: 'marca' }, 'GASTOS'),
    titulo('Emparejar con tu hoja'),
    el('p', {}, 'Abre el enlace que da el menú de tu hoja, "App de gastos > Emparejar la app web", o escribe aquí la URL del puente y el código.'),
    campo('URL del puente (termina en /exec)', el('input', { type: 'url', autocomplete: 'off', oninput: (e) => { url = e.target.value; } })),
    campo('Código', el('input', { autocapitalize: 'characters', autocomplete: 'off', oninput: (e) => { codigo = e.target.value; } })),
    el('button', { clase: 'boton', onclick: () => conectar(url.trim(), codigo) }, 'Emparejar'));
}

function pantallaPrincipal() {
  const porEnviar = estado.cola.length;
  return el('div', { clase: 'marco' },
    el('header', { clase: 'barra' },
      el('h1', { clase: 'marca' }, 'GASTOS'),
      el('button', { clase: 'enlace', onclick: () => actualizar(), disabled: estado.cargando }, estado.cargando ? 'Actualizando' : 'Actualizar')),
    el('main', { clase: 'contenido' },
      porEnviar > 0 ? el('p', { clase: 'aviso' }, `${porEnviar} ${porEnviar === 1 ? 'movimiento' : 'movimientos'} por enviar a la hoja.`) : null,
      estado.pestana === 'anotar' ? vistaAnotar() : null,
      estado.pestana === 'pendientes' ? vistaLista('Por clasificar', estado.pendientes, 'Nada pendiente.') : null,
      estado.pestana === 'recientes' ? vistaLista('Recientes', estado.recientes, 'Todavía no hay movimientos en la hoja.') : null,
      estado.pestana === 'ajustes' ? vistaAjustes() : null),
    el('nav', { clase: 'pestanas' },
      botonPestana('anotar', 'Anotar'),
      botonPestana('pendientes', 'Pendientes', estado.pendientes.length),
      botonPestana('recientes', 'Recientes'),
      botonPestana('ajustes', 'Ajustes')));
}

function botonPestana(clave, texto, cantidad = 0) {
  return el('button', {
    clase: estado.pestana === clave ? 'pestana activa' : 'pestana',
    onclick: () => { estado.pestana = clave; pintar(); if (clave !== 'anotar' && clave !== 'ajustes') actualizar(); },
  }, texto, cantidad > 0 ? el('span', { clase: 'insignia' }, cantidad) : null);
}

function vistaAnotar() {
  const b = estado.borrador;
  const paraQuien = C.opcionesParaQuien(estado.configuracion.para_quien);
  return el('section', {},
    titulo('Anotar gasto'),
    campo('Monto', el('input', {
      inputmode: 'numeric', placeholder: '$0', value: b.monto, clase: 'monto',
      oninput: (e) => { b.monto = C.formatearCifras(e.target.value); e.target.value = b.monto; },
    })),
    campo('En qué o dónde', el('input', { value: b.descripcion, maxlength: '120', oninput: (e) => { b.descripcion = e.target.value; } })),
    campo('Fecha', el('input', { type: 'date', value: b.fecha, oninput: (e) => { b.fecha = e.target.value; } })),
    el('h3', { clase: 'subtitulo' }, 'Categoría'),
    chips(C.categoriasPara('gasto'), b.categoria, (clave) => { b.categoria = clave; b.error = ''; pintar(); }),
    b.categoria && C.requiereParaQuien(b.categoria, 'gasto') ? [
      el('h3', { clase: 'subtitulo' }, 'Para quién'),
      chips(paraQuien, b.paraQuien, (clave) => { b.paraQuien = clave; b.error = ''; pintar(); }),
    ] : null,
    C.requierePersona(b.categoria, b.paraQuien, 'gasto')
      ? campo('Persona', el('input', { value: b.persona, maxlength: '60', oninput: (e) => { b.persona = e.target.value; } })) : null,
    campo('Nota (opcional)', el('input', { value: b.nota, maxlength: '200', oninput: (e) => { b.nota = e.target.value; } })),
    b.error ? el('p', { clase: 'error' }, b.error) : null,
    el('button', { clase: 'boton', onclick: anotar }, 'Guardar'));
}

function vistaLista(textoTitulo, movimientos, vacio) {
  return el('section', {},
    titulo(textoTitulo),
    movimientos.length === 0 ? el('p', {}, estado.cargando ? 'Cargando desde la hoja.' : vacio) : null,
    movimientos.map(filaMovimiento));
}

function filaMovimiento(m) {
  const color = C.COLORES_CATEGORIA[m.categoria] || 'var(--sin-categoria)';
  const detalle = [C.diaCorto(m.fecha, m.hora), m.categoria ? C.etiquetaCategoria(m.categoria) : 'sin clasificar', C.etiquetaParaQuien(m.para_quien)]
    .filter((parte) => parte).join(' · ');
  return el('button', { clase: 'fila', estilo: `border-left-color:${color}`, onclick: () => abrir(m) },
    el('span', { clase: 'fila-texto' }, el('strong', {}, C.titulo(m)), el('small', {}, detalle)),
    el('span', { clase: m.sentido === 'ingreso' ? 'cifra ingreso' : 'cifra' }, (m.sentido === 'ingreso' ? '+' : '') + C.pesos(m.monto)));
}

function vistaAjustes() {
  const conf = estado.configuracion;
  return el('section', {},
    titulo('Envío a la hoja'),
    el('p', {}, estado.cola.length === 0 ? 'Todo enviado.' : `${estado.cola.length} por enviar.`),
    estado.cola.length > 0 ? el('button', { clase: 'boton secundario', onclick: () => enviarCola(true) }, 'Enviar ahora') : null,
    estado.rechazados.length > 0 ? [
      el('p', { clase: 'error' }, `La hoja rechazó ${estado.rechazados.length}: ${estado.rechazados.map((r) => `${C.titulo(r.movimiento)} (${r.motivo})`).join('; ')}.`),
      el('button', { clase: 'boton secundario', onclick: () => { estado.rechazados = []; guardar(CLAVE_RECHAZADOS, []); pintar(); } }, 'Descartar los rechazados'),
    ] : null,
    conf.socio_conectado ? el('p', {}, 'Lo que clasifiques como Negocio llega también a la hoja del socio.' +
      (conf.negocio_por_compartir > 0 ? ` Quedan ${conf.negocio_por_compartir} por compartir.` : '')) : null,
    titulo('Atajos del iPhone'),
    el('p', {}, 'El atajo manda a tu hoja los SMS del banco con un token que solo sirve para eso. ',
      el('a', { href: URL_GUIA_ATAJOS }, 'Cómo armar el atajo.')),
    estado.tokenNuevo ? [
      el('p', {}, 'Copia este token en el atajo. No se vuelve a mostrar; crear otro deja sin efecto este.'),
      el('textarea', { readonly: true, clase: 'token', rows: '3' }, estado.tokenNuevo),
      el('button', { clase: 'boton', onclick: copiarToken }, 'Copiar el token'),
    ] : el('button', { clase: 'boton secundario', onclick: crearToken }, conf.token_captura ? 'Crear un token nuevo' : 'Crear el token para Atajos'),
    titulo('Esta app'),
    el('p', {}, 'Emparejada con ', el('span', { clase: 'suave' }, estado.puente.url.replace(/^https:\/\/script\.google\.com\/macros\/s\/(.{6}).*$/, 'el puente $1…'))),
    el('button', { clase: 'boton peligro', onclick: desemparejar }, 'Desemparejar'),
    titulo('Acerca de'),
    el('p', {}, `Gastos, versión web ${VERSION_APP}`),
    el('p', {}, 'Autor: Kalil G.'),
    el('p', { clase: 'autor' }, logoX(), el('a', { href: 'https://x.com/kalilGF', target: '_blank', rel: 'noopener' }, '@kalilGF')));
}

function logoX() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'logo-x');
  svg.setAttribute('aria-hidden', 'true');
  const trazo = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  // Logo de X de Simple Icons (CC0), el mismo de ic_x.xml de la app.
  trazo.setAttribute('d', 'M18.901,1.153h3.68l-8.04,9.19L24,22.846h-7.406l-5.8,-7.584 -6.638,7.584H0.474l8.6,-9.83L0,1.154h7.594l5.243,6.932ZM17.61,20.644h2.039L6.486,3.24H4.298Z');
  svg.append(trazo);
  return svg;
}

function hojaDeClasificar() {
  const e = estado.enEdicion;
  const m = e.movimiento;
  const conRegla = C.admiteRegla(m.tipo, m.contraparte);
  return el('div', { clase: 'panel', role: 'dialog', 'aria-modal': 'true' },
    el('div', { clase: 'panel-cabeza' },
      el('span', {}, el('strong', {}, C.titulo(m)), el('small', {}, C.diaCorto(m.fecha, m.hora))),
      el('span', { clase: 'cifra' }, C.pesos(m.monto))),
    m.contraparte && m.contraparte !== 'sin formato' ? el('p', { clase: 'suave' }, m.contraparte) : null,
    el('h3', { clase: 'subtitulo' }, 'Categoría'),
    chips(C.categoriasPara(m.sentido), e.categoria, (clave) => { e.categoria = clave; e.error = ''; pintar(); }),
    e.categoria && C.requiereParaQuien(e.categoria, m.sentido) ? [
      el('h3', { clase: 'subtitulo' }, 'Para quién'),
      chips(C.opcionesParaQuien(estado.configuracion.para_quien), e.paraQuien, (clave) => { e.paraQuien = clave; e.error = ''; pintar(); }),
    ] : null,
    C.requierePersona(e.categoria, e.paraQuien, m.sentido)
      ? campo('Persona', el('input', { value: e.persona, maxlength: '60', oninput: (ev) => { e.persona = ev.target.value; } })) : null,
    campo('Nota (opcional)', el('input', { value: e.nota, maxlength: '200', oninput: (ev) => { e.nota = ev.target.value; } })),
    conRegla ? el('label', { clase: 'casilla' },
      el('input', { type: 'checkbox', checked: e.recordar, onchange: (ev) => { e.recordar = ev.target.checked; } }),
      `Recordar para ${C.titulo(m)}`) : null,
    e.error ? el('p', { clase: 'error' }, e.error) : null,
    el('button', { clase: 'boton', onclick: guardarClasificacion }, 'Guardar'),
    el('button', { clase: 'boton peligro', onclick: anular }, 'Anular movimiento'),
    el('button', { clase: 'boton secundario', onclick: () => { estado.enEdicion = null; pintar(); } }, 'Cancelar'));
}

// --- Acciones ------------------------------------------------------------------------------------

async function conectar(url, codigo) {
  if (!esUrlDePuente(url)) { avisar('Esa no es la URL de un puente de Apps Script terminada en /exec.'); return; }
  if (!codigo.trim()) { avisar('Falta el código.'); return; }
  try {
    const secreto = await emparejar(url, codigo);
    estado.puente = { url, secreto };
    guardar(CLAVE_PUENTE, estado.puente);
    avisar('Emparejada con tu hoja.');
    pintar();
    actualizar();
  } catch (error) {
    avisar(mensajeDe(error));
  }
}

function desemparejar() {
  if (!confirm('La app dejará de escribir en tu hoja hasta emparejarla otra vez. Lo que falte por enviar se pierde. ¿Seguir?')) return;
  estado.puente = null;
  estado.cola = [];
  guardar(CLAVE_PUENTE, null);
  guardar(CLAVE_COLA, []);
  pintar();
}

async function anotar() {
  const b = estado.borrador;
  const monto = C.montoDeCifras(b.monto);
  if (monto === null) { b.error = 'Escribe el monto.'; pintar(); return; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.fecha)) { b.error = 'Elige la fecha.'; pintar(); return; }
  const problema = C.validarClasificacion(b.categoria, b.paraQuien, b.persona, 'gasto', estado.configuracion.para_quien);
  if (problema) { b.error = problema; pintar(); return; }
  const { hora } = C.ahoraLocal();
  const movimiento = C.gastoManual({ monto, fecha: b.fecha, hora, descripcion: b.descripcion, categoria: b.categoria,
    paraQuien: b.paraQuien, persona: b.persona, nota: b.nota }, hexAleatorio());
  encolar([movimiento]);
  estado.borrador = borradorVacio();
  pintar();
  const enviado = await enviarCola();
  avisar(enviado ? `Guardado: ${C.pesos(monto)} en ${C.etiquetaCategoria(movimiento.categoria)}.` : 'Guardado en el teléfono; se envía a la hoja cuando haya conexión.');
}

function abrir(movimiento) {
  estado.enEdicion = {
    movimiento,
    categoria: movimiento.categoria,
    paraQuien: movimiento.para_quien,
    persona: movimiento.persona,
    nota: movimiento.nota,
    recordar: C.admiteRegla(movimiento.tipo, movimiento.contraparte),
    error: '',
  };
  pintar();
}

async function guardarClasificacion() {
  const e = estado.enEdicion;
  const m = e.movimiento;
  const problema = C.validarClasificacion(e.categoria, e.paraQuien, e.persona, m.sentido, estado.configuracion.para_quien);
  if (problema) { e.error = problema; pintar(); return; }
  const elegido = { categoria: e.categoria, paraQuien: e.paraQuien, persona: e.persona, nota: e.nota };
  const clasificados = [C.clasificar(m, elegido)];
  const recordar = e.recordar && C.admiteRegla(m.tipo, m.contraparte);
  if (recordar) {
    // Como en la app de Android: la regla clasifica también los pendientes de la misma contraparte.
    estado.pendientes
      .filter((otro) => otro.id !== m.id && otro.contraparte === m.contraparte && C.categoriasPara(otro.sentido).some((o) => o.clave === e.categoria))
      .forEach((otro) => clasificados.push(C.clasificar(otro, Object.assign({}, elegido, { nota: otro.nota || e.nota }), 'regla')));
  }
  estado.enEdicion = null;
  quitarDeLasListas(clasificados);
  encolar(clasificados);
  pintar();
  if (recordar) await guardarRegla(clasificados[0]);
  const enviado = await enviarCola();
  avisar(enviado ? `Clasificado: ${C.titulo(m)} · ${C.etiquetaCategoria(e.categoria)}.` : 'Guardado en el teléfono; se envía a la hoja cuando haya conexión.');
}

async function guardarRegla(m) {
  try {
    await enviar(estado.puente, { accion: 'reglas_guardar', reglas: [{
      contraparte: m.contraparte, categoria: m.categoria, para_quien: m.para_quien, persona: m.persona,
      cuenta_propia: m.cuenta_propia, nombre_contraparte: m.nombre_contraparte, nota: m.nota,
    }] });
  } catch (error) {
    avisar(`No se guardó la regla: ${mensajeDe(error)}`);
  }
}

async function anular() {
  const m = estado.enEdicion.movimiento;
  if (!confirm(`¿Anular ${C.titulo(m)} por ${C.pesos(m.monto)}? Queda en la hoja como anulado, sin contar en el gasto.`)) return;
  const anulado = Object.assign({}, m, { clasificacion: 'anulado' });
  estado.enEdicion = null;
  quitarDeLasListas([anulado]);
  encolar([anulado]);
  pintar();
  avisar((await enviarCola()) ? 'Anulado.' : 'Anulado en el teléfono; se envía a la hoja cuando haya conexión.');
}

function quitarDeLasListas(movimientos) {
  const ids = new Set(movimientos.map((m) => m.id));
  estado.pendientes = estado.pendientes.filter((m) => !ids.has(m.id));
  const porId = new Map(movimientos.map((m) => [m.id, m]));
  estado.recientes = estado.recientes
    .map((m) => porId.get(m.id) || m)
    .filter((m) => m.clasificacion !== 'anulado');
}

/** Un movimiento que ya estaba en la cola se reemplaza: gana su última versión. */
function encolar(movimientos) {
  const ids = new Set(movimientos.map((m) => m.id));
  estado.cola = estado.cola.filter((m) => !ids.has(m.id)).concat(movimientos);
  guardar(CLAVE_COLA, estado.cola);
}

/** Manda la cola; devuelve true si quedó vacía. Un movimiento con un dato rechazado sale aparte. */
async function enviarCola(avisarFalla = false) {
  if (estado.enviando || !estado.puente) return estado.cola.length === 0;
  estado.enviando = true;
  try {
    while (estado.cola.length > 0) {
      const lote = estado.cola.slice(0, MAXIMO_POR_ENVIO);
      try {
        const respuesta = await enviar(estado.puente, { accion: 'registrar', movimientos: lote });
        if (typeof respuesta.negocio_por_compartir === 'number') estado.configuracion.negocio_por_compartir = respuesta.negocio_por_compartir;
        sacarDeLaCola(lote);
      } catch (error) {
        if (!(error instanceof ErrorPuente) || !ERRORES_DE_DATO.includes(error.codigo)) throw error;
        await enviarDeAUno(lote);
      }
    }
    return true;
  } catch (error) {
    if (avisarFalla) avisar(mensajeDe(error));
    return false;
  } finally {
    estado.enviando = false;
    pintar();
  }
}

async function enviarDeAUno(lote) {
  for (const movimiento of lote) {
    try {
      await enviar(estado.puente, { accion: 'registrar', movimientos: [movimiento] });
    } catch (error) {
      if (!(error instanceof ErrorPuente) || !ERRORES_DE_DATO.includes(error.codigo)) throw error;
      estado.rechazados.push({ movimiento, motivo: mensajeDe(error) });
      guardar(CLAVE_RECHAZADOS, estado.rechazados);
    }
    sacarDeLaCola([movimiento]);
  }
}

function sacarDeLaCola(enviados) {
  const ids = new Set(enviados.map((m) => m.id));
  estado.cola = estado.cola.filter((m) => !ids.has(m.id));
  guardar(CLAVE_COLA, estado.cola);
}

async function crearToken() {
  if (estado.configuracion.token_captura && !confirm('El token anterior deja de servir y hay que poner el nuevo en el atajo. ¿Seguir?')) return;
  try {
    const { token } = await enviar(estado.puente, { accion: 'token_captura_crear' });
    estado.tokenNuevo = token;
    estado.configuracion.token_captura = true;
    guardar(CLAVE_CONFIGURACION, estado.configuracion);
    pintar();
  } catch (error) {
    avisar(mensajeDe(error));
  }
}

async function copiarToken() {
  try {
    await navigator.clipboard.writeText(estado.tokenNuevo);
    avisar('Token copiado. Pégalo en el atajo.');
  } catch (error) {
    avisar('No se pudo copiar; mantén el dedo sobre el texto y elige Copiar.');
  }
}

/** Envía lo pendiente y relee la configuración, los pendientes y los recientes de la hoja. */
async function actualizar() {
  if (!estado.puente || estado.cargando) return;
  estado.cargando = true;
  pintar();
  try {
    await enviarCola();
    const [configuracion, pendientes, recientes] = await Promise.all([
      enviar(estado.puente, { accion: 'configuracion' }),
      enviar(estado.puente, { accion: 'movimientos_leer', estado: 'pendiente', limite: 100 }),
      enviar(estado.puente, { accion: 'movimientos_leer', estado: 'recientes', limite: 50 }),
    ]);
    estado.configuracion = {
      para_quien: configuracion.para_quien, socio_conectado: configuracion.socio_conectado,
      negocio_por_compartir: configuracion.negocio_por_compartir, token_captura: configuracion.token_captura,
    };
    guardar(CLAVE_CONFIGURACION, estado.configuracion);
    // Lo que sigue en la cola manda sobre lo que dice la hoja, que todavía no lo tiene.
    const enCola = new Set(estado.cola.map((m) => m.id));
    estado.pendientes = pendientes.movimientos.filter((m) => !enCola.has(m.id));
    estado.recientes = recientes.movimientos;
  } catch (error) {
    avisar(mensajeDe(error));
  } finally {
    estado.cargando = false;
    pintar();
  }
}

// --- Arranque ------------------------------------------------------------------------------------

async function arrancar() {
  // El enlace del menú de la hoja trae la URL y el código en el fragmento; se borra apenas se lee.
  const enlace = leerEnlace(location.hash);
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  pintar();
  if (enlace && !estado.puente) await conectar(enlace.url, enlace.codigo);
  else if (enlace) avisar('Esta app ya está emparejada. Para cambiar de hoja, desempareja en Ajustes.');
  else actualizar();
  window.addEventListener('online', () => enviarCola());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') actualizar(); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}

arrancar();
