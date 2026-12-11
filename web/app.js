/* BL2 Toolkit UI */
(function () {
'use strict';
var B = window.BL2, D = window.BL2DATA, ALM = D.ALM;
// Real Gibbed data dumps (Resources/Dumps/*.json from Gibbed.Borderlands2.GameInfo) not already
// covered by data.js/guns.js/builder.js: missions, player class archetypes, fast-travel station
// display names, DLC package/content listings, and developer-perk button-chain cheats. Guarded
// with || {} so the app still works if this file is ever missing.
var GB = window.BL2GIBBED || {};
var $ = function (s, r) { return (r || document).querySelector(s); };
function h(tag, attrs) {
  var e = document.createElement(tag);
  if (attrs) for (var k in attrs) {
    if (k === 'class') e.className = attrs[k]; else if (k === 'text') e.textContent = attrs[k];
    else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]);
    else if (k === 'value') e.value = attrs[k]; else e.setAttribute(k, attrs[k]);
  }
  for (var i = 2; i < arguments.length; i++) { var c = arguments[i]; if (c == null || c === false) continue; e.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(c) : c); }
  return e;
}
function plat(p) { return p === 'PSVita' ? 'PS4 / PS3 / Vita (legacy label)' : p; }
var PLATFORM_CHOICES = ['PC', 'PS4', 'PS3', 'X360', 'Switch'];
var S = { tab: 'files', file: null, name: '', kind: null, platform: 'PC', save: null, prof: null, dirty: false, original: null };
var CLASS_NAMES = { 'GD_Assassin.Character.CharClass_Assassin': 'Zer0', 'GD_Lilac_PlayerClass.Character.CharClass_LilacPlayerClass': 'Krieg', 'GD_Mercenary.Character.CharClass_Mercenary': 'Salvador', 'GD_Siren.Character.CharClass_Siren': 'Maya', 'GD_Soldier.Character.CharClass_Soldier': 'Axton', 'GD_Tulip_Mechromancer.Character.CharClass_Mechromancer': 'Gaige' };

function toast(msg, ms) { var t = $('#toast'); t.textContent = msg; t.style.display = 'block'; clearTimeout(toast._t); toast._t = setTimeout(function () { t.style.display = 'none'; }, ms || 3200); }
function fmt(n) { return Number(n).toLocaleString('en-US'); }

/* ---------- experience (from Gibbed) ---------- */
function xpFor(level) { if (level <= 1) return 0; function c(l) { return Math.floor((Math.pow(l, 2.8) + 7.33) * 60); } return c(level) - c(1); }
function levelFor(xp) { var l = 1; while (l < 80 && xp >= xpFor(l + 1)) l++; return l; }

/* ---------- file open / save ---------- */
function openBytes(name, bytes) {
  S.original = bytes; S.name = name; S.file = bytes; S.prof = null; S.save = null; S.kind = null; S.dirty = false;
  var errs = [];
  try { // profile first: its SHA must verify and the profile structure must parse
    var p = B.parseProfile(bytes);
    if (p.shaOk && p.entries.length > 0) { S.kind = 'profile'; S.prof = p; S.tab = 'profile'; fileLine(); render(); toast('Opened profile (' + p.entries.length + ' settings)'); return; }
  } catch (e) { errs.push('profile: ' + e.message); }
  try {
    var det = B.detectPlatform(bytes);
    S.kind = 'save'; S.platform = det.platform;
    var m = B.pbParse(det.raw); S.save = { msg: m, raw: det.raw }; S.tab = 'save'; fileLine(); render();
    toast('Opened ' + plat(det.platform) + ' save'); return;
  } catch (e) { errs.push('save: ' + e.message); }
  S.kind = null; fileLine(); render(); toast("Couldn't read that file as a BL2 save or profile.\n" + errs.join(' | '), 7000);
}
function fileLine() { $('#fileline').textContent = S.kind ? (S.name + '  ·  ' + (S.kind === 'save' ? plat(S.platform) + ' save' : 'profile') + (S.dirty ? '  ·  unsaved changes' : '')) : 'No file open'; }
function pick() { var p = $('#picker'); p.value = ''; p.click(); }
$('#picker').addEventListener('change', function (ev) {
  var f = ev.target.files[0]; if (!f) return;
  var r = new FileReader(); r.onload = function () { openBytes(f.name, new Uint8Array(r.result)); }; r.readAsArrayBuffer(f);
});
function b64(bytes) { var s = ''; for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); }
function saveBytes(name, bytes) {
  var br = window.AndroidBridge;
  if (br) {
    window.__saveReady = function (ok) {
      if (!ok) { toast('Save cancelled'); return; }
      try {
        var CH = 768 * 1024;
        for (var i = 0; i < bytes.length; i += CH) { if (!br.chunk(b64(bytes.subarray(i, i + CH)))) { br.cancelSave(); toast('Write failed'); return; } }
        br.endSave();
      } catch (e) { br.cancelSave(); toast('Save failed: ' + e.message); }
    };
    br.beginSave(name, 'application/octet-stream');
    return;
  }
  // Running inside the Capacitor-wrapped Android/Windows app: a plain <a download>
  // click is silently swallowed by the WebView (no download manager hooked up),
  // so write the file directly through the native Filesystem plugin instead.
  var cap = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Filesystem;
  if (cap) {
    cap.writeFile({ path: name, data: b64(bytes), directory: 'DOCUMENTS', recursive: true })
      .then(function (res) { toast('Saved to ' + (res && res.uri ? res.uri : 'Documents/' + name), 6000); })
      .catch(function (e) { toast('Save failed: ' + e.message, 6000); });
    return;
  }
  var a = h('a', { href: URL.createObjectURL(new Blob([bytes])), download: name }); document.body.appendChild(a); a.click(); a.remove();
}
function buildOutput() {
  if (S.kind === 'save') {
    var M = S.save.msg;
    if (M.int(7) > 1 || findPlaythroughEntry(M)) {
      var pts = getPlaythroughState(M);
      setPlaythroughState(M, pts.playthroughsCompleted, pts.lastPlaythroughNumber);
    }
    return B.wrapSave(B.pbSer(M), S.platform);
  }
  var ents = S.prof.entries, data = B.serializeProfile(ents);
  if (data.length > 9000) throw new Error('Profile would be ' + data.length + ' bytes decompressed — the game treats >9000 as corrupt. Remove some data.');
  return B.wrapProfile(data);
}
function doSave() {
  try {
    var out = buildOutput();
    if (S.kind === 'save') { // verify by re-reading before we hand it over
      var chk = B.unwrapSave(out, S.platform); if (!B.eq(chk, B.pbSer(S.save.msg))) throw new Error('verification failed');
    }
    saveBytes(S.name, out); S.dirty = false; fileLine();
  } catch (e) { toast('Not saved: ' + e.message, 6000); }
}
function dirty() { S.dirty = true; fileLine(); }

/* ---------- item serial decode ---------- */
function libName(setId, group, ref) {
  if (!ref) return null; var sid = ref.useSet ? setId : 0, set = ALM.sets[sid]; if (!set) return null;
  var sl = set[group] && set[group][ref.s]; if (!sl) return null; var a = sl[1][ref.a]; return a ? (sl[0] ? sl[0] + '.' : '') + a : null;
}
function tail(p) { return p ? p.split('.').pop() : ''; }
function describe(serial) {
  var o; try { o = B.decodeSerial(serial, ALM); } catch (e) { return { ok: false, err: e.message }; }
  var sid = o.setId, w = o.isWeapon, pg = w ? 'WeaponParts' : 'ItemParts', tg = w ? 'WeaponTypes' : 'ItemTypes';
  var typeFull = libName(sid, tg, o.refs.type), balFull = libName(sid, 'BalanceDefs', o.refs.balance), manuFull = libName(sid, 'Manufacturers', o.refs.manu);
  var pnames = w ? D.wParts : D.iParts, prefix = null, title = null;
  for (var pi = 0; pi < o.parts.length; pi++) {
    var pf = libName(sid, pg, o.parts[pi]), pe = pf && pnames[pf];
    if (pe) { if (!prefix && pe[0]) prefix = pe[0]; if (!title && pe[1]) title = pe[1]; }
  }
  var tname = w ? (D.wTypes[typeFull] || tail(typeFull)) : (D.items[typeFull] ? D.items[typeFull][0] : tail(typeFull));
  var nice = tail(balFull).replace(/_/g, ' ');
  var named = w && title && /_(Legendary|Unique|Seraph|Pearl|Effect)|\.A_Weapons_(Legendary|Unique|Seraph|Pearl|Effects)/i.test(balFull || '');
  var name = (prefix && !named ? prefix + ' ' : '') + (title || tname || nice || 'Unknown');
  if (S.platform === 'X360') name = (nice || name) + ' (X360 names unverified)';
  return { ok: true, o: o, name: name, type: tname || '', manu: tail(manuFull), bal: nice, level: o.level, weapon: w };
}


/* ---------- creating items / codes ---------- */
var REFIDX = null;
function refIndex() {
  if (REFIDX) return REFIDX; REFIDX = {};
  Object.keys(ALM.sets).forEach(function (sid) {
    var set = ALM.sets[sid];
    Object.keys(set).forEach(function (g) { set[g].forEach(function (sl, si) { sl[1].forEach(function (a, ai) {
      var full = (sl[0] ? sl[0] + '.' : '') + a, k = g + '|' + full; if (!REFIDX[k]) REFIDX[k] = { a: ai, s: si, useSet: Number(sid) !== 0, setId: Number(sid) };
    }); }); });
  });
  return REFIDX;
}
function findRef(group, full) { if (!full) return null; var r = refIndex()[group + '|' + full]; if (!r) throw new Error('not in game data: ' + full); return r; }
function gunSerial(rc, level, uid) {
  var ix = [findRef('WeaponTypes', rc.t), findRef('BalanceDefs', rc.b), findRef('Manufacturers', rc.m)], parts = [], i, setId = 0;
  rc.p.forEach(function (p) { parts.push(p ? findRef('WeaponParts', p) : null); });
  parts.push(null, null); // prefix + title slots stay empty; the name comes from the parts themselves
  [].concat(ix, parts).forEach(function (r) { if (r && r.setId && !setId) setId = r.setId; });
  function strip(r) { return r && { a: r.a, s: r.s, useSet: r.useSet }; }
  var o = { version: ALM.version, isWeapon: true, uniqueId: uid || 0, setId: setId, refs: { type: strip(ix[0]), balance: strip(ix[1]), manu: strip(ix[2]) }, grade: 0, level: level, parts: parts.map(strip) };
  return B.encodeSerial(o, ALM);
}
function codeOf(serial) {
  var d = B.decodeSerial(serial, ALM); d.uniqueId = 0; var s = B.encodeSerial(d, ALM);
  return 'BL2(' + b64(s) + ')';
}
function serialFromCode(code) {
  var m = /^\s*BL2\(([A-Za-z0-9+\/=]+)\)\s*$/.exec(code); if (!m) throw new Error('not a BL2(...) code');
  var bin = atob(m[1]), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}
function addSerial(serial, where) {
  var M = S.save.msg, uid = (Math.random() * 0x7fffffff) >>> 0, d = B.decodeSerial(serial, ALM); d.uniqueId = uid;
  var ser = B.encodeSerial(d, ALM), nm = new B.Msg(), field;
  if (where === 'bank') { field = 41; nm.setBytes(1, ser); }
  else if (d.isWeapon) { field = 54; nm.setBytes(1, ser); nm.setInt(2, 0); nm.setInt(3, 1); }
  else { field = 53; nm.setBytes(1, ser); nm.setInt(2, 1); nm.setInt(3, 0); nm.setInt(4, 1); }
  M.addSub(field, nm); dirty(); return d;
}
/* ---------- real mission-reward-item delivery (field 18 = MissionPlaythroughData) ----------
 * Confirmed from Gibbed's real ProtoBufFormats source this session (MissionPlaythroughData.cs,
 * PendingMissionRewards.cs, PackedItemDataOptional.cs, PackedWeaponDataOptional.cs) and
 * cross-checked against this toolkit's own SAVE_STRUCTURE field map for field 18:
 *   WillowTwoPlayerSaveGame field 18 = repeated MissionPlaythroughData
 *   MissionPlaythroughData: 1=PlayThroughNumber(int?) 2=ActiveMission(str) 3=MissionData(repeated)
 *                            4=PendingMissionRewards(repeated)  5=FilteredMissions(repeated str)
 *   PendingMissionRewards: 1=Mission(str,required) 4=PackedWeaponRewards(repeated) 5=PackedItemRewards(repeated)
 *   PackedItemDataOptional / PackedWeaponDataOptional: 1=InventorySerialNumber(bytes) same shape
 *     as the regular PackedItemData/PackedWeaponData this toolkit already writes for Backpack/Bank.
 * This is how Black Rarity/hybrid guns actually have to load on console per the user's own
 * report: as a real pending mission-reward item, not a Bank entry. The reward is attached to a
 * mission the player has ALREADY completed in THEIR OWN save (status 4, read straight out of
 * field 18 → field 3 → field 2, never a guessed/hardcoded mission id) — the Mission string is
 * only a pointer PendingMissionRewards hangs off, it does not need to be currently active.
 */
function getCompletedMissions(M) {
  var out = [], seen = {};
  M.all(18).forEach(function (e, ptIndex) {
    var pt = M.sub(e);
    pt.all(3).forEach(function (me) {
      var msub = pt.sub(me);
      var name = msub.str(1), status = msub.first(2) ? msub.int(2) : null;
      if (name && status === 4 && !seen[name]) { seen[name] = true; out.push({ ptIndex: ptIndex, name: name }); }
    });
  });
  return out;
}
function addMissionRewardItem(serial, ptIndex, missionName) {
  var M = S.save.msg, uid = (Math.random() * 0x7fffffff) >>> 0, d = B.decodeSerial(serial, ALM); d.uniqueId = uid;
  var ser = B.encodeSerial(d, ALM);
  var ptEntries = M.all(18);
  if (!ptEntries[ptIndex]) throw new Error('no MissionPlaythroughData at index ' + ptIndex);
  var pt = M.sub(ptEntries[ptIndex]);
  // Find (or create) the PendingMissionRewards batch already attached to this mission.
  var pmrEntries = pt.all(4), pmr = null;
  for (var i = 0; i < pmrEntries.length; i++) { var sub = pt.sub(pmrEntries[i]); if (sub.str(1) === missionName) { pmr = sub; break; } }
  if (!pmr) { pmr = new B.Msg(); pmr.setStr(1, missionName); pt.addSub(4, pmr); }
  var rw = new B.Msg(); rw.setBytes(1, ser);
  if (d.isWeapon) { rw.setInt(2, 0); rw.setInt(3, 1); pmr.addSub(4, rw); } // PackedWeaponRewards: quickslot=0, mark=1 (matches existing Backpack weapon convention)
  else { rw.setInt(2, 1); rw.setInt(3, 0); rw.setInt(4, 1); pmr.addSub(5, rw); } // PackedItemRewards: quantity=1, equipped=0, mark=1 (matches existing Backpack item convention)
  dirty(); return d;
}
function copyText(t) {
  function fallback() { var ta = h('textarea', { style: 'position:fixed;opacity:0' }); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (e) {} ta.remove(); toast('Code copied'); }
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { toast('Code copied'); }, fallback); else fallback();
}

/* ---------- Files tab ---------- */
function viewFiles() {
  var c = h('div');
  c.appendChild(h('div', { class: 'card' }, h('h2', { text: 'Open a save or profile' }),
    h('div', { class: 'drop' }, h('div', { class: 'big', text: '📂' }), h('div', { text: 'Pick a BL2 save (.sav) or profile (profile.bin)' }),
      h('div', { class: 'mu', style: 'margin:6px 0 12px', text: "In the picker tap ≡ (top left) to switch between Downloads, Google Drive, OneDrive and other storage." }),
      h('button', { class: 'b', text: 'Choose file…', onclick: pick }))));
  if (S.kind) {
    var card = h('div', { class: 'card' }, h('h2', { text: 'Current file' }),
      h('div', { text: S.name }), h('div', { class: 'mu', text: S.kind === 'save' ? 'Save · platform ' + plat(S.platform) : 'Profile · ' + S.prof.entries.length + ' settings' + (S.prof.shaOk ? '' : ' · SHA1 mismatch') }));
    if (S.kind === 'save') {
      var sel = h('select', {
        onchange: function (ev) { S.platform = ev.target.value; dirty(); fileLine(); render(); }
      });
      PLATFORM_CHOICES.forEach(function (pcode) {
        var isCurrent = pcode === S.platform || (pcode === 'PS4' && S.platform === 'PSVita');
        var optAttrs = { value: pcode, text: pcode === 'PS4' ? 'PS4 (incl. PS5 / Vita)' : pcode };
        if (isCurrent) optAttrs.selected = 'selected';
        sel.appendChild(h('option', optAttrs));
      });
      if (!PLATFORM_CHOICES.includes(S.platform) && S.platform !== 'PSVita') sel.appendChild(h('option', { value: S.platform, text: S.platform + ' (detected)', selected: 'selected' }));
      card.appendChild(h('div', { class: 'row' }, h('div', { class: 'mu', text: 'Save for platform:' }), sel));
      card.appendChild(h('div', { class: 'mu', text: 'PS4 saves are decrypted/re-encrypted by Apollo Save Tool (on-console, via GoldHEN) or Save Wizard — this editor only reads/writes the inner .sav; use one of those to pull it off / put it back on the console.' }));
    }
    card.appendChild(h('div', { class: 'row' },
      h('button', { class: 'b', text: 'Save edited file', onclick: doSave }),
      h('button', { class: 'b s', text: 'Save untouched backup', onclick: function () { saveBytes(S.name + '.bak', S.original); } })));
    card.appendChild(h('div', { class: 'mu', text: 'Saving opens the system "Save to" screen, so you can send the result straight to Drive/OneDrive or back into the game folder.' }));
    c.appendChild(card);
  }
  c.appendChild(h('div', { class: 'card' }, h('h2', { text: 'About this app' }),
    h('div', { class: 'mu', text: 'Offline BL2 toolkit: profile editor (from Bagpipe), save editor (from Gibbed\'s Borderlands 2 tools), a gun list, a gear builder and a black rarity gun generator. Nothing leaves your phone — the app has no internet permission. Always keep a backup before overwriting a save.' })));
  return c;
}

/* ---------- Profile tab ---------- */
var PN = window.PNAMES || {};
var BAR_STATS = ['Max Health', 'Shield Capacity', 'Shield Recharge Delay', 'Shield Recharge Rate', 'Melee Damage', 'Grenade Damage', 'Gun Accuracy', 'Gun Damage', 'Fire Rate', 'Recoil Reduction', 'Reload Speed', 'Elemental Chance', 'Elemental Damage', 'Critical Hit Damage'];
function pEntry(id, type) { var es = S.prof.entries; for (var i = 0; i < es.length; i++) if (es[i].id === id && (type === undefined || es[i].type === type)) return es[i]; return null; }
function pSetInt(id, v) { var e = pEntry(id, 1); if (!e) { S.prof.entries.push({ owner: 2, id: id, type: 1, value: v | 0, adv: 0 }); } else e.value = v | 0; dirty(); }
function goldenKeys() { var e = pEntry(162, 6); if (!e) return null; var s = 0, b = e.value; for (var i = 0; i + 2 < b.length; i += 3) s += b[i + 1] - b[i + 2]; return s; }
function setGoldenKeys(n) {
  var out = new Uint8Array(3 * (Math.floor((n - 1) / 255) + 1)), left = n;
  for (var i = 0; i + 2 < out.length + 0 && i < out.length; i += 3) { if (left > 255) { out[i + 1] = 255; left -= 255; } else { out[i + 1] = Math.max(0, left); break; } }
  var e = pEntry(162, 6); if (!e) { e = { owner: 2, id: 162, type: 6, value: out, adv: 0 }; S.prof.entries.push(e); } else e.value = out; dirty();
}
function numRow(label, val, on, attrs) { var i = h('input', Object.assign({ type: 'number', value: val }, attrs || {})); i.addEventListener('change', function () { on(Number(i.value)); }); return h('div', { class: 'row' }, h('label', { text: label }), i); }
function viewProfile() {
  var c = h('div'), P = S.prof;
  var kc = h('div', { class: 'card' }, h('h2', { text: 'Quick edits' }));
  var gk = goldenKeys(); if (gk !== null) kc.appendChild(numRow('Golden Keys', gk, function (v) { setGoldenKeys(Math.max(0, Math.min(600000, Math.round(v)))); toast('Golden keys set'); }));
  if (pEntry(136, 1)) {
    kc.appendChild(numRow('Badass points (rank × 5)', pEntry(136, 1).value, function (v) { v = Math.max(0, Math.round(v)); pSetInt(136, v); if (pEntry(137, 1)) pSetInt(137, v); render(); }));
    kc.appendChild(h('div', { class: 'mu', text: 'Badass Rank = points ÷ 5. Negative values crash the game, so they are clamped to 0.' }));
  }
  if (pEntry(138, 1)) kc.appendChild(numRow('Badass tokens', pEntry(138, 1).value, function (v) { pSetInt(138, Math.max(0, Math.round(v))); }));
  if (!kc.querySelector('.row')) kc.appendChild(h('div', { class: 'mu', text: 'No known quick-edit settings in this profile.' }));
  c.appendChild(kc);
  var br = pEntry(143, 4);
  if (br) {
    // Type the bonus % you want shown in-game; the underlying redeemed-token count
    // (what the game actually stores) is reverse-computed from it: tokens = bonus^(1/0.75).
    var vals = B.barDecode(br.value), card = h('div', { class: 'card' }, h('h2', { text: 'Badass Rank rewards' }), h('div', { class: 'mu', text: 'Enter the bonus % you want in-game — tokens are computed and stored for you.' }));
    BAR_STATS.forEach(function (nm, i) {
      var bonusNow = Math.pow(Math.max(0, vals[i]), 0.75);
      var inp = h('input', { type: 'number', value: Number(bonusNow.toFixed(2)), min: 0, step: 'any' }), tok = h('span', { class: 'mu', text: vals[i] + ' tokens' });
      inp.addEventListener('change', function () {
        var bonus = Math.max(0, Number(inp.value)), pts = Math.round(Math.pow(bonus, 1 / 0.75));
        vals[i] = pts; br.value = B.barEncode(vals); tok.textContent = pts + ' tokens'; dirty();
      });
      card.appendChild(h('div', { class: 'row' }, h('label', { text: nm }), inp, h('span', { text: '%' }), tok));
    });
    c.appendChild(card);
  }
  // all entries
  var t = h('table'); t.appendChild(h('tr', null, h('th', { text: 'ID' }), h('th', { text: 'Setting' }), h('th', { text: 'Value' }), h('th', { text: '' })));
  P.entries.forEach(function (e, idx) {
    var nm = PN[e.id] ? PN[e.id][0] : '(unknown)', ty = B.PTYPES[e.type] || ('?' + e.type), vc;
    if (e.type === 1 || e.type === 8 || e.type === 5 || e.type === 3) { vc = h('input', { type: 'number', step: 'any', value: e.value, style: 'width:100px;padding:5px' }); vc.addEventListener('change', function () { e.value = (e.type === 1 || e.type === 8) ? Math.round(Number(vc.value)) : Number(vc.value); dirty(); }); }
    else if (e.type === 4) { vc = h('input', { value: e.value, style: 'width:140px;padding:5px' }); vc.addEventListener('change', function () { e.value = vc.value; dirty(); }); }
    else if (e.type === 6) vc = h('span', { class: 'mu', text: e.value.length + ' bytes' });
    else vc = h('span', { class: 'mu', text: e.value === undefined ? '—' : String(e.value) });
    t.appendChild(h('tr', null, h('td', { text: e.id }), h('td', null, h('div', { text: nm }), h('div', { class: 'mu', text: ty })), h('td', null, vc), h('td', null, h('button', { class: 'b d sm', text: '✕', onclick: function () { if (confirm('Remove setting ' + nm + ' (' + e.id + ')?')) { P.entries.splice(idx, 1); dirty(); render(); } } }))));
  });
  c.appendChild(h('div', { class: 'card' }, h('h2', { text: 'All settings (' + P.entries.length + ')' }), t));
  c.appendChild(h('div', { class: 'card' }, h('button', { class: 'b', text: 'Save profile', onclick: doSave }), h('div', { class: 'mu', text: 'Decompressed size: ' + B.serializeProfile(P.entries).length + ' / 9000 bytes' })));
  return c;
}

