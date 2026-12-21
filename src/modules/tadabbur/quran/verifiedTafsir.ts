import type { TafseerBlock } from './readerAlignment';

type Approval = { canonical_id: string; content_sha256: string; first?: string | null; last?: string | null };
type ApprovalPage = { edition_id:string; surah:number; entries:Approval[] };

export async function verifyTafsirPage(edition:string, surah:number, rows:Record<number,string>, page:ApprovalPage) {
  if (page?.edition_id!==edition || page.surah!==surah || !Array.isArray(page.entries)) {
    throw new Error('Mismatched Tafseer approvals');
  }
  const verified:TafseerBlock[] = [];
  for (const entry of page.entries) {
    const key = /^quran:([1-9]\d{0,2}):([1-9]\d{0,2})$/.exec(entry.canonical_id);
    if (!key || Number(key[1])!==surah) continue;
    const ayah = Number(key[2]);
    const text = rows[ayah];
    if (!text?.trim() || !/^[0-9a-f]{64}$/.test(entry.content_sha256)) continue;
    const first = Number(entry.first ?? ayah);
    const last = Number(entry.last ?? ayah);
    // One approval authorizes only its exact canonical ID. A shared range is a label.
    if (!Number.isInteger(first) || !Number.isInteger(last) || first<1 || first>ayah || last<ayah || last>286) continue;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    const sha = Array.from(new Uint8Array(digest), b=>b.toString(16).padStart(2,'0')).join('');
    if (sha===entry.content_sha256) verified.push({editionId:edition,surah,first,last,text,verified:true,approvedAyah:ayah});
  }
  return verified;
}

export async function loadApprovals(edition:string,surah:number,signal:AbortSignal):Promise<ApprovalPage> {
  const url = '/api/tadabbur/v2/tafsir?' + new URLSearchParams({edition_id:edition,surah:String(surah)});
  const cacheKey = 'tadabbur.approved.'+url;
  if (typeof navigator!=='undefined' && navigator.onLine===false) {
    const saved = globalThis.localStorage?.getItem(cacheKey);
    if (saved) return JSON.parse(saved);
  }
  const response = await fetch(url,{signal});
  if (!response.ok) throw new Error('Tafseer verification unavailable');
  const page:ApprovalPage = await response.json();
  if (page.edition_id!==edition || page.surah!==surah || !Array.isArray(page.entries)) throw new Error('Mismatched Tafseer response');
  try {
    globalThis.localStorage?.setItem(cacheKey,JSON.stringify(page));
  } catch {
    // Verification still works online when device storage is full or disabled.
  }
  return page;
}
