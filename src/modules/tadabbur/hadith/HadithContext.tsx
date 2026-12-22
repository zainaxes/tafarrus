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
      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--paper-ink)', marginBottom: 6 }}>
        <bdi>{entry.book_title_en} · #{entry.hadith_number}</bdi>
      </div>
      {failed ? (
        <p role="status" style={{ fontSize: 13, color: 'var(--paper-ink-muted)', margin: 0 }}>
          No Sharh available
        </p>
      ) : !current ? (
        <p style={{ fontSize: 13, color: 'var(--paper-ink-muted)', margin: 0 }}>
          Loading…
        </p>
      ) : verified && current.commentary ? (
        <p dir="auto" style={{ fontSize: 13.5, lineHeight: 2.0, margin: 0, color: 'var(--paper-ink)' }}>
          {current.commentary}
        </p>
      ) : (
        <p data-testid="hadith-sharh-empty" style={{ fontSize: 13, color: 'var(--paper-ink-muted)', margin: 0 }}>
          No Sharh available
        </p>
      )}
      {verified && current.links.filter(link => /^\/(quran|hadith|fiqh)\//.test(link.href)).map(link => (
        <div key={link.canonical_id} style={{ marginTop: 6 }}>
          <a href={link.href} style={{ color: 'var(--paper-accent)', fontSize: 13 }}>{link.title}</a>
        </div>
      ))}
    </div>
  );
}