/* ---------- Save tab ---------- */
var SAVE_FIELDS = { class: 1, level: 2, xp: 3, skill: 4, cur: 6, play: 7, items: 53, weapons: 54, bank: 41, ammo: 11, slots: 13, maxbank: 56, lastpt: 49 };
var PS4_AMMO_AMOUNT_LIMIT = 100000000, PS4_AMMO_CAPACITY_LEVEL_LIMIT = 6;
function clampAmmoInput(value, max, integer) {
  var n = Number(value);
  if (!isFinite(n)) n = 0;
  n = Math.max(0, Math.min(max, n));
  return integer ? Math.round(n) : n;
}
function itemsOf(field) { return S.save.msg.all(field); }
// Overpower (OP) level is stored as a fake "item" entry in field 53: field 1 is a
// fixed zeroed placeholder serial, field 2 holds -((level << 8) | 4) so it can be
// told apart from a real item's quantity (always >= 0). Max in-game OP level is 10.
function isOpEntry(sub) { if (!sub.first(2)) return false; var raw = sub.int(2); return raw < 0 && ((-raw) & 0xFF) === 4; }
// BL2 stores several non-item "fake" entries in fields 53/54 for bookkeeping unrelated to real
// gear — currency-on-hand, playthrough/UVHM-played flags, OP level unlocked, last OP selection,
// etc (see Gibbed's SaveExpansion.cs / apocalyptech's savefile.py, which checks for a decoded
// item whose set/library is 255 and every other packed field is the raw integer 0 — not the
// same thing as our decoded "null" ref, which instead marks the *omitted-field* sentinel; a
// zeroed-out field decodes here as a {a:0,s:0,useSet:false} ref object, not null). The OP-level
// marker above (isOpEntry) is one specific instance of this family. This checks for any of them:
// a real item's uniqueId is a random nonzero 32-bit encryption key, so uniqueId===0 combined
// with setId===255 (verified against every such entry found in two real save files this session)
// reliably flags the whole family without needing to replicate the zero-vs-null ref distinction.
// Re-encoding any of these as if they were a real item (as bulkLevel/itemRow did before this fix)
// corrupts them, since they aren't valid item data at all.
function isFakeItemEntry(o) {
  if (!o) return false;
  return o.uniqueId === 0 && o.setId === 255;
}
function findOpEntry(M) {
  var es = M.all(53);
  for (var i = 0; i < es.length; i++) { var sub = M.sub(es[i]); if (isOpEntry(sub)) return sub; }
  return null;
}
function getOpLevel(M) { var sub = findOpEntry(M); if (!sub) return 0; return (-sub.int(2)) >> 8; }
function setOpLevel(M, lvl) {
  lvl = Math.max(0, Math.min(10, Math.round(lvl)));
  var encoded = -(((lvl << 8) | 4));
  var sub = findOpEntry(M);
  if (sub) { sub.setInt(2, encoded); return; }
  var nm = new B.Msg(), tmpl = new Uint8Array(40);
  [7, 0, 0, 0, 0, 57, 42, 255].forEach(function (b, i) { tmpl[i] = b; });
  nm.setBytes(1, tmpl); nm.setInt(2, encoded); nm.setInt(3, 0); nm.setInt(4, 0);
  M.addSub(53, nm);
}
// Playthrough-completed overflow (SaveExpansion.cs id=2). Confirmed root cause of a real
// Gibbed "reencode mismatch" / in-game "corrupted" save: BL2's own save writer NEVER stores
// PlaythroughsCompleted (field 7) above 1 directly — any value above 1 (i.e. "has finished
// Normal, now playing TVHM or further") has to be routed through this same fake-item hack
// mechanism used for OP level (isOpEntry/setOpLevel above), with fields 7 and 49 themselves
// clamped to 1/1 in the real encoding. A save with field 7 > 1 and no id=2 entry backing it
// is a state the real game can never produce on its own, which is exactly why Gibbed's
// reencode check (decode → extract hack fields → re-add hack fields → re-serialize → compare)
// fails on it: on the "extract" pass nothing claims the overflow, so on "re-add" nothing
// recreates it, and the re-serialized bytes come out different from the original.
// Encoding: Quantity = -(2 | (extraLastPlaythroughNumber << 8)), Mark = extraPlaythroughsCompleted,
// where extraLastPlaythroughNumber = LastPlaythroughNumber - 1, extraPlaythroughsCompleted =
// PlaythroughsCompleted - 1 (both relative to the clamped-to-1 real fields).
function isPlaythroughEntry(sub) { if (!sub.first(2)) return false; var raw = sub.int(2); return raw < 0 && ((-raw) & 0xFF) === 2; }
function findPlaythroughEntry(M) {
  var es = M.all(53);
  for (var i = 0; i < es.length; i++) { var sub = M.sub(es[i]); if (isPlaythroughEntry(sub)) return sub; }
  return null;
}
// Folds the hack entry back into the effective values, the way Gibbed's
// ExtractExpansionSavedataFromUnloadableItemData does on load.
function getPlaythroughState(M) {
  var basePlay = M.int(7), baseLast = M.int(49, 1);
  var sub = findPlaythroughEntry(M);
  if (!sub) return { playthroughsCompleted: basePlay, lastPlaythroughNumber: baseLast };
  var raw = -sub.int(2);
  var extraLast = (raw >> 8) & 0x7FFFFF;
  var extraPlay = sub.first(4) ? sub.int(4) : 0;
  return { playthroughsCompleted: basePlay + extraPlay, lastPlaythroughNumber: baseLast + extraLast };
}
function setPlaythroughState(M, playthroughsCompleted, lastPlaythroughNumber) {
  // Gibbed's real SaveExpansion.cs (AddExpansionSavedataToUnloadableItemData) places NO cap of
  // 3 on either value — the only bound in the real encode path is
  // `LastPlaythroughNumber >= 1 && LastPlaythroughNumber <= 0x800000` (its 23-bit storage width),
  // and PlaythroughsCompleted is just a .NET byte. A hard clamp to 3 was an incorrect assumption
  // (vanilla ships only Normal/TVHM/UVHM) — in practice 4 is a real, intentionally out-of-range
  // value the modding community uses for a "moddable" virtual playthrough slot (no vanilla
  // GameStage/region data is assigned to it, so a save/XP-lobby tool can freely assign custom
  // GameStage/region data under it to spawn custom-level enemies). Clamp to that practical
  // ceiling rather than the stricter, factually wrong 3.
  playthroughsCompleted = Math.max(0, Math.min(4, Math.round(playthroughsCompleted)));
  // Only clamp into the valid 1-4 range when a playthrough is actually in progress
  // (playthroughsCompleted >= 1); a fresh/untouched save can legitimately carry
  // LastPlaythroughNumber === 0 (confirmed against real Save0002/0003, which have never
  // been touched by this field and store exactly 0, not 1) — forcing that up to 1 on every
  // call would silently mutate an untouched field whenever the OTHER row (Playthroughs
  // completed) is edited and passes this field's current value straight through.
  lastPlaythroughNumber = Math.round(lastPlaythroughNumber);
  if (playthroughsCompleted >= 1) lastPlaythroughNumber = Math.max(1, Math.min(4, lastPlaythroughNumber));
  else lastPlaythroughNumber = Math.max(0, Math.min(4, lastPlaythroughNumber));
  var sub = findPlaythroughEntry(M);
  if (playthroughsCompleted > 1 && lastPlaythroughNumber >= 1) {
    var extraLast = Math.max(0, Math.min(lastPlaythroughNumber - 1, 0x7FFFFF));
    var extraPlay = playthroughsCompleted - 1;
    var encoded = -((2) | (extraLast << 8));
    if (sub) {
      sub.setInt(2, encoded); sub.setInt(3, 0); sub.setInt(4, extraPlay);
    } else {
      var nm = new B.Msg(), tmpl = new Uint8Array(40);
      [7, 0, 0, 0, 0, 57, 42, 255].forEach(function (b, i) { tmpl[i] = b; });
      nm.setBytes(1, tmpl); nm.setInt(2, encoded); nm.setInt(3, 0); nm.setInt(4, extraPlay);
      sub = M.addSub(53, nm).sub;
    }
    M.setInt(7, 1); M.setInt(49, 1);
    sub.entries.sort(function (a, b) { return a.n - b.n; });
    M.entries.sort(function (a, b) { return a.n - b.n; });
  } else {
    if (sub) { var raw2 = findPlaythroughEntryRaw(M); if (raw2) M.remove(raw2); }
    M.setInt(7, playthroughsCompleted); M.setInt(49, lastPlaythroughNumber);
  }
}
// Msg.remove() takes the raw top-level entry object (the one in M.entries), not the parsed
// sub-message returned by M.sub(e) — this re-walks the raw entries to find and remove it.
function findPlaythroughEntryRaw(M) {
  var es = M.all(53);
  for (var i = 0; i < es.length; i++) { if (isPlaythroughEntry(M.sub(es[i]))) return es[i]; }
  return null;
}
// Eridium overflow (SaveExpansion.cs id=1) — the ONLY currency with a hack-item mechanism in the
// real save format. Confirmed directly against a real Gibbed VerifySaves.exe run (compiled from
// source) against a real save: CurrencyOnHand[1] (Eridium) had been written as 2147483647 with no
// backing id=1 entry, and Gibbed's own reencode round-trip (decode → extract hacks → re-add hacks
// → re-serialize → byte-compare) failed on exactly that field — proof the real save format can
// never hold Eridium > 99 directly; anything above 99 MUST be split into field=99 + an id=1 hack
// entry holding the remainder (AddExpansionSavedataToUnloadableItemData in the real source).
// Seraph Crystals (index 2) and Torgue Tokens (index 4) have NO such id in the real source at
// all — grepped SaveExpansion.cs in full, only ids 1-5 exist (1=Eridium, 2=playthrough overflow,
// 3=PlayerHasPlayedInPlaythroughThree, 4=OP level, 5=last OP choice) — so those two are plain
// direct field writes with no overflow routing needed.
function isEridiumEntry(sub) { if (!sub.first(2)) return false; var raw = sub.int(2); return raw < 0 && ((-raw) & 0xFF) === 1; }
function findEridiumEntry(M) {
  var es = M.all(53);
  for (var i = 0; i < es.length; i++) { var sub = M.sub(es[i]); if (isEridiumEntry(sub)) return sub; }
  return null;
}
function findEridiumEntryRaw(M) {
  var es = M.all(53);
  for (var i = 0; i < es.length; i++) { if (isEridiumEntry(M.sub(es[i]))) return es[i]; }
  return null;
}
// Folds the hack entry back into the effective total, mirroring Gibbed's
// ExtractExpansionSavedataFromUnloadableItemData (id=1 branch: CurrencyOnHand[1] += value1).
function getEridiumTotal(M) {
  var cc2 = M.packedInts(6); while (cc2.length < 2) cc2.push(0);
  var base = cc2[1];
  var sub = findEridiumEntry(M);
  if (!sub) return base;
  var extra = ((-sub.int(2)) >> 8) & 0x7FFFFF;
  return base + extra;
}
// Caps the effective total at 500 (in-game cap for non-Credits currency; anything requested above
// it is just dropped to the cap, there's no further storage for it). Below 100 it's a plain direct
// field write with the hack entry removed; 100-500 splits into field=99 + id=1 overflow, exactly
// matching the real AddExpansionSavedataToUnloadableItemData(1, total-99) path.
function setEridiumTotal(M, total) {
  total = Math.max(0, Math.min(500, Math.round(total)));
  var cc2 = M.packedInts(6); while (cc2.length < 2) cc2.push(0);
  var sub = findEridiumEntry(M);
  if (total <= 99) {
    cc2[1] = total; M.setPackedInts(6, cc2);
    if (sub) { var raw = findEridiumEntryRaw(M); if (raw) M.remove(raw); }
  } else {
    cc2[1] = 99; M.setPackedInts(6, cc2);
    var overflow = total - 99;
    var encoded = -(1 | (overflow << 8));
    if (sub) {
      sub.setInt(2, encoded); sub.setInt(3, 0); sub.setInt(4, 0);
    } else {
      var nm = new B.Msg(), tmpl = new Uint8Array(40);
      [7, 0, 0, 0, 0, 57, 42, 255].forEach(function (b, i) { tmpl[i] = b; });
      nm.setBytes(1, tmpl); nm.setInt(2, encoded); nm.setInt(3, 0); nm.setInt(4, 0);
      sub = M.addSub(53, nm).sub;
    }
    sub.entries.sort(function (a, b) { return a.n - b.n; });
  }
  M.entries.sort(function (a, b) { return a.n - b.n; });
}
function viewSave() {
  var c = h('div'), M = S.save.msg;
  var cls = M.str(1), lvl = M.int(2), xp = M.int(3);
  var cur = M.packedInts(6); while (cur.length < 5) cur.push(0);
  var classInfo = GB.playerClasses && GB.playerClasses[cls];
  var headTitle = CLASS_NAMES[cls] ? CLASS_NAMES[cls] + ' — ' + (classInfo && classInfo.class ? classInfo.class : 'character') : 'Character';
  var cc = h('div', { class: 'card' }, h('h2', { text: headTitle }));
  cc.appendChild(numRow('Level (1–80)', lvl, function (v) { v = Math.max(1, Math.min(80, Math.round(v))); M.setInt(2, v); M.setInt(3, xpFor(v)); dirty(); render(); toast('Level ' + v + ' (XP set to match)'); }, { min: 1, max: 80 }));
  cc.appendChild(numRow('Experience points', xp, function (v) { v = Math.max(0, Math.round(v)); M.setInt(3, v); M.setInt(2, levelFor(v)); dirty(); render(); }));
  cc.appendChild(numRow('Unspent skill points', M.int(4), function (v) { M.setInt(4, Math.max(0, Math.round(v))); dirty(); }));
  (function () {
    // Both rows route through setPlaythroughState so a PlaythroughsCompleted/LastPlaythroughNumber
    // combination above 1 is always encoded via the real hack-item mechanism (see
    // setPlaythroughState above) instead of being written directly to fields 7/49 — writing
    // them directly is what broke Save0001.sav (confirmed against Gibbed's SaveExpansion.cs:
    // the real save format can never produce PlaythroughsCompleted > 1 without this entry).
    var pts = getPlaythroughState(M);
    cc.appendChild(numRow('Playthroughs completed', pts.playthroughsCompleted, function (v) {
      var st = getPlaythroughState(M);
      setPlaythroughState(M, v, st.lastPlaythroughNumber); dirty(); render();
    }, { min: 0, max: 4 }));
    cc.appendChild(numRow('Current playthrough (1=Normal, 2=TVHM, 3=UVHM, 4=custom/XP-lobby)', pts.lastPlaythroughNumber, function (v) {
      var st = getPlaythroughState(M);
      setPlaythroughState(M, st.playthroughsCompleted, v); dirty(); render();
    }, { min: 1, max: 4 }));
  })();
  cc.appendChild(numRow('Overpower level (0–10)', getOpLevel(M), function (v) { setOpLevel(M, v); dirty(); render(); toast('OP level set to ' + Math.max(0, Math.min(10, Math.round(v)))); }, { min: 0, max: 10 }));
  cc.appendChild(h('div', { class: 'mu', style: 'margin:2px 0 6px', text: 'Scaling sets every gun/item to character level + OP level (e.g. level 1 + OP 10 → items at level 11), matching how OP levels work in-game. Requires UVHM to already be unlocked for the game to honor it.' }));
  cc.appendChild(h('button', { class: 'b s sm', text: 'Scale all guns/items to OP level', onclick: function () {
    var op = getOpLevel(M), target = Math.max(1, Math.min(127, M.int(2) + op));
    bulkLevel(target); toast('Set all items/weapons to level ' + target + ' (character ' + M.int(2) + ' + OP ' + op + ')');
  } }));
  c.appendChild(cc);
  var cu = h('div', { class: 'card' }, h('h2', { text: 'Currency' }));
  // Credits (real money) has no in-game cap. Eridium/Seraph Crystals/Torgue Tokens cap at 500
  // in-game; anything requested above that just gets dropped to the cap. Eridium specifically
  // must route anything over 99 through the real id=1 hack-item mechanism (see setEridiumTotal
  // above) or it produces exactly the "reencode mismatch" Save0001.sav has for real, per Gibbed's
  // own compiled VerifySaves.exe — Seraph Crystals/Torgue Tokens have no such mechanism to honor,
  // so they're a plain clamped direct field write.
  cu.appendChild(numRow('Credits', cur[0], function (v) { var cc2 = M.packedInts(6); while (cc2.length < 13) cc2.push(0); cc2[0] = Math.max(0, Math.min(2147483647, Math.round(v))); M.setPackedInts(6, cc2); dirty(); }));
  cu.appendChild(numRow('Eridium', getEridiumTotal(M), function (v) { setEridiumTotal(M, v); dirty(); render(); }, { min: 0, max: 500 }));
  [['Seraph Crystals', 2], ['Torgue Tokens', 4]].forEach(function (p) {
    cu.appendChild(numRow(p[0], cur[p[1]], function (v) { var cc2 = M.packedInts(6); while (cc2.length < 13) cc2.push(0); cc2[p[1]] = Math.max(0, Math.min(500, Math.round(v))); M.setPackedInts(6, cc2); dirty(); }, { min: 0, max: 500 }));
  });
  c.appendChild(cu);
  var cap = h('div', { class: 'card' }, h('h2', { text: 'Capacity' }));
  var slot = M.first(13) ? M.sub(M.first(13)) : null;
  if (slot) cap.appendChild(numRow('Backpack slots', slot.int(1), function (v) { slot.setInt(1, Math.max(1, Math.min(255, Math.round(v)))); dirty(); }));
  if (M.first(56)) cap.appendChild(numRow('Bank slots', M.int(56), function (v) { M.setInt(56, Math.max(0, Math.min(255, Math.round(v)))); dirty(); }));
  cap.appendChild(h('button', { class: 'b s sm', text: 'Max out storage (39 backpack / 24 bank)', onclick: function () {
    if (slot) slot.setInt(1, 39);
    M.setInt(56, 24);
    var bm = M.packedInts(36); while (bm.length < 9) bm.push(0);
    bm[7] = 9; bm[8] = 9; M.setPackedInts(36, bm);
    dirty(); render(); toast('Backpack/bank maxed (39 / 24, matching SDU formula)');
  } }));
  if (cap.querySelector('.row') || cap.querySelector('button')) c.appendChild(cap);
  // ammo
  var ammo = M.all(11);
  if (ammo.length) {
    var ps4AmmoLimits = S.platform === 'PS4';
    var ammoHint = 'Amount is current ammo; the second number is this pool\'s own max-capacity level, stored directly in the save (independent bookkeeping from the Black Market SDU purchase counts below).';
    if (ps4AmmoLimits) ammoHint += ' PS4 editable limits: 100,000,000 ammo and capacity level 6, based on the provided save; Max buttons are unchanged.';
    var ac = h('div', { class: 'card' }, h('h2', { text: 'Ammo & upgrades (SDUs)' }), h('div', { class: 'mu', text: ammoHint }));
    ac.appendChild(h('button', { class: 'b s sm', text: 'Max all ammo pools', onclick: function () {
      ammo.forEach(function (e) { var r = M.sub(e); r.setFloat(3, 1100000000); r.setInt(4, 50); });
      dirty(); render(); toast('All ammo pools set to ~1.1e9 (typical "infinite ammo" range)');
    } }));
    ammo.forEach(function (e) {
      var r = M.sub(e), nm = tail(r.str(1)).replace(/^Ammo_|^Res_/, '').replace(/_/g, ' ');
      var aiAttrs = { type: 'number', value: Math.round(r.float(3)) }, uiAttrs = { type: 'number', value: r.int(4), style: 'width:60px' };
      if (ps4AmmoLimits) { aiAttrs.min = 0; aiAttrs.max = PS4_AMMO_AMOUNT_LIMIT; uiAttrs.min = 0; uiAttrs.max = PS4_AMMO_CAPACITY_LEVEL_LIMIT; }
      var ai = h('input', aiAttrs), ui = h('input', uiAttrs);
      ai.addEventListener('change', function () {
        var amount = clampAmmoInput(ai.value, ps4AmmoLimits ? PS4_AMMO_AMOUNT_LIMIT : Infinity, false);
        ai.value = amount; r.setFloat(3, amount); dirty();
      });
      ui.addEventListener('change', function () {
        var capacity = clampAmmoInput(ui.value, ps4AmmoLimits ? PS4_AMMO_CAPACITY_LEVEL_LIMIT : Infinity, true);
        ui.value = capacity; r.setInt(4, capacity); dirty();
      });
      var maxBtn = h('button', { class: 'b s sm', text: 'Max', onclick: function () { ai.value = 1100000000; ui.value = 50; r.setFloat(3, 1100000000); r.setInt(4, 50); dirty(); toast(nm + ' maxed'); } });
      ac.appendChild(h('div', { class: 'row' }, h('label', { text: nm }), ai, h('span', { class: 'mu', text: 'lvl' }), ui, maxBtn));
    });
    c.appendChild(ac);
  }
  // black market SDUs
  if (M.first(36)) {
    var bmKeys = ['rifle', 'pistol', 'launcher', 'shotgun', 'smg', 'sniper', 'grenade', 'backpack', 'bank'];
    var bmc = h('div', { class: 'card' }, h('h2', { text: 'Black Market SDUs' }),
      h('div', { class: 'mu', text: 'These are the vending-machine purchase counts (vanilla cap is 6 per weapon type in-game). Setting them higher than the game normally allows is a known way to push max ammo far beyond normal — no artificial limit is enforced here.' }));
    var bmVals = M.packedInts(36); while (bmVals.length < 9) bmVals.push(0);
    var bmInputs = [];
    bmKeys.forEach(function (k, i) {
      var inp = h('input', { type: 'number', value: bmVals[i] || 0 });
      inp.addEventListener('change', function () { var v = M.packedInts(36); while (v.length < 9) v.push(0); v[i] = Math.round(Number(inp.value)); M.setPackedInts(36, v); dirty(); });
      bmInputs.push(inp);
      bmc.appendChild(h('div', { class: 'row' }, h('label', { text: k }), inp));
    });
    bmc.appendChild(h('button', { class: 'b s sm', text: 'Force near-infinite ammo (max weapon SDUs)', onclick: function () {
      var v = M.packedInts(36); while (v.length < 9) v.push(0);
      for (var i = 0; i < 7; i++) { v[i] = 99; bmInputs[i].value = 99; }
      M.setPackedInts(36, v); dirty(); render(); toast('Weapon SDUs set to 99 (beyond vanilla cap of 6)');
    } }));
    c.appendChild(bmc);
  }
  var ac2 = h('div', { class: 'card' }, h('h2', { text: 'Add items by code' }), h('div', { class: 'mu', text: 'Paste BL2(…) codes, one per line (Loot Lemon, Gibbed and most community sites use this format).' }));
  var ta = h('textarea', { rows: 3, style: 'width:100%;margin:8px 0', placeholder: 'BL2(BAMAAAAA…)' });
  var bankChk = h('input', { type: 'checkbox' });
  ac2.appendChild(ta);
  ac2.appendChild(h('div', { class: 'row' }, h('label', { text: 'Put in the bank instead of the backpack' }), bankChk));
  ac2.appendChild(h('button', { class: 'b', text: 'Add to save', onclick: function () {
    var lines = ta.value.split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean), ok = 0, errs = [];
    lines.forEach(function (ln, i) { try { addSerial(serialFromCode(ln), bankChk.checked ? 'bank' : 'pack'); ok++; } catch (e) { errs.push('line ' + (i + 1) + ': ' + e.message); } });
    render(); toast('Added ' + ok + ' item(s)' + (errs.length ? '\n' + errs.join('\n') : ''), errs.length ? 7000 : 3200);
  } }));
  c.appendChild(ac2);
  // inventory
  var inv = h('div', { class: 'card' }, h('h2', { text: 'Inventory' }));
  var groups = [['Weapons', 54, 'weapon'], ['Items (shields, grenades, relics, mods)', 53, 'item'], ['Bank', 41, 'bank']];
  var bulk = h('div', { class: 'row' }, h('label', { text: 'Set every gun/item to level' }), h('input', { id: 'bulkLvl', type: 'number', min: 1, max: 127, value: lvl, style: 'max-width:80px' }),
    h('button', { class: 'b s sm', text: 'Apply', onclick: bulkLevel }));
  inv.appendChild(bulk);
  groups.forEach(function (g) {
    var list = M.all(g[1]); if (g[1] === 53) list = list.filter(function (e) {
      var sub = M.sub(e); if (isOpEntry(sub)) return false;
      var ser = sub.bytes(1); if (!ser) return true;
      var o; try { o = B.decodeSerial(ser, ALM); } catch (er) { return true; }
      return !isFakeItemEntry(o);
    });
    inv.appendChild(h('div', { class: 'mu', style: 'margin-top:10px', text: g[0] + ' (' + list.length + ')' }));
    list.forEach(function (e) { inv.appendChild(itemRow(M, g[1], e)); });
  });
  c.appendChild(inv);
  c.appendChild(missionsPanel(M));
  c.appendChild(challengesPanel(M));
  c.appendChild(jsonPanel(M));
  c.appendChild(advancedRawPanel(M));
  c.appendChild(h('div', { class: 'card' }, h('button', { class: 'b', text: 'Save edited save file', onclick: doSave }),
    h('div', { class: 'mu', text: 'Output is verified by re-reading it before it is written.' })));
  return c;
}
function serialOf(M, e) { var s = M.sub(e); return s.bytes(1); }
function itemRow(M, field, e) {
  var sub = M.sub(e), ser = sub.bytes(1), d = ser ? describe(ser) : { ok: false, err: 'no serial' };
  var row = h('div', { class: 'item' });
  if (!d.ok) { row.appendChild(h('div', { class: 't', text: 'Unreadable item' })); row.appendChild(h('div', { class: 'mu', text: d.err + ' — left untouched.' })); }
  else {
    row.appendChild(h('div', { class: 't', text: d.name }));
    row.appendChild(h('div', { class: 'mu', text: [d.type, d.manu, d.weapon ? 'weapon' : 'gear'].filter(Boolean).join(' · ') + (d.bal ? '  ·  ' + d.bal : '') }));
    var li = h('input', { type: 'number', min: 1, max: 127, value: d.level });
    li.addEventListener('change', function () { setItemLevel(sub, d, Math.max(1, Math.min(127, Math.round(Number(li.value)))), e); });
    var r = h('div', { class: 'r' }, h('span', { class: 'mu', text: 'Lvl' }), li);
    if (field === 53 && sub.first(2)) { var q = h('input', { type: 'number', value: sub.int(2, 0), title: 'Raw field 2 — not a real item quantity (BL2 items are not stackable). Only meaningful on the special OP-Level marker entry.' }); q.addEventListener('change', function () { sub.setInt(2, Math.round(Number(q.value))); dirty(); }); r.appendChild(h('span', { class: 'mu', text: 'Field2 (raw)' })); r.appendChild(q); }
    r.appendChild(h('button', { class: 'b s sm', text: 'Copy code', onclick: function () { try { copyText(codeOf(sub.bytes(1))); } catch (er) { toast('No code: ' + er.message); } } }));
    r.appendChild(h('button', { class: 'b s sm', text: 'Duplicate', onclick: function () { dupItem(M, field, e, d); } }));
    r.appendChild(h('button', { class: 'b d sm', text: 'Delete', onclick: function () { if (confirm('Delete ' + d.name + '?')) { M.remove(e); dirty(); render(); } } }));
    row.appendChild(r);
  }
  return row;
}
function setItemLevel(sub, d, lv, e) {
  try { var o = JSON.parse(JSON.stringify(d.o)); o.level = lv; var ns = B.encodeSerial(o, ALM); sub.setBytes(1, ns); dirty(); }
  catch (er) { toast('Could not change level: ' + er.message); }
}
function dupItem(M, field, e, d) {
  try {
    var src = M.sub(e), o = JSON.parse(JSON.stringify(d.o)); o.uniqueId = (Math.random() * 0x7fffffff) >>> 0;
    var ns = B.encodeSerial(o, ALM), nm = new B.Msg(src.entries.map(function (x) { return Object.assign({}, x); }));
    nm.setBytes(1, ns); if (field === 54) { if (nm.first(2)) nm.setInt(2, 0); } else if (nm.first(3)) nm.setInt(3, 0); // not equipped
    M.addSub(field, nm); dirty(); render(); toast('Duplicated ' + d.name);
  } catch (er) { toast('Could not duplicate: ' + er.message, 5000); }
}
function bulkLevel(explicitLevel) {
  var lv = Math.max(1, Math.min(127, Math.round(explicitLevel !== undefined ? explicitLevel : Number($('#bulkLvl').value)))), M = S.save.msg, n = 0, bad = 0;
  [54, 53].forEach(function (f) { M.all(f).forEach(function (e) {
    var sub = M.sub(e); if (f === 53 && isOpEntry(sub)) return;
    var ser = sub.bytes(1); if (!ser) return; var d = describe(ser);
    if (!d.ok || d.weapon === undefined) { bad++; return; }
    if (isFakeItemEntry(d.o)) return; // non-item bookkeeping entry (currency/playthrough/OP flags) — never touch
    try { var o = JSON.parse(JSON.stringify(d.o)); o.level = lv; sub.setBytes(1, B.encodeSerial(o, ALM)); n++; } catch (er) { bad++; }
  }); });
  dirty(); render(); toast('Set ' + n + ' items to level ' + lv + (bad ? ' (' + bad + ' skipped)' : ''));
}

