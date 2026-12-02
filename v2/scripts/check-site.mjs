// Validate the compiled site as a GitHub project page or against its live URL.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';

const live = process.argv[2];
const base = new URL(live ?? 'https://example.invalid/project-poseidon/');
const root = resolve(import.meta.dirname, '../dist');
assert.ok(base.pathname.endsWith('/'), 'Site URL must end with a slash');
async function resource(reference) {
  const address = new URL(reference, base);
  assert.equal(address.origin, base.origin, reference);
  assert.ok(address.pathname.startsWith(base.pathname), 'Outside project path: ' + reference);
  if (!live) return readFile(resolve(root, address.pathname.slice(base.pathname.length) || 'index.html'));
  const response = await fetch(address, {signal: AbortSignal.timeout(15000)});
  assert.equal(response.status, 200, address.href);
  return Buffer.from(await response.arrayBuffer());
}

const html = (await resource('./')).toString();
function attribute(tag, name) {
  return new RegExp('\\b' + name + '=["\x27]([^"\x27]+)["\x27]').exec(tag)?.[1];
}
const tags = html.match(/<(?:script|link|meta)\b[^>]*>/gi) ?? [];
const tagFor = (key, value) => tags.find(tag => attribute(tag, key) === value) ?? '';
for (const tag of tags.filter(tag => ['stylesheet', 'modulepreload', 'icon'].includes(attribute(tag, 'rel')) || attribute(tag, 'type') === 'module')) {
  const payload = await resource(attribute(tag, 'href') ?? attribute(tag, 'src'));
  assert.ok(payload.length > 0);
}
const manifest = JSON.parse(await resource(attribute(tagFor('rel', 'manifest'), 'href')));
assert.equal(new URL(manifest.start_url, base).pathname, base.pathname);
assert.equal(new URL(manifest.scope, base).pathname, base.pathname);
async function checkPng(url, width, height) {
  assert.ok(url);
  const bytes = await resource(url);
  assert.ok(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])));
  assert.equal(bytes.readUInt32BE(16), width);
  assert.equal(bytes.readUInt32BE(20), height);
}
await checkPng(attribute(tagFor('rel','apple-touch-icon'), 'href'), 180, 180);
for (const size of [192,512]) await checkPng(manifest.icons.find(icon => icon.sizes === size+'x'+size)?.src, size, size);
await checkPng(manifest.icons.find(icon => icon.purpose?.split(' ').includes('maskable'))?.src, 512, 512);
const preview = new URL(attribute(tagFor('property','og:image'),'content'));
assert.equal(preview.pathname.split('/').pop(), 'social-preview.png');
await checkPng(live ? preview.href : './social-preview.png', 1200, 630);
const ships = JSON.parse(await resource('./data/ships.json'));
assert.equal(new Set(ships.map(ship => ship.id)).size, 12);
const build = JSON.parse(await resource('./data/build.json'));
assert.match(build.sourceTreeSha256, /^[0-9a-f]{64}$/);
assert.ok((await resource('./THIRD-PARTY-LICENSES.md')).length > 1000);
console.log(JSON.stringify({target:live??'dist', vessels:ships.length, build:build.sourceTreeSha256, icons:'180, 192, 512, maskable', shareImage:'1200x630'}));
