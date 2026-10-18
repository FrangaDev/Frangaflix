// @ts-check
import { cp, mkdir, rm } from 'node:fs/promises';

const project = new URL('../', import.meta.url);
const output = new URL('dist/', project);
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await cp(new URL('web/', project), output, { recursive: true });
console.log('Frangaflix: frontend listo en dist/; funciones en functions/api/.');