/* ---------- Guns tab ---------- */
var GF = { q: '', type: '', manu: '', rar: '', el: '', lvl: 50 };
function viewGuns() {
  var G = window.BL2GUNS, c = h('div');
  function opts(arr, cur) { return arr.map(function (v) { return h('option', { value: v, text: v || 'All' }); }); }
  var types = [''].concat(Array.from(new Set(G.map(function (g) { return g[1]; }))).sort()), manus = [''].concat(Array.from(new Set([].concat.apply([], G.map(function (g) { return g[2]; })))).sort()),
    rars = ['', 'Pearlescent', 'Seraph', 'Legendary', 'E-tech', 'Unique'], els = ['', 'Fire', 'Shock', 'Corrosive', 'Slag', 'Explosive'];
  function sel(key, arr) { var s = h('select', null); opts(arr).forEach(function (o) { s.appendChild(o); }); s.value = GF[key]; s.addEventListener('change', function () { GF[key] = s.value; renderList(); }); return s; }
  var q = h('input', { type: 'search', placeholder: 'Search gun name…', value: GF.q }); q.addEventListener('input', function () { GF.q = q.value; renderList(); });
  var lv = h('input', { type: 'number', min: 1, max: 127, value: GF.lvl, style: 'width:80px' }); lv.addEventListener('change', function () { GF.lvl = Math.max(1, Math.min(127, Math.round(Number(lv.value)))); });
  c.appendChild(h('div', { class: 'card sbar' }, q, h('div', { class: 'row' }, h('label', { text: 'Level for codes / added guns' }), lv), h('div', { class: 'grid2', style: 'margin-top:8px' }, sel('type', types), sel('manu', manus), sel('rar', rars), sel('el', els))));
  var list = h('div'), cnt = h('div', { class: 'mu', style: 'margin:0 2px 8px' });
  c.appendChild(cnt); c.appendChild(list);
  function renderList() {
    list.textContent = '';
    var ql = GF.q.toLowerCase(), res = G.filter(function (g) { return (!ql || g[0].toLowerCase().indexOf(ql) >= 0) && (!GF.type || g[1] === GF.type) && (!GF.manu || g[2].indexOf(GF.manu) >= 0) && (!GF.rar || g[3] === GF.rar) && (!GF.el || g[4].indexOf(GF.el) >= 0); });
    var order = { Pearlescent: 0, Seraph: 1, Legendary: 2, 'E-tech': 3, Unique: 4 };
    res.sort(function (a, b) { return (order[a[3]] - order[b[3]]) || a[0].localeCompare(b[0]); });
    cnt.textContent = res.length + ' of ' + G.length + ' named guns';
    res.slice(0, 200).forEach(function (g) {
      var rc = g[5], btns = h('div', { class: 'r' });
      if (rc) {
        btns.appendChild(h('button', { class: 'b s sm', text: 'Copy code', onclick: function () { try { copyText(codeOf(gunSerial(rc, GF.lvl, 0))); } catch (e) { toast('Could not build: ' + e.message, 5000); } } }));
        btns.appendChild(h('button', { class: 'b sm', text: S.kind === 'save' ? 'Add to my save' : 'Add (open a save first)', onclick: function () {
          if (S.kind !== 'save') { toast('Open a save on the Files tab first'); return; }
          try { addSerial(gunSerial(rc, GF.lvl, 0), 'pack'); toast('Added ' + g[0] + ' (level ' + GF.lvl + ') to the backpack'); } catch (e) { toast('Could not add: ' + e.message, 5000); }
        } }));
      }
      list.appendChild(h('div', { class: 'item' }, h('div', { class: 't' }, g[0], ' ', h('span', { class: 'pill ' + g[3], text: g[3] })),
        h('div', { class: 'mu', text: g[1] + ' · ' + (g[2].join(', ') || '—') + (g[4].length ? ' · ' + g[4].join(' / ') : '') }), btns));
    });
    if (res.length > 200) list.appendChild(h('div', { class: 'mu', text: 'Showing 200 — narrow the filters to see the rest.' }));
  }
  renderList();
  c.appendChild(h('div', { class: 'mu', text: 'Built from the game\'s own data files (via Gibbed\'s dumps). Codes are generated here, not copied from any website: each gun gets the parts the game data lists for it, so stats/part rolls can differ from a specific Loot Lemon roll — paste a Loot Lemon code on the Save tab if you want that exact roll.' }));
  return c;
}

/* ---------- Calculator ---------- */
var MULT = { // Prima Games BL2 impact multipliers: [flesh, armor, shield]
  Normal: { None: [1, 1, 1], Explosive: [1, 1, .8], Fire: [1.5, .75, .75], Shock: [1, 1, 2], Corrosive: [.9, 1.5, .75], Slag: [1, 1, 1] },
  TVHM: { None: [1, 1, 1], Explosive: [1, 1, .8], Fire: [1.75, .4, .4], Shock: [1, 1, 2.5], Corrosive: [.6, 1.75, .4], Slag: [1, 1, 1] }
};
var CS = { diff: 'TVHM', slag: false, hp: 100000, builds: [
  { name: 'Gun A', dmg: 1000, pellets: 1, rate: 5, mag: 20, reload: 2.5, ammo: 1, crit: 2, critRate: 20, add: 0, mults: '', el: 'None', dot: 0 },
  { name: 'Gun B', dmg: 1500, pellets: 1, rate: 3.5, mag: 12, reload: 2.2, ammo: 1, crit: 2, critRate: 20, add: 0, mults: '', el: 'Fire', dot: 0 }] };
function calcBuild(b) {
  var T = MULT[CS.diff] || MULT.TVHM, em = T[b.el] || T.None;
  var addF = 1 + b.add / 100, mF = 1; String(b.mults).split(/[ ,]+/).filter(Boolean).forEach(function (x) { var v = Number(x); if (v > 0) mF *= v; });
  var critF = 1 + (b.critRate / 100) * (b.crit - 1);
  var perShotBase = b.dmg * b.pellets * addF * mF * critF, res = { targets: [] };
  ['Flesh', 'Armor', 'Shield'].forEach(function (nm, i) {
    var slagF = (CS.slag && b.el !== 'Slag') ? 2 : 1, ps = perShotBase * em[i] * slagF, spm = Math.max(1, Math.floor(b.mag / Math.max(1, b.ammo)));
    var burst = ps * b.rate + b.dot * em[i] * slagF, mt = spm / b.rate, sust = (spm * ps + b.dot * em[i] * slagF * (mt + b.reload)) / (mt + b.reload);
    var shots = Math.ceil(CS.hp / ps), ttk = shots / b.rate + b.reload * Math.floor((shots - 1) / spm);
    res.targets.push({ nm: nm, mult: em[i] * slagF, ps: ps, burst: burst, sust: sust, ttk: ttk, magdmg: spm * ps });
  });
  return res;
}
function viewCalc() {
  var c = h('div');
  var top = h('div', { class: 'card' }, h('h2', { text: 'Fight settings' }));
  var seg = h('div', { class: 'seg' }); ['Normal', 'TVHM', 'UVHM'].forEach(function (d) { seg.appendChild(h('button', { class: CS.diff === d ? 'on' : '', text: d, onclick: function () { CS.diff = d === 'UVHM' ? 'TVHM' : d; CS.diffLabel = d; render(); } })); });
  if (CS.diffLabel === 'UVHM') { seg.children[2].className = 'on'; seg.children[1].className = ''; }
  top.appendChild(seg);
  var slag = h('input', { type: 'checkbox' }); slag.checked = CS.slag; slag.addEventListener('change', function () { CS.slag = slag.checked; out(); });
  top.appendChild(h('div', { class: 'row' }, h('label', { text: 'Target is slagged (×2 non-slag damage)' }), slag));
  top.appendChild(numRow('Enemy health to kill', CS.hp, function (v) { CS.hp = Math.max(1, v); out(); }));
  top.appendChild(h('div', { class: 'mu', text: 'Element multipliers come from the Prima BL2 guide (Normal and True Vault Hunter). UVHM uses the TVHM table — treat UVHM numbers as approximate.' }));
  c.appendChild(top);
  var outBox = h('div', { class: 'card' });
  c.appendChild(outBox);
  CS.builds.forEach(function (b, bi) {
    var card = h('div', { class: 'card' }, h('h2', { text: b.name }));
    function f(label, key, step) { return numRow(label, b[key], function (v) { b[key] = v; out(); }, { step: step || 'any' }); }
    card.appendChild(f('Damage per pellet/bullet', 'dmg')); card.appendChild(f('Pellets per shot', 'pellets', 1)); card.appendChild(f('Fire rate (shots/s)', 'rate')); card.appendChild(f('Magazine size', 'mag', 1));
    card.appendChild(f('Ammo used per shot', 'ammo', 1)); card.appendChild(f('Reload time (s)', 'reload')); card.appendChild(f('Crit damage multiplier (×)', 'crit')); card.appendChild(f('Shots that crit (%)', 'critRate'));
    card.appendChild(f('Additive damage bonus (%) — class mod, relic, skills', 'add'));
    var mi = h('input', { value: b.mults, placeholder: 'e.g. 1.5, 1.2' }); mi.addEventListener('change', function () { b.mults = mi.value; out(); });
    card.appendChild(h('div', { class: 'row' }, h('label', { text: 'Separate multipliers (×, comma list)' }), mi));
    var es = h('select', null); ['None', 'Fire', 'Shock', 'Corrosive', 'Explosive', 'Slag'].forEach(function (x) { es.appendChild(h('option', { value: x, text: x })); }); es.value = b.el; es.addEventListener('change', function () { b.el = es.value; out(); });
    card.appendChild(h('div', { class: 'row' }, h('label', { text: 'Element' }), es)); card.appendChild(f('Elemental DoT damage per second', 'dot'));
    c.appendChild(card);
  });
  function out() {
    outBox.textContent = ''; outBox.appendChild(h('h2', { text: 'Results vs ' + (CS.diffLabel || CS.diff) }));
    var t = h('table'); t.appendChild(h('tr', null, h('th', { text: '' }), h('th', { text: 'Gun A' }), h('th', { text: 'Gun B' })));
    var A = calcBuild(CS.builds[0]), Bb = calcBuild(CS.builds[1]);
    function line(lbl, fn) { t.appendChild(h('tr', null, h('td', { text: lbl }), h('td', null, fn(A)), h('td', null, fn(Bb)))); }
    ['Flesh', 'Armor', 'Shield'].forEach(function (nm, i) {
      t.appendChild(h('tr', null, h('td', { colspan: 3, class: 'warn', text: 'vs ' + nm + '  (×' + A.targets[i].mult.toFixed(2) + ' / ×' + Bb.targets[i].mult.toFixed(2) + ')' })));
      line('Damage per shot', function (r) { return fmt(Math.round(r.targets[i].ps)); }); line('Burst DPS', function (r) { return fmt(Math.round(r.targets[i].burst)); });
      line('Sustained DPS', function (r) { return fmt(Math.round(r.targets[i].sust)); }); line('Damage per mag', function (r) { return fmt(Math.round(r.targets[i].magdmg)); });
      line('Time to kill', function (r) { return r.targets[i].ttk.toFixed(1) + ' s'; });
    });
    outBox.appendChild(t);
  }
  out();
  return c;
}


