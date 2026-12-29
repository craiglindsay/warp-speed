import test from 'node:test';
import assert from 'node:assert/strict';
import { exportAll } from '../tools/export-esm.mjs';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// Loads the exported modules rather than the classic scripts, so the exporter is tested as well.
const dir = mkdtempSync(join(tmpdir(), 'warp-speed-'));
for (const [name, text] of Object.entries(exportAll())) writeFileSync(join(dir, name), text);
const load = (name) => import(pathToFileURL(join(dir, name)).href);
const { WORLDGEN } = await load('world.mjs');
const { WARPS, TRANSITIONS } = await load('warps.mjs');
const { WARP_OBJECTS } = await load('objects.mjs');
const { WARP_SHADERS } = await load('shaders.mjs');
const { WarpEngine } = await load('engine.mjs');
test.after(() => rmSync(dir, { recursive: true, force: true }));

/** Every number reachable from a world, with the path to it. */
function* numbers(value, path = 'world') {
  if (typeof value === 'number') yield [path, value];
  else if (ArrayBuffer.isView(value)) for (const v of value) yield [path, v];
  else if (value && typeof value === 'object')
    for (const [k, v] of Object.entries(value)) yield* numbers(v, path + '.' + k);
}

test('every kind of destination generates finite numbers, a name and a description', () => {
  for (const [kind] of WORLDGEN.KINDS)
    for (let seed = 1; seed <= 12; seed++) {
      const world = WORLDGEN.generate(seed * 7919, kind);
      for (const [path, n] of numbers(world))
        if (!Number.isFinite(n))
          assert.fail(kind + ' seed ' + seed * 7919 + ': ' + path + ' is ' + n);
      assert.ok(world.name && world.region && world.desc, kind + ' has no label');
    }
});

test('a seed always gives the same place', () => {
  const [a, b] = [WORLDGEN.generate(4242), WORLDGEN.generate(4242)];
  assert.equal(a.name, b.name);
  assert.deepEqual(a.bodies, b.bodies);
});

test('names rarely repeat', () => {
  const names = new Set();
  for (let seed = 0; seed < 600; seed++) names.add(WORLDGEN.generate(seed * 104729).name);
  assert.ok(names.size > 570, names.size + ' different names in 600');
});

test('every set piece a destination places has a program', () => {
  for (const [kind] of WORLDGEN.KINDS)
    for (let seed = 1; seed <= 12; seed++)
      for (const prop of WORLDGEN.generate(seed * 31, kind).props)
        assert.ok(WARP_OBJECTS[prop.id], kind + ' places unknown object ' + prop.id);
});

test('the taps have something to set off', () => {
  for (const id of ['laser', 'blast', 'sparks'])
    assert.ok(WARP_OBJECTS[id], 'the battle station has no ' + id);
  assert.ok(WARP_OBJECTS.sparks.vs, 'the sparks need a vertex shader of their own');
  for (let seed = 1; seed <= 40; seed++) {
    const { props } = WORLDGEN.generate(seed * 31, 'starbase');
    if (!props.some((p) => p.id === 'ringbase')) continue;
    const hole = props.find((p) => p.id === 'wormhole');
    assert.ok(
      hole && hole.par[0] === 1,
      'no wormhole beyond the ringed station, seed ' + seed * 31,
    );
    assert.equal(typeof hole.shut, 'boolean');
  }
});

test('every warp names transitions that exist, and ids are unique', () => {
  assert.equal(new Set(WARPS.map((w) => w.id)).size, WARPS.length);
  for (const w of WARPS)
    for (const t of [...w.enter, ...w.exit]) assert.ok(TRANSITIONS[t], w.id + ' uses ' + t);
});

test('a Dyson shell always has light shafts', () => {
  for (let seed = 1; seed <= 40; seed++) assert.equal(WORLDGEN.generate(seed, 'dyson').rays, 1);
});

test('Event stream flies one speed and is straight at both ends of the jump', () => {
  const { path } = WARPS.find((w) => w.id === 'eventstream');
  assert.ok(path(9, 6, 3, 0).uWay.every((x) => Math.abs(x) < 1e-6));
  assert.ok(
    path(1, 0, 3, 1)
      .uWay.slice(0, 20)
      .every((x) => Math.abs(x) < 1e-3),
  );
  assert.ok(path(15, 10, 3, 1).uWay.some((x) => Math.abs(x) > 1));
  const run = (t) => path(t, t, 3, 1).uRun[0];
  assert.ok(Math.abs(run(8) - run(7) - (run(20) - run(19))) < 1e-9);
});

test('the adapted work keeps its licence and its credit', () => {
  const shaders = exportAll()['shaders.mjs'];
  assert.match(shaders, /Copyright \(c\) 2026 ckorhonen/);
  assert.match(shaders, /Permission is hereby granted/);
  assert.ok(WARPS.some((w) => w.credit?.url.includes('ckorhonen/warp-drive')));
});

test('the exported engine has its entry points', () => {
  assert.equal(typeof WarpEngine.create, 'function');
  assert.ok(Object.values(WARP_SHADERS).every((s) => typeof s === 'string' && s.length > 0));
});

test('the warp-drive licence is in a comment that minifiers keep', () => {
  assert.match(
    exportAll()['shaders.mjs'],
    /\/\*! [^]*?github\.com\/ckorhonen\/warp-drive[^]*?Permission is hereby granted/,
  );
});
