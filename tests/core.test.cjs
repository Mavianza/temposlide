'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const C = require('../build/core.js');

const slides = [
  { title: 'Pembukaan', target: 2, script: 'Halo.' },
  { title: 'Contoh, "bagian dua"', target: 3, script: '' },
  { title: '=judul', target: 1, script: '' }
];

test('validasi judul, target dan batas naskah sebelum menyimpan', () => {
  assert.deepEqual(C.validateSlide({ title: '  Satu  ', target: 1, script: ' kata  ' }), { title: 'Satu', target: 1, script: 'kata' });
  assert.throws(() => C.validateSlide({ title: ' ', target: 1, script: '' }), /Judul/);
  assert.throws(() => C.validateSlide({ title: 'A', target: 3601, script: '' }), /Target/);
  assert.throws(() => C.validateSlide({ title: 'A', target: 2.5, script: '' }), /Target/);
  assert.throws(() => C.validateSlide({ title: 'A', target: 2, script: 'a'.repeat(6001) }), /Naskah/);
  assert.throws(() => C.begin(0, 0), /24 slide/);
});

test('pindah, jeda, lanjut dan kembali menambah waktu hanya pada slide yang sedang aktif', () => {
  let run = C.begin(3, 100);
  run = C.advance(run, { type: 'move', index: 1 }, 1700);
  run = C.advance(run, { type: 'pause' }, 2500);
  assert.deepEqual(C.measure(run, 90000), [1600, 800, 0]);
  run = C.advance(run, { type: 'move', index: 0 }, 100000);
  run = C.advance(run, { type: 'resume' }, 101000);
  run = C.advance(run, { type: 'finish' }, 101700);
  assert.deepEqual(C.checkpoint(run, 601700), { phase: 'finished', index: 0, spent: [2300, 800, 0] });
});

test('checkpoint setelah interval callback terlewat tetap memakai waktu aktual', () => {
  const run = C.begin(2, 500);
  assert.deepEqual(C.measure(run, 12000), [11500, 0]);
  const stored = C.checkpoint(run, 12345);
  assert.deepEqual(stored, { phase: 'paused', index: 0, spent: [11845, 0] });
  assert.equal(run.phase, 'running');
  assert.deepEqual(C.measure(run, 12600), [12100, 0]);
});

test('pulih dengan origin jam berbeda, tanpa menambahkan waktu ketika halaman ditutup', () => {
  const saved = C.checkpoint(C.begin(2, 50000), 53721);
  let recovered = C.recover(saved, 8);
  assert.deepEqual(C.measure(recovered, 200000), [3721, 0]);
  recovered = C.advance(recovered, { type: 'resume' }, 200000);
  recovered = C.advance(recovered, { type: 'move', index: 1 }, 201200);
  assert.deepEqual(C.checkpoint(recovered, 201345).spent, [4921, 145]);
});

test('klik ganda, pindah di luar indeks, dan jam yang bergerak mundur tidak menggandakan waktu', () => {
  const run = C.begin(2, 900);
  assert.equal(C.advance(run, { type: 'move', index: 2 }, 1500), run);
  const paused = C.advance(run, { type: 'pause' }, 1200);
  assert.equal(C.advance(paused, { type: 'pause' }, 1800), paused);
  const resumed = C.advance(paused, { type: 'resume' }, 150);
  const repeated = C.advance(resumed, { type: 'resume' }, 1400);
  assert.equal(repeated, resumed);
  assert.deepEqual(C.measure(repeated, 1500), [600, 0]);
  const finished = C.advance(resumed, { type: 'finish' }, 2100);
  assert.equal(C.advance(finished, { type: 'resume' }, 2200), finished);
});

test('simpanan dengan versi, durasi atau indeks yang salah ditolak utuh', () => {
  const valid = { version: 1, slides, run: { phase: 'paused', index: 1, spent: [100, 0, 0] } };
  assert.deepEqual(C.readSaved(valid), { slides, run: valid.run });
  assert.throws(() => C.readSaved({ ...valid, version: 2 }), /Versi/);
  assert.throws(() => C.readSaved({ ...valid, run: { ...valid.run, phase: 'running' } }), /tidak cocok/);
  assert.throws(() => C.readSaved({ ...valid, run: { ...valid.run, index: 3 } }), /tidak cocok/);
  assert.throws(() => C.readSaved({ ...valid, run: { ...valid.run, spent: [0, -1, 2] } }), /tidak cocok/);
  assert.throws(() => C.readSaved({ ...valid, run: { ...valid.run, spent: [0] } }), /tidak cocok/);
});

test('CSV deterministik, pecahan detik tetap tersimpan, dan judul aman untuk spreadsheet', () => {
  const result = { phase: 'finished', index: 1, spent: [2000, 3120, 0] };
  const output = C.csv(slides, result);
  assert.equal(output, C.csv(slides, result));
  assert.equal(output,
    'Slide,Judul,Target_detik,Aktual_ms,Selisih_ms,Status\r\n' +
    '1,Pembukaan,2,2000,0,Tepat target\r\n' +
    '2,"Contoh, ""bagian dua""",3,3120,120,Lewat target\r\n' +
    "3,'=judul,1,0,,Belum tercatat\r\n");
  assert.equal(C.sum(result.spent), 5120);
});