/* ---------- Build tab (gear builder) ---------- */
var BS = { kind: 'w', type: '', bal: '', balQ: '', level: 50, legit: true, parts: {}, out: null, imp: '' };
var WSL = [['body', 'Body'], ['grip', 'Grip'], ['barrel', 'Barrel'], ['sight', 'Sight'], ['stock', 'Stock'], ['elemental', 'Element'], ['accessory1', 'Accessory 1'], ['accessory2', 'Accessory 2'], ['material', 'Material']];
var ISL = [['alpha', 'Part 1 (alpha)'], ['beta', 'Part 2 (beta)'], ['gamma', 'Part 3 (gamma)'], ['delta', 'Part 4 (delta)'], ['epsilon', 'Part 5 (epsilon)'], ['zeta', 'Part 6 (zeta)'], ['eta', 'Part 7 (eta)'], ['theta', 'Part 8 (theta)'], ['material', 'Material']];
var OPTIONAL = { elemental: 1, accessory1: 1, accessory2: 1 };
function BB() { return window.BL2B; }
function bTypes() { return BS.kind === 'w' ? BB().W : BB().I; }
function slotsOf() { return BS.kind === 'w' ? WSL : ISL; }
function pretty(p) { return tail(p).replace(/_/g, ' '); }
function partLabel(full) {
  var pe = (BS.kind === 'w' ? D.wParts : D.iParts)[full], extra = pe ? [pe[0], pe[1]].filter(Boolean).join(' / ') : '';
  return pretty(full) + (extra ? '  —  ' + extra : '');
}
function typeLabel(k, t) {
  var m = t.b.length && t.b[0][1] ? tail(t.b[0][1]) : '';
  return BS.kind === 'w' ? ((m ? m + ' ' : '') + (t.n || tail(k))) + '  (' + tail(k) + ')' : (t.n || tail(k)) + '  (' + tail(k) + ')';
}
function curTypeObj() { return bTypes()[BS.type] || null; }
function curBal() { var t = curTypeObj(); if (!t) return null; for (var i = 0; i < t.b.length; i++) if (t.b[i][0] === BS.bal) return t.b[i]; return null; }
function slotList(slot) { // names allowed for this slot
  var t = curTypeObj(), bl = curBal(), P = BB().P;
  if (!BS.legit) {
    // Hybrid/"black rarity" mode: ANY tagged part (body/grip/barrel/sight/stock/elemental/
    // accessory1/accessory2/material) is allowed into EVERY slot, not just its own. Confirmed
    // this session against a real, detailed community modding guide (se7ensins "Learn BL2
    // Modding in 15 mins" — fetched and read in full): "Hybrid parts can be placed in Body,
    // Grip, Barrel, Sight, Stock, Elemental, Accessory #1, Accessory #2, and Material. Hybrid
    // parts still grant their stats even when they don't render." That's a materially broader
    // rule than an earlier version of this generator assumed (barrel-only cross-slot) — Body
    // mismatch is in fact called out as the PRIMARY black-rarity trigger historically, not
    // Barrel, and Elemental/Accessory 1/Accessory 2 are documented as fully "silent" slots
    // (no visual change) where a part's stat bonuses still apply — i.e. the same beneficial
    // part (e.g. a prized legendary barrel) can be placed in its own slot AND again in a silent
    // slot to stack its bonus twice. Assigning anything to Accessory #2 at all is itself a
    // separate, independent black-rarity trigger regardless of what part goes there (most
    // weapon types have no native Accessory #2, so simply using the slot is already off-spec).
    // Every slot still also offers its own natively-tagged parts first (see the sort below);
    // this only ADDS the rest as extra cross-slot options, it never removes any.
    var want = slot, pe = BS.kind === 'w' ? D.wParts : D.iParts, out = [], seen = {};
    // Weapon part tags (see note above) vs. item part tags. Items (shields, grenade mods, class
    // mods, relics/artifacts) use a different, generic 9-slot system — alpha through theta plus
    // material (see ISL above) — confirmed directly against this toolkit's own D.iParts table
    // (e.g. "GD_Shields.Accessory.Accessory7_Impact_Legendary" is tagged "Delta" there, the same
    // slot real Gibbed-based guides call out for transplanting the Bee shield's amp-damage
    // accessory onto a class mod, grenade mod, or relic). Before this fix, item hybrid mode only
    // ever offered a slot's own native parts — HYBRID_TAGS had no item slot names in it at all,
    // so cross-slot placement silently never worked for anything but weapons.
    var HYBRID_TAGS = BS.kind === 'w'
      ? { body: 1, grip: 1, barrel: 1, sight: 1, stock: 1, elemental: 1, accessory1: 1, accessory2: 1, material: 1 }
      : { alpha: 1, beta: 1, gamma: 1, delta: 1, epsilon: 1, zeta: 1, eta: 1, theta: 1, material: 1 };
    Object.keys(pe).forEach(function (k) {
      var ownSlot = String(pe[k][2]).toLowerCase();
      if (!seen[k] && (ownSlot === want || HYBRID_TAGS[ownSlot])) { seen[k] = true; out.push(k); }
    });
    // Native-slot parts first, then every other tag, each group alphabetical — keeps the
    // dropdown usable despite now offering ~9x more options per slot than before.
    out.sort(function (a, b) {
      var an = String(pe[a][2]).toLowerCase() === want, bn = String(pe[b][2]).toLowerCase() === want;
      if (an !== bn) return an ? -1 : 1;
      return a < b ? -1 : a > b ? 1 : 0;
    });
    return out;
  }
  var idx = bl && bl[2][slot] ? bl[2][slot] : (t && t.l[slot] || []);
  return idx.map(function (i) { return P[i]; });
}
function pickDefaults() {
  var bl = curBal(), manu = bl && bl[1] ? tail(bl[1]).toLowerCase() : '';
  BS.parts = {};
  slotsOf().forEach(function (sl) {
    var l = slotList(sl[0]), pick = '';
    if (l.length) { pick = l[0]; if (manu) for (var i = 0; i < l.length; i++) if (l[i].toLowerCase().indexOf(manu) >= 0) { pick = l[i]; break; } }
    BS.parts[sl[0]] = pick;
  });
}
function setType(k) {
  BS.type = k; var t = curTypeObj(); BS.bal = ''; BS.balQ = '';
  if (t) { var bs = t.b.slice().sort(function (a, b) { return a[0].length - b[0].length || (a[0] < b[0] ? -1 : 1); }); BS.bal = bs.length ? bs[0][0] : ''; }
  pickDefaults(); BS.out = null;
}
function buildSerial() {
  var w = BS.kind === 'w', bl = curBal(), set = 0, refs = {};
  if (!BS.type || !bl) throw new Error('pick a type and a base first');
  var rType = findRef(w ? 'WeaponTypes' : 'ItemTypes', BS.type), rBal = findRef('BalanceDefs', bl[0]), rMan = bl[1] ? findRef('Manufacturers', bl[1]) : null;
  var ps = slotsOf().map(function (sl) { var p = BS.parts[sl[0]]; return p ? findRef(w ? 'WeaponParts' : 'ItemParts', p) : null; });
  ps.push(null, null);
  [rType, rBal, rMan].concat(ps).forEach(function (r) { if (r && r.setId) { if (set && set !== r.setId) throw new Error('these parts come from different DLC packs and can\'t share one gun'); set = r.setId; } });
  function st(r) { return r && { a: r.a, s: r.s, useSet: r.useSet }; }
  var lvl = Math.max(1, Math.min(127, Math.round(Number(BS.level) || 1)));
  return B.encodeSerial({ version: ALM.version, isWeapon: w, uniqueId: 0, setId: set, refs: { type: st(rType), balance: st(rBal), manu: st(rMan) }, grade: 0, level: lvl, parts: ps.map(st) }, ALM);
}
function loadSerialIntoBuilder(serial) {
  var o = B.decodeSerial(serial, ALM), w = o.isWeapon, sid = o.setId;
  BS.kind = w ? 'w' : 'i'; BS.level = o.level;
  var tk = libName(sid, w ? 'WeaponTypes' : 'ItemTypes', o.refs.type), bk = libName(sid, 'BalanceDefs', o.refs.balance);
  var ok = true;
  if (!tk || !bTypes()[tk]) { throw new Error('that code uses a ' + (w ? 'weapon' : 'item') + ' type the builder doesn\'t know: ' + (tk || '?')); }
  BS.type = tk; BS.bal = bk || ''; var bal = curBal();
  if (!bal) { ok = false; var t = curTypeObj(); t.b.push([bk || 'unknown', '', {}]); BS.bal = bk || 'unknown'; }
  var pg = w ? 'WeaponParts' : 'ItemParts'; BS.parts = {};
  slotsOf().forEach(function (sl, i) { var f = libName(sid, pg, o.parts[i]); BS.parts[sl[0]] = f || ''; });
  slotsOf().forEach(function (sl) { var p = BS.parts[sl[0]]; if (p && slotList(sl[0]).indexOf(p) < 0) ok = false; });
  BS.legit = ok; BS.out = null; return ok;
}
/* ---------- Hybrid item reference (shields, class mods, grenade mods, relics) ----------
 * Pulled this session from multiple community sources (se7ensins "Gibbed Cross-Hybrid Parts",
 * se7ensins "[Updated] L33T's Gibbed Guide to item modding", se7ensins "The Hybrid Weapon/Item
 * Codes Thread", a Steam Community amp-shield-stacking guide) and every part path below was
 * cross-checked against this toolkit's own real D.iParts table before being listed — the slot tag
 * shown (Alpha..Theta/Material) is this toolkit's own confirmed value for that exact part, not a
 * guess from the community writeups (which don't use this toolkit's slot naming). These are
 * reference pointers for the Gear Builder above (kind = Shield/grenade mod/relic/class mod,
 * Validator OFF) — pick the type/base you want, then set the listed slot to the listed part.
 */
var ITEM_HYBRID_REF = [
  { slot: 'Delta', part: 'GD_Shields.Accessory.Accessory7_Impact_Legendary', effect: 'Bee shield\'s amp-damage accessory. Reportedly works transplanted onto a class mod, grenade mod, or even a relic/shield of a different type — but needs a real amp/Bee shield equipped to actually apply the bonus. One community report found it displayed red text with no measured damage increase in testing; treat it as unverified until you test it in-game.' },
  { slot: 'Gamma', part: 'GD_Shields.Capacitor.Capacitor5_Maliwan_FireRes / _ShockRes / _CorrosiveRes', effect: 'Elemental-immunity capacitors (shields). Real, native shield parts — safe to use on their own type; only "hybrid" if placed on a shield balance that wouldn\'t normally roll them.' },
  { slot: 'Material', part: 'GD_Shields.Material.Material5_Legendary_Juggernaut / Material5_Legendary_AbsorptionNormal', effect: 'Legendary-grade shield materials (Juggernaut damage-on-low-shield bonus; 100%+ absorption chance).' },
  { slot: 'Delta', part: 'GD_Shields.Accessory.Accessory5_ChimeraLegendary', effect: 'Chimera: resistance to the last element that hit you, plus health regen.' },
  { slot: 'Delta', part: 'GD_Shields.Accessory.Accessory1_Spike_Fire / _Shock / _Corrosive', effect: 'Melee spike: deals elemental damage back when you\'re hit in melee.' },
  { slot: 'Delta', part: 'GD_Shields.Accessory.Accessory6_Nova_Fire / _Shock / _Corrosive', effect: 'Elemental nova on shield break.' },
  { slot: 'Delta', part: 'GD_Shields.Accessory.Accessory2_Roid_LoveThumper', effect: 'Combined Roid (melee damage boost while shield is down) + Nova — the guide that documents this flags it as having a very high recharge delay.' },
  { slot: 'Alpha', part: 'GD_Artifacts.Body.Body_Proficiency / Body_Afterburner / Body_Protection', effect: 'Relic/artifact body abilities (reload speed; melee/movement speed; damage reduction).' },
  { slot: 'Alpha/Beta', part: 'GD_Artifacts.Enable1st.EnableFirst_Effect1, GD_Artifacts.Enable2nd.EnableSecond_Effect2 / EnableSecond_Effect3', effect: 'Relic additional-effect enablers — real parts, but every source agrees: putting anything custom in the Alpha slot specifically (this toolkit confirms Body_* abilities and EnableFirst_Effect1 both live in Alpha) risks the "+Core Stat" display bug. Leave Alpha as the relic\'s own native part if you want a clean result.' },
  { slot: 'Theta', part: 'GD_Artifacts.Upgrade.Upgrade_Grade15', effect: 'Potency/grade upgrade — can reportedly be stacked in more than one free slot, but not alongside a custom Alpha part.' },
  { slot: 'Epsilon', part: 'GD_GrenadeMods.Damage.Damage_Grade7', effect: 'Grenade damage upgrade.' },
  { slot: 'Theta', part: 'GD_GrenadeMods.StatusDamage.StatusDamage_Grade5', effect: 'Grenade elemental (status) damage upgrade.' },
  { slot: 'Zeta', part: 'GD_GrenadeMods.DamageRadius.DamageRadius_ExtraLarge', effect: 'Explosion radius upgrade.' },
  { slot: 'Beta', part: 'GD_GrenadeMods.Delivery.Delivery_Homing / Delivery_Lob / Delivery_Lob_Sticky', effect: 'Delivery method: homing, lobbed/teleporting, or sticky-lobbed.' }
];
function itemHybridRefCard() {
  var c = h('div', { class: 'card' }, h('h2', { text: 'Known hybrid item parts (reference)' }),
    h('div', { class: 'mu', text: 'Real part paths from community save-editor research, each checked against this toolkit\'s own part data for the slot it actually occupies here. Type the part name into the matching slot above (parts also show up in that slot\'s dropdown once Validator is off). Unverified from this environment — no live game to confirm against — so back up your save and test in small steps.' }));
  var tb = h('table');
  tb.appendChild(h('tr', {}, h('th', { text: 'Slot' }), h('th', { text: 'Part' }), h('th', { text: 'Effect / caveat' })));
  ITEM_HYBRID_REF.forEach(function (r) {
    tb.appendChild(h('tr', {}, h('td', { text: r.slot }), h('td', {}, h('code', { text: r.part })), h('td', { text: r.effect })));
  });
  c.appendChild(tb);
  return c;
}
function showResult() {
  var ser = buildSerial(), d = describe(ser); BS.out = { ser: ser, d: d, code: 'BL2(' + b64(ser) + ')' };
}
function viewBuild() {
  var c = h('div'); if (!BB()) return h('div', { class: 'card bad', text: 'Builder data missing.' });
  var w = BS.kind === 'w';
  var kindSel = h('select', { onchange: function () { BS.kind = kindSel.value; BS.type = ''; BS.parts = {}; BS.out = null; var ks = Object.keys(bTypes()); setType(ks[0]); render(); } },
    h('option', { value: 'w', text: 'Weapon' }), h('option', { value: 'i', text: 'Shield / grenade mod / relic / class mod' })); kindSel.value = BS.kind;
  if (!BS.type) { var ks0 = Object.keys(bTypes()); setType(ks0.filter(function (k) { return /Pistol/.test(k) && /Jakobs/.test(k); })[0] || ks0[0]); }
  var tsel = h('select', { onchange: function () { setType(tsel.value); render(); } });
  var cats = {}; Object.keys(bTypes()).forEach(function (k) { var t = bTypes()[k], cat = t.c || 'Other'; (cats[cat] = cats[cat] || []).push(k); });
  Object.keys(cats).sort().forEach(function (cat) { var g = h('optgroup', { label: cat }); cats[cat].sort().forEach(function (k) { g.appendChild(h('option', { value: k, text: typeLabel(k, bTypes()[k]) })); }); tsel.appendChild(g); });
  tsel.value = BS.type;
  var t = curTypeObj(), bals = t ? t.b.slice().sort(function (a, b) { return a[0].length - b[0].length || (a[0] < b[0] ? -1 : 1); }) : [];
  var q = BS.balQ.toLowerCase(); if (q) bals = bals.filter(function (b) { return b[0].toLowerCase().indexOf(q) >= 0 || b[0] === BS.bal; });
  var bsel = h('select', { onchange: function () { BS.bal = bsel.value; pickDefaults(); BS.out = null; render(); } });
  bals.forEach(function (b) { bsel.appendChild(h('option', { value: b[0], text: pretty(b[0]) + (b[1] ? '  [' + tail(b[1]) + ']' : '') })); });
  bsel.value = BS.bal;
  var bq = h('input', { type: 'search', placeholder: 'filter bases (e.g. Legendary, Maggie, Rare)', value: BS.balQ }); bq.addEventListener('change', function () { BS.balQ = bq.value; render(); });
  var lv = h('input', { type: 'number', min: 1, max: 127, value: BS.level }); lv.addEventListener('change', function () { BS.level = lv.value; });
  var leg = h('input', { type: 'checkbox' }); leg.checked = BS.legit; leg.addEventListener('change', function () { BS.legit = leg.checked; if (BS.legit) pickDefaults(); BS.out = null; render(); });
  c.appendChild(h('div', { class: 'card' }, h('h2', { text: 'Gear builder' }),
    h('div', { class: 'mu', text: '1) kind → 2) type → 3) base (the exact gun/rarity tier) → 4) level → 5) parts → Generate. The code works in the Save tab’s “Add items by code” or here via Add to my save.' }),
    h('div', { class: 'row' }, h('label', { text: 'Kind' }), kindSel), h('div', { class: 'row' }, h('label', { text: 'Type' }), tsel),
    h('div', { class: 'row' }, h('label', { text: 'Base' }), bsel), h('div', { class: 'row' }, h('label', { text: '' }), bq),
    h('div', { class: 'row' }, h('label', { text: 'Level' }), lv),
    h('div', { class: 'row' }, h('label', { text: 'Validator (only game-legal parts)' }), leg),
    BS.legit ? h('div', { class: 'mu', text: 'On: each part box only lists parts the game itself allows on this base.' })
             : h('div', { class: 'mu warn', text: 'OFF: any part can go on any type. Mismatched builds can freeze or crash the game, or the gun can come out blank/invisible. Back up your save first.' })));
  if (!w && !BS.legit) c.appendChild(itemHybridRefCard());
  var pc = h('div', { class: 'card' }, h('h2', { text: 'Parts' }));
  slotsOf().forEach(function (sl) {
    var l = slotList(sl[0]); if (BS.legit && !l.length) return;
    var sel = h('select', { onchange: function () { BS.parts[sl[0]] = sel.value; BS.out = null; } });
    if (!BS.legit || OPTIONAL[sl[0]]) sel.appendChild(h('option', { value: '', text: '(none)' }));
    l.forEach(function (p) { sel.appendChild(h('option', { value: p, text: partLabel(p) })); });
    if (BS.parts[sl[0]] && l.indexOf(BS.parts[sl[0]]) < 0) sel.appendChild(h('option', { value: BS.parts[sl[0]], text: partLabel(BS.parts[sl[0]]) }));
    sel.value = BS.parts[sl[0]] || '';
    pc.appendChild(h('div', { class: 'row' }, h('label', { text: sl[1] }), sel));
  });
  pc.appendChild(h('div', { class: 'row' }, h('button', { class: 'b s', text: 'Reset parts', onclick: function () { pickDefaults(); BS.out = null; render(); } }),
    h('button', { class: 'b s', text: 'Randomize', onclick: function () { slotsOf().forEach(function (sl) { var l = slotList(sl[0]); if (l.length) BS.parts[sl[0]] = l[Math.floor(Math.random() * l.length)]; }); BS.out = null; render(); } }),
    h('button', { class: 'b', text: 'Generate', onclick: function () { try { showResult(); } catch (e) { BS.out = { err: e.message }; } render(); } })));
  c.appendChild(pc);
  if (BS.out) {
    var oc = h('div', { class: 'card' }, h('h2', { text: 'Result' }));
    if (BS.out.err) oc.appendChild(h('div', { class: 'bad', text: 'Could not build: ' + BS.out.err }));
    else {
      var d = BS.out.d;
      oc.appendChild(h('div', { class: 'item' }, h('div', { class: 't', text: d.name }), h('div', { class: 'mu', text: (d.type || '') + ' · ' + (d.manu || '—') + ' · level ' + d.level + ' · ' + (BS.legit ? 'validated parts' : 'VALIDATOR OFF') })));
      var ul = h('div', { class: 'mu' });
      slotsOf().forEach(function (sl) { var p = BS.parts[sl[0]]; if (p) ul.appendChild(h('div', { text: sl[1] + ': ' + pretty(p) })); });
      oc.appendChild(ul);
      var code = h('textarea', { rows: 3, readonly: 'readonly', style: 'width:100%;margin:8px 0' }); code.value = BS.out.code; oc.appendChild(code);
      oc.appendChild(h('div', { class: 'row' }, h('button', { class: 'b', text: 'Copy code', onclick: function () { copyText(BS.out.code); } }),
        h('button', { class: 'b s', text: S.kind === 'save' ? 'Add to my save' : 'Add (open a save first)', onclick: function () {
          if (S.kind !== 'save') { toast('Open a save on the Files tab first'); return; }
          try { addSerial(BS.out.ser, 'pack'); toast('Added ' + BS.out.d.name + ' to the backpack'); } catch (e) { toast('Could not add: ' + e.message, 5000); } } })));
      oc.appendChild(h('div', { class: 'mu', text: 'Stats: this game’s data files hold part names and compatibility but not damage/accuracy numbers, so no computed stats are shown here.' }));
    }
    c.appendChild(oc);
  }
  var ia = h('textarea', { rows: 2, style: 'width:100%;margin:8px 0', placeholder: 'BL2(…) — load an existing gun into the builder' }); ia.value = BS.imp;
  c.appendChild(h('div', { class: 'card' }, h('h2', { text: 'Load a code into the builder' }), ia, h('button', { class: 'b s', text: 'Load', onclick: function () {
    try { BS.imp = ia.value; var ok = loadSerialIntoBuilder(serialFromCode(ia.value)); toast(ok ? 'Loaded' : 'Loaded — it doesn\'t match the game\'s part rules, so the validator is off'); } catch (e) { toast('Could not load: ' + e.message, 5000); }
    render(); } })));
  return c;
}

