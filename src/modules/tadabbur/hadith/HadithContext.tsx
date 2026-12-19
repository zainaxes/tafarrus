import React, { useEffect, useState } from 'react';
import type { HadithEntry } from './types';
import { buildCanonicalPackId } from './hadithI18nService';

const axes = {
  source_verified: 'Source',
  identity_verified: 'Identity',
  integrity_verified: 'Integrity',
  rights_verified: 'Rights',
  scholarly_reviewed: 'Scholarly review',
};

interface Commentary {
  canonical_id: string;
  edition_id: string;
  passport: Record<string, boolean>;
  commentary: string | null;
  links: { canonical_id: string; title: string; href: string }[];
}

export function HadithContext({ entry, edition }: { entry: HadithEntry; edition: string }) {
  const canonical = 'hadith:' + buildCanonicalPackId(entry.book_slug, entry.hadith_number);
  const [result, setResult] = useState<Commentary | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    setResult(null);
    const query = new URLSearchParams({ canonical_id: canonical, edition_id: edition });
    fetch('/api/tadabbur/v2/context?' + query, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Context unavailable');
        const value: Commentary = await response.json();
        if (value.canonical_id !== canonical || value.edition_id !== edition ||
            !value.passport || !Array.isArray(value.links)) throw new Error('Context mismatch');
        if (!controller.signal.aborted) setResult(value);
      }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [canonical, edition, retry]);

  const current = result?.canonical_id === canonical && result.edition_id === edition ? result : null;
  const verified = current && Object.keys(axes).every(axis => current.passport[axis] === true);
  return (
    <div style={{ overflowWrap: 'anywhere', lineHeight: 2 }}>
      <bdi>{entry.book_title_en} · {entry.hadith_number}</bdi>
      {failed ? <p role="status">Context unavailable. <button onClick={() => setRetry(v => v + 1)}>Retry</button></p>
        : !current ? <p>Loading context…</p>
        : <p dir="auto">{verified && current.commentary || 'No verified Sharh available for this narration.'}</p>}
      {verified && current.links.filter(link => /^\/(quran|hadith|fiqh)\//.test(link.href)).map(link =>
        <div key={link.canonical_id}><a href={link.href}>{link.title}</a></div>)}
      <h4>Content Passport</h4>
      {Object.entries(axes).map(([axis, label]) => (
        <div key={axis}>{label} · {current?.passport[axis] === true ? 'Verified' : 'Unconfirmed'}</div>
      ))}
    </div>
  );
}
