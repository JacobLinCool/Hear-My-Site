import { readFile } from 'node:fs/promises';

const manifestUrl = new URL('../.output/chrome-mv3/manifest.json', import.meta.url);
const manifest = JSON.parse(await readFile(manifestUrl, 'utf8'));

const failures = [];
if (manifest.action?.default_popup !== 'popup.html') {
  failures.push('action.default_popup must be popup.html');
}
if ('side_panel' in manifest) failures.push('side_panel must not be present');
if (manifest.permissions?.includes('sidePanel')) {
  failures.push('sidePanel permission must not be present');
}

if (failures.length > 0) {
  throw new Error(`Invalid production manifest:\n- ${failures.join('\n- ')}`);
}

console.log('Production manifest uses the canonical action popup.');