/* ---------- Black Rarity Gun Generator ---------- */
// "Black rarity" is a well-known Borderlands 2 community/save-editor trick, not an
// official rarity — confirmed this session against a real, detailed community modding guide
// (se7ensins "Learn BL2 Modding in 15 mins", fetched and read in full) plus corroborating threads
// from the same community (se7ensins "How to create hybrids (black rarity)", Steam discussions).
// What actually makes the game render a weapon's name black:
//   - A Body from a manufacturer that doesn't match its Type/Balance/Manufacturer (the PRIMARY,
//     historically-cited trigger — not Barrel, as an earlier version of this generator assumed).
//   - A legendary/unique Barrel that likewise doesn't match Type/Balance/Manufacturer.
//   - Any part belonging to a different WEAPON TYPE (e.g. a shotgun part on an SMG) — these don't
//     render at all, but their stats still apply.
//   - A Material outside the weapon's manufacturer/type (a different *grade* of material, even
//     Legendary-grade material on a lower-rarity base, is explicitly fine and does NOT trigger it).
//   - Assigning anything to Accessory #2 at all, independent of what's placed there — most weapon
//     types have no native second accessory slot, so merely using it is already off-spec.
// Every entry below swaps the barrel (the simplest, single-part trigger) onto a plain base-game
// off-brand manufacturer, built from every base-game + DLC Legendary and Seraph weapon in this
// toolkit's own verified gun database (window.BL2GUNS). Every {t, b, m, p} here is built and
// round-trip verified through this file's own real gunSerial()/findRef() — nothing here is
// invented. A second, optional "stack it in Accessory 2" pass (see the generator UI) duplicates
// that same off-brand barrel part into the otherwise-unused Accessory #2 slot — per the modding
// guide, a part placed in a slot it doesn't visually belong to ("Elemental, Accessory #1, and
// Accessory #2 can hold hybrid parts with no visual change") still grants its stat bonuses, so
// this is a documented way to apply the same barrel's bonus twice on one weapon. This can't be
// verified against the live game from here, so it's offered as an opt-in, clearly labeled as
// community-documented rather than a guaranteed effect.
var BR_DB = [
  { cat: 'SMGs', name: 'Actualizer (off-frame Bandit)', baseRarity: 'Seraph', rc: { t: 'GD_Weap_SMG.A_Weapons.WT_SMG_Hyperion', b: 'GD_Orchid_RaidWeapons.SMG.Actualizer.Orchid_Seraph_Actualizer_Balance', m: 'GD_Manufacturers.Manufacturers.Hyperion', p: ['GD_Weap_SMG.Body.SMG_Body_Hyperion_VarC','GD_Weap_SMG.Grip.SMG_Grip_Hyperion','GD_Weap_SMG.Barrel.SMG_Barrel_Bandit','GD_Weap_SMG.Sight.SMG_Sight_Hyperion','GD_Weap_SMG.Stock.SMG_Stock_Hyperion','GD_Weap_SMG.elemental.SMG_Elemental_None','GD_Weap_SMG.Accessory.SMG_Accessory_Bayonet_1',null,'GD_Orchid_RaidWeapons.ManufacturerMaterials.Mat_Hyperion_1_Actualizer'] } },
  { cat: 'Launchers', name: 'Ahab (off-frame Bandit)', baseRarity: 'Seraph', rc: { t: 'GD_Weap_Launchers.A_Weapons.WT_Torgue_Launcher', b: 'GD_Orchid_RaidWeapons.RPG.Ahab.Orchid_Seraph_Ahab_Balance', m: 'GD_Manufacturers.Manufacturers.Torgue', p: ['GD_Weap_Launchers.Body.L_Body_Torgue_4','GD_Weap_Launchers.Grip.L_Grip_Torgue','GD_Weap_Launchers.Barrel.L_Barrel_Bandit','GD_Weap_Launchers.Sight.RL_Sight_Torgue','GD_Weap_Launchers.Exhaust.L_Exhaust_Torgue','GD_Weap_Launchers.elemental.RL_Elemental_None','GD_Weap_Launchers.Accessory.RL_Accessory_BodyMod_1_Mag',null,'GD_Orchid_RaidWeapons.ManufacturerMaterials.Mat_Torgue_1_Ahab'] } },
  { cat: 'SMGs', name: 'Baby Maker (off-frame Bandit)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_SMG.A_Weapons.WT_SMG_Tediore', b: 'GD_Weap_SMG.A_Weapons_Legendary.SMG_Tediore_5_BabyMaker', m: 'GD_Manufacturers.Manufacturers.Tediore', p: ['GD_Weap_SMG.Body.SMG_Body_Tediore_VarC','GD_Weap_SMG.Grip.SMG_Grip_Tediore','GD_Weap_SMG.Barrel.SMG_Barrel_Bandit','GD_Weap_SMG.Sight.SMG_Sight_Tedior','GD_Weap_SMG.Stock.SMG_Stock_Tediore','GD_Weap_SMG.elemental.SMG_Elemental_None','GD_Weap_SMG.Accessory.SMG_Accessory_Bayonet_1',null,'GD_Weap_SMG.ManufacturerMaterials.Mat_Tedior_5_Legendary'] } },
  { cat: 'Launchers', name: 'Badaboom (off-frame Maliwan)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_Launchers.A_Weapons.WT_Bandit_Launcher', b: 'GD_Weap_Launchers.A_Weapons_Legendary.RL_Bandit_5_BadaBoom', m: 'GD_Manufacturers.Manufacturers.Bandit', p: ['GD_Weap_Launchers.Body.L_Body_Bandit_4','GD_Weap_Launchers.Grip.L_Grip_Bandit','GD_Weap_Launchers.Barrel.L_Barrel_Maliwan','GD_Weap_Launchers.Sight.RL_Sight_Bandit','GD_Weap_Launchers.Exhaust.L_Exhaust_Bandit','GD_Weap_Launchers.elemental.RL_Elemental_None','GD_Weap_Launchers.Accessory.RL_Accessory_BodyMod_1_Mag',null,'GD_Weap_Launchers.ManufacturerMaterials.Mat_BanditMade_5_Legendary'] } },
  { cat: 'SMGs', name: 'Bitch (off-frame Bandit)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_SMG.A_Weapons.WT_SMG_Hyperion', b: 'GD_Weap_SMG.A_Weapons_Legendary.SMG_Hyperion_5_Bitch', m: 'GD_Manufacturers.Manufacturers.Hyperion', p: ['GD_Weap_SMG.Body.SMG_Body_Hyperion_VarC','GD_Weap_SMG.Grip.SMG_Grip_Hyperion','GD_Weap_SMG.Barrel.SMG_Barrel_Bandit','GD_Weap_SMG.Sight.SMG_Sight_Hyperion','GD_Weap_SMG.Stock.SMG_Stock_Hyperion','GD_Weap_SMG.elemental.SMG_Elemental_None','GD_Weap_SMG.Accessory.SMG_Accessory_Bayonet_1',null,'GD_Weap_SMG.ManufacturerMaterials.Mat_Hyperion_5_Legendary'] } },
  { cat: 'Launchers', name: 'Bunny (off-frame Bandit)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_Launchers.A_Weapons.WT_Tediore_Launcher', b: 'GD_Weap_Launchers.A_Weapons_Legendary.RL_Tediore_5_Bunny', m: 'GD_Manufacturers.Manufacturers.Tediore', p: ['GD_Weap_Launchers.Body.L_Body_Tediore_4','GD_Weap_Launchers.Grip.L_Grip_Tediore','GD_Weap_Launchers.Barrel.L_Barrel_Bandit','GD_Weap_Launchers.Sight.RL_Sight_Tediore','GD_Weap_Launchers.Exhaust.L_Exhaust_Tediore','GD_Weap_Launchers.elemental.RL_Elemental_None','GD_Weap_Launchers.Accessory.RL_Accessory_BodyMod_1_Mag',null,'GD_Weap_Launchers.ManufacturerMaterials.Mat_Tediore_5_Legendary'] } },
  { cat: 'Shotguns', name: 'Conference Call (off-frame Bandit)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_Shotgun.A_Weapons.WT_Hyperion_Shotgun', b: 'GD_Weap_Shotgun.A_Weapons_Legendary.SG_Hyperion_5_ConferenceCall', m: 'GD_Manufacturers.Manufacturers.Hyperion', p: ['GD_Weap_Shotgun.Body.SG_Body_Hyperion_4','GD_Weap_Shotgun.Grip.SG_Grip_Hyperion','GD_Weap_Shotgun.Barrel.SG_Barrel_Bandit','GD_Weap_Shotgun.Sight.SG_Sight_Hyperion','GD_Weap_Shotgun.Stock.SG_Stock_Hyperion','GD_Weap_Shotgun.elemental.Shotgun_Elemental_None','GD_Weap_Shotgun.Accessory.SG_Accessory_Bayonet_1',null,'GD_Weap_Shotgun.ManufacturerMaterials.Mat_Hyperion_5_Legendary'] } },
  { cat: 'Shotguns', name: 'Deliverance (off-frame Bandit)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_Shotgun.A_Weapons.WT_Tediore_Shotgun', b: 'GD_Weap_Shotgun.A_Weapons_Legendary.SG_Tediore_5_Deliverance', m: 'GD_Manufacturers.Manufacturers.Tediore', p: ['GD_Weap_Shotgun.Body.SG_Body_Tediore_4','GD_Weap_Shotgun.Grip.SG_Grip_Tediore','GD_Weap_Shotgun.Barrel.SG_Barrel_Bandit','GD_Weap_Shotgun.Sight.SG_Sight_Tediore','GD_Weap_Shotgun.Stock.SG_Stock_Tediore','GD_Weap_Shotgun.elemental.Shotgun_Elemental_None','GD_Weap_Shotgun.Accessory.SG_Accessory_Bayonet_1',null,'GD_Weap_Shotgun.ManufacturerMaterials.Mat_Tediore_5_Legendary'] } },
  { cat: 'Pistols', name: 'Devastator (off-frame Bandit)', baseRarity: 'Seraph', rc: { t: 'GD_Weap_Pistol.A_Weapons.WeaponType_Torgue_Pistol', b: 'GD_Orchid_RaidWeapons.Pistol.Devastator.Orchid_Seraph_Devastator_Balance', m: 'GD_Manufacturers.Manufacturers.Torgue', p: ['GD_Weap_Pistol.Body.Pistol_Body_Torgue_4','GD_Weap_Pistol.Grip.Pistol_Grip_Torgue','GD_Weap_Pistol.Barrel.Pistol_Barrel_Bandit','GD_Weap_Pistol.Sight.Pistol_Sight_Torgue',null,null,'GD_Weap_Pistol.Accessory.Pistol_Accessory_Bayonet_2',null,'GD_Orchid_RaidWeapons.ManufacturerMaterials.Mat_Torgue_1_Devastator'] } },
  { cat: 'SMGs', name: 'Emperor (off-frame Bandit)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_SMG.A_Weapons.WT_SMG_Dahl', b: 'GD_Weap_SMG.A_Weapons_Legendary.SMG_Dahl_5_Emperor', m: 'GD_Manufacturers.Manufacturers.Dahl', p: ['GD_Weap_SMG.Body.SMG_Body_Dahl_VarC','GD_Weap_SMG.Grip.SMG_Grip_Dahl','GD_Weap_SMG.Barrel.SMG_Barrel_Bandit','GD_Weap_SMG.Sight.SMG_Sight_Dahl','GD_Weap_SMG.Stock.SMG_Stock_Dahl','GD_Weap_SMG.elemental.SMG_Elemental_None','GD_Weap_SMG.Accessory.SMG_Accessory_Bayonet_1',null,'GD_Weap_SMG.ManufacturerMaterials.Mat_Dahl_5_Legendary'] } },
  { cat: 'Pistols', name: 'Fire Drill (off-frame Bandit)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_Pistol.A_Weapons.WeaponType_Vladof_Pistol', b: 'GD_Anemone_Weapons.A_Weapons_Legendary.Pistol_Vladof_5_Infinity_DD', m: 'GD_Manufacturers.Manufacturers.Vladof', p: ['GD_Anemone_Weapons.Body.Pistol_Body_Vladof_4','GD_Weap_Pistol.Grip.Pistol_Grip_Vladof','GD_Weap_Pistol.Barrel.Pistol_Barrel_Bandit','GD_Weap_Pistol.Sight.Pistol_Sight_Vladof',null,'GD_Anemone_Weapons.elemental.Pistol_Elemental_Fire','GD_Weap_Pistol.Accessory.Pistol_Accessory_None',null,'GD_Anemone_Weapons.ManufacturerMaterials.Mat_Vladof_5_Legendary'] } },
  { cat: 'Shotguns', name: 'Flakker (off-frame Bandit)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_Shotgun.A_Weapons.WT_Torgue_Shotgun', b: 'GD_Weap_Shotgun.A_Weapons_Legendary.SG_Torgue_5_Flakker', m: 'GD_Manufacturers.Manufacturers.Torgue', p: ['GD_Weap_Shotgun.Body.SG_Body_Torgue_4','GD_Weap_Shotgun.Grip.SG_Grip_Torgue','GD_Weap_Shotgun.Barrel.SG_Barrel_Bandit','GD_Weap_Shotgun.Sight.SG_Sight_Torgue','GD_Weap_Shotgun.Stock.SG_Stock_Torgue',null,'GD_Weap_Shotgun.Accessory.SG_Accessory_Bayonet_2',null,'GD_Weap_Shotgun.ManufacturerMaterials.Mat_Torgue_5_Legendary'] } },
  { cat: 'SMGs', name: 'Florentine (off-frame Bandit)', baseRarity: 'Seraph', rc: { t: 'GD_Weap_SMG.A_Weapons.WT_SMG_Maliwan', b: 'GD_Aster_RaidWeapons.SMGs.Aster_Seraph_Florentine_Balance', m: 'GD_Manufacturers.Manufacturers.Maliwan', p: ['GD_Weap_SMG.Body.SMG_Body_Maliwan_VarC','GD_Weap_SMG.Grip.SMG_Grip_Maliwan','GD_Weap_SMG.Barrel.SMG_Barrel_Bandit','GD_Weap_SMG.Sight.SMG_Sight_Maliwan','GD_Weap_SMG.Stock.SMG_Stock_Maliwan','GD_Weap_SMG.elemental.SMG_Elemental_Slag','GD_Weap_SMG.Accessory.SMG_Accessory_Body1_Accurate',null,'GD_Aster_RaidWeapons.ManufacturerMaterials.Mat_Maliwan_5_Florentine'] } },
  { cat: 'Pistols', name: 'Gub (off-frame Dahl)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_Pistol.A_Weapons.WeaponType_Bandit_Pistol', b: 'GD_Weap_Pistol.A_Weapons_Legendary.Pistol_Bandit_5_Gub', m: 'GD_Manufacturers.Manufacturers.Bandit', p: ['GD_Weap_Pistol.Body.Pistol_Body_Bandit_4','GD_Weap_Pistol.Grip.Pistol_Grip_Bandit','GD_Weap_Pistol.Barrel.Pistol_Barrel_Dahl','GD_Weap_Pistol.Sight.Pistol_Sight_Bandit',null,'GD_Weap_Pistol.elemental.Pistol_Elemental_Corrosive','GD_Weap_Pistol.Accessory.Pistol_Accessory_Bayonet_2',null,'GD_Weap_Pistol.ManufacturerMaterials.Mat_Bandit_5_Legendary'] } },
  { cat: 'Pistols', name: 'Gunerang (off-frame Bandit)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_Pistol.A_Weapons.WeaponType_Tediore_Pistol', b: 'GD_Weap_Pistol.A_Weapons_Legendary.Pistol_Tediore_5_Gunerang', m: 'GD_Manufacturers.Manufacturers.Tediore', p: ['GD_Weap_Pistol.Body.Pistol_Body_Tediore_4','GD_Weap_Pistol.Grip.Pistol_Grip_Tediore','GD_Weap_Pistol.Barrel.Pistol_Barrel_Bandit','GD_Weap_Pistol.Sight.Pistol_Sight_Tediore',null,'GD_Weap_Pistol.elemental.Pistol_Elemental_None','GD_Weap_Pistol.Accessory.Pistol_Accessory_Bayonet_1',null,'GD_Weap_Pistol.ManufacturerMaterials.Mat_Tediore_5_Legendary'] } },
  { cat: 'Assault Rifles', name: 'Hammer Buster (off-frame Bandit)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_AssaultRifle.A_Weapons.WT_Jakobs_AssaultRifle', b: 'GD_Weap_AssaultRifle.A_Weapons_Legendary.AR_Jakobs_5_HammerBuster', m: 'GD_Manufacturers.Manufacturers.Jakobs', p: ['GD_Weap_AssaultRifle.Body.AR_Body_Jakobs_4','GD_Weap_AssaultRifle.Grip.AR_Grip_Jakobs','GD_Weap_AssaultRifle.Barrel.AR_Barrel_Bandit','GD_Weap_AssaultRifle.Sight.AR_Sight_Jakobs','GD_Weap_AssaultRifle.Stock.AR_Stock_Jakobs',null,'GD_Weap_AssaultRifle.Accessory.AR_Accessory_Foregrip_Stability',null,'GD_Weap_AssaultRifle.ManufacturerMaterials.Mat_Jakobs_5_Legendary'] } },
  { cat: 'Sniper Rifles', name: 'Hawk Eye (off-frame Dahl)', baseRarity: 'Seraph', rc: { t: 'GD_Weap_SniperRifles.A_Weapons.WeaponType_Jakobs_Sniper', b: 'GD_Sage_RaidWeapons.sniper.Sage_Seraph_HawkEye_Balance', m: 'GD_Manufacturers.Manufacturers.Jakobs', p: ['GD_Weap_SniperRifles.Body.SR_Body_Jakobs_4','GD_Weap_SniperRifles.Grip.SR_Grip_Jakobs','GD_Weap_SniperRifles.Barrel.SR_Barrel_Dahl','GD_Weap_SniperRifles.Sight.Sniper_Sight_Jakobs','GD_Weap_SniperRifles.Stock.SR_Stock_Jakobs',null,'GD_Weap_SniperRifles.Accessory.Sniper_Accessory_Bayonet1',null,'GD_Sage_RaidWeapons.ManufacturerMaterials.Material_Jakobs_1_HawkEye'] } },
  { cat: 'Pistols', name: 'Hector\'s Paradise (off-frame Bandit)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_Pistol.A_Weapons.WeaponType_Dahl_Pistol', b: 'GD_Anemone_Weapons.A_Weapons_Legendary.Pistol_Dahl_5_Hector_Hornet', m: 'GD_Manufacturers.Manufacturers.Dahl', p: ['GD_Weap_Pistol.Body.Pistol_Body_Dahl_4','GD_Weap_Pistol.Grip.Pistol_Grip_Dahl','GD_Weap_Pistol.Barrel.Pistol_Barrel_Bandit','GD_Weap_Pistol.Sight.Pistol_Sight_Dahl',null,'GD_Weap_Pistol.elemental.Pistol_Elemental_Shock','GD_Weap_Pistol.Accessory.Pistol_Accessory_Bayonet_1',null,'GD_Anemone_Weapons.ManufacturerMaterials.Mat_Dahl_5_Legendary_Hector'] } },
  { cat: 'SMGs', name: 'Hellfire (off-frame Bandit)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_SMG.A_Weapons.WT_SMG_Maliwan', b: 'GD_Weap_SMG.A_Weapons_Legendary.SMG_Maliwan_5_HellFire', m: 'GD_Manufacturers.Manufacturers.Maliwan', p: ['GD_Weap_SMG.Body.SMG_Body_Maliwan_VarC','GD_Weap_SMG.Grip.SMG_Grip_Maliwan','GD_Weap_SMG.Barrel.SMG_Barrel_Bandit','GD_Weap_SMG.Sight.SMG_Sight_Maliwan','GD_Weap_SMG.Stock.SMG_Stock_Maliwan','GD_Weap_SMG.elemental.SMG_Elemental_Fire','GD_Weap_SMG.Accessory.SMG_Accessory_Bayonet_1',null,'GD_Weap_SMG.ManufacturerMaterials.Mat_Maliwan_5_Legendary'] } },
  { cat: 'Pistols', name: 'Hornet (off-frame Bandit)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_Pistol.A_Weapons.WeaponType_Dahl_Pistol', b: 'GD_Weap_Pistol.A_Weapons_Legendary.Pistol_Dahl_5_Hornet', m: 'GD_Manufacturers.Manufacturers.Dahl', p: ['GD_Weap_Pistol.Body.Pistol_Body_Dahl_4','GD_Weap_Pistol.Grip.Pistol_Grip_Dahl','GD_Weap_Pistol.Barrel.Pistol_Barrel_Bandit','GD_Weap_Pistol.Sight.Pistol_Sight_Dahl',null,'GD_Weap_Pistol.elemental.Pistol_Elemental_Corrosive','GD_Weap_Pistol.Accessory.Pistol_Accessory_Bayonet_1',null,'GD_Weap_Pistol.ManufacturerMaterials.Mat_Dahl_5_Legendary'] } },
  { cat: 'Pistols', name: 'Infection (off-frame Bandit)', baseRarity: 'Seraph', rc: { t: 'GD_Weap_Pistol.A_Weapons.WeaponType_Maliwan_Pistol', b: 'GD_Sage_RaidWeapons.Pistol.Sage_Seraph_Infection_Balance', m: 'GD_Manufacturers.Manufacturers.Maliwan', p: ['GD_Weap_Pistol.Body.Pistol_Body_Maliwan_4','GD_Weap_Pistol.Grip.Pistol_Grip_Maliwan','GD_Weap_Pistol.Barrel.Pistol_Barrel_Bandit','GD_Weap_Pistol.Sight.Pistol_Sight_Maliwan',null,'GD_Weap_Pistol.elemental.Pistol_Elemental_Corrosive','GD_Weap_Pistol.Accessory.Pistol_Accessory_Bayonet_1',null,'GD_Sage_RaidWeapons.ManufacturerMaterials.Mat_Maliwan_1_Infection'] } },
  { cat: 'Pistols', name: 'Infinity (off-frame Bandit)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_Pistol.A_Weapons.WeaponType_Vladof_Pistol', b: 'GD_Weap_Pistol.A_Weapons_Legendary.Pistol_Vladof_5_Infinity', m: 'GD_Manufacturers.Manufacturers.Vladof', p: ['GD_Weap_Pistol.Body.Pistol_Body_Vladof_4','GD_Weap_Pistol.Grip.Pistol_Grip_Vladof','GD_Weap_Pistol.Barrel.Pistol_Barrel_Bandit','GD_Weap_Pistol.Sight.Pistol_Sight_Vladof',null,'GD_Weap_Pistol.elemental.Pistol_Elemental_None','GD_Weap_Pistol.Accessory.Pistol_Accessory_None',null,'GD_Weap_Pistol.ManufacturerMaterials.Mat_Vladof_5_Legendary'] } },
  { cat: 'Shotguns', name: 'Interfacer (off-frame Bandit)', baseRarity: 'Seraph', rc: { t: 'GD_Weap_Shotgun.A_Weapons.WT_Hyperion_Shotgun', b: 'GD_Sage_RaidWeapons.Shotgun.Sage_Seraph_Interfacer_Balance', m: 'GD_Manufacturers.Manufacturers.Hyperion', p: ['GD_Weap_Shotgun.Body.SG_Body_Hyperion_4','GD_Weap_Shotgun.Grip.SG_Grip_Hyperion','GD_Weap_Shotgun.Barrel.SG_Barrel_Bandit','GD_Weap_Shotgun.Barrel.SG_Barrel_Hyperion','GD_Weap_Shotgun.Stock.SG_Stock_Hyperion','GD_Weap_Shotgun.elemental.Shotgun_Elemental_None','GD_Weap_Shotgun.Accessory.SG_Accessory_Bayonet_1',null,'GD_Sage_RaidWeapons.ManufacturerMaterials.Mat_Hyperion_1_Interfacer'] } },
  { cat: 'Sniper Rifles', name: 'Invader (off-frame Dahl)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_SniperRifles.A_Weapons.WeaponType_Hyperion_Sniper', b: 'GD_Weap_SniperRifles.A_Weapons_Legendary.Sniper_Hyperion_5_Invader', m: 'GD_Manufacturers.Manufacturers.Hyperion', p: ['GD_Weap_SniperRifles.Body.SR_Body_Hyperion_4','GD_Weap_SniperRifles.Grip.SR_Grip_Hyperion','GD_Weap_SniperRifles.Barrel.SR_Barrel_Dahl','GD_Weap_SniperRifles.Sight.Sniper_Sight_Hyperion','GD_Weap_SniperRifles.Stock.SR_Stock_Hyperion','GD_Weap_SniperRifles.elemental.SR_Elemental_None','GD_Weap_SniperRifles.Accessory.Sniper_Accessory_Bayonet1',null,'GD_Weap_SniperRifles.ManufacturerMaterials.Material_Hyperion_5_Legendary'] } },
  { cat: 'Assault Rifles', name: 'KerBlaster (off-frame Bandit)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_AssaultRifle.A_Weapons.WT_Torgue_AssaultRifle', b: 'GD_Weap_AssaultRifle.A_Weapons_Legendary.AR_Torgue_5_KerBlaster', m: 'GD_Manufacturers.Manufacturers.Torgue', p: ['GD_Weap_AssaultRifle.Body.AR_Body_Torgue_4','GD_Weap_AssaultRifle.Grip.AR_Grip_Torgue','GD_Weap_AssaultRifle.Barrel.AR_Barrel_Bandit','GD_Weap_AssaultRifle.Sight.AR_Sight_Torgue','GD_Weap_AssaultRifle.Stock.AR_Stock_Torgue',null,'GD_Weap_AssaultRifle.Accessory.AR_Accessory_Foregrip_Stability',null,'GD_Weap_AssaultRifle.ManufacturerMaterials.Mat_Torgue_5_Legendary'] } },
  { cat: 'Assault Rifles', name: 'Lead Storm (off-frame Bandit)', baseRarity: 'Seraph', rc: { t: 'GD_Weap_AssaultRifle.A_Weapons.WT_Vladof_AssaultRifle', b: 'GD_Sage_RaidWeapons.AssaultRifle.Sage_Seraph_LeadStorm_Balance', m: 'GD_Manufacturers.Manufacturers.Vladof', p: ['GD_Weap_AssaultRifle.Body.AR_Body_Vladof_4','GD_Weap_AssaultRifle.Grip.AR_Grip_Vladof','GD_Weap_AssaultRifle.Barrel.AR_Barrel_Bandit','GD_Weap_AssaultRifle.Sight.AR_Sight_Vladof','GD_Weap_AssaultRifle.Stock.AR_Stock_Vladof','GD_Weap_AssaultRifle.elemental.AR_Elemental_None','GD_Weap_AssaultRifle.Accessory.AR_Accessory_Foregrip_Stability',null,'GD_Sage_RaidWeapons.ManufacturerMaterials.Mat_Vladof_1_Leadstorm'] } },
  { cat: 'Pistols', name: 'Logan\'s Gun (off-frame Bandit)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_Pistol.A_Weapons.WeaponType_Hyperion_Pistol', b: 'GD_Weap_Pistol.A_Weapons_Legendary.Pistol_Hyperion_5_LogansGun', m: 'GD_Manufacturers.Manufacturers.Hyperion', p: ['GD_Weap_Pistol.Body.Pistol_Body_Hyperion_4','GD_Weap_Pistol.Grip.Pistol_Grip_Hyperion','GD_Weap_Pistol.Barrel.Pistol_Barrel_Bandit','GD_Weap_Pistol.Sight.Pistol_Sight_Hyperion',null,'GD_Weap_Pistol.elemental.Pistol_Elemental_Fire','GD_Weap_Pistol.Accessory.Pistol_Accessory_Bayonet_1',null,'GD_Weap_Pistol.ManufacturerMaterials.Mat_Hyperion_5_Legendary'] } },
  { cat: 'Sniper Rifles', name: 'Lyuda (off-frame Dahl)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_SniperRifles.A_Weapons.WeaponType_Vladof_Sniper', b: 'GD_Weap_SniperRifles.A_Weapons_Legendary.Sniper_Vladof_5_Lyudmila', m: 'GD_Manufacturers.Manufacturers.Vladof', p: ['GD_Weap_SniperRifles.Body.SR_Body_Vladof_4','GD_Weap_SniperRifles.Grip.SR_Grip_Vladof','GD_Weap_SniperRifles.Barrel.SR_Barrel_Dahl','GD_Weap_SniperRifles.Sight.Sniper_Sight_Vladof','GD_Weap_SniperRifles.Stock.SR_Stock_Vladof','GD_Weap_SniperRifles.elemental.SR_Elemental_None','GD_Weap_SniperRifles.Accessory.Sniper_Accessory_Bayonet1',null,'GD_Weap_SniperRifles.ManufacturerMaterials.Material_Vladof_5_Legendary'] } },
  { cat: 'Assault Rifles', name: 'Madhous! (off-frame Dahl)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_AssaultRifle.A_Weapons.WT_Bandit_AssaultRifle', b: 'GD_Weap_AssaultRifle.A_Weapons_Legendary.AR_Bandit_5_Madhouse', m: 'GD_Manufacturers.Manufacturers.Bandit', p: ['GD_Weap_AssaultRifle.Body.AR_Body_Bandit_4','GD_Weap_AssaultRifle.Grip.AR_Grip_Bandit','GD_Weap_AssaultRifle.Barrel.AR_Barrel_Dahl','GD_Weap_AssaultRifle.Sight.AR_Sight_Bandit','GD_Weap_AssaultRifle.Stock.AR_Stock_Bandit','GD_Weap_AssaultRifle.elemental.AR_Elemental_None','GD_Weap_AssaultRifle.Accessory.AR_Accessory_BanditClamp_Damage',null,'GD_Weap_AssaultRifle.ManufacturerMaterials.Mat_BanditMade_5_Legendary'] } },
  { cat: 'Pistols', name: 'Maggie (off-frame Bandit)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_Pistol.A_Weapons.WeaponType_Jakobs_Pistol', b: 'GD_Weap_Pistol.A_Weapons_Legendary.Pistol_Jakobs_5_Maggie', m: 'GD_Manufacturers.Manufacturers.Jakobs', p: ['GD_Weap_Pistol.Body.Pistol_Body_Jakobs_4','GD_Weap_Pistol.Grip.Pistol_Grip_Jakobs','GD_Weap_Pistol.Barrel.Pistol_Barrel_Bandit','GD_Weap_Pistol.Sight.Pistol_Sight_Jakobs',null,null,'GD_Weap_Pistol.Accessory.Pistol_Accessory_Bayonet_1',null,'GD_Weap_Pistol.ManufacturerMaterials.Mat_Jakobs_5_Legendary'] } },
  { cat: 'Launchers', name: 'Mongol (off-frame Bandit)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_Launchers.A_Weapons.WT_Vladof_Launcher', b: 'GD_Weap_Launchers.A_Weapons_Legendary.RL_Vladof_5_Mongol', m: 'GD_Manufacturers.Manufacturers.Vladof', p: ['GD_Weap_Launchers.Body.L_Body_Vladof_4','GD_Weap_Launchers.Grip.L_Grip_Vladof','GD_Weap_Launchers.Barrel.L_Barrel_Bandit','GD_Weap_Launchers.Sight.RL_Sight_Vladof','GD_Weap_Launchers.Exhaust.L_Exhaust_Vladof','GD_Weap_Launchers.elemental.RL_Elemental_None','GD_Weap_Launchers.Accessory.RL_Accessory_BodyMod_1_Mag',null,'GD_Weap_Launchers.ManufacturerMaterials.Mat_Vladof_5_Legendary'] } },
  { cat: 'SMGs', name: 'Nirvana (off-frame Bandit)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_SMG.A_Weapons.WT_SMG_Maliwan', b: 'GD_Anemone_Weapons.A_Weapons_Legendary.SMG_Maliwan_5_HellFire', m: 'GD_Manufacturers.Manufacturers.Maliwan', p: ['GD_Anemone_Weapons.Body.SMG_Body_Maliwan_VarC','GD_Weap_SMG.Grip.SMG_Grip_Maliwan','GD_Weap_SMG.Barrel.SMG_Barrel_Bandit','GD_Weap_SMG.Sight.SMG_Sight_Maliwan','GD_Weap_SMG.Stock.SMG_Stock_Maliwan','GD_Weap_SMG.elemental.SMG_Elemental_Fire','GD_Weap_SMG.Accessory.SMG_Accessory_Bayonet_1',null,'GD_Anemone_Weapons.ManufacturerMaterials.Mat_Maliwan_5_Legendary'] } },
  { cat: 'Launchers', name: 'Nukem (off-frame Bandit)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_Launchers.A_Weapons.WT_Torgue_Launcher', b: 'GD_Weap_Launchers.A_Weapons_Legendary.RL_Torgue_5_Nukem', m: 'GD_Manufacturers.Manufacturers.Torgue', p: ['GD_Weap_Launchers.Body.L_Body_Torgue_4','GD_Weap_Launchers.Grip.L_Grip_Torgue','GD_Weap_Launchers.Barrel.L_Barrel_Bandit','GD_Weap_Launchers.Sight.RL_Sight_Torgue','GD_Weap_Launchers.Exhaust.L_Exhaust_Torgue','GD_Weap_Launchers.elemental.RL_Elemental_None','GD_Weap_Launchers.Accessory.RL_Accessory_BodyMod_1_Mag',null,'GD_Weap_Launchers.ManufacturerMaterials.Mat_Torgue_5_Legendary'] } },
  { cat: 'Shotguns', name: 'Omen (off-frame Bandit)', baseRarity: 'Seraph', rc: { t: 'GD_Weap_Shotgun.A_Weapons.WT_Tediore_Shotgun', b: 'GD_Aster_RaidWeapons.Shotguns.Aster_Seraph_Omen_Balance', m: 'GD_Manufacturers.Manufacturers.Tediore', p: ['GD_Weap_Shotgun.Body.SG_Body_Tediore_4','GD_Weap_Shotgun.Grip.SG_Grip_Tediore','GD_Weap_Shotgun.Barrel.SG_Barrel_Bandit','GD_Weap_Shotgun.Sight.SG_Sight_Tediore','GD_Weap_Shotgun.Stock.SG_Stock_Tediore','GD_Weap_Shotgun.elemental.Shotgun_Elemental_None','GD_Weap_Shotgun.Accessory.SG_Accessory_Bayonet_1',null,'GD_Aster_RaidWeapons.ManufacturerMaterials.Mat_Tediore_5_Omen'] } },
  { cat: 'Sniper Rifles', name: 'Patriot (off-frame Dahl)', baseRarity: 'Seraph', rc: { t: 'GD_Weap_SniperRifles.A_Weapons.WeaponType_Vladof_Sniper', b: 'GD_Orchid_RaidWeapons.sniper.Patriot.Orchid_Seraph_Patriot_Balance', m: 'GD_Manufacturers.Manufacturers.Vladof', p: ['GD_Weap_SniperRifles.Body.SR_Body_Vladof_4','GD_Weap_SniperRifles.Grip.SR_Grip_Vladof','GD_Weap_SniperRifles.Barrel.SR_Barrel_Dahl','GD_Weap_SniperRifles.Sight.Sniper_Sight_Vladof','GD_Weap_SniperRifles.Stock.SR_Stock_Vladof','GD_Weap_SniperRifles.elemental.SR_Elemental_None','GD_Weap_SniperRifles.Accessory.Sniper_Accessory_Bayonet1',null,'GD_Orchid_RaidWeapons.ManufacturerMaterials.Material_Vladof_1_Patriot'] } },
  { cat: 'Sniper Rifles', name: 'Pitchfork (off-frame Hyperion)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_SniperRifles.A_Weapons.WeaponType_Dahl_Sniper', b: 'GD_Weap_SniperRifles.A_Weapons_Legendary.Sniper_Dahl_5_Pitchfork', m: 'GD_Manufacturers.Manufacturers.Dahl', p: ['GD_Weap_SniperRifles.Body.SR_Body_Dahl_4','GD_Weap_SniperRifles.Grip.SR_Grip_Dahl','GD_Weap_SniperRifles.Barrel.SR_Barrel_Hyperion','GD_Weap_SniperRifles.Sight.Sniper_Sight_Dahl','GD_Weap_SniperRifles.Stock.SR_Stock_Dahl','GD_Weap_SniperRifles.elemental.SR_Elemental_None','GD_Weap_SniperRifles.Accessory.Sniper_Accessory_Bayonet1',null,'GD_Weap_SniperRifles.ManufacturerMaterials.Material_Dahl_5_Legendary'] } },
  { cat: 'Launchers', name: 'Pyrophobia (off-frame Bandit)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_Launchers.A_Weapons.WT_Maliwan_Launcher', b: 'GD_Anemone_Weapons.Rocket_Launcher.RL_Maliwan_5_Pyrophobia', m: 'GD_Manufacturers.Manufacturers.Maliwan', p: ['GD_Weap_Launchers.Body.L_Body_Maliwan_4','GD_Weap_Launchers.Grip.L_Grip_Maliwan','GD_Weap_Launchers.Barrel.L_Barrel_Bandit','GD_Weap_Launchers.Sight.RL_Sight_Maliwan','GD_Weap_Launchers.Exhaust.L_Exhaust_Maliwan','GD_Weap_Launchers.elemental.RL_Elemental_Fire','GD_Weap_Launchers.Accessory.RL_Accessory_BodyMod_1_Mag',null,'GD_Weap_Launchers.ManufacturerMaterials.Mat_Maliwan_5_Legendary'] } },
  { cat: 'Shotguns', name: 'Retcher (off-frame Bandit)', baseRarity: 'Seraph', rc: { t: 'GD_Weap_Shotgun.A_Weapons.WT_Tediore_Shotgun', b: 'GD_Orchid_RaidWeapons.Shotgun.Spitter.Orchid_Seraph_Spitter_Balance', m: 'GD_Manufacturers.Manufacturers.Tediore', p: ['GD_Weap_Shotgun.Body.SG_Body_Tediore_4','GD_Weap_Shotgun.Grip.SG_Grip_Tediore','GD_Weap_Shotgun.Barrel.SG_Barrel_Bandit','GD_Weap_Shotgun.Sight.SG_Sight_Tediore','GD_Weap_Shotgun.Stock.SG_Stock_Tediore','GD_Weap_Shotgun.elemental.Shotgun_Elemental_Corrosive','GD_Weap_Shotgun.Accessory.SG_Accessory_Bayonet_1',null,'GD_Orchid_RaidWeapons.ManufacturerMaterials.Mat_Tediore_1_Spitter'] } },
  { cat: 'Assault Rifles', name: 'Seeker (off-frame Bandit)', baseRarity: 'Seraph', rc: { t: 'GD_Weap_AssaultRifle.A_Weapons.WT_Torgue_AssaultRifle', b: 'GD_Aster_RaidWeapons.AssaultRifles.Aster_Seraph_Seeker_Balance', m: 'GD_Manufacturers.Manufacturers.Torgue', p: ['GD_Weap_AssaultRifle.Body.AR_Body_Torgue_4','GD_Weap_AssaultRifle.Grip.AR_Grip_Torgue','GD_Weap_AssaultRifle.Barrel.AR_Barrel_Bandit','GD_Weap_AssaultRifle.Sight.AR_Sight_Torgue','GD_Weap_AssaultRifle.Stock.AR_Stock_Torgue',null,'GD_Weap_AssaultRifle.Accessory.AR_Accessory_Foregrip_Stability',null,'GD_Aster_RaidWeapons.ManufacturerMaterials.Mat_Torgue_5_Seeker'] } },
  { cat: 'Assault Rifles', name: 'Seraphim (off-frame Bandit)', baseRarity: 'Seraph', rc: { t: 'GD_Weap_AssaultRifle.A_Weapons.WT_Dahl_AssaultRifle', b: 'GD_Orchid_RaidWeapons.AssaultRifle.Seraphim.Orchid_Seraph_Seraphim_Balance', m: 'GD_Manufacturers.Manufacturers.Dahl', p: ['GD_Weap_AssaultRifle.Body.AR_Body_Dahl_4','GD_Weap_AssaultRifle.Grip.AR_Grip_Dahl','GD_Weap_AssaultRifle.Barrel.AR_Barrel_Bandit','GD_Weap_AssaultRifle.Sight.AR_Sight_Dahl','GD_Weap_AssaultRifle.Stock.AR_Stock_Dahl','GD_Weap_AssaultRifle.elemental.AR_Elemental_Fire','GD_Weap_AssaultRifle.Accessory.AR_Accessory_Foregrip_Stability',null,'GD_Orchid_RaidWeapons.ManufacturerMaterials.Mat_Dahl_1_Seraphim'] } },
  { cat: 'Shotguns', name: 'Shotgun (off-frame Hyperion)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_Shotgun.A_Weapons.WT_Bandit_Shotgun', b: 'GD_Weap_Shotgun.A_Weapons_Legendary.SG_Bandit_5_SledgesShotgun', m: 'GD_Manufacturers.Manufacturers.Bandit', p: ['GD_Weap_Shotgun.Body.SG_Body_Bandit_4','GD_Weap_Shotgun.Grip.SG_Grip_Bandit','GD_Weap_Shotgun.Barrel.SG_Barrel_Hyperion','GD_Weap_Shotgun.Sight.SG_Sight_Bandit','GD_Weap_Shotgun.Stock.SG_Stock_Bandit','GD_Weap_Shotgun.elemental.Shotgun_Elemental_None','GD_Weap_Shotgun.Accessory.SG_Accessory_Bayonet_2',null,'GD_Weap_Shotgun.ManufacturerMaterials.Mat_Bandit_5_Legendary'] } },
  { cat: 'Assault Rifles', name: 'Shredifier (off-frame Bandit)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_AssaultRifle.A_Weapons.WT_Vladof_AssaultRifle', b: 'GD_Weap_AssaultRifle.A_Weapons_Legendary.AR_Vladof_5_Sherdifier', m: 'GD_Manufacturers.Manufacturers.Vladof', p: ['GD_Weap_AssaultRifle.Body.AR_Body_Vladof_4','GD_Weap_AssaultRifle.Grip.AR_Grip_Vladof','GD_Weap_AssaultRifle.Barrel.AR_Barrel_Bandit','GD_Weap_AssaultRifle.Sight.AR_Sight_Vladof','GD_Weap_AssaultRifle.Stock.AR_Stock_Vladof','GD_Weap_AssaultRifle.elemental.AR_Elemental_None','GD_Weap_AssaultRifle.Accessory.AR_Accessory_Foregrip_Stability',null,'GD_Weap_AssaultRifle.ManufacturerMaterials.Mat_Vladof_5_Legendary'] } },
  { cat: 'Sniper Rifles', name: 'Skullmasher (off-frame Dahl)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_SniperRifles.A_Weapons.WeaponType_Jakobs_Sniper', b: 'GD_Weap_SniperRifles.A_Weapons_Legendary.Sniper_Jakobs_5_Skullmasher', m: 'GD_Manufacturers.Manufacturers.Jakobs', p: ['GD_Weap_SniperRifles.Body.SR_Body_Jakobs_4','GD_Weap_SniperRifles.Grip.SR_Grip_Jakobs','GD_Weap_SniperRifles.Barrel.SR_Barrel_Dahl','GD_Weap_SniperRifles.Sight.Sniper_Sight_Jakobs','GD_Weap_SniperRifles.Stock.SR_Stock_Jakobs',null,'GD_Weap_SniperRifles.Accessory.Sniper_Accessory_Bayonet1',null,'GD_Weap_SniperRifles.ManufacturerMaterials.Material_Jakobs_5_Legendary'] } },
  { cat: 'SMGs', name: 'Slagga (off-frame Dahl)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_SMG.A_Weapons.WT_SMG_Bandit', b: 'GD_Weap_SMG.A_Weapons_Legendary.SMG_Bandit_5_Slagga', m: 'GD_Manufacturers.Manufacturers.Bandit', p: ['GD_Weap_SMG.Body.SMG_Body_Bandit_VarC','GD_Weap_SMG.Grip.SMG_Grip_Bandit','GD_Weap_SMG.Barrel.SMG_Barrel_Dahl','GD_Weap_SMG.Sight.SMG_Sight_Bandit','GD_Weap_SMG.Stock.SMG_Stock_Bandit','GD_Weap_SMG.elemental.SMG_Elemental_Slag','GD_Weap_SMG.Accessory.SMG_Accessory_Bayonet_2',null,'GD_Weap_SMG.ManufacturerMaterials.Mat_Bandit_5_Legendary'] } },
  { cat: 'Pistols', name: 'Stinger (off-frame Bandit)', baseRarity: 'Seraph', rc: { t: 'GD_Weap_Pistol.A_Weapons.WeaponType_Vladof_Pistol', b: 'GD_Aster_RaidWeapons.Pistols.Aster_Seraph_Stinger_Balance', m: 'GD_Manufacturers.Manufacturers.Vladof', p: ['GD_Weap_Pistol.Body.Pistol_Body_Vladof_4','GD_Weap_Pistol.Grip.Pistol_Grip_Vladof','GD_Weap_Pistol.Barrel.Pistol_Barrel_Bandit','GD_Weap_Pistol.Sight.Pistol_Sight_Vladof',null,'GD_Weap_Pistol.elemental.Pistol_Elemental_None','GD_Weap_Pistol.Accessory.Pistol_Accessory_Bayonet_1',null,'GD_Aster_RaidWeapons.ManufacturerMaterials.Mat_Vladof_5_Stinger'] } },
  { cat: 'Shotguns', name: 'Striker (off-frame Bandit)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_Shotgun.A_Weapons.WT_Jakobs_Shotgun', b: 'GD_Weap_Shotgun.A_Weapons_Legendary.SG_Jakobs_5_Striker', m: 'GD_Manufacturers.Manufacturers.Jakobs', p: ['GD_Weap_Shotgun.Body.SG_Body_Jakobs_4','GD_Weap_Shotgun.Grip.SG_Grip_Jakobs','GD_Weap_Shotgun.Barrel.SG_Barrel_Bandit','GD_Weap_Shotgun.Sight.SG_Sight_Jakobs','GD_Weap_Shotgun.Stock.SG_Stock_Jakobs',null,'GD_Weap_Shotgun.Accessory.SG_Accessory_Bayonet_1',null,'GD_Weap_Shotgun.ManufacturerMaterials.Mat_Jakobs_5_Legendary'] } },
  { cat: 'SMGs', name: 'Tattler (off-frame Dahl)', baseRarity: 'Seraph', rc: { t: 'GD_Weap_SMG.A_Weapons.WT_SMG_Bandit', b: 'GD_Orchid_RaidWeapons.SMG.Tattler.Orchid_Seraph_Tattler_Balance', m: 'GD_Manufacturers.Manufacturers.Bandit', p: ['GD_Weap_SMG.Body.SMG_Body_Bandit_VarC','GD_Weap_SMG.Grip.SMG_Grip_Bandit','GD_Weap_SMG.Barrel.SMG_Barrel_Dahl','GD_Weap_SMG.Sight.SMG_Sight_Bandit','GD_Weap_SMG.Stock.SMG_Stock_Bandit','GD_Weap_SMG.elemental.SMG_Elemental_None','GD_Weap_SMG.Accessory.SMG_Accessory_Bayonet_1',null,'GD_Orchid_RaidWeapons.ManufacturerMaterials.Mat_Bandit_1_Tattler'] } },
  { cat: 'Pistols', name: 'Thunderball Fists (off-frame Bandit)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_Pistol.A_Weapons.WeaponType_Maliwan_Pistol', b: 'GD_Weap_Pistol.A_Weapons_Legendary.Pistol_Maliwan_5_ThunderballFists', m: 'GD_Manufacturers.Manufacturers.Maliwan', p: ['GD_Weap_Pistol.Body.Pistol_Body_Maliwan_4','GD_Weap_Pistol.Grip.Pistol_Grip_Maliwan','GD_Weap_Pistol.Barrel.Pistol_Barrel_Bandit','GD_Weap_Pistol.Sight.Pistol_Sight_Maliwan',null,'GD_Weap_Pistol.elemental.Pistol_Elemental_Shock','GD_Weap_Pistol.Accessory.Pistol_Accessory_Bayonet_1',null,'GD_Weap_Pistol.ManufacturerMaterials.Mat_Maliwan_5_Legendary'] } },
  { cat: 'Pistols', name: 'Unkempt Harold (off-frame Bandit)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_Pistol.A_Weapons.WeaponType_Torgue_Pistol', b: 'GD_Weap_Pistol.A_Weapons_Legendary.Pistol_Torgue_5_Calla', m: 'GD_Manufacturers.Manufacturers.Torgue', p: ['GD_Weap_Pistol.Body.Pistol_Body_Torgue_4','GD_Weap_Pistol.Grip.Pistol_Grip_Torgue','GD_Weap_Pistol.Barrel.Pistol_Barrel_Bandit','GD_Weap_Pistol.Sight.Pistol_Sight_Torgue',null,null,'GD_Weap_Pistol.Accessory.Pistol_Accessory_Bayonet_2',null,'GD_Weap_Pistol.ManufacturerMaterials.Mat_Torgue_5_Legendary'] } },
  { cat: 'Assault Rifles', name: 'Veruc (off-frame Bandit)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_AssaultRifle.A_Weapons.WT_Dahl_AssaultRifle', b: 'GD_Weap_AssaultRifle.A_Weapons_Legendary.AR_Dahl_5_Veruc', m: 'GD_Manufacturers.Manufacturers.Dahl', p: ['GD_Weap_AssaultRifle.Body.AR_Body_Dahl_4','GD_Weap_AssaultRifle.Grip.AR_Grip_Dahl','GD_Weap_AssaultRifle.Barrel.AR_Barrel_Bandit','GD_Weap_AssaultRifle.Sight.AR_Sight_Dahl','GD_Weap_AssaultRifle.Stock.AR_Stock_Dahl','GD_Weap_AssaultRifle.elemental.AR_Elemental_None','GD_Weap_AssaultRifle.Accessory.AR_Accessory_Foregrip_Stability',null,'GD_Weap_AssaultRifle.ManufacturerMaterials.Mat_Dahl_5_Legendary'] } },
  { cat: 'Sniper Rifles', name: 'Volcano (off-frame Dahl)', baseRarity: 'Legendary', rc: { t: 'GD_Weap_SniperRifles.A_Weapons.WeaponType_Maliwan_Sniper', b: 'GD_Weap_SniperRifles.A_Weapons_Legendary.Sniper_Maliwan_5_Volcano', m: 'GD_Manufacturers.Manufacturers.Maliwan', p: ['GD_Weap_SniperRifles.Body.SR_Body_Maliwan_4','GD_Weap_SniperRifles.Grip.SR_Grip_Maliwan','GD_Weap_SniperRifles.Barrel.SR_Barrel_Dahl','GD_Weap_SniperRifles.Sight.Sniper_Sight_Maliwan','GD_Weap_SniperRifles.Stock.SR_Stock_Maliwan','GD_Weap_SniperRifles.elemental.SR_Elemental_Fire','GD_Weap_SniperRifles.Accessory.Sniper_Accessory_Bayonet1',null,'GD_Weap_SniperRifles.ManufacturerMaterials.Material_Maliwan_5_Legendary'] } }
];

