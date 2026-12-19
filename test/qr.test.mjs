import assert from 'node:assert/strict';
import test from 'node:test';
import { inflateSync } from 'node:zlib';

import { createQrMatrix, qrPng, qrSvg } from '../scripts/qr.mjs';

const URL_TEXT = 'https://nijialin.com/card/';

test('createQrMatrix returns a square grid with the three finder patterns', () => {
  const matrix = createQrMatrix(URL_TEXT);
  const size = matrix.length;

  assert.ok(size >= 21 && (size - 21) % 4 === 0, `unexpected QR size ${size}`);
  assert.ok(matrix.every(row => row.length === size));
  // Each finder pattern has a solid 7-module top edge.
  for (const [row, col] of [[0, 0], [0, size - 7], [size - 7, 0]]) {
    assert.deepEqual(matrix[row].slice(col, col + 7), Array(7).fill(true));
  }
});

test('createQrMatrix is deterministic and depends on the text', () => {
  assert.deepEqual(createQrMatrix(URL_TEXT), createQrMatrix(URL_TEXT));
  assert.notDeepEqual(createQrMatrix(URL_TEXT), createQrMatrix('https://example.com/'));
});

test('qrSvg draws every dark module inside a viewBox that includes the quiet zone', () => {
  const matrix = createQrMatrix(URL_TEXT);
  const svg = qrSvg(matrix, { label: 'A "quoted" <label>' });
  const size = matrix.length + 8;

  assert.match(svg, new RegExp(`viewBox="0 0 ${size} ${size}"`));
  assert.match(svg, /role="img" aria-label="A &quot;quoted&quot; &lt;label>"/);

  // Rebuild the grid from the path's runs and compare it with the matrix.
  const dark = new Set();
  for (const [, x, y, run] of svg.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
    for (let i = 0; i < Number(run); i += 1) dark.add(`${Number(x) + i},${y}`);
  }
  const expected = new Set();
  matrix.forEach((row, y) => row.forEach((on, x) => on && expected.add(`${x + 4},${y + 4}`)));
  assert.deepEqual([...dark].sort(), [...expected].sort());
});

test('qrPng is a valid grayscale PNG whose pixels match the matrix', () => {
  const matrix = createQrMatrix(URL_TEXT);
  const scale = 8;
  const png = qrPng(matrix, { scale });
  const side = (matrix.length + 8) * scale;

  assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(png.readUInt32BE(16), side); // IHDR width
  assert.equal(png.readUInt32BE(20), side); // IHDR height
  assert.equal(png[24], 8); // bit depth
  assert.equal(png[25], 0); // grayscale

  // Pull out the IDAT payload and check the decoded scanlines.
  const idatAt = png.indexOf('IDAT');
  const idatLength = png.readUInt32BE(idatAt - 4);
  const raw = inflateSync(png.subarray(idatAt + 4, idatAt + 4 + idatLength));
  assert.equal(raw.length, (side + 1) * side);

  const pixel = (x, y) => raw[y * (side + 1) + 1 + x];
  assert.equal(pixel(0, 0), 0xff, 'quiet zone is white');
  matrix.forEach((row, y) => row.forEach((on, x) => {
    const centre = pixel((x + 4) * scale + scale / 2, (y + 4) * scale + scale / 2);
    assert.equal(centre, on ? 0 : 0xff, `module ${x},${y}`);
  }));
});
