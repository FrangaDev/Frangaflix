const { mkdtemp, writeFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

function limit(value, min, max, fallback) {
  return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
}

function color(value) {
  return /^#[a-f0-9]{6}$/i.test(value || '') ? value : '#ffffff';
}

function set(player, property, value) {
  player.send(['set_property', property, value]);
}

function applyAppearance(player, value) {
  if (!value || typeof value !== 'object') return;
  const size = limit(value.size, 14, 64, 26);
  const opacity = Math.round((limit(value.opacity, 0, 100, 65) / 100) * 255);
  const fontColor = color(value.color);
  set(player, 'sub-font-size', Math.round(size * 1.8));
  set(player, 'sub-pos', limit(value.vertical, 8, 88, 84));
  set(player, 'sub-color', fontColor);
  set(player, 'sub-border-style', value.background ? 'opaque-box' : 'outline-and-shadow');
  set(
    player,
    'sub-back-color',
    '#' + (value.background ? opacity : 0).toString(16).padStart(2, '0') + '000000',
  );
  set(player, 'sub-shadow-offset', value.shadow ? 2 : 0);
  set(player, 'sub-delay', limit(value.offset, -600, 600, 0));
  set(player, 'sub-speed', limit(value.subtitleRate, 0.85, 1.15, 1));
}

function stamp(seconds) {
  const ms = Math.round(seconds * 1000);
  const fields = [
    Math.floor(ms / 3600000),
    Math.floor(ms / 60000) % 60,
    Math.floor(ms / 1000) % 60,
  ];
  return (
    fields.map((field) => String(field).padStart(2, '0')).join(':') +
    ',' +
    String(ms % 1000).padStart(3, '0')
  );
}

function subtitleFiles(player) {
  let directory,
    revision = 0;
  return {
    async open(cues) {
      if (!Array.isArray(cues) || cues.length > 16000) return;
      const turn = ++revision;
      const content = cues
        .map(({ start, end, text }, id) => {
          if (
            !Number.isFinite(start) ||
            !Number.isFinite(end) ||
            start < 0 ||
            end <= start ||
            end > 86400
          )
            return '';
          const line = String(text)
            .slice(0, 6000)
            .replace(/[\r\u0000]/g, '')
            .replace(/\n{2,}/g, '\n')
            .trim();
          return line ? `${id + 1}\n${stamp(start)} --> ${stamp(end)}\n${line}\n\n` : '';
        })
        .join('');
      if (!content || Buffer.byteLength(content) > 3000000) return;
      directory ||= mkdtemp(join(tmpdir(), 'frangaflix-sub-'));
      const root = await directory;
      if (turn !== revision) return;
      const file = join(root, 'pista-' + turn + '.srt');
      await writeFile(file, content);
      if (turn !== revision) {
        await rm(file, { force: true });
        return;
      }
      if (Number.isInteger(player.state.external))
        player.send(['sub-remove', player.state.external]);
      player.send(['sub-add', file, 'select', 'Subtítulo de Frangaflix']);
    },
    close() {
      revision++;
      if (directory)
        void directory.then((root) => rm(root, { force: true, recursive: true })).catch(() => {});
    },
  };
}

function applyCommand(player, name, value) {
  switch (name) {
    case 'seek':
      if (Number.isFinite(value))
        player.send(['seek', limit(value, 0, player.state.duration || 86400, 0), 'absolute+exact']);
      break;
    case 'pause':
    case 'mute':
      if (typeof value === 'boolean') set(player, name, value);
      break;
    case 'volume':
      if (Number.isFinite(value)) set(player, name, limit(value, 0, 100, 100));
      break;
    case 'speed':
      if ([0.75, 1, 1.25, 1.5, 2].includes(value)) set(player, name, value);
      break;
    case 'aspect':
      if ([-1, 16 / 9, 4 / 3, 21 / 9, 1].includes(value))
        set(player, 'video-aspect-override', value);
      break;
    case 'audio':
    case 'subtitle': {
      const property = name === 'audio' ? 'aid' : 'sid';
      const type = name === 'audio' ? 'audio' : 'sub';
      if (property === 'sid' && value === null) set(player, property, 'no');
      else if (player.state.tracks?.some((track) => track.id === value && track.type === type))
        set(player, property, value);
      break;
    }
    case 'appearance':
      applyAppearance(player, value);
      break;
  }
}

module.exports = { applyCommand, subtitleFiles };