function viewBlackRarity() {
  var c = h('div');
  c.appendChild(h('div', { class: 'card' }, h('h2', { text: 'Black Rarity Gun Generator' }),
    h('div', { class: 'mu', text: 'Every one of the ' + BR_DB.length + ' entries below is a real Legendary or Seraph weapon (every one this toolkit has verified data for) rebuilt with an off-brand barrel — the classic "black rarity"/hybrid trick: a barrel from outside the weapon\'s own part pool. Pick a level and where to deliver it, then Build. Mismatched parts can make a gun unstable in-game; back up your save first.' })));
  var lvl = { v: 50 };
  var lvlInput = h('input', { type: 'number', min: 1, max: 127, value: lvl.v, style: 'width:80px' });
  lvlInput.addEventListener('change', function () { lvl.v = Math.max(1, Math.min(127, Math.round(Number(lvlInput.value)) || 50)); });
  c.appendChild(h('div', { class: 'card sbar' }, h('div', { class: 'row' }, h('label', { text: 'Level for every build' }), lvlInput)));

  // Mission-reward delivery needs a mission to hang the reward off of. Rather than guess/
  // hardcode one, pull the player's own COMPLETED missions straight out of this save (field
  // 18 → MissionData → status===4) — real data from this exact file, never invented.
  var completedMissions = (S.kind === 'save') ? getCompletedMissions(S.save.msg) : [];
  var cats = {}; BR_DB.forEach(function (e) { (cats[e.cat] = cats[e.cat] || []).push(e); });
  var order = ['Pistols', 'SMGs', 'Shotguns', 'Assault Rifles', 'Sniper Rifles', 'Launchers'];
  order.concat(Object.keys(cats).filter(function (k) { return order.indexOf(k) < 0; })).forEach(function (cat) {
    var list = cats[cat]; if (!list) return;
    var card = h('div', { class: 'card' }, h('h2', { text: cat + ' (' + list.length + ')' }));
    list.forEach(function (entry) {
      var row = h('div', { class: 'item' }, h('div', { class: 't' }, entry.name, ' ', h('span', { class: 'pill ' + entry.baseRarity, text: entry.baseRarity })));
      var out = h('div', { class: 'mu' });
      var dest = h('select', null,
        h('option', { value: 'reward', text: 'Mission reward (real, console-safe)' }),
        h('option', { value: 'pack', text: 'Backpack' }),
        h('option', { value: 'bank', text: 'Bank' }));
      dest.value = completedMissions.length ? 'reward' : ((S.platform && S.platform !== 'PC') ? 'bank' : 'pack');
      var missionSel = h('select', { style: completedMissions.length ? '' : 'display:none' });
      completedMissions.forEach(function (m) {
        var info = GB.missions && GB.missions[m.name];
        var label = (info && info.name ? info.name : m.name) + ' (PT ' + (m.ptIndex + 1) + ')';
        missionSel.appendChild(h('option', { value: String(m.ptIndex) + '\u0000' + m.name, text: label }));
      });
      function syncMissionVisibility() { missionSel.style.display = (dest.value === 'reward') ? '' : 'none'; }
      dest.addEventListener('change', syncMissionVisibility); syncMissionVisibility();
      // Accessory #2 has no native part for any weapon in this list (every BR_DB entry's p[7] is
      // null) and has nothing to do with rendering — per the community modding guide, a part can
      // sit there purely to apply its stats a second time with no visual change. Opt-in and
      // clearly labeled, since it can't be verified against the live game from here.
      var stackAcc2 = h('input', { type: 'checkbox' });
      var btns = h('div', { class: 'row' }, h('label', { text: 'Deliver as' }), dest, missionSel,
        h('label', { text: 'Stack barrel into Acc. 2', title: 'Also places the off-brand barrel part into the unused Accessory 2 slot, which some community guides report still applies its stat bonus a second time with no visual change. Unverified against the live game — opt-in only.' }), stackAcc2,
        h('button', { class: 'b s', text: 'Build', onclick: function () {
          try {
            var rc = entry.rc;
            if (stackAcc2.checked) { rc = { t: rc.t, b: rc.b, m: rc.m, p: rc.p.slice() }; rc.p[7] = rc.p[2]; }
            var ser = gunSerial(rc, lvl.v, 0), code = codeOf(ser);
            out.textContent = '';
            var ta = h('textarea', { rows: 2, readonly: 'readonly', style: 'width:100%;margin:6px 0' }); ta.value = code; out.appendChild(ta);
            var abtns = h('div', { class: 'row' });
            var addLabel = dest.value === 'reward' ? 'Add as mission reward' : (dest.value === 'bank' ? 'Add to bank' : 'Add to backpack');
            abtns.appendChild(h('button', { class: 'b', text: addLabel, onclick: function () {
              if (S.kind !== 'save') { toast('Open a save on the Files tab first'); return; }
              try {
                if (dest.value === 'reward') {
                  if (!missionSel.value) { toast('No completed mission found in this save to attach the reward to — pick Backpack or Bank instead.', 5000); return; }
                  var parts = missionSel.value.split('\u0000'), ptIndex = Number(parts[0]), missionName = parts[1];
                  addMissionRewardItem(ser, ptIndex, missionName);
                  toast('Added ' + entry.name + ' (level ' + lvl.v + ') as a pending reward for "' + missionName + '"');
                } else {
                  addSerial(ser, dest.value);
                  toast('Added ' + entry.name + ' (level ' + lvl.v + ')' + (dest.value === 'bank' ? ' to the bank' : ' to the backpack'));
                }
              } catch (e) { toast('Could not add: ' + e.message, 5000); }
            } }));
            abtns.appendChild(h('button', { class: 'b s', text: 'Copy code', onclick: function () { copyText(code); } }));
            out.appendChild(abtns);
          } catch (e) { out.textContent = ''; out.appendChild(h('div', { class: 'bad', text: 'Could not build: ' + e.message })); }
        } }));
      row.appendChild(btns); row.appendChild(out);
      card.appendChild(row);
    });
    c.appendChild(card);
  });
  c.appendChild(h('div', { class: 'card' }, h('h2', { text: 'About the delivery choice' }),
    h('div', { class: 'mu', text: '"Mission reward" writes the gun into this save\'s own MissionPlaythroughData → PendingMissionRewards → PackedWeaponRewards field (confirmed against Gibbed\'s real Borderlands2.ProtoBufFormats source) — the same mechanism the game itself uses to hand out quest-reward weapons, attached to one of your own already-completed missions. This is how Black Rarity/hybrid guns actually load correctly on console, per the real reward-item path rather than an approximation.' }),
    h('div', { class: 'mu', text: '"Backpack" puts the item straight into your weapon backpack slots — fine on PC, and "Bank" stores it in the shared bank instead; either works on PC but is not the real reward-item mechanism, so prefer "Mission reward" for console.' }),
    (completedMissions.length ? null : h('div', { class: 'mu warn', text: 'No completed mission was found in the currently open save, so "Mission reward" has nothing to attach to yet — open a save with at least one finished mission, or use Backpack/Bank instead.' }))));
  c.appendChild(h('div', { class: 'card' }, h('h2', { text: 'What actually makes a weapon "black"' }),
    h('div', { class: 'mu', text: 'Confirmed this session against a real community modding guide (se7ensins "Learn BL2 Modding in 15 mins"), not assumed: a Body from a manufacturer that doesn\'t match the weapon\'s Type/Balance/Manufacturer is the primary historical trigger — not the barrel. A mismatched legendary/unique Barrel triggers it too (what every entry below uses, since it\'s the single simplest part to swap). A part from a different weapon type entirely never renders but still applies its stats. A Material from a different manufacturer or weapon type triggers it; a different material *grade* (even Legendary-grade material on a lower-rarity base) does not. And using Accessory #2 at all is its own separate trigger, whatever part goes there — most weapon types have no native second accessory slot.' }),
    h('div', { class: 'mu', text: 'The same source documents Elemental, Accessory #1 and Accessory #2 as fully "silent" slots: a part placed there with the wrong type for that slot shows no visual change at all, but its stat bonuses are still reported to apply. The "Stack barrel into Acc. 2" checkbox above puts the same off-brand barrel into that otherwise-empty slot on that basis — it\'s a documented community technique, not something verified against a live copy of the game from here, so treat the doubled effect as reported rather than guaranteed.' })));
  return c;
}

