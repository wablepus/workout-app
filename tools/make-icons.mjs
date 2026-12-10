// Generates the PWA icons (dumbbell on a dark background) without external dependencies: public/icons/*.png
import fs from 'node:fs'
import zlib from 'node:zlib'

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
const chunk = (type, data) => { const t = Buffer.from(type), len = Buffer.alloc(4), crc = Buffer.alloc(4); len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, crc]) }
const png = (w, h, rgba) => {
  const raw = Buffer.alloc((w * 4 + 1) * h)
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4) }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}

// shapes in 0-64 coordinates: [x, y, w, h, color]
const BG = [15, 23, 42], BLUE = [56, 189, 248], BAR = [226, 232, 240]
const SHAPES = [[8, 24, 8, 16, BLUE], [16, 20, 6, 24, BLUE], [22, 29, 20, 6, BAR], [42, 20, 6, 24, BLUE], [48, 24, 8, 16, BLUE]]

function render(size, { maskable }) {
  const out = Buffer.alloc(size * size * 4)
  const scale = maskable ? 0.64 : 0.92 // maskable: content within the safe zone
  const S = 3
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let r = 0, g = 0, b = 0, a = 0
    for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
      const u = ((x + (sx + 0.5) / S) / size) * 64, v = ((y + (sy + 0.5) / S) / size) * 64
      // rounded corners only for the regular icon
      let inside = true
      if (!maskable) { const R = 14, cx = u < R ? R : u > 64 - R ? 64 - R : u, cy = v < R ? R : v > 64 - R ? 64 - R : v; inside = (u - cx) ** 2 + (v - cy) ** 2 <= R * R }
      if (!inside) continue
      let col = BG
      const pu = (u - 32) / scale + 32, pv = (v - 32) / scale + 32
      for (const [sx0, sy0, sw, sh, c] of SHAPES) if (pu >= sx0 && pu < sx0 + sw && pv >= sy0 && pv < sy0 + sh) col = c
      r += col[0]; g += col[1]; b += col[2]; a += 255
    }
    const n = S * S, i = (y * size + x) * 4
    const cov = a / 255
    out[i] = cov ? Math.round(r / cov) : 0; out[i + 1] = cov ? Math.round(g / cov) : 0; out[i + 2] = cov ? Math.round(b / cov) : 0; out[i + 3] = Math.round(a / n)
  }
  return out
}

fs.mkdirSync('public/icons', { recursive: true })
for (const [name, size, maskable] of [['icon-192.png', 192, false], ['icon-512.png', 512, false], ['icon-maskable-512.png', 512, true], ['apple-touch-icon.png', 180, false]]) {
  fs.writeFileSync(`public/icons/${name}`, png(size, size, render(size, { maskable })))
  console.log('written', name)
}
