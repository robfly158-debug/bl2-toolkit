/* BL2 Toolkit core: LZO1x, SHA1, CRC32, Huffman, protobuf (lossless), profile + save codecs, item serials */
(function (root) {
'use strict';
var pako = root.pako || (typeof require !== 'undefined' ? require('pako') : null);

// ---------- helpers ----------
function concat(arrs) {
  var n = 0, i; for (i = 0; i < arrs.length; i++) n += arrs[i].length;
  var o = new Uint8Array(n), p = 0;
  for (i = 0; i < arrs.length; i++) { o.set(arrs[i], p); p += arrs[i].length; }
  return o;
}
function u32be(b, p) { return ((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) >>> 0; }
function u32le(b, p) { return ((b[p + 3] << 24) | (b[p + 2] << 16) | (b[p + 1] << 8) | b[p]) >>> 0; }
function w32be(v) { return new Uint8Array([(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]); }
function w32le(v) { return new Uint8Array([v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]); }
function eq(a, b) { if (a.length !== b.length) return false; for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; }
function hex(b) { var s = ''; for (var i = 0; i < b.length; i++) s += (b[i] < 16 ? '0' : '') + b[i].toString(16); return s; }

// ---------- CRC32 ----------
var CRC_T = (function () { var t = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b, off, len) {
  off = off || 0; len = len === undefined ? b.length - off : len;
  var h = 0xFFFFFFFF; for (var i = off; i < off + len; i++) h = CRC_T[(h ^ b[i]) & 255] ^ (h >>> 8);
  return (~h) >>> 0;
}

// ---------- SHA1 ----------
function sha1(msg) {
  var h0 = 0x67452301, h1 = 0xEFCDAB89, h2 = 0x98BADCFE, h3 = 0x10325476, h4 = 0xC3D2E1F0;
  var ml = msg.length, padLen = ((ml + 9 + 63) >> 6) << 6, p = new Uint8Array(padLen);
  p.set(msg); p[ml] = 0x80;
  var bits = ml * 8; p[padLen - 4] = (bits >>> 24) & 255; p[padLen - 3] = (bits >>> 16) & 255; p[padLen - 2] = (bits >>> 8) & 255; p[padLen - 1] = bits & 255;
  p[padLen - 8] = Math.floor(ml / 0x20000000) & 255; // high bits (files are small, normally 0)
  var w = new Uint32Array(80);
  for (var o = 0; o < padLen; o += 64) {
    var i; for (i = 0; i < 16; i++) w[i] = (p[o + i * 4] << 24) | (p[o + i * 4 + 1] << 16) | (p[o + i * 4 + 2] << 8) | p[o + i * 4 + 3];
    for (i = 16; i < 80; i++) { var x = w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]; w[i] = (x << 1) | (x >>> 31); }
    var a = h0, b = h1, c = h2, d = h3, e = h4, f, k;
    for (i = 0; i < 80; i++) {
      if (i < 20) { f = (b & c) | (~b & d); k = 0x5A827999; } else if (i < 40) { f = b ^ c ^ d; k = 0x6ED9EBA1; }
      else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8F1BBCDC; } else { f = b ^ c ^ d; k = 0xCA62C1D6; }
      var t = (((a << 5) | (a >>> 27)) + f + e + k + w[i]) | 0;
      e = d; d = c; c = (b << 30) | (b >>> 2); b = a; a = t;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0; h4 = (h4 + e) | 0;
  }
  var out = new Uint8Array(20), hs = [h0, h1, h2, h3, h4];
  for (var j = 0; j < 5; j++) { out[j * 4] = (hs[j] >>> 24) & 255; out[j * 4 + 1] = (hs[j] >>> 16) & 255; out[j * 4 + 2] = (hs[j] >>> 8) & 255; out[j * 4 + 3] = hs[j] & 255; }
  return out;
}

// ---------- LZO1X ----------
function lzoDecompress(src, expected, srcOff, srcLen) {
  srcOff = srcOff || 0; var end = srcLen === undefined ? src.length : srcOff + srcLen;
  var dst = new Uint8Array(expected), ip = srcOff, op = 0, t, mp;
  function need(n) { if (ip + n > end) throw new Error('LZO input overrun'); }
  function copyLit(n) { if (ip + n > end || op + n > expected) throw new Error('LZO literal overrun'); for (var i = 0; i < n; i++) dst[op++] = src[ip++]; }
  function copyMatch(len) {
    if (mp < 0 || op + len > expected) throw new Error('LZO match overrun');
    for (var i = 0; i < len; i++) dst[op++] = dst[mp++];
  }
  need(1);
  var state = 0; // 0: top-of-loop, 1: after literals (first_literal_run), 2: after match_next (1-3 literals)
  if (src[ip] > 17) {
    t = src[ip++] - 17;
    if (t < 4) { copyLit(t); state = 2; } else { copyLit(t); state = 1; }
  }
  for (;;) {
    need(1); t = src[ip++];
    if (state === 0 || (t >= 16)) {
      if (state === 0 && t < 16) {
        if (t === 0) { for (;;) { need(1); if (src[ip] !== 0) break; t += 255; ip++; } need(1); t += 15 + src[ip++]; }
        copyLit(t + 3); state = 1; continue;
      }
    }
    // match with opcode t
    var trail;
    if (t >= 64) { need(1); mp = op - 1 - ((t >> 2) & 7) - (src[ip++] << 3); copyMatch(((t >> 5) - 1) + 2); trail = src[ip - 2] & 3; }
    else if (t >= 32) {
      t &= 31; if (t === 0) { for (;;) { need(1); if (src[ip] !== 0) break; t += 255; ip++; } need(1); t += 31 + src[ip++]; }
      need(2); mp = op - 1 - ((src[ip] >> 2) + (src[ip + 1] << 6)); ip += 2; copyMatch(t + 2); trail = src[ip - 2] & 3;
    } else if (t >= 16) {
      mp = op - ((t & 8) << 11); t &= 7;
      if (t === 0) { for (;;) { need(1); if (src[ip] !== 0) break; t += 255; ip++; } need(1); t += 7 + src[ip++]; }
      need(2); mp -= (src[ip] >> 2) + (src[ip + 1] << 6); ip += 2;
      if (mp === op) { // end of stream
        if (op !== expected) throw new Error('LZO size mismatch (' + op + ' vs ' + expected + ')');
        return dst;
      }
      mp -= 0x4000; copyMatch(t + 2); trail = src[ip - 2] & 3;
    } else { // t<16 after literals: M1 (2 bytes) or first_literal_run (3 bytes)
      need(1);
      if (state === 1) { mp = op - (1 + 0x0800) - (t >> 2) - (src[ip++] << 2); copyMatch(3); }
      else { mp = op - 1 - (t >> 2) - (src[ip++] << 2); copyMatch(2); }
      trail = src[ip - 2] & 3;
    }
    if (trail === 0) { state = 0; continue; }
    copyLit(trail); state = 2;
  }
}

function lzoCompress(src) {
  var n = src.length, out = [], ip = 0, anchor = 0, HB = 14, ht = new Int32Array(1 << HB).fill(-1), prevHadMatch = false;
  function pushBytes(a, s, e) { for (var i = s; i < e; i++) out.push(a[i]); }
  function lit(s, e) { // emit literal run src[s..e) given no previous match to carry it, assumes length >= 4 unless at start
    var c = e - s;
    if (c <= 0) return;
    if (!prevHadMatch && s === 0) { // initial run: 17 + c (c<=238)
      if (c <= 238) { out.push(17 + c); pushBytes(src, s, e); return; }
      out.push(0 + 0); // fallthrough to generic encoding using t form
    }
    if (c <= 18) { out.push(c - 3); } else { var m = c - 18, k = Math.floor((m - 1) / 255), b = m - 255 * k; out.push(0); for (var i = 0; i < k; i++) out.push(0); out.push(b); }
    pushBytes(src, s, e);
  }
  // we need literal runs <=3 to be attached to previous match trailing bits; handle by pending logic
  var pendingMatchIdx = -1; // index in out of last match's low byte holding the 2-bit state
  function emitLiterals(s, e) {
    var c = e - s;
    if (c === 0) return;
    if (pendingMatchIdx >= 0 && c <= 3) { out[pendingMatchIdx] |= c; pushBytes(src, s, e); pendingMatchIdx = -1; return; }
    if (pendingMatchIdx < 0 && out.length === 0) {
      // very first run
      if (c <= 238) { out.push(17 + c); pushBytes(src, s, e); return; }
    }
    if (c < 4) { // cannot encode short run without a preceding match; extend to 4 not possible, so signal via caller
      throw new Error('short literal run without carrier');
    }
    pendingMatchIdx = -1;
    if (c <= 18) out.push(c - 3); else { var m = c - 18, k = Math.floor((m - 1) / 255), b = m - 255 * k; out.push(0); for (var i = 0; i < k; i++) out.push(0); out.push(b); }
    pushBytes(src, s, e);
  }
  function emitMatch(len, dist) {
    var state = 0; // trailing literals patched later
    if (len <= 8 && dist <= 0x800) {
      var d = dist - 1; out.push(((len - 1) << 5) | ((d & 7) << 2)); out.push(d >> 3); pendingMatchIdx = out.length - 2;
    } else if (dist <= 0x4000) {
      var l = len - 2, d3 = dist - 1;
      if (l <= 31) out.push(32 | l); else { var m = l - 31, k = Math.floor((m - 1) / 255), b = m - 255 * k; out.push(32); for (var i = 0; i < k; i++) out.push(0); out.push(b); }
      out.push((d3 & 63) << 2); out.push(d3 >> 6); pendingMatchIdx = out.length - 2;
    } else {
      var l4 = len - 2, d4 = dist - 0x4000; // 1..0x7FFF
      var hi = (d4 >> 14) & 1, lo = d4 & 0x3FFF;
      if (l4 <= 7) out.push(16 | (hi << 3) | l4); else { var m4 = l4 - 7, k4 = Math.floor((m4 - 1) / 255), b4 = m4 - 255 * k4; out.push(16 | (hi << 3)); for (var j = 0; j < k4; j++) out.push(0); out.push(b4); }
      out.push((lo & 63) << 2); out.push(lo >> 6); pendingMatchIdx = out.length - 2;
    }
    prevHadMatch = true;
  }
  var MAXD = 0xBFFF;
  function hash4(p) { return (Math.imul((src[p] | (src[p + 1] << 8) | (src[p + 2] << 16) | (src[p + 3] << 24)), 0x1E35A7BD) >>> (32 - HB)); }
  var pos = 0;
  while (pos + 4 <= n) {
    var h = hash4(pos), cand = ht[h]; ht[h] = pos;
    if (cand >= 0 && pos - cand <= MAXD && pos - cand > 0 && src[cand] === src[pos] && src[cand + 1] === src[pos + 1] && src[cand + 2] === src[pos + 2] && src[cand + 3] === src[pos + 3]) {
      var lits = pos - anchor;
      var ok = true;
      if (lits > 0 && lits < 4 && pendingMatchIdx < 0 && out.length > 0) ok = false; // would have no carrier
      if (lits > 0 && lits < 4 && out.length === 0) { /* initial short run is ok via 17+c */ }
      if (ok) {
        var len = 4; while (pos + len < n && src[cand + len] === src[pos + len]) len++;
        emitLiterals(anchor, pos);
        emitMatch(len, pos - cand);
        for (var q = pos + 1; q < pos + len && q + 4 <= n; q += 1) ht[hash4(q)] = q;
        pos += len; anchor = pos; continue;
      }
    }
    pos++;
  }
  var rest = n - anchor;
  if (rest > 0) {
    if (rest <= 3 && pendingMatchIdx >= 0) emitLiterals(anchor, n);
    else if (rest < 4 && out.length === 0) { out.push(17 + rest); pushBytes(src, anchor, n); }
    else if (rest < 4) { throw new Error('unreachable: short tail without carrier'); }
    else emitLiterals(anchor, n);
  }
  out.push(17, 0, 0);
  return Uint8Array.from(out);
}

// ---------- Huffman (Gearbox) ----------
function huffDecode(input, maxLen) {
  var bitpos = 0, nbits = input.length * 8;
  function bit() { if (bitpos >= nbits) throw new Error('huffman: out of data'); var b = (input[bitpos >> 3] >> (7 - (bitpos & 7))) & 1; bitpos++; return b; }
  function byte() { var v = 0; for (var i = 0; i < 8; i++) v = (v << 1) | bit(); return v; }
  function node() { if (bit()) return { leaf: true, sym: byte() }; var l = node(); var r = node(); return { leaf: false, l: l, r: r }; }
  var root = node(), out = new Uint8Array(maxLen);
  for (var o = 0; o < maxLen; o++) { var nd = root; while (!nd.leaf) nd = bit() ? nd.r : nd.l; out[o] = nd.sym; }
  return out;
}
function huffEncode(bytes) {
  var freq = new Array(256).fill(0), i; for (i = 0; i < bytes.length; i++) freq[bytes[i]]++;
  var nodes = []; for (i = 0; i < 256; i++) if (freq[i]) nodes.push({ f: freq[i], sym: i, order: i });
  if (!nodes.length) nodes.push({ f: 0, sym: 0, order: 0 });
  var ord = 256;
  while (nodes.length > 1) {
    nodes.sort(function (a, b) { return a.f - b.f || a.order - b.order; });
    var a = nodes.shift(), b = nodes.shift();
    nodes.push({ f: a.f + b.f, l: a, r: b, order: ord++ });
  }
  var root = nodes[0], codes = new Array(256), bits = [];
  function wbit(v) { bits.push(v); }
  function wbyte(v) { for (var k = 7; k >= 0; k--) bits.push((v >> k) & 1); }
  (function walk(nd, path) {
    if (nd.l === undefined) { codes[nd.sym] = path.slice(); wbit(1); wbyte(nd.sym); return; }
    wbit(0); path.push(0); walk(nd.l, path); path.pop(); path.push(1); walk(nd.r, path); path.pop();
  })(root, []);
  for (i = 0; i < bytes.length; i++) { var c = codes[bytes[i]]; for (var j = 0; j < c.length; j++) bits.push(c[j]); }
  var out = new Uint8Array((bits.length + 7) >> 3);
  for (i = 0; i < bits.length; i++) if (bits[i]) out[i >> 3] |= 1 << (7 - (i & 7));
  return out;
}

// ---------- Protobuf (lossless) ----------
function readVar(b, p) { var v = 0n, s = 0n, c; do { if (p >= b.length) throw new Error('varint overrun'); c = b[p++]; v |= BigInt(c & 127) << s; s += 7n; } while (c & 128); return [v, p]; }
function writeVar(v, out) { v = BigInt.asUintN(64, BigInt(v)); do { var c = Number(v & 127n); v >>= 7n; out.push(v ? c | 128 : c); } while (v); }
function Msg(entries) { this.entries = entries || []; }
function pbParse(b) {
  var es = [], p = 0;
  while (p < b.length) {
    var st = p, r = readVar(b, p), tag = r[0]; p = r[1];
    var n = Number(tag >> 3n), wt = Number(tag & 7n), e = { n: n, wt: wt };
    if (wt === 0) { r = readVar(b, p); e.v = r[0]; p = r[1]; }
    else if (wt === 1) { e.data = b.slice(p, p + 8); p += 8; }
    else if (wt === 5) { e.data = b.slice(p, p + 4); p += 4; }
    else if (wt === 2) { r = readVar(b, p); var l = Number(r[0]); p = r[1]; if (p + l > b.length) throw new Error('protobuf length overrun'); e.data = b.slice(p, p + l); p += l; }
    else throw new Error('unsupported protobuf wire type ' + wt);
    if (p > b.length) throw new Error('protobuf overrun');
    e.raw = b.slice(st, p); es.push(e);
  }
  return new Msg(es);
}
function encEntry(e) {
  var o = []; writeVar((BigInt(e.n) << 3n) | BigInt(e.wt), o);
  if (e.wt === 0) writeVar(e.v, o);
  else if (e.wt === 2) { writeVar(e.data.length, o); }
  var head = Uint8Array.from(o);
  return (e.wt === 0) ? head : concat([head, e.data]);
}
function pbSer(m) {
  var parts = [];
  for (var i = 0; i < m.entries.length; i++) {
    var e = m.entries[i];
    if (e.sub) { e.data = pbSer(e.sub); e.raw = encEntry(e); }
    parts.push(e.raw);
  }
  return concat(parts);
}
Msg.prototype.all = function (n) { return this.entries.filter(function (e) { return e.n === n; }); };
Msg.prototype.first = function (n) { for (var i = 0; i < this.entries.length; i++) if (this.entries[i].n === n) return this.entries[i]; return null; };
Msg.prototype.int = function (n, dflt) { var e = this.first(n); return e ? Number(BigInt.asIntN(32, e.v)) : (dflt === undefined ? 0 : dflt); };
Msg.prototype.setInt = function (n, v) {
  var e = this.first(n);
  if (!e) { e = { n: n, wt: 0 }; this.entries.push(e); }
  e.wt = 0; e.v = BigInt.asUintN(64, BigInt(Math.trunc(v))); e.raw = encEntry(e);
};
Msg.prototype.str = function (n) { var e = this.first(n); return e ? new TextDecoder().decode(e.data) : ''; };
Msg.prototype.setStr = function (n, s) { this.setBytes(n, new TextEncoder().encode(s)); };
Msg.prototype.bytes = function (n) { var e = this.first(n); return e ? e.data : null; };
Msg.prototype.setBytes = function (n, b) {
  var e = this.first(n); if (!e) { e = { n: n, wt: 2 }; this.entries.push(e); }
  e.wt = 2; e.data = b; delete e.sub; e.raw = encEntry(e);
};
Msg.prototype.sub = function (e) { if (!e.sub) e.sub = pbParse(e.data); return e.sub; };
Msg.prototype.addSub = function (n, m) { var e = { n: n, wt: 2, data: new Uint8Array(0), sub: m }; e.data = pbSer(m); e.raw = encEntry(e); this.entries.push(e); return e; };
Msg.prototype.remove = function (e) { var i = this.entries.indexOf(e); if (i >= 0) this.entries.splice(i, 1); };
Msg.prototype.packedInts = function (n) {
  var e = this.first(n), out = []; if (!e) return out;
  if (e.wt === 2) { var p = 0; while (p < e.data.length) { var r = readVar(e.data, p); out.push(Number(BigInt.asIntN(32, r[0]))); p = r[1]; } }
  else out.push(Number(BigInt.asIntN(32, e.v)));
  return out;
};
Msg.prototype.setPackedInts = function (n, arr) {
  var o = []; arr.forEach(function (v) { writeVar(BigInt.asUintN(64, BigInt(Math.trunc(v))), o); });
  var keep = this.entries.filter(function (e) { return e.n !== n; });
  var at = this.entries.findIndex(function (e) { return e.n === n; });
  var ne = { n: n, wt: 2, data: Uint8Array.from(o) }; ne.raw = encEntry(ne);
  if (at < 0) keep.push(ne); else { keep.splice(at, 0, ne); }
  this.entries = keep;
};
Msg.prototype.float = function (n) { var e = this.first(n); if (!e) return 0; return new DataView(e.data.buffer, e.data.byteOffset, 4).getFloat32(0, true); };
Msg.prototype.setFloat = function (n, v) { var e = this.first(n); if (!e) { e = { n: n, wt: 5 }; this.entries.push(e); } var d = new Uint8Array(4); new DataView(d.buffer).setFloat32(0, v, true); e.wt = 5; e.data = d; e.raw = encEntry(e); };

// ---------- Save file wrapper ----------
var BLOCK = 0x40000;
var PLATFORMS = {
  PC: { endian: 'le', comp: 'lzo' }, X360: { endian: 'be', comp: 'lzo' },
  PS3: { endian: 'be', comp: 'zlib' },
  // PS4 (PS4/PS5 Handsome Collection) confirmed empirically against a real save exported
  // decrypted off a jailbroken PS4 via Apollo Save Tool: little-endian WSG header + zlib
  // body, byte-identical to the PSVita codec below. Kept as its own key so the UI can show
  // "PS4" directly instead of the old ambiguous "PS4 / PS3 / Vita" guess label.
  PS4: { endian: 'le', comp: 'zlib' },
  PSVita: { endian: 'le', comp: 'zlib' }, Shield: { endian: 'le', comp: 'zlib' },
  Switch: { endian: 'le', comp: 'none' }
};
function rd32(b, p, end) { return end === 'be' ? u32be(b, p) : u32le(b, p); }
function wr32(v, end) { return end === 'be' ? w32be(v) : w32le(v); }

function unwrapSave(file, platform, opts) {
  opts = opts || {}; var pf = PLATFORMS[platform]; if (!pf) throw new Error('unsupported platform ' + platform);
  var outer;
  if (pf.comp === 'none') outer = file;
  else {
    if (file.length < 24) throw new Error('file too small');
    var readSha = file.subarray(0, 20), body = file.subarray(20);
    if (!opts.ignoreSha && !eq(readSha, sha1(body))) throw new Error('invalid SHA1 hash');
    var usize = u32be(body, 0), res = new Uint8Array(usize), comp = body.subarray(4);
    var inflate = function (c, size) { var r = pako.inflate(c); if (r.length < size) throw new Error('zlib size mismatch'); return r.subarray(0, size); };
    if (usize <= BLOCK) {
      if (pf.comp === 'lzo') res = lzoDecompress(comp, usize); else res = inflate(comp, usize);
    } else {
      var bc = u32be(comp, 0), infos = [], p = 4, i;
      for (i = 0; i < bc; i++) { infos.push([u32be(comp, p), u32be(comp, p + 4)]); p += 8; }
      var off = 0, left = usize;
      for (i = 0; i < infos.length; i++) {
        var bu = Math.min(infos[i][1], left), chunk = comp.subarray(p, p + infos[i][0]); p += infos[i][0];
        var d = pf.comp === 'lzo' ? lzoDecompress(chunk, bu) : inflate(chunk, bu);
        res.set(d, off); off += bu; left -= bu;
      }
      if (left !== 0) throw new Error('block size mismatch');
    }
    outer = res;
  }
  var innerSize = pf.comp === 'none' ? outer.length : u32be(outer, 0), q = pf.comp === 'none' ? 0 : 4;
  if (String.fromCharCode(outer[q], outer[q + 1], outer[q + 2]) !== 'WSG') throw new Error('invalid magic (not a BL2 save for ' + platform + ')');
  var ver = rd32(outer, q + 3, pf.endian); if (ver !== 2) throw new Error('unsupported save version ' + ver);
  var crc = rd32(outer, q + 7, pf.endian), usz = rd32(outer, q + 11, pf.endian);
  var hdata = outer.subarray(q + 15, q + innerSize);
  var raw = huffDecode(hdata, usz);
  if (!opts.ignoreCrc && crc32(raw) !== crc) throw new Error('invalid CRC32 hash');
  return raw;
}

function wrapSave(raw, platform) {
  var pf = PLATFORMS[platform]; if (!pf) throw new Error('unsupported platform');
  var hdata = huffEncode(raw), crc = crc32(raw);
  var inner = concat([new Uint8Array([87, 83, 71]), wr32(2, pf.endian), wr32(crc, pf.endian), wr32(raw.length, pf.endian), hdata]);
  if (pf.comp === 'none') return inner;
  var outer = concat([w32be(inner.length), inner]), comp;
  if (outer.length <= BLOCK) comp = pf.comp === 'lzo' ? lzoCompress(outer) : pako.deflate(outer);
  else {
    var blocks = [], infos = [], off = 0;
    while (off < outer.length) { var n = Math.min(BLOCK, outer.length - off), chunk = outer.subarray(off, off + n), c = pf.comp === 'lzo' ? lzoCompress(chunk) : pako.deflate(chunk); blocks.push(c); infos.push(w32be(c.length), w32be(BLOCK)); off += n; }
    comp = concat([w32be(blocks.length)].concat(infos, blocks));
  }
  var body = concat([w32be(outer.length), comp]);
  return concat([sha1(body), body]);
}

function detectPlatform(file) {
  var order = ['PC', 'X360', 'PS3', 'PS4', 'PSVita', 'Switch'], err = [];
  for (var i = 0; i < order.length; i++) {
    try { var raw = unwrapSave(file, order[i]); return { platform: order[i], raw: raw }; } catch (e) { err.push(order[i] + ': ' + e.message); }
  }
  throw new Error('Could not read this as a BL2 save (' + err.join('; ') + ')');
}

// ---------- Profile (Bagpipe) ----------
var PTYPES = ['Empty', 'Int32', 'Int64', 'Double', 'String', 'Float', 'Blob', 'DateTime', 'Byte'];
function be64(b, p) { var v = 0n; for (var i = 0; i < 8; i++) v = (v << 8n) | BigInt(b[p + i]); return v; }
function parseProfile(file) {
  if (file.length < 25) throw new Error('profile too small');
  var size = u32be(file, 20), body = file.subarray(24), data;
  var readSha = file.subarray(0, 20), shaOk = eq(readSha, sha1(file.subarray(20)));
  var how = 'zlib';
  try { data = pako.inflate(body); if (data.length < size) throw 0; data = data.subarray(0, size); }
  catch (e) { try { data = lzoDecompress(body, size); how = 'lzo'; } catch (e2) { throw new Error('profile decompression failed'); } }
  var p = 0, count = u32be(data, 0); p = 4; var entries = [], flags = { unknown: false };
  var dv = new DataView(data.buffer, data.byteOffset, data.length);
  for (var i = 0; i < count; i++) {
    var e = { owner: data[p++] }; e.id = dv.getInt32(p); p += 4; e.type = data[p++];
    switch (e.type) {
      case 1: e.value = dv.getInt32(p); p += 4; break;
      case 4: { var l = dv.getInt32(p); p += 4; e.value = String.fromCharCode.apply(null, Array.from(data.subarray(p, p + l))); p += l; break; }
      case 5: e.value = dv.getFloat32(p); p += 4; break;
      case 6: { var l2 = dv.getInt32(p); p += 4; e.value = data.slice(p, p + l2); p += l2; break; }
      case 8: e.value = data[p++]; break;
      case 0: break;
      case 2: e.value = BigInt.asIntN(64, be64(data, p)); p += 8; break;
      case 3: e.value = dv.getFloat64(p); p += 8; break;
      case 7: e.value = be64(data, p); p += 8; break;
      default: throw new Error('unknown profile value type ' + e.type);
    }
    e.adv = data[p++]; entries.push(e);
  }
  return { entries: entries, shaOk: shaOk, how: how };
}
function serializeProfile(entries) {
  var parts = [w32be(entries.length)];
  entries.forEach(function (e) {
    var h = [e.owner]; var idb = w32be(e.id >>> 0); h.push(idb[0], idb[1], idb[2], idb[3], e.type);
    parts.push(Uint8Array.from(h));
    switch (e.type) {
      case 1: parts.push(w32be(e.value >>> 0)); break;
      case 4: { var s = new Uint8Array(e.value.length); for (var i = 0; i < s.length; i++) s[i] = e.value.charCodeAt(i) & 255; parts.push(w32be(s.length), s); break; }
      case 5: { var f = new Uint8Array(4); new DataView(f.buffer).setFloat32(0, e.value); parts.push(f); break; }
      case 6: parts.push(w32be(e.value.length), e.value); break;
      case 8: parts.push(Uint8Array.from([e.value & 255])); break;
      case 0: break;
      case 2: case 7: { var b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt.asUintN(64, e.value)); parts.push(b); break; }
      case 3: { var d = new Uint8Array(8); new DataView(d.buffer).setFloat64(0, e.value); parts.push(d); break; }
    }
    parts.push(Uint8Array.from([e.adv]));
  });
  parts.push(Uint8Array.from([1]));
  return concat(parts);
}
function wrapProfile(data) {
  var comp = pako.deflate(data), body = concat([w32be(data.length), comp]);
  return concat([sha1(body), body]);
}

// ---------- BAR rewards (Bagpipe) ----------
var BAR_ALPHA = '0123456789ABCDEFGHJKMNPQRSTVWXYZ', BAR_XOR = 0x9A3652D9;
function barDecode(s) {
  var vals = [], w = 0, off = 0;
  for (var i = 0; i < s.length; i++) {
    var idx = BAR_ALPHA.indexOf(s[i]); w = (w | (idx << off)) >>> 0; // note: JS shifts mod 32
    off += 5;
    if (off >= 32) { vals.push((w ^ BAR_XOR) | 0); off -= 32; w = off === 0 ? 0 : (idx >>> (5 - off)) >>> 0; }
  }
  while (vals.length < 14) vals.push(0);
  return vals;
}
function barEncode(vals) {
  var s = '', off = 0, overflow = 0;
  vals.forEach(function (pv) {
    var wv = (Math.max(0, pv) ^ BAR_XOR) >>> 0;
    if (off !== 0) { var idx = (overflow | ((wv << (5 - off)) >>> 0)) & 31; s += BAR_ALPHA[idx]; }
    while (off <= 27) { s += BAR_ALPHA[(wv >>> off) & 31]; off += 5; }
    if (off === 32) { off = 0; overflow = 0; } else { overflow = wv >>> off; off -= 27; }
  });
  if (off !== 0) s += BAR_ALPHA[overflow & 31];
  return s;
}

// ---------- Item serial codec ----------
function BitR(buf) { this.b = buf; this.pos = 0; }
BitR.prototype.read = function (bits) {
  var r = 0, shift = 0;
  while (bits > 0) {
    if (this.pos >= this.b.length * 8) throw new Error('bit overrun');
    var off = this.pos % 8, left = Math.min(8 - off, bits), mask = (1 << left) - 1, val = (this.b[this.pos >> 3] >> off) & mask;
    r += val * Math.pow(2, shift); shift += left; bits -= left; this.pos += left;
  }
  return r;
};
function BitW() { this.b = []; this.pos = 0; }
BitW.prototype.write = function (value, bits) {
  var v = value;
  while (bits > 0) {
    var off = this.pos % 8, left = Math.min(8 - off, bits);
    if ((this.pos >> 3) >= this.b.length) this.b.push(0);
    this.b[this.pos >> 3] |= ((v % (1 << left)) << off) & 255;
    v = Math.floor(v / (1 << left)); bits -= left; this.pos += left;
  }
};
function xorStream(seed, buf, off, len) {
  var x = (seed | 0) >> 5; x = x >>> 0;
  for (var i = 0; i < len; i++) { x = Number((BigInt(x) * 0x10A860C1n) % 0xFFFFFFFBn); buf[off + i] ^= x & 255; }
}
function serialDecrypt(data) {
  if (data.length < 5 || data.length > 40) throw new Error('bad serial length');
  var seed = u32be(data, 1), u = Uint8Array.from(data), len = u.length - 5;
  if (seed !== 0) {
    var tmp = u.slice(5); xorStream(seed, tmp, 0, len);
    var right = (seed % 32) % len, left = len - right, res = new Uint8Array(len);
    res.set(tmp.subarray(left, left + right), 0); res.set(tmp.subarray(0, left), right);
    u.set(res, 5);
  }
  return u;
}
function serialEncrypt(u, seed) {
  var data = Uint8Array.from(u), len = data.length - 5;
  if (seed === 0) return data;
  var right = (seed % 32) % len, left = len - right, tmp = new Uint8Array(len);
  tmp.set(data.subarray(5, 5 + right), left); tmp.set(data.subarray(5 + right, 5 + len), 0);
  xorStream(seed, tmp, 0, len); data.set(tmp, 5); return data;
}
function serialCheck(un) {
  var b = new Uint8Array(40).fill(255); b.set(un.subarray(0, Math.min(40, un.length)));
  b[5] = 255; b[6] = 255; // check bytes masked
  var h = crc32(b); return ((h >>> 16) ^ (h & 0xFFFF)) & 0xFFFF;
}
// returns { version, isWeapon, uniqueId, setId, fields:[{group,idx...}], gameStage, grade, raw fields }
function decodeSerial(data, ALM) {
  var un = serialDecrypt(data), fileCheck = (un[5] << 8) | un[6];
  var chk = serialCheck(un); if (chk !== fileCheck) throw new Error('serial checksum failure');
  var padded = new Uint8Array(40).fill(255); padded.set(un); padded[5] = 255; padded[6] = 255;
  var r = new BitR(padded), ver = r.read(7);
  if (ver !== ALM.version) throw new Error('serial version ' + ver);
  var isWeapon = r.read(1) === 1, uid = r.read(32); r.read(16); var setId = r.read(8);
  function ref(group) {
    var c = ALM.configs[group], bits = c.sb + c.ab, idx = r.read(bits);
    if (idx === Math.pow(2, bits) - 1) return null;
    var ai = idx % Math.pow(2, c.ab), si = Math.floor(idx / Math.pow(2, c.ab)) % Math.pow(2, c.sb), useSet = ((Math.floor(idx / Math.pow(2, c.ab)) >> (c.sb - 1)) & 1) === 1;
    return { a: ai, s: si & ((1 << (c.sb - 1)) - 1), useSet: useSet };
  }
  var o = { version: ver, isWeapon: isWeapon, uniqueId: uid, setId: setId, refs: {} };
  var groups = isWeapon ? ['WeaponTypes', 'BalanceDefs', 'Manufacturers'] : ['ItemTypes', 'BalanceDefs', 'Manufacturers'];
  o.refs.type = ref(groups[0]); o.refs.balance = ref(groups[1]); o.refs.manu = ref(groups[2]);
  o.grade = r.read(7); o.level = r.read(7);
  var pg = isWeapon ? 'WeaponParts' : 'ItemParts', n = 11;
  o.parts = []; for (var i = 0; i < n; i++) o.parts.push(ref(pg));
  return o;
}
function encodeSerial(o, ALM) {
  var w = new BitW(); w.write(o.version, 7); w.write(o.isWeapon ? 1 : 0, 1); w.write(o.uniqueId, 32); w.write(0xFFFF, 16); w.write(o.setId, 8);
  function put(group, rf) {
    var c = ALM.configs[group], bits = c.sb + c.ab;
    if (!rf) { w.write(Math.pow(2, bits) - 1, bits); return; }
    var idx = rf.a + rf.s * Math.pow(2, c.ab) + (rf.useSet ? Math.pow(2, c.ab + c.sb - 1) : 0); w.write(idx, bits);
  }
  var g = o.isWeapon ? ['WeaponTypes', 'BalanceDefs', 'Manufacturers'] : ['ItemTypes', 'BalanceDefs', 'Manufacturers'];
  put(g[0], o.refs.type); put(g[1], o.refs.balance); put(g[2], o.refs.manu); w.write(o.grade, 7); w.write(o.level, 7);
  var pg = o.isWeapon ? 'WeaponParts' : 'ItemParts'; o.parts.forEach(function (p) { put(pg, p); });
  // Any unwritten bits left in the last partially-filled byte must read as 1s (the format's
  // "nothing here" padding, same as the 0xFF trailing bytes below), not the 0s BitW's backing
  // array starts with — otherwise the checksum and the trim-to-original-length step below both
  // go wrong for any item whose bitstream doesn't end on a byte boundary (i.e. almost all of them).
  var usedBits = w.pos % 8;
  if (usedBits !== 0 && w.b.length > 0) { w.b[w.b.length - 1] |= (0xFF << usedBits) & 0xFF; }
  var un = Uint8Array.from(w.b); if (un.length > 40) throw new Error('serial too long');
  var full = new Uint8Array(40).fill(255); full.set(un);
  var chk = serialCheck(full); full[5] = (chk >> 8) & 255; full[6] = chk & 255;
  var end = full.length; for (var i = full.length - 1; i > 5; i--) { if (full[i] !== 255) { end = i + 1; break; } }
  var data = full.slice(0, end);
  var seed = u32be(data, 1); return serialEncrypt(data, seed);
}

root.BL2 = {
  concat: concat, hex: hex, eq: eq, crc32: crc32, sha1: sha1, lzoCompress: lzoCompress, lzoDecompress: lzoDecompress,
  huffEncode: huffEncode, huffDecode: huffDecode, pbParse: pbParse, pbSer: pbSer, encEntry: encEntry, Msg: Msg,
  unwrapSave: unwrapSave, wrapSave: wrapSave, detectPlatform: detectPlatform, PLATFORMS: PLATFORMS,
  parseProfile: parseProfile, serializeProfile: serializeProfile, wrapProfile: wrapProfile, PTYPES: PTYPES,
  barDecode: barDecode, barEncode: barEncode, decodeSerial: decodeSerial, encodeSerial: encodeSerial,
  readVar: readVar, writeVar: writeVar
};
if (typeof module !== 'undefined') module.exports = root.BL2;
})(typeof window !== 'undefined' ? window : globalThis);