/* ---------- shell ---------- */
var TABS = [['files', '📂', 'Files'], ['profile', '👤', 'Profile'], ['save', '💾', 'Save'], ['guns', '🔫', 'Guns'], ['build', '🛠', 'Build'], ['black', '⚫', 'Black']];
function renderNav() {
  var n = $('#nav'); n.textContent = '';
  TABS.forEach(function (t) { n.appendChild(h('button', { class: S.tab === t[0] ? 'on' : '', onclick: function () { S.tab = t[0]; render(); window.scrollTo(0, 0); } }, h('span', { class: 'i', text: t[1] }), t[2])); });
}
function needFile(kind) { return h('div', { class: 'card' }, h('h2', { text: kind === 'save' ? 'Save editor' : 'Profile editor' }), h('div', { class: 'mu', text: 'Open a ' + (kind === 'save' ? 'save (.sav)' : 'profile (profile.bin)') + ' on the Files tab first.' }), h('div', { class: 'row' }, h('button', { class: 'b', text: 'Choose file…', onclick: pick }))); }
function render() {
  renderNav(); var m = $('#main'); m.textContent = '';
  try {
    if (S.tab === 'files') m.appendChild(viewFiles());
    else if (S.tab === 'profile') m.appendChild(S.kind === 'profile' ? viewProfile() : needFile('profile'));
    else if (S.tab === 'save') m.appendChild(S.kind === 'save' ? viewSave() : needFile('save'));
    else if (S.tab === 'guns') m.appendChild(viewGuns());
    else if (S.tab === 'build') m.appendChild(viewBuild());
    else m.appendChild(viewBlackRarity());
  } catch (e) { m.appendChild(h('div', { class: 'card bad', text: 'UI error: ' + e.message })); console.error(e); }
  fileLine();
}
window.__BL2 = { BS: BS, setType: setType, pickDefaults: pickDefaults, buildSerial: buildSerial, loadSerial: loadSerialIntoBuilder, slotList: slotList, S: S, open: openBytes, render: render, describe: describe };
render();


/* ---------- apocalyptech-compatible JSON import/export, missions, challenges ----------
 * SAVE_STRUCTURE below is a field-for-field JS port of AppBL2.create_save_structure()
 * from apocalyptech/borderlands2 (github.com/apocalyptech/borderlands2, borderlands/bl2.py),
 * an independent, actively maintained BL2 save editor with its own JSON export format.
 * Porting that exact structure -- rather than inventing our own -- means JSON exported here
 * uses the same field names as that project's `--output json`, and the two are at least
 * partially interchangeable/diffable.
 *
 * Known, stated limitation (not guessed around): item/weapon/bank "data" sub-fields are
 * apocalyptech's own {set, level, parts:[{lib,asset}]} bit-decomposed item representation,
 * built from item_header_sizes/item_sizes tables in their bl2_data.py that haven't been
 * pulled into this toolkit. Decomposing those without those verified tables would mean
 * guessing bit widths -- exactly what this project avoids. So here those fields round-trip
 * losslessly as raw base64 ("_base64") instead: importing/exporting here never corrupts an
 * item, but editing individual item parts via this JSON isn't supported -- use the Guns tab.
 */
var BLACK_MARKET_KEYS = ['rifle', 'pistol', 'launcher', 'shotgun', 'smg', 'sniper', 'grenade', 'backpack', 'bank'];
var SAVE_STRUCTURE = {
  1: 'class', 2: 'level', 3: 'experience', 4: 'skill_points',
  6: ['currency', true, 'packed0'],
  7: 'playthroughs_completed',
  8: ['skills', true, { 1: 'name', 2: 'level', 3: 'unknown3', 4: 'unknown4' }],
  11: ['resources', true, { 1: 'resource', 2: 'pool', 3: ['amount', false, 'float32'], 4: 'level' }],
  13: ['sizes', false, { 1: 'inventory', 2: 'weapon_slots', 3: 'weapon_slots_shown' }],
  15: ['stats', false, 'challenges'],
  16: ['active_fast_travel', true, null],
  17: 'last_fast_travel',
  18: ['missions', true, { 1: 'playthrough', 2: 'active', 3: ['data', true, {
    1: 'name', 2: 'status', 3: 'is_from_dlc', 4: 'dlc_id', 5: ['unknown5', false, 'bytesArr'],
    6: 'unknown6', 7: ['unknown7', false, 'bytesArr'], 8: 'unknown8', 9: 'unknown9', 10: 'unknown10', 11: 'level'
  }] }],
  19: ['appearance', false, {
    1: 'name', 2: ['color1', false, { 1: 'a', 2: 'r', 3: 'g', 4: 'b' }],
    3: ['color2', false, { 1: 'a', 2: 'r', 3: 'g', 4: 'b' }], 4: ['color3', false, { 1: 'a', 2: 'r', 3: 'g', 4: 'b' }]
  }],
  20: 'save_game_id', 21: 'mission_number',
  23: ['unlocks', false, 'bytesArr'], 24: ['unlock_notifications', false, 'bytesArr'],
  25: 'time_played', 26: 'save_timestamp',
  29: ['game_stages', true, { 1: 'name', 2: 'level', 3: 'is_from_dlc', 4: 'dlc_id', 5: 'playthrough' }],
  30: ['areas', true, { 1: 'name', 2: 'unknown2' }],
  34: ['id', false, { 1: ['a', false, 'fixed32raw'], 2: ['b', false, 'fixed32raw'], 3: ['c', false, 'fixed32raw'], 4: ['d', false, 'fixed32raw'] }],
  35: ['wearing', true, null],
  36: ['black_market', false, 'blackmarket'],
  37: 'active_mission',
  38: ['challenges', true, { 1: 'name', 2: 'is_from_dlc', 3: 'dlc_id' }],
  41: ['bank', true, { 1: ['data', false, 'itemraw'] }],
  43: ['lockouts', true, { 1: 'name', 2: 'time', 3: 'is_from_dlc', 4: 'dlc_id' }],
  46: ['explored_areas', true, null],
  49: 'active_playthrough',
  53: ['items', true, { 1: ['data', false, 'itemraw'], 2: 'unknown2', 3: 'is_equipped', 4: 'star' }],
  54: ['weapons', true, { 1: ['data', false, 'itemraw'], 2: 'slot', 3: 'star', 4: 'unknown4' }],
  55: 'stats_bonuses_disabled', 56: 'bank_size'
};
function b64ToBytes(s) { var bin = atob(s), out = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
function strToBytes(s) { var out = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xFF; return out; }
function scalarOf(e) {
  if (e.wt === 0) { var n = e.v; return (n <= 9007199254740991n && n >= 0n) ? Number(n) : n.toString(); }
  if (e.wt === 1) { var v8 = new DataView(e.data.buffer, e.data.byteOffset, 8).getBigUint64(0, true); return (v8 <= 9007199254740991n) ? Number(v8) : v8.toString(); }
  if (e.wt === 5) return new DataView(e.data.buffer, e.data.byteOffset, 4).getUint32(0, true);
  var s = ''; for (var i = 0; i < e.data.length; i++) s += String.fromCharCode(e.data[i]); return s;
}
function isOverflowIntString(v) {
  // Mirrors scalarOf's own overflow threshold exactly, so a digit-only string is only
  // treated as a stringified wt0/wt1 integer (not a genuine wt2 text field, e.g.
  // save_timestamp, which can also be all-digits but stays well under this bound).
  if (typeof v !== 'string' || !/^[0-9]+$/.test(v)) return false;
  try { return BigInt(v) > 9007199254740991n; } catch (e) { return false; }
}
function unpackVarints(data) { var out = [], p = 0; while (p < data.length) { var r = B.readVar(data, p); out.push(Number(r[0])); p = r[1]; } return out; }
function isPlatformBE() { return (B.PLATFORMS[S.platform] || {}).endian === 'be'; }
function decodeChallengeStats(data) {
  var le = !isPlatformBE(), dv = new DataView(data.buffer, data.byteOffset, data.length);
  var unknown = dv.getInt32(0, le), sizeInBytes = dv.getUint32(4, le), numChallenges = dv.getUint16(8, le);
  if (sizeInBytes + 8 !== data.length) throw new Error('challenge stats size mismatch');
  if (numChallenges * 12 !== sizeInBytes - 2) throw new Error('challenge stats count mismatch');
  var out = [];
  for (var i = 0; i < numChallenges; i++) {
    var off = 10 + i * 12;
    out.push({ id: dv.getUint16(off, le), first_one: dv.getUint8(off + 2), total_value: dv.getUint32(off + 3, le), second_one: dv.getUint8(off + 7), previous_value: dv.getUint32(off + 8, le) });
  }
  return { unknown: unknown, challenges: out };
}
function encodeChallengeStats(obj) {
  var le = !isPlatformBE(), list = obj.challenges || [];
  var buf = new Uint8Array(10 + list.length * 12), dv = new DataView(buf.buffer);
  dv.setInt32(0, obj.unknown || 0, le); dv.setUint32(4, list.length * 12 + 2, le); dv.setUint16(8, list.length, le);
  list.forEach(function (c, i) {
    var off = 10 + i * 12;
    dv.setUint16(off, c.id, le); dv.setUint8(off + 2, c.first_one); dv.setUint32(off + 3, c.total_value, le);
    dv.setUint8(off + 7, c.second_one); dv.setUint32(off + 8, c.previous_value, le);
  });
  return buf;
}
function decodeBlackMarket(data) { var vals = unpackVarints(data), obj = {}; BLACK_MARKET_KEYS.forEach(function (k, i) { if (i < vals.length) obj[k] = vals[i]; }); return obj; }
function encodeBlackMarket(obj) { var o = []; BLACK_MARKET_KEYS.forEach(function (k) { if (obj[k] !== undefined) B.writeVar(BigInt(Math.trunc(obj[k])), o); }); return Uint8Array.from(o); }
function applyStructureFromMsg(M, struct) {
  var byNum = {};
  M.entries.forEach(function (e) { (byNum[e.n] = byNum[e.n] || []).push(e); });
  var fields = {}, raw = {};
  Object.keys(byNum).forEach(function (k) {
    var n = Number(k), data = byNum[k], mapping = struct[n];
    if (mapping === undefined) { raw[n] = data.map(function (e) { return [e.wt, e.wt === 2 ? Array.from(e.data) : scalarOf(e)]; }); return; }
    if (typeof mapping === 'string') { fields[mapping] = scalarOf(data[0]); return; }
    var name = mapping[0], repeated = mapping[1], child = mapping[2];
    if (child === null || child === undefined) { var vals = data.map(scalarOf); fields[name] = repeated ? vals : vals[0]; }
    else if (child === 'packed0') { fields[name] = unpackVarints(data[0].data); }
    else if (child === 'fixed32raw') { var v2 = data.map(function (e) { return new DataView(e.data.buffer, e.data.byteOffset, 4).getUint32(0, true); }); fields[name] = repeated ? v2 : v2[0]; }
    else if (child === 'float32') { var v3 = data.map(function (e) { return new DataView(e.data.buffer, e.data.byteOffset, 4).getFloat32(0, true); }); fields[name] = repeated ? v3 : v3[0]; }
    else if (child === 'bytesArr') { var v4 = data.map(function (e) { return Array.from(e.data); }); fields[name] = repeated ? v4 : v4[0]; }
    else if (child === 'challenges') { fields[name] = decodeChallengeStats(data[0].data); }
    else if (child === 'blackmarket') { fields[name] = decodeBlackMarket(data[0].data); }
    else if (child === 'itemraw') { var v5 = data.map(function (e) { return { _base64: b64(e.data) }; }); fields[name] = repeated ? v5 : v5[0]; }
    else { var v6 = data.map(function (e) { return applyStructureFromMsg(M.sub(e), child); }); fields[name] = repeated ? v6 : v6[0]; }
  });
  if (Object.keys(raw).length) fields._raw = raw;
  return fields;
}
function invertStructure(struct) {
  var inv = {};
  Object.keys(struct).forEach(function (k) {
    var num = Number(k), v = struct[num];
    if (Array.isArray(v)) {
      var name = v[0], repeated = v[1], child = v[2];
      inv[name] = (child !== null && typeof child === 'object') ? [num, repeated, invertStructure(child)] : [num, repeated, child];
    } else { inv[v] = num; }
  });
  return inv;
}
function writeProtobufValue(wt, value) {
  if (wt === 0) { var o = []; B.writeVar(value, o); return Uint8Array.from(o); }
  if (wt === 1) { var d8 = new Uint8Array(8); new DataView(d8.buffer).setBigUint64(0, BigInt(value), true); return d8; }
  if (wt === 5) { if (value instanceof Uint8Array) return value; var d4 = new Uint8Array(4); new DataView(d4.buffer).setUint32(0, Number(value) >>> 0, true); return d4; }
  var lo = []; B.writeVar(value.length, lo); return B.concat([Uint8Array.from(lo), value]);
}
function writeFieldsDict(d) {
  var parts = [];
  Object.keys(d).map(Number).sort(function (a, b) { return a - b; }).forEach(function (key) {
    d[key].forEach(function (pair) {
      var wt = pair[0], value = pair[1];
      if (value && value.__sub) { value = writeFieldsDict(value.dict); wt = 2; }
      var tagArr = []; B.writeVar((BigInt(key) << 3n) | BigInt(wt), tagArr);
      parts.push(Uint8Array.from(tagArr)); parts.push(writeProtobufValue(wt, value));
    });
  });
  return B.concat(parts);
}
function buildFieldsDictFromJson(obj, inv) {
  var result = {};
  if (obj._raw) {
    Object.keys(obj._raw).forEach(function (k) {
      result[Number(k)] = obj._raw[k].map(function (pair) {
        var wt = pair[0], v = pair[1];
        if (wt === 2) return [2, Uint8Array.from(v)];
        if (wt === 1) return [1, BigInt(v)];
        if (wt === 5) return [5, Number(v)];
        return [0, BigInt(typeof v === 'string' ? v : Math.trunc(v))];
      });
    });
  }
  Object.keys(obj).forEach(function (k) {
    if (k === '_raw') return;
    var mapping = inv[k]; if (mapping === undefined) throw new Error('Unknown key "' + k + '" in JSON');
    var value = obj[k];
    if (typeof mapping === 'number') {
      var isNumStr0 = isOverflowIntString(value);
      var wt0 = (typeof value === 'string' && !isNumStr0) ? 2 : 0;
      result[mapping] = [[wt0, wt0 === 2 ? strToBytes(value) : BigInt(isNumStr0 ? value : Math.trunc(value))]];
      return;
    }
    var key = mapping[0], repeated = mapping[1], child = mapping[2];
    if (child === null || child === undefined) {
      var list0 = repeated ? value : [value];
      result[key] = list0.map(function (v) { var isNumStr = isOverflowIntString(v); var wt = (typeof v === 'string' && !isNumStr) ? 2 : 0; return [wt, wt === 2 ? strToBytes(v) : BigInt(isNumStr ? v : Math.trunc(v))]; });
    } else if (child === 'packed0') {
      var o = []; value.forEach(function (v) { B.writeVar(BigInt(Math.trunc(v)), o); });
      result[key] = [[2, Uint8Array.from(o)]];
    } else if (child === 'fixed32raw') {
      result[key] = [[5, Number(value)]];
    } else if (child === 'float32') {
      var list1 = repeated ? value : [value];
      result[key] = list1.map(function (v) { var d = new Uint8Array(4); new DataView(d.buffer).setFloat32(0, Number(v), true); return [5, d]; });
    } else if (child === 'bytesArr') {
      var list2 = repeated ? value : [value];
      result[key] = list2.map(function (v) { return [2, Uint8Array.from(v)]; });
    } else if (child === 'challenges') {
      result[key] = [[2, encodeChallengeStats(value)]];
    } else if (child === 'blackmarket') {
      result[key] = [[2, encodeBlackMarket(value)]];
    } else if (child === 'itemraw') {
      var list3 = repeated ? value : [value];
      result[key] = list3.map(function (v) { return [2, b64ToBytes(v._base64)]; });
    } else {
      var list4 = repeated ? value : [value];
      result[key] = list4.map(function (v) { return [2, { __sub: true, dict: buildFieldsDictFromJson(v, child) }]; });
    }
  });
  return result;
}
function numInput(val, onchange) {
  var i = h('input', { type: 'number', value: val, style: 'width:80px' });
  i.addEventListener('change', function () { onchange(Number(i.value)); });
  return i;
}
function missionsPanel(M) {
  var entries = M.all(18), body = h('div');
  entries.forEach(function (e) {
    var sub = M.sub(e), active = sub.first(2);
    var pBox = h('div', { class: 'card', style: 'margin:6px 0' },
      h('div', { class: 'mu', text: 'Playthrough ' + sub.int(1) + (active && active.wt === 0 ? ', active mission index ' + Number(BigInt.asIntN(32, active.v)) : '') }));
    sub.all(3).forEach(function (me) {
      var md = sub.sub(me), name = tail(md.str(1)) || '(unnamed)';
      pBox.appendChild(h('div', { class: 'row' },
        h('label', { text: name }),
        h('span', { class: 'mu', text: 'status' }), numInput(md.int(2), function (v) { md.setInt(2, Math.round(v)); dirty(); }),
        h('span', { class: 'mu', text: 'level' }), numInput(md.int(11), function (v) { md.setInt(11, Math.round(v)); dirty(); })));
    });
    body.appendChild(pBox);
  });
  var open = false, wrap = h('div'), btn = h('button', {
    class: 'b s', text: 'Show missions (' + entries.length + ')', onclick: function () {
      open = !open; wrap.textContent = ''; btn.textContent = open ? 'Hide missions' : 'Show missions (' + entries.length + ')';
      if (open) wrap.appendChild(body);
    }
  });
  return h('div', { class: 'card' }, h('h2', { text: 'Missions' }),
    h('div', { class: 'mu', text: "Field numbers (playthrough/active/name/status/dlc/level) are verified against apocalyptech/borderlands2's save structure. The status code's in-game meaning isn't independently re-verified here, so it's left as a plain editable number rather than a guessed label." }),
    btn, wrap);
}
function challengesPanel(M) {
  var listEntries = M.all(38), statsEntry = M.first(15), stats = null;
  try { stats = statsEntry ? decodeChallengeStats(statsEntry.data) : null; } catch (e) { stats = null; }
  var body = h('div', { class: 'mu', text: listEntries.length + ' challenge-category record(s) (field 38); ' + (stats ? stats.challenges.length + ' challenge progress record(s) (field 15)' : 'no decodable challenge-progress data found') });
  if (stats) {
    var t = h('table');
    t.appendChild(h('tr', null, h('th', { text: 'id' }), h('th', { text: 'current progress' }), h('th', { text: 'lifetime total' }), h('th', { text: 'post-reset baseline' })));
    stats.challenges.forEach(function (c) {
      var cur = numInput(c.total_value - c.previous_value, function (v) {
        c.total_value = Math.max(0, Math.round(v)) + c.previous_value;
        try { statsEntry.data = encodeChallengeStats(stats); statsEntry.raw = B.encEntry(statsEntry); dirty(); }
        catch (er) { toast('Could not re-encode challenge stats: ' + er.message); }
      });
      t.appendChild(h('tr', null, h('td', { text: String(c.id) }), h('td', null, cur), h('td', { class: 'mu', text: String(c.total_value) }), h('td', { class: 'mu', text: String(c.previous_value) })));
    });
    body = h('div', null, body, t);
  }
  var open = false, wrap = h('div'), btn = h('button', { class: 'b s', text: 'Show challenges', onclick: function () { open = !open; wrap.textContent = ''; btn.textContent = open ? 'Hide challenges' : 'Show challenges'; if (open) wrap.appendChild(body); } });
  return h('div', { class: 'card' }, h('h2', { text: 'Challenges' }),
    h('div', { class: 'mu', text: "Binary layout of field 15 (packed challenge stats) is verified against apocalyptech/borderlands2's challenges.py. Challenge IDs aren't matched to names here (that needs their full challenge-ID database, not yet pulled in), so challenges are listed by numeric ID. \"Current progress\" = lifetime total minus the post-reset baseline, matching how the game displays it." }),
    btn, wrap);
}
function jsonPanel(M) {
  var exportBtn = h('button', {
    class: 'b s', text: 'Export JSON (apocalyptech-compatible)', onclick: function () {
      try {
        var text = JSON.stringify(applyStructureFromMsg(M, SAVE_STRUCTURE), null, 4);
        var a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: (S.name.replace(/\.[^.]*$/, '') || 'save') + '.json' });
        document.body.appendChild(a); a.click(); a.remove(); toast('Exported JSON');
      } catch (e) { toast('Export failed: ' + e.message, 6000); }
    }
  });
  var fileInp = h('input', { type: 'file', accept: '.json', style: 'display:none' });
  var importBtn = h('button', { class: 'b s', text: 'Import JSON', onclick: function () { fileInp.value = ''; fileInp.click(); } });
  fileInp.addEventListener('change', function (ev) {
    var f = ev.target.files[0]; if (!f) return;
    var r = new FileReader();
    r.onload = function () {
      try {
        var obj = JSON.parse(r.result);
        var bytes = writeFieldsDict(buildFieldsDictFromJson(obj, invertStructure(SAVE_STRUCTURE)));
        var newMsg = B.pbParse(bytes);
        if (!B.eq(B.pbSer(newMsg), bytes)) throw new Error('internal re-serialization check failed');
        S.save.msg = newMsg; dirty(); render(); toast('Imported JSON');
      } catch (e) { toast('Import failed: ' + e.message, 6000); }
    };
    r.readAsText(f);
  });
  return h('div', { class: 'card' }, h('h2', { text: 'JSON import/export' }),
    h('div', { class: 'mu', text: "Uses the same field names as apocalyptech/borderlands2's own `--output json`, so it can be hand-edited or diffed against that tool's output. Known gap: item/weapon/bank entries round-trip losslessly but as raw base64 (\"_base64\") rather than that project's decomposed {set, level, parts} item fields -- edit items on the Guns tab instead." }),
    h('div', { class: 'row' }, exportBtn, importBtn, fileInp));
}

