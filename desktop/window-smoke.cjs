const assert = require('node:assert/strict');
const { _electron } = require('playwright');

async function main() {
  const executablePath = process.argv[2];
  const desktop = await _electron.launch({ executablePath, timeout: 30000 });
  try {
    const window = await desktop.firstWindow({ timeout: 25000 });
    await window.waitForURL('https://frangaflix.pages.dev/', { timeout: 25000 });
    await window.waitForSelector('#player-shell', { state: 'attached' });
    assert.equal(await window.evaluate(() => typeof globalThis.frangaflixDesktop.open), 'function');
    assert.equal(await window.evaluate(() => typeof globalThis.require), 'undefined');
    console.log('Frangaflix abrió sus recursos locales con el puente nativo disponible.');
  } finally {
    await desktop.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
