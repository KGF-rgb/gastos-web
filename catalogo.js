// Categorías, "para quién", validación y formatos de la app web. Las claves y las reglas son las de
// clasificacion/Catalogo.kt de la app de Android y las del puente (Codigo.gs): si una cambia allá,
// cambia aquí.

export const CATEGORIAS_GASTO = [
  ['supermercado', 'Mercado'],
  ['restaurantes', 'Restaurantes y domicilios'],
  ['transporte', 'Transporte'],
  ['servicios', 'Servicios y suscripciones'],
  ['vivienda', 'Vivienda'],
  ['educacion', 'Educación'],
  ['salud', 'Salud'],
  ['deporte', 'Deporte'],
  ['ropa y calzado', 'Ropa y calzado'],
  ['hogar y tecnologia', 'Hogar y tecnología'],
  ['ferreteria', 'Ferretería'],
  ['seguros', 'Seguros'],
  ['viajes', 'Viajes y paseos'],
  ['impuestos', 'Impuestos'],
  ['cuidado personal', 'Cuidado personal'],
  ['regalos y donaciones', 'Regalos y donaciones'],
  ['entretenimiento', 'Entretenimiento'],
  ['lotes', 'Lotes'],
  ['negocio', 'Negocio'],
  ['efectivo', 'Retiro en efectivo'],
  ['otros', 'Otros'],
].map(([clave, etiqueta]) => ({ clave, etiqueta }));

export const CATEGORIAS_INGRESO = [
  ['salario', 'Salario'],
  ['abono prestamo', 'Abono de un préstamo'],
  ['otros ingresos', 'Otros ingresos'],
  ['negocio', 'Venta del negocio'],
].map(([clave, etiqueta]) => ({ clave, etiqueta }));

export const MOVIMIENTO_PROPIO = { clave: 'movimiento propio', etiqueta: 'Entre mis cuentas o pago de tarjeta' };

// La lista de "para quién" de cada hoja la da su puente; la etiqueta es la clave con mayúscula inicial.
// Aquí van solo las que llevan tilde. Sin nombres de personas: este archivo se publica.
const ETIQUETAS_PARA_QUIEN = { mama: 'Mamá', prestamo: 'Préstamo' };

// Los colores de las categorías del tema oscuro de la app (ui/Tema.kt).
export const COLORES_CATEGORIA = {
  supermercado: '#7BD88F', restaurantes: '#FF9F43', transporte: '#5DADE2', servicios: '#B39DDB',
  vivienda: '#D7A86E', educacion: '#8C9EFF', salud: '#FF6B6B', deporte: '#4DD0C4', 'ropa y calzado': '#F48FB1',
  'hogar y tecnologia': '#CE93D8', ferreteria: '#C8A15A', seguros: '#90A4AE', viajes: '#26C6DA',
  impuestos: '#EF9A9A', 'cuidado personal': '#FFAB91', 'regalos y donaciones': '#F06292',
  entretenimiento: '#9575CD', lotes: '#BCAAA4', negocio: '#FFC857', efectivo: '#9CCC65', otros: '#A89A88',
  salario: '#4AF6C3', 'abono prestamo': '#80CBC4', 'otros ingresos': '#A5D6A7', 'movimiento propio': '#78909C',
};

export const PRESTAMO = 'prestamo';
const ABONO_PRESTAMO = 'abono prestamo';
const SIN_PARA_QUIEN = ['negocio', MOVIMIENTO_PROPIO.clave];
// Un retiro, un aviso sin formato o lo anotado a mano no tienen una contraparte que se repita.
const TIPOS_SIN_REGLA = ['retiro', 'otro', 'manual'];
const PASARELAS = ['WOMPI', 'PAYU', 'MERCADOPAGO', 'MERCADO PAGO', 'EPAYCO', 'PLACETOPAY', 'PAYZEN'];
const CONTRAPARTE_SIN_FORMATO = 'sin formato';

export function categoriasPara(sentido) {
  return (sentido === 'ingreso' ? CATEGORIAS_INGRESO : CATEGORIAS_GASTO).concat([MOVIMIENTO_PROPIO]);
}

export function etiquetaCategoria(clave) {
  const todas = CATEGORIAS_GASTO.concat(CATEGORIAS_INGRESO, [MOVIMIENTO_PROPIO]);
  return (todas.find((opcion) => opcion.clave === clave) || { etiqueta: clave }).etiqueta;
}

export function opcionesParaQuien(claves) {
  return claves.map((clave) => ({ clave, etiqueta: etiquetaParaQuien(clave) }));
}

export function etiquetaParaQuien(clave) {
  if (!clave) return '';
  return ETIQUETAS_PARA_QUIEN[clave] || clave.charAt(0).toUpperCase() + clave.slice(1);
}

export function requiereParaQuien(categoria, sentido) {
  return sentido === 'gasto' && !SIN_PARA_QUIEN.includes(categoria);
}