/* ---------- Advanced: raw save-field browser/editor ----------
 * Every named field above (level, xp, currency, ammo, items...) is a thin,
 * hand-verified view over specific protobuf field numbers in the save
 * message. Lots of real in-game state (challenges, missions, fast-travel
 * unlocks, echo logs, vehicle customization, and anything future patches
 * add) lives in fields nobody has named here yet. Rather than guess at
 * those field numbers and risk writing a wrong value into a save, this
 * gives direct, reliable access to literally every field the protobuf
 * parser already decoded correctly — view it, edit it, add new ones,
 * recurse into sub-messages. No community BL2 tool exposes this. */
// Field map cross-checked against apocalyptech/borderlands2's create_save_structure()
// (github.com/apocalyptech/borderlands2, borderlands/bl2.py) -- an independent, long-
// maintained reference tool. Every field number below that this toolkit didn't already
// have verified (level/xp/currency/items/etc. were already confirmed and match exactly)
// came from that source, not a guess: missions, fast travel, challenges, appearance,
// game stages, areas, lockouts, unlocks. Status/value *meanings* inside some of these
// (e.g. the numeric mission status code) aren't independently re-verified here, so
// they're exposed as raw editable numbers rather than translated into a guessed label.
var FIELD_NAME_TREE = {
  1: { name: 'class' }, 2: { name: 'level' }, 3: { name: 'xp' }, 4: { name: 'unspent skill points' },
  6: { name: 'currency (packed)' }, 7: { name: 'playthroughs completed' },
  11: { name: 'ammo pool' }, 13: { name: 'backpack slot info' },
  15: { name: 'challenge stats (packed, see apocalyptech/borderlands2 challenges.py for the exact bit layout)' },
  16: { name: 'active fast travel station' }, 17: { name: 'last fast travel station' },
  18: {
    name: 'mission', children: {
      1: { name: 'playthrough' }, 2: { name: 'active' },
      3: { name: 'mission data', children: { 1: { name: 'name' }, 2: { name: 'status' }, 3: { name: 'is from DLC' }, 4: { name: 'dlc id' }, 11: { name: 'level' } } }
    }
  },
  19: { name: 'appearance', children: { 1: { name: 'name' }, 2: { name: 'color1' }, 3: { name: 'color2' }, 4: { name: 'color3' } } },
  21: { name: 'mission number' },
  23: { name: 'unlocks (raw bytes bitmask)' }, 24: { name: 'unlock notifications (raw bytes)' },
  29: { name: 'game stage', children: { 1: { name: 'name' }, 2: { name: 'level' }, 3: { name: 'is from DLC' }, 4: { name: 'dlc id' }, 5: { name: 'playthrough' } } },
  30: { name: 'area', children: { 1: { name: 'name' }, 2: { name: 'unknown' } } },
  35: { name: 'wearing' }, 36: { name: 'black market' }, 37: { name: 'active mission' },
  38: { name: 'challenge unlocked', children: { 1: { name: 'name' }, 2: { name: 'is from DLC' }, 3: { name: 'dlc id' } } },
  41: { name: 'bank item' },
  43: { name: 'lockout', children: { 1: { name: 'name' }, 2: { name: 'time' }, 3: { name: 'is from DLC' }, 4: { name: 'dlc id' } } },
  46: { name: 'explored areas (raw bytes)' }, 49: { name: 'current playthrough' },
  53: { name: 'item' }, 54: { name: 'weapon' }, 55: { name: 'stats bonuses disabled' }, 56: { name: 'bank slots' }
};
function treeNode(path) {
  var node = { children: FIELD_NAME_TREE };
  for (var i = 0; i < path.length; i++) { node = node.children && node.children[path[i]]; if (!node) return null; }
  return node;
}
function hexToBytes(s) {
  s = String(s).replace(/[^0-9a-fA-F]/g, ''); if (s.length % 2) s = '0' + s;
  var b = new Uint8Array(s.length / 2); for (var i = 0; i < b.length; i++) b[i] = parseInt(s.substr(i * 2, 2), 16);
  return b;
}
function wtLabel(wt) { return wt === 0 ? 'varint' : wt === 1 ? 'fixed64' : wt === 2 ? 'bytes / message' : wt === 5 ? 'fixed32' : ('wire-type ' + wt); }
function tryUtf8(data) { try { var s = new TextDecoder('utf-8', { fatal: true }).decode(data); if (s.length && /^[\x09\x0a\x0d\x20-\x7e]*$/.test(s)) return s; } catch (e) { } return null; }
function refreshRaw(e) { e.raw = B.encEntry(e); }
function rawValueCell(e, onchange) {
  if (e.wt === 0) {
    var wrap = h('div');
    var inp = h('input', { type: 'number', step: '1', value: Number(BigInt.asIntN(64, e.v)), style: 'width:140px;padding:5px' });
    inp.addEventListener('change', function () {
      try { e.v = BigInt.asUintN(64, BigInt(Math.trunc(Number(inp.value)))); refreshRaw(e); onchange(); }
      catch (er) { toast('Bad number: ' + er.message); }
    });
    wrap.appendChild(inp);
    wrap.appendChild(h('div', { class: 'mu', style: 'font-size:11px', text: 'exact: ' + BigInt.asIntN(64, e.v).toString() }));
    return wrap;
  }
  if (e.wt === 1 || e.wt === 5) {
    var hx = h('input', { value: B.hex(e.data), style: 'width:' + (e.data.length * 2 * 9 + 20) + 'px;max-width:220px;padding:5px;font-family:monospace' });
    hx.addEventListener('change', function () {
      try { var nb = hexToBytes(hx.value); if (nb.length !== e.data.length) throw new Error('must be exactly ' + (e.data.length * 2) + ' hex chars'); e.data = nb; refreshRaw(e); onchange(); }
      catch (er) { toast('Bad hex: ' + er.message); hx.value = B.hex(e.data); }
    });
    return hx;
  }
  // wt 2: string, bytes, or (lazily) sub-message — edit as text if it decodes cleanly as printable UTF-8, else hex
  var asText = tryUtf8(e.data);
  var ta = h('textarea', { rows: 1, style: 'width:280px;font-family:monospace;font-size:12px', value: asText !== null ? asText : B.hex(e.data) });
  var mode = h('div', { class: 'mu', style: 'font-size:11px', text: (asText !== null ? 'text' : 'hex') + ' · ' + e.data.length + ' bytes' });
  ta.addEventListener('change', function () {
    try {
      e.data = (asText !== null && !/^[0-9a-fA-F\s]+$/.test(ta.value)) ? new TextEncoder().encode(ta.value) : hexToBytes(ta.value) ;
      delete e.sub; refreshRaw(e); onchange();
    } catch (er) { toast('Bad value: ' + er.message); }
  });
  return h('div', null, ta, mode);
}
// Friendly-name hints for a few raw leaf fields, sourced from the real Gibbed data dumps (GB) --
// purely informational labels next to the still-raw, still-editable value; never changes what's
// stored. Only wired where the mapping was verified against real save bytes (see data_gibbed.js's
// generating script): mission codenames (field 18.3.1) directly match GB.missions' keys, and the
// fast-travel station fields (16, repeated/discovered; 17, last-used) store the bare resource_name
// string, confirmed by decoding real saves and checking every value resolves through
// GB.travelStationsByResourceName. "dlc id" fields are deliberately left unmapped: nothing
// independently confirms whether they index Downloadable Packages.json or Downloadable
// Contents.json, and a wrong label would be worse than none.
function rawFriendlyHint(fullPath, e) {
  if (e.wt !== 2) return null;
  var key = fullPath.join('.');
  var text = tryUtf8(e.data);
  if (text == null) return null;
  if (key === '18.3.1' && GB.missions && GB.missions[text]) return GB.missions[text].name;
  if ((key === '16' || key === '17') && GB.travelStationsByResourceName && GB.travelStationsByResourceName[text]) return GB.travelStationsByResourceName[text];
  return null;
}
function rawTable(M, path) {
  path = path || [];
  var t = h('table');
  t.appendChild(h('tr', null, h('th', { text: '#' }), h('th', { text: 'name' }), h('th', { text: 'type' }), h('th', { text: 'value' }), h('th', { text: '' })));
  M.entries.slice().forEach(function (e) {
    var fullPath = path.concat([e.n]), node = treeNode(fullPath), nm = node ? node.name : '';
    var td5 = h('td');
    var hint = rawFriendlyHint(fullPath, e);
    var valCell = h('td', null, rawValueCell(e, dirty));
    if (hint) valCell.appendChild(h('div', { class: 'mu', style: 'font-size:11px', text: '↳ ' + hint }));
    var tr = h('tr', null, h('td', { text: String(e.n) }), h('td', { class: 'mu', text: nm || '—' }), h('td', { class: 'mu', text: wtLabel(e.wt) }),
      valCell, td5);
    if (e.wt === 2) {
      var expBtn = h('button', { class: 'b s sm', text: '▸ as message' });
      expBtn.addEventListener('click', function () {
        try {
          var sub = M.sub(e);
          var panel = h('div', { class: 'card', style: 'margin:6px 0 10px 18px;border-left:3px solid #456', text: '' });
          panel.appendChild(h('div', { class: 'mu', text: 'Sub-message of field ' + e.n + (nm ? ' (' + nm + ')' : '') + ' — ' + sub.entries.length + ' field(s)' }));
          panel.appendChild(rawTable(sub, path.concat([e.n])));
          panel.appendChild(h('button', { class: 'b s sm', text: 'Hide', onclick: function () { panel.remove(); } }));
          tr.insertAdjacentElement ? tr.parentNode.insertBefore(panel, tr.nextSibling) : t.appendChild(panel);
        } catch (er) { toast('Not a valid sub-message: ' + er.message); }
      });
      td5.appendChild(expBtn);
    }
    td5.appendChild(h('button', { class: 'b d sm', text: '✕', onclick: function () { if (confirm('Delete field ' + e.n + (nm ? ' (' + nm + ')' : '') + '? This cannot be undone except by re-opening the original file.')) { M.remove(e); dirty(); render(); } } }));
    t.appendChild(tr);
  });
  return t;
}
function addFieldForm(M, after) {
  var num = h('input', { type: 'number', min: 0, placeholder: 'field #', style: 'width:90px' });
  var wtSel = h('select', null, h('option', { value: '0', text: 'varint (int)' }), h('option', { value: '2', text: 'bytes / text' }), h('option', { value: '5', text: 'fixed32' }), h('option', { value: '1', text: 'fixed64' }));
  var val = h('input', { placeholder: 'value (number, text, or hex)', style: 'width:220px' });
  var btn = h('button', {
    class: 'b s sm', text: 'Add field', onclick: function () {
      try {
        var n = Math.round(Number(num.value)), wt = Number(wtSel.value); if (!(n >= 0)) throw new Error('field # required');
        var e = { n: n, wt: wt };
        if (wt === 0) e.v = BigInt.asUintN(64, BigInt(Math.trunc(Number(val.value) || 0)));
        else if (wt === 5) e.data = /^[0-9a-fA-F\s]+$/.test(val.value.trim()) && val.value.replace(/\s/g, '').length === 8 ? hexToBytes(val.value) : (function () { var d = new Uint8Array(4); new DataView(d.buffer).setFloat32(0, Number(val.value) || 0, true); return d; })();
        else if (wt === 1) e.data = /^[0-9a-fA-F\s]+$/.test(val.value.trim()) && val.value.replace(/\s/g, '').length === 16 ? hexToBytes(val.value) : (function () { var d = new Uint8Array(8); new DataView(d.buffer).setFloat64(0, Number(val.value) || 0, true); return d; })();
        else e.data = /^[0-9a-fA-F\s]{2,}$/.test(val.value.trim()) && val.value.replace(/\s/g, '').length % 2 === 0 ? hexToBytes(val.value) : new TextEncoder().encode(val.value);
        refreshRaw(e); M.entries.push(e); dirty(); render();
      } catch (er) { toast('Could not add field: ' + er.message); }
    }
  });
  return h('div', { class: 'row' }, h('label', { text: 'Add raw field' }), num, wtSel, val, btn);
}
// Read-only reference card for Gibbed's real "Developer Perks.json" dump -- the button-chain
// cheat codes Gearbox left in retail builds for dev/QA accounts (e.g. holding both triggers twice
// grants 10 free levels). Informational only, nothing here is written to the save.
function devPerksPanel() {
  var dp = GB.developerPerks;
  if (!dp || !dp.perks || !dp.perks.length) return null;
  var open = false;
  var body = h('div', { class: 'hide' });
  var btn = h('button', {
    class: 'b s sm', text: 'Show developer button-chain cheats (reference only)', onclick: function () {
      open = !open; body.classList.toggle('hide', !open);
    }
  });
  dp.perks.forEach(function (p) {
    body.appendChild(h('div', { class: 'row' },
      h('span', { class: 'tag', text: (p.button_chain || []).join(' → ').replace(/XboxTypeS_/g, '') }),
      h('span', { class: 'mu', text: p.command || '' })));
  });
  return h('div', { class: 'card' }, h('h2', { text: 'Developer perks' }),
    h('div', { class: 'mu', text: 'Button-chain cheat codes left in retail builds for Gearbox dev/QA accounts (' + dp.perks.length + ' known). Reference only -- not wired to any control.' }),
    btn, body);
}
function advancedRawPanel(M) {
  var open = false;
  var body = h('div');
  var btn = h('button', {
    class: 'b s', text: 'Show advanced: all raw save fields', onclick: function () {
      open = !open; body.textContent = '';
      btn.textContent = open ? 'Hide advanced fields' : 'Show advanced: all raw save fields';
      if (open) { body.appendChild(h('div', { class: 'mu', text: 'Every field the parser found, by number. Expand "bytes / message" fields to dig into challenges, missions, fast-travel unlocks, and anything else not named above.' })); body.appendChild(rawTable(M, [])); body.appendChild(addFieldForm(M)); }
    }
  });
  var dpPanel = devPerksPanel();
  return h('div', null, h('div', { class: 'card' }, h('h2', { text: 'Advanced' }), btn, body), dpPanel || h('div'));
}
})();
