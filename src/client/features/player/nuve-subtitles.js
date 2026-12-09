// @ts-check

// Matroska guarda los textos en bloques fechados del mismo archivo.
const SEGMENT = 0x18538067;
const INFO = 0x1549a966;
const TRACKS = 0x1654ae6b;
const SEEK_HEAD = 0x114d9b74;
const CUES = 0x1c53bb6b;
const CLUSTER = 0x1f43b675;
const decoder = new TextDecoder();

function vint(bytes, at, id = false) {
  let flag = 0x80;
  let length = 1;
  while (flag && !(bytes[at] & flag)) {
    flag >>= 1;
    length++;
  }
  if (!flag || (id && length > 4) || at + length > bytes.length)
    throw Error('Encabezado Matroska incompleto');
  let value = id ? bytes[at] : bytes[at] & (flag - 1);
  let unknown = !id && value === flag - 1;
  for (let i = 1; i < length; i++) {
    value = value * 256 + bytes[at + i];
    unknown &&= bytes[at + i] === 255;
  }
  if (!unknown && !Number.isSafeInteger(value)) throw Error('Tamaño Matroska inválido');
  return { value: unknown ? null : value, length };
}

function element(bytes, at, offset, limit) {
  const id = vint(bytes, at, true);
  const size = vint(bytes, at + id.length);
  const start = offset + at + id.length + size.length;
  const end = size.value === null ? limit : start + size.value;
  if (end > limit || end < start) throw Error('Elemento Matroska fuera de rango');
  return { id: id.value, start, end, unknown: size.value === null };
}

function children(bytes) {
  const list = [];
  for (let at = 0; at < bytes.length; ) {
    const item = element(bytes, at, 0, bytes.length);
    list.push([item.id, bytes.subarray(item.start, item.end)]);
    at = item.end;
  }
  return list;
}

function integer(bytes) {
  let value = 0;
  if (bytes && bytes.length <= 8) for (const byte of bytes) value = value * 256 + byte;
  return Number.isSafeInteger(value) ? value : 0;
}

function text(bytes) {
  return bytes ? decoder.decode(bytes) : '';
}

function subtitleText(content, codec) {
  if (codec === 'S_TEXT/ASS' || codec === 'S_TEXT/SSA') {
    return content
      .split(',')
      .slice(8)
      .join(',')
      .replace(/\{[^}]*\}/g, '')
      .replace(/\\[nN]/g, '\n')
      .replace(/\\h/g, ' ');
  }
  if (codec.startsWith('D_WEBVTT/')) return content.split('\n').slice(2).join('\n');
  return content;
}

function languageLabel(language) {
  if (/^(es-419|es-mx|es-ar|es-cl)$/i.test(language)) return 'Español latino';
  if (/^(es|spa|es-es)$/i.test(language)) return 'Español';
  if (/^(en|eng)(?:-|$)/i.test(language)) return 'Inglés';
  return (
    new Intl.DisplayNames('es', { type: 'language', fallback: 'none' }).of(
      language.split('-')[0],
    ) || ''
  );
}

