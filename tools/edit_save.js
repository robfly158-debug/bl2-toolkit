// Headless use of the BL2 Toolkit engine (web/core.js) to perform scripted
// save/profile edits without any browser.
//
// Usage:
//   node tools/edit_save.js detect <file>
//   node tools/edit_save.js save    <platform> <in-decrypted-save-file>    <out-file>
//   node tools/edit_save.js profile <in-decrypted-profile-file>            <out-file>
//
// "platform" is one of PC/X360/PS3/PSVita/Shield/Switch.
// Note: this never touches a console's own outer encryption/signature layer
// (e.g. PS4's) - that's a separate layer handled by your console save tool
// (Save Wizard, etc). This script only edits the BL2-specific inner format.

var fs = require('fs');
var BL2 = require('../web/core.js');

var mode = process.argv[2];

if (mode === 'detect') {
  var file = fs.readFileSync(process.argv[3]);
  var r = BL2.detectPlatform(new Uint8Array(file));
  console.log('Detected platform:', r.platform, '— raw size:', r.raw.length);
  process.exit(0);
}

if (mode === 'save') {
  var platform = process.argv[3];
  var inPath = process.argv[4];
  var outPath = process.argv[5];

  var file = new Uint8Array(fs.readFileSync(inPath));
  var raw = BL2.unwrapSave(file, platform);
  var M = BL2.pbParse(raw);

  var ammo = M.all(11);
  var changed = [];
  ammo.forEach(function (e) {
    var r = M.sub(e);
    var name = r.str(1);
    var before = r.float(3);
    r.setFloat(3, 999999);
    changed.push(name + ': ' + before + ' -> 999999');
  });

  var outRaw = BL2.pbSer(M);
  var wrapped = BL2.wrapSave(outRaw, platform);
  fs.writeFileSync(outPath, Buffer.from(wrapped));

  console.log('Ammo pools edited (' + changed.length + '):');
  changed.forEach(function (c) { console.log('  ' + c); });
  console.log('Wrote re-wrapped save to', outPath, '(' + wrapped.length + ' bytes)');
  process.exit(0);
}

if (mode === 'profile') {
  var inPath2 = process.argv[3];
  var outPath2 = process.argv[4];

  var pfile = new Uint8Array(fs.readFileSync(inPath2));
  var parsed = BL2.parseProfile(pfile);
  var entries = parsed.entries;

  function findEntry(id) { return entries.filter(function (e) { return e.id === id; })[0]; }

  [136, 137, 138].forEach(function (id) {
    var e = findEntry(id);
    if (e) { console.log('id ' + id + ': ' + e.value + ' -> 1000'); e.value = 1000; }
    else { console.log('id ' + id + ' not present in this profile'); }
  });

  var br = findEntry(143);
  if (br) {
    var vals = BL2.barDecode(br.value);
    var before = vals.slice();
    for (var i = 0; i < 14; i++) vals[i] = 1000;
    br.value = BL2.barEncode(vals);
    console.log('Badass Rank reward stats: ' + before.join(',') + ' -> all 1000');
  } else {
    console.log('id 143 (Badass Rank rewards) not present in this profile');
  }

  var outData = BL2.serializeProfile(entries);
  var wrapped = BL2.wrapProfile(outData);
  fs.writeFileSync(outPath2, Buffer.from(wrapped));
  console.log('Wrote re-wrapped profile to', outPath2, '(' + wrapped.length + ' bytes)');
  process.exit(0);
}

console.log('Usage: node tools/edit_save.js detect <file>');
console.log('   or: node tools/edit_save.js save <platform> <in> <out>');
console.log('   or: node tools/edit_save.js profile <in> <out>');
process.exit(1);
