// Split the reader's existing licensed text for small server-side asset reads.
// Keep edition metadata and original strings intact. Write the manifest last.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const counts = require('./tadabbur/checker/quran_counts.json');
const { surahs, editions, version } = require('../public/tadabbur-data/quran-kanzuliman-all.json');

function buildQuranAssets(dist) {
  const folder = path.join(dist, 'tadabbur-data', 'surahs');
  fs.mkdirSync(folder, { recursive: true });
  assert.equal(surahs.length, 114);
  assert.equal(counts.reduce((total, n) => total + n, 0), 6236);
  for (const [i, { surah, ayahs }] of surahs.entries()) {
    assert.equal(surah, i + 1);
    assert.equal(ayahs.length, counts[i]);
    for (const [j, verse] of ayahs.entries()) {
      assert.equal(verse.a, j + 1);
      for (const lang of ['ar', 'en', 'ur']) assert.ok(verse[lang]?.trim());
    }
    fs.writeFileSync(path.join(folder, surah + '.json'), JSON.stringify({ version, editions, surah, ayahs }));
  }
  fs.writeFileSync(path.join(folder, 'manifest.json'), JSON.stringify({ version, counts }));
}
module.exports = { buildQuranAssets };
if (require.main === module) buildQuranAssets(path.resolve(__dirname, '../dist'));
