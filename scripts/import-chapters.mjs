// node scripts/import-chapters.mjs segments.csv.gz SHA256
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
const file = await readFile(process.argv[2]);
if (createHash('sha256').update(file).digest('hex') !== process.argv[3])
  throw Error('La huella del archivo no coincide con el manifiesto');
const buckets = Array.from({ length: 64 }, () => ({}));
const kinds = ['recap', 'intro', 'outro', 'post-credits'];
for (const line of gunzipSync(file).toString().trim().split('\n').slice(1)) {
  const [id, movie, s, e, type, a, b] = line.split(',');
  if (
    movie !== 'f' ||
    !/^tt\d+$/.test(id) ||
    !/^\d+$/.test(s) ||
    !/^\d+$/.test(e) ||
    +s < 1 ||
    +e < 1 ||
    !kinds.includes(type) ||
    !(+a >= 0 && +b > +a && +b <= 86400000)
  )
    continue;
  const bucket = buckets[Number(id.slice(2)) % 64];
  const show = (bucket[id] ??= {});
  const row = (show[s + ':' + e] ??= []);
  row[kinds.indexOf(type)] = [+a, +b];
}
const dir = new URL('../public/chapters/', import.meta.url);
await mkdir(dir, { recursive: true });
for (const [i, bucket] of buckets.entries())
  await writeFile(new URL(i + '.json', dir), JSON.stringify(bucket) + '\n');
console.log(
  buckets.reduce((n, b) => n + Object.keys(b).length, 0),
  'series',
);
