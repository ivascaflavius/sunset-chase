// What a release depends on. A file missing from a hand-written list would
// otherwise only show up as a blank page for somebody who is offline.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { read } from './load.js';

const exists = (path) => existsSync(new URL(`../${path}`, import.meta.url));
const sw = read('sw.js'), html = read('index.html'), workflow = read('.github/workflows/pages.yml');
const listed = [...sw.match(/FILES = \[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
const copied = workflow.match(/cp -r (.*?) _site/)[1].split(' ');
const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);

test('the version is the same everywhere', () => {
  assert.equal(read('version.js').match(/APP_VERSION = '(\d+\.\d+\.\d+)'/)[1], JSON.parse(read('package.json')).version);
});
test('every script is on the page', () => {
  const code = readdirSync(new URL('..', import.meta.url)).filter((f) => f.endsWith('.js') && f !== 'sw.js');
  assert.deepEqual(code.filter((f) => !scripts.includes(f)), []);
  assert.equal(scripts[0], 'errors.js', 'first, so it can report the others');
});
test('the offline copy holds every file', () => {
  assert.deepEqual(scripts.filter((f) => !listed.includes(f)), [], 'missing from sw.js');
  assert.deepEqual(listed.filter((f) => f !== './' && !exists(f)), [], 'listed but not there');
  for (const { src } of JSON.parse(read('manifest.webmanifest')).icons) assert.ok(listed.includes(src), src);
});
test('publishing copies everything, and stamps the build', () => {
  const has = (f) => copied.includes(f.split('/')[0]) || (f.endsWith('.js') && copied.includes('*.js'));
  assert.deepEqual([...listed, 'sw.js'].filter((f) => f !== './' && !has(f)), []);
  assert.match(sw, /const BUILD = 'dev';/);
  assert.ok(workflow.includes("s/const BUILD = 'dev'/"));
});
test('the picture shown when the link is shared exists and gets published', () => {
  const image = html.match(/og:image" content="https:\/\/[^/]+\/[^/]+\/([^"]+)"/)[1];
  assert.ok(exists(image) && workflow.includes(`cp ${image} _site/`), image);
});
test('zoom is not blocked, and browsers leave the colours alone', () => {
  assert.doesNotMatch(html, /user-scalable|maximum-scale/);
  assert.match(read('style.css'), /color-scheme: dark/);
});
