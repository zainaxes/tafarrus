import { mkdir, writeFile } from 'node:fs/promises';
import { fetchSupabaseJson } from '../functions/sitemaps/[part].js';

const env = {
  SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
  SUPABASE_ANON_KEY: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
};
for (const kind of ['books', 'tracks']) {
  const credit = kind === 'books' ? 'author_name' : 'reciter_name';
  const rows = [];
  for (;;) {
    const query = 'public_verified_' + kind + '?select=id,title,' + credit +
      '&order=id.asc&limit=1000&offset=' + rows.length;
    let result = await fetchSupabaseJson(env, query);
    if (!result.ok) result = await fetchSupabaseJson(env, query);
    if (!result.ok) throw Error('Failed to build public catalogue for ' + kind);
    rows.push(...result.data);
    if (result.data.length < 1000) break;
  }
  if (!rows.length || new Set(rows.map(x => x.id)).size !== rows.length) {
    throw Error('Empty or inconsistent catalogue for ' + kind);
  }
  if (kind === 'books') {
    const collator = new Intl.Collator('en', { numeric: true });
    rows.sort((a,b) => collator.compare(a.title, b.title) || a.id.localeCompare(b.id));
  }
  const dir = 'dist/catalogue-data/' + kind;
  await mkdir(dir, { recursive: true });
  for (let start = 0; start < rows.length; start += 200) {
    await writeFile(dir + '/' + (1 + start / 200) + '.json',
      JSON.stringify({ total: rows.length, items: rows.slice(start, start + 200) }));
  }
  console.log('Built public catalogue:', kind, rows.length);
}