export async function openNuveSubtitles(ranges, signal) {
  const size = await ranges.size();
  async function header(at, limit, active = signal) {
    active.throwIfAborted();
    const bytes = await ranges.read(at, Math.min(at + 12, limit), active);
    active.throwIfAborted();
    return element(bytes, 0, at, limit);
  }
  async function data(item, max = 4 * 1024 * 1024, active = signal) {
    if (item.end - item.start > max) throw Error('Metadatos Matroska demasiado grandes');
    return ranges.read(item.start, item.end, active);
  }

  let at = 0;
  let segment;
  while (at < size && at < 65536) {
    const item = await header(at, size);
    if (item.id === SEGMENT) {
      segment = item;
      break;
    }
    at = item.end;
  }
  if (!segment) throw Error('No se encontró el segmento Matroska');
  const pointers = new Map();
  let scale = 0.001;
  let tracks = [];
  let firstCluster = 0;
  async function readMetadata(item) {
    const entries = children(await data(item));
    if (item.id === SEEK_HEAD) {
      for (const [id, bytes] of entries) {
        if (id !== 0x4dbb) continue;
        const fields = new Map(children(bytes));
        if (fields.has(0x53ab) && fields.has(0x53ac))
          pointers.set(integer(fields.get(0x53ab)), segment.start + integer(fields.get(0x53ac)));
      }
    } else if (item.id === INFO) {
      const unit = integer(new Map(entries).get(0x2ad7b1));
      if (unit) scale = unit / 1e9;
    } else if (item.id === TRACKS) {
      tracks = entries
        .filter(([id]) => id === 0xae)
        .slice(0, 128)
        .flatMap(([, bytes]) => {
          const fields = new Map(children(bytes));
          const number = integer(fields.get(0xd7));
          if (
            integer(fields.get(0x83)) !== 17 ||
            !number ||
            (fields.has(0xb9) && !integer(fields.get(0xb9)))
          )
            return [];
          const codec = text(fields.get(0x86));
          const candidate = text(fields.get(0x22b59d) || fields.get(0x22b59c));
          const label = text(fields.get(0x536e)).trim().slice(0, 80);
          let lang = /^[a-z]{2,3}(?:-[a-z0-9]{1,8})*$/i.test(candidate)
            ? candidate.toLowerCase()
            : 'und';
          if (
            /^(?:spa|es)-(?:419|mx|ar|cl|co|pe|uy|ve|ec|bo|py|cr|gt|do|pa|sv|ni|pr|cu)$/.test(
              lang,
            ) ||
            (/^(?:und|spa|es)$/.test(lang) &&
              /\b(?:latin[oa]\w*|latam|latin american)\b/i.test(label))
          )
            lang = 'es-419';
          return [
            {
              number,
              codec,
              lang,
              default: fields.has(0x88) && integer(fields.get(0x88)) === 1,
              forced:
                integer(fields.get(0x55aa)) === 1 || /\b(?:forced|forzad[oa]s?)\b/i.test(label),
              label: label || languageLabel(lang) || `Pista ${number}`,
              supported: /^(S_TEXT\/(UTF8|ASS|SSA|WEBVTT)|D_WEBVTT\/(SUBTITLES|CAPTIONS))$/.test(
                codec,
              ),
            },
          ];
        });
    }
  }

  for (at = segment.start; at < segment.end; ) {
    const item = await header(at, segment.end);
    if (item.id === CLUSTER) {
      firstCluster = at;
      break;
    }
    if (item.id === CUES) pointers.set(CUES, at);
    if ([SEEK_HEAD, INFO, TRACKS].includes(item.id)) await readMetadata(item);
    at = item.end;
  }
  let index;
  async function readIndex() {
    const address = pointers.get(CUES);
    if (address === undefined || address < segment.start || address >= segment.end) return [];
    const item = await header(address, segment.end);
    if (item.id !== CUES || item.end - item.start > 4 * 1024 * 1024) return [];
    return children(await data(item))
      .filter(([id]) => id === 0xbb)
      .flatMap(([, bytes]) => {
        const fields = new Map(children(bytes));
        const positions = fields.get(0xb7);
        const offset = positions && new Map(children(positions)).get(0xf1);
        return offset
          ? [{ time: integer(fields.get(0xb3)) * scale, address: segment.start + integer(offset) }]
          : [];
      })
      .filter(({ address }) => address >= firstCluster && address < segment.end)
      .sort((a, b) => a.time - b.time);
  }

  async function readCue(block, duration, time, track, active) {
    const prefix = await ranges.read(block.start, Math.min(block.start + 12, block.end), active);
    active.throwIfAborted();
    const number = vint(prefix, 0);
    if (number.value !== track.number || prefix.length < number.length + 3) return null;
    if (prefix[number.length + 2] & 0x06) return null;
    const relative = (prefix[number.length] << 8) | prefix[number.length + 1];
    const start = Math.max(0, (time + (relative > 32767 ? relative - 65536 : relative)) * scale);
    const offset = block.start + number.length + 3;
    if (block.end - offset > 65536) return null;
    const content = text(await ranges.read(offset, block.end, active));
    return {
      start,
      end: start + (duration ? duration * scale : 3),
      text: subtitleText(content, track.codec),
    };
  }

  return {
    tracks,
    async *cues(track, start, active) {
      if (!firstCluster || !track.supported) return;
      const floor = Math.max(0, start - 20);
      let address = firstCluster;
      if (floor > 0) {
        // El índice suele estar al final del archivo. En el arranque alcanza el primer cluster.
        index ??= readIndex().catch((error) => {
          index = undefined;
          throw error;
        });
        const points = await index;
        active.throwIfAborted();
        address = points.findLast((item) => item.time <= floor)?.address || firstCluster;
      }
      while (address < segment.end) {
        const cluster = await header(address, segment.end, active);
        address = cluster.end;
        if (cluster.id !== CLUSTER) continue;
        let time = 0;
        for (let itemAt = cluster.start; itemAt < cluster.end; ) {
          const item = await header(itemAt, cluster.end, active);
          if (item.id === CLUSTER && cluster.unknown) {
            address = itemAt;
            break;
          }
          itemAt = item.end;
          if (item.id === 0xe7) {
            time = integer(await data(item, 8, active));
            if (!cluster.unknown && time * scale < floor - 15) break;
            // El consumidor decide cuándo seguir leyendo clusters futuros.
            yield { time: time * scale };
            continue;
          }
          if (item.id !== 0xa0 && item.id !== 0xa3) continue;
          let block = item;
          let duration = 0;
          if (item.id === 0xa0) {
            block = null;
            for (let fieldAt = item.start; fieldAt < item.end; ) {
              const field = await header(fieldAt, item.end, active);
              fieldAt = field.end;
              if (field.id === 0xa1) block = field;
              if (field.id === 0x9b) duration = integer(await data(field, 8, active));
            }
          }
          const entry =
            block &&
            block.end > block.start &&
            (await readCue(block, duration, time, track, active));
          if (entry?.text && entry.end > start - 2) yield entry;
        }
      }
    },
  };
}
