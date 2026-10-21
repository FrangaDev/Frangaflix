// @ts-check
// Protocolo mvm1 compartido por Miner y el catálogo Movy.
function mix(value) {
  let n = BigInt(value) & 4294967295n;
  n ^= n >> 16n;
  n = (n * 2246822507n) & 4294967295n;
  n ^= n >> 13n;
  n = (n * 3266489909n) & 4294967295n;
  return Number((n ^ (n >> 16n)) & 4294967295n);
}
function rotate(value, count) {
  const n = count & 31;
  return n === 0 ? value >>> 0 : ((value << n) | (value >>> (32 - n))) >>> 0;
}
function hash(value) {
  let n = 2166136261;
  for (let i = 0; i < value.length; i++) n = Math.imul(n ^ value.charCodeAt(i), 16777619) >>> 0;
  return mix(n);
}
function state(key, id) {
  const slots = new Uint32Array(61),
    set = new Uint8Array(61);
  let n = mix(hash(key) ^ mix((id ^ 2654435769) >>> 0));
  for (let i = 0; i < 8; i++) {
    const p = n % 61;
    n = rotate((n + 2654435769) >>> 0, 7 + (7 & i));
    slots[p] = (n ^ mix(n)) >>> 0;
    set[p] = 1;
    n = mix((n + p) >>> 0);
  }
  return { slots, set, acc: mix((2779096485 ^ n) >>> 0) };
}
function word(s, index) {
  const acc = s.acc,
    pos = acc % 61,
    mask = s.set[pos] ? 4294967295 : 0,
    slot = s.set[pos] ? s.slots[pos] : 0,
    step = Math.imul(index + 1, 2654435769) >>> 0,
    mixIn = (slot ^ step) >>> 0;
  const next = mix(
    ((rotate(((((acc ^ mixIn) | (acc & mixIn & mask)) >>> 0) + acc) >>> 0, 31 & pos) ^
      rotate(acc, 31 & (pos * 7))) +
      2654435769) >>>
      0,
  );
  s.slots[pos] = next;
  s.set[pos] = 1;
  s.acc = next;
  return next;
}
function bytes(encoded) {
  let value = encoded.replace(/-/g, '+').replace(/_/g, '/');
  while (value.length % 4) value += '=';
  const raw = atob(value),
    out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
/**
 * Descifra la respuesta mvm1 del proveedor y comprueba su cabecera.
 * @param {string} encoded Respuesta base64url.
 * @param {string} key Seed temporal emitido por la API.
 * @param {string | number} id Identificador TMDB usado en la consulta.
 * @returns {string} JSON descifrado.
 */
export function decryptMovy(encoded, key, id) {
  const data = bytes(encoded.trim()),
    s = state(key, Number(id));
  if (data.length <= 4) throw Error('Respuesta cifrada incompleta');
  for (let offset = 0, index = 0; offset < data.length; index++) {
    const value = word(s, index);
    for (let byte = 0; byte < 4 && offset < data.length; byte++, offset++)
      data[offset] ^= (value >> (8 * byte)) & 255;
  }
  if (data[0] !== 109 || data[1] !== 118 || data[2] !== 109 || data[3] !== 49)
    throw Error('La respuesta de Miner no es válida');
  return new TextDecoder().decode(data.subarray(4));
}
