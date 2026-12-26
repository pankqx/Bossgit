// Helpers for `git rerere` ("reuse recorded resolution").
//
// Git names a conflict by a hash of its two sides, so the same conflict gets
// the same name the next time it appears, whichever side is "ours". The file
// is stored in a normal form: marker labels dropped and the two sides of
// every conflict sorted, exactly like git's rr-cache/<id>/preimage.

/** SHA-1 of some bytes, as 40 hex digits (small, so it also runs where WebCrypto is async-only) */
export function sha1Hex(data: Uint8Array): string {
  const h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0]
  const bitLen = data.length * 8
  const padded = new Uint8Array(((data.length + 9 + 63) >> 6) << 6)
  padded.set(data)
  padded[data.length] = 0x80
  const view = new DataView(padded.buffer)
  view.setUint32(padded.length - 8, Math.floor(bitLen / 2 ** 32))
  view.setUint32(padded.length - 4, bitLen >>> 0)
  const w = new Uint32Array(80)
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4)
    for (let i = 16; i < 80; i++) { const x = w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]; w[i] = (x << 1) | (x >>> 31) }
    let [a, b, c, d, e] = h
    for (let i = 0; i < 80; i++) {
      const [f, k] = i < 20 ? [(b & c) | (~b & d), 0x5a827999] : i < 40 ? [b ^ c ^ d, 0x6ed9eba1] : i < 60 ? [(b & c) | (b & d) | (c & d), 0x8f1bbcdc] : [b ^ c ^ d, 0xca62c1d6]
      const t = (((a << 5) | (a >>> 27)) + f + e + k + w[i]) >>> 0
      e = d; d = c; c = (b << 30) | (b >>> 2); b = a; a = t
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0; h[4] = (h[4] + e) >>> 0
  }
  return h.map(x => (x >>> 0).toString(16).padStart(8, '0')).join('')
}

/**
 * A file with conflict markers in git's normal form, and the conflict's id.
 * Returns null when the file has no complete conflict in it.
 */
export function normalizeConflicts(text: string): { normalized: string; id: string } | null {
  const lines = text.match(/[^\n]*\n|[^\n]+$/g) ?? []
  let out = ''
  let hash = ''
  let found = false
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].startsWith('<<<<<<<')) { out += lines[i]; continue }
    let one = '', two = '', part: 'one' | 'base' | 'two' = 'one', closed = false
    for (i++; i < lines.length; i++) {
      const l = lines[i]
      if (part === 'one' && l.startsWith('|||||||')) { part = 'base'; continue }
      if (part !== 'two' && l.startsWith('=======')) { part = 'two'; continue }
      if (part === 'two' && l.startsWith('>>>>>>>')) { closed = true; break }
      if (part === 'one') one += l
      else if (part === 'two') two += l
    }
    if (!closed) return null
    if (one > two) [one, two] = [two, one]
    out += `<<<<<<<\n${one}=======\n${two}>>>>>>>\n`
    hash += one + '\0' + two + '\0'
    found = true
  }
  if (!found) return null
  return { normalized: out, id: sha1Hex(new TextEncoder().encode(hash)) }
}

/** does the text still have conflict markers? */
export const hasConflictMarkers = (text: string) => /^<<<<<<<( |$)/m.test(text) && /^>>>>>>>( |$)/m.test(text)
