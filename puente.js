// Conversación con el puente de Apps Script: emparejar, firmar y enviar. La firma es la de la app de
// Android y la que verifica Codigo.gs: HMAC-SHA256 sobre ts + "." + nonce + "." + carga, con el
// secreto como texto UTF-8. Apps Script no lee encabezados, así que todo va en el cuerpo.
//
// El cuerpo se manda como texto plano: así el navegador no pide permiso previo (CORS) y Apps Script
// responde después de su redirección con el JSON.

export class ErrorPuente extends Error {
  constructor(codigo, campo = '') {
    super(codigo);
    this.codigo = codigo;
    this.campo = campo;
  }
}

const MENSAJES = {
  firma_invalida: 'La hoja no reconoce esta app. Vuelve a emparejarla.',
  sin_secreto: 'La hoja no está emparejada. Vuelve a emparejar la app.',
  hora_fuera_de_ventana: 'La hora del teléfono está corrida más de 5 minutos.',
  codigo_incorrecto: 'Código incorrecto.',
  codigo_vencido: 'El código venció. Pide uno nuevo en la hoja.',
  sin_codigo: 'No hay un código vigente. Pide uno nuevo en la hoja.',
  hoja_ocupada: 'La hoja está ocupada. Intenta en un momento.',
  falta_archivo_captura: 'Al puente le falta el archivo Captura.gs.',
  valor_no_permitido: 'La hoja no admite uno de los valores',
  campo_invalido: 'La hoja rechazó un dato',
  sin_red: 'Sin conexión con la hoja.',
};

export function mensajeDe(error) {
  if (!(error instanceof ErrorPuente)) return 'Error inesperado.';
  const base = MENSAJES[error.codigo] || `La hoja respondió: ${error.codigo}.`;
  return error.campo ? `${base} (${error.campo}).` : base;
}

function aHexadecimal(bytes) {
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function hexAleatorio(bytes = 16) {
  return aHexadecimal(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function firmar(secreto, carga, { ts = Math.floor(Date.now() / 1000), nonce = hexAleatorio() } = {}) {
  const texto = JSON.stringify(carga);
  const codificador = new TextEncoder();
  const llave = await crypto.subtle.importKey('raw', codificador.encode(secreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const firma = await crypto.subtle.sign('HMAC', llave, codificador.encode(`${ts}.${nonce}.${texto}`));
  return { ts, nonce, carga: texto, firma: aHexadecimal(firma) };
}

async function publicar(url, cuerpo, pedir) {
  let respuesta;
  try {
    respuesta = await pedir(url, { method: 'POST', body: JSON.stringify(cuerpo) });
  } catch (error) {
    throw new ErrorPuente('sin_red');
  }
  if (!respuesta.ok) throw new ErrorPuente(`http_${respuesta.status}`);
  let datos;
  try {
    datos = await respuesta.json();
  } catch (error) {
    throw new ErrorPuente('respuesta_invalida');
  }
  if (!datos || datos.ok !== true) throw new ErrorPuente((datos && datos.error) || 'respuesta_invalida', (datos && datos.campo) || '');
  return datos;
}

/** Cambia el código de un solo uso por el secreto del puente. */
export async function emparejar(url, codigo, pedir = fetch) {
  const datos = await publicar(url, { emparejar: codigo }, pedir);
  if (typeof datos.secreto !== 'string') throw new ErrorPuente('respuesta_invalida');
  return datos.secreto;
}

export async function enviar({ url, secreto }, carga, pedir = fetch) {
  return publicar(url, await firmar(secreto, carga), pedir);
}

/** La URL de un puente: la de una web app de Apps Script, terminada en /exec. */
export function esUrlDePuente(url) {
  return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(String(url).trim());
}

/** Lee "#puente=...&codigo=..." del enlace que da el menú de la hoja. */
export function leerEnlace(fragmento) {
  const parametros = new URLSearchParams(String(fragmento || '').replace(/^#/, ''));
  const url = parametros.get('puente');
  const codigo = parametros.get('codigo');
  return url && codigo && esUrlDePuente(url) ? { url, codigo } : null;
}
