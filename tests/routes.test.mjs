import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const [app,html,config]=await Promise.all([
  readFile(new URL('../web/app.js',import.meta.url),'utf8'),
  readFile(new URL('../web/index.html',import.meta.url),'utf8'),
  readFile(new URL('../netlify.toml',import.meta.url),'utf8')
]);

assert.match(app,/\/title\/['"]?\+media\.type\+['"]?\//);
assert.match(app,/\/watch\/['"]?\+media\.id/);
assert.match(app,/popstate/);
assert.match(html,/href="\/style\.css"/);
assert.match(html,/src="\/app\.js"/);
assert.match(config,/from = "\/title\/\*"[\s\S]*to = "\/index\.html"/);
assert.match(config,/from = "\/watch\/\*"[\s\S]*to = "\/index\.html"/);
console.log('Passed: title/watch navigation and Netlify deep-link rewrites.');
