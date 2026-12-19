import { deflateSync } from 'node:zlib';

import qrcode from 'qrcode-generator';

// QR spec asks for a quiet zone of at least 4 modules around the symbol.
const QUIET_ZONE = 4;

/** Encodes `text` and returns the module grid as rows of booleans (true = dark). */
export function createQrMatrix(text) {
  const qr = qrcode(0, 'M');
  qr.addData(String(text));
  qr.make();
  const size = qr.getModuleCount();
  return Array.from({ length: size }, (_, row) =>
    Array.from({ length: size }, (_, col) => qr.isDark(row, col)));
}

/** Inline-able SVG: one path of merged horizontal runs, transparent background. */
export function qrSvg(matrix, { label = 'QR Code', margin = QUIET_ZONE } = {}) {
  const size = matrix.length + margin * 2;
  let path = '';
  matrix.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) {
      if (!row[x]) continue;
      let end = x;
      while (end + 1 < row.length && row[end + 1]) end += 1;
      const run = end - x + 1;
      path += `M${x + margin} ${y + margin}h${run}v1h-${run}z`;
      x = end;
    }
  });
  const title = String(label).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" role="img" aria-label="${title}" shape-rendering="crispEdges"><path d="${path}"/></svg>`;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const length = Buffer.alloc(4);
  const crc = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** Black-on-white 8-bit grayscale PNG, `scale` pixels per module, white quiet zone included. */
export function qrPng(matrix, { scale = 16, margin = QUIET_ZONE } = {}) {
  const side = (matrix.length + margin * 2) * scale;
  const stride = side + 1; // each scanline starts with a filter-type byte (0 = none)
  const pixels = Buffer.alloc(stride * side, 0xff);
  matrix.forEach((row, y) => {
    const line = Buffer.alloc(stride, 0xff);
    line[0] = 0;
    row.forEach((dark, x) => {
      if (dark) line.fill(0, 1 + (x + margin) * scale, 1 + (x + margin + 1) * scale);
    });
    for (let dy = 0; dy < scale; dy += 1) line.copy(pixels, (((y + margin) * scale) + dy) * stride);
  });
  for (let y = 0; y < side; y += 1) pixels[y * stride] = 0;

  const header = Buffer.alloc(13);
  header.writeUInt32BE(side, 0);
  header.writeUInt32BE(side, 4);
  header[8] = 8; // bit depth
  header[9] = 0; // colour type: grayscale
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(pixels)),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}
