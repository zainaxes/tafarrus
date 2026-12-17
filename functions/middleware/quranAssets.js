// Use only same-deployment assets. An SPA fallback can return HTML with status 200.
async function readAsset(env, file) {
  if (!env?.ASSETS) return null;
  try {
    const response = await env.ASSETS.fetch(new Request(
      'https://taffarus.com/tadabbur-data/surahs/' + file + '.json'
    ));
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

export async function quranCounts(env) {
  const counts = (await readAsset(env, 'manifest'))?.counts;
  return Array.isArray(counts) && counts.length === 114 &&
    counts.every(n => Number.isInteger(n) && n > 0 && n <= 286) &&
    counts.reduce((sum, n) => sum + n, 0) === 6236 ? counts : null;
}

export async function readSurah(env, number, count) {
  const data = await readAsset(env, number);
  if (data?.surah !== number || !Array.isArray(data.ayahs) || data.ayahs.length !== count) return [];
  return data.ayahs.map(({ a, ar, en, ur }) => ({
    ayah_number: a, text_uthmani: ar, text_en: en, text_ur: ur,
  }));
}