export function requierePersona(categoria, paraQuien, sentido) {
  return (requiereParaQuien(categoria, sentido) && paraQuien === PRESTAMO) || categoria === ABONO_PRESTAMO;
}

export function admiteRegla(tipo, contraparte) {
  const mayusculas = (contraparte || '').toUpperCase();
  return !TIPOS_SIN_REGLA.includes(tipo) && (contraparte || '').trim() !== '' &&
    contraparte !== CONTRAPARTE_SIN_FORMATO && !PASARELAS.some((pasarela) => mayusculas.includes(pasarela));
}

/** El problema de una clasificación, para mostrarlo, o null si está completa (Catalogo.validar). */
export function validarClasificacion(categoria, paraQuien, persona, sentido, paraQuienPermitidos) {
  if (!categoria) return 'Elige una categoría.';
  if (!categoriasPara(sentido).some((opcion) => opcion.clave === categoria)) return `Esa categoría no aplica a un ${sentido}.`;
  if (requiereParaQuien(categoria, sentido) && !paraQuienPermitidos.includes(paraQuien)) return 'Elige para quién es.';
  if (requierePersona(categoria, paraQuien, sentido) && !persona.trim()) return 'Escribe quién debe el préstamo.';
  if (persona.length > 60) return 'El nombre de la persona es muy largo.';
  return null;
}

/** El movimiento con la clasificación elegida, listo para el puente. */
export function clasificar(movimiento, { categoria, paraQuien, persona, nota }, estado = 'manual') {
  const pideParaQuien = requiereParaQuien(categoria, movimiento.sentido);
  const conPersona = requierePersona(categoria, paraQuien, movimiento.sentido);
  return Object.assign({}, movimiento, {
    categoria,
    para_quien: pideParaQuien ? paraQuien : '',
    persona: conPersona ? limpiarLinea(persona, 60) : '',
    nota: limpiarLinea(nota, 200),
    clasificacion: estado,
    cuenta_propia: categoria === MOVIMIENTO_PROPIO.clave,
  });
}

/** Un gasto anotado a mano, con los campos que usa la app de Android (anotarManual). */
export function gastoManual({ monto, fecha, hora, descripcion, categoria, paraQuien, persona, nota }, id) {
  return clasificar({
    id, fecha, hora, banco: 'manual', producto: 'efectivo', tipo: 'manual', sentido: 'gasto', contraparte: '',
    nombre_contraparte: limpiarLinea(descripcion, 120), monto, moneda: 'COP', origen: 'manual', remitente: '',
  }, { categoria, paraQuien, persona, nota });
}

/** Un texto libre en un solo renglón: el puente rechaza los saltos de línea. */
export function limpiarLinea(texto, largo) {
  return String(texto || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, largo).trim();
}

/** Lo que se escribe en el campo del monto: solo cifras, con punto de miles. */
export function formatearCifras(texto) {
  const cifras = String(texto).replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 11);
  return cifras.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function montoDeCifras(texto) {
  const valor = Number(String(texto).replace(/\D/g, ''));
  return Number.isFinite(valor) && valor > 0 ? valor : null;
}

export function pesos(valor) {
  const redondeado = Math.round(Math.abs(valor));
  return (valor < 0 ? '-$' : '$') + String(redondeado).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

/** "dom 6 · 14:38", como los recientes de la app. */
export function diaCorto(fecha, hora) {
  const partes = String(fecha).split('-').map(Number);
  if (partes.length !== 3 || partes.some((parte) => !Number.isInteger(parte))) return `${fecha} ${hora}`.trim();
  const dia = new Date(Date.UTC(partes[0], partes[1] - 1, partes[2])).getUTCDay();
  return `${DIAS[dia]} ${partes[2]}${hora ? ' · ' + hora : ''}`;
}

/** El nombre que se muestra: el comercio de la pista de un aviso sin formato, la nota o el tipo. */
export function titulo(movimiento) {
  const nombre = (movimiento.nombre_contraparte || '').trim();
  if (movimiento.contraparte === CONTRAPARTE_SIN_FORMATO) {
    const comercio = /\ben (.+?) (con tu|el|desde)\b/i.exec(nombre);
    if (comercio) return comercio[1];
    return movimiento.nota || nombre || 'Aviso del banco';
  }
  return nombre || movimiento.nota || movimiento.contraparte || 'Gasto';
}

/** Fecha y hora locales del teléfono como "aaaa-mm-dd" y "hh:mm". */
export function ahoraLocal(ahora = new Date()) {
  const dos = (numero) => String(numero).padStart(2, '0');
  return {
    fecha: `${ahora.getFullYear()}-${dos(ahora.getMonth() + 1)}-${dos(ahora.getDate())}`,
    hora: `${dos(ahora.getHours())}:${dos(ahora.getMinutes())}`,
  };
}
