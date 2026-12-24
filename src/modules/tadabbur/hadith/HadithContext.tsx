import React, { useEffect, useState } from 'react';
import type { HadithEntry } from './types';
import { buildCanonicalPackId } from './hadithI18nService';
import { getLocalizedSharhStrings, resolveHadithApiUrl } from './hadithLocalization';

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

export function HadithContext({
  entry,
  edition,
  language = 'en',
}: {
  entry: HadithEntry;
  edition: string;
  language?: string;
}) {
  const canonical = 'hadith:' + buildCanonicalPackId(entry.book_slug, entry.hadith_number);
  const [result, setResult] = useState<Commentary | null>(null);
  const [failed, setFailed] = useState(false);
  const sharhStrings = getLocalizedSharhStrings(language);

  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    setResult(null);
    const query = new URLSearchParams({ canonical_id: canonical, edition_id: edition });
    fetch(resolveHadithApiUrl('/api/tadabbur/v2/context?' + query), {
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('Context unavailable');
        const value: Commentary = await response.json();
        if (
          value.canonical_id !== canonical ||
          value.edition_id !== edition ||
          !value.passport ||
          !Array.isArray(value.links)
        ) {
          throw new Error('Context mismatch');
        }
        if (!controller.signal.aborted) setResult(value);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [canonical, edition]);

  const current =
    result?.canonical_id === canonical && result.edition_id === edition ? result : null;
  const verified = current && Object.keys(axes).every((axis) => current.passport[axis] === true);
  const textFont = sharhStrings.isUrdu
    ? "'Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', 'Noto Naskh Arabic', serif"
    : undefined;
  const statusLineHeight = sharhStrings.isUrdu ? 2.4 : 1.7;

  return (
    <div
      dir={sharhStrings.dir}
      lang={language}
      style={{
        overflowWrap: 'anywhere',
        lineHeight: sharhStrings.isUrdu ? 2.4 : 1.9,
        fontFamily: textFont,
      }}
    >
      <div
        dir="auto"
        style={{
          fontSize: 12,
          fontWeight: 600,
          color: 'var(--paper-ink)',
          marginBottom: 6,
          lineHeight: 1.5,
        }}
      >
        <bdi>
          {entry.book_title_en} · #{entry.hadith_number}
        </bdi>
      </div>
      {failed ? (
        <p
          role="status"
          data-testid="hadith-sharh-empty"
          style={{
            fontSize: sharhStrings.isUrdu ? 14 : 13,
            lineHeight: statusLineHeight,
            color: 'var(--paper-ink-muted)',
            margin: 0,
          }}
        >
          {sharhStrings.unavailable}
        </p>
      ) : !current ? (
        <p
          style={{
            fontSize: sharhStrings.isUrdu ? 14 : 13,
            lineHeight: statusLineHeight,
            color: 'var(--paper-ink-muted)',
            margin: 0,
          }}
        >
          {sharhStrings.loading}
        </p>
      ) : verified && current.commentary ? (
        <p
          dir="auto"
          style={{
            fontSize: sharhStrings.isUrdu ? 15 : 13.5,
            lineHeight: sharhStrings.isUrdu ? 2.45 : 2.0,
            margin: 0,
            color: 'var(--paper-ink)',
          }}
        >
          {current.commentary}
        </p>
      ) : (
        <p
          data-testid="hadith-sharh-empty"
          style={{
            fontSize: sharhStrings.isUrdu ? 14 : 13,
            lineHeight: statusLineHeight,
            color: 'var(--paper-ink-muted)',
            margin: 0,
          }}
        >
          {sharhStrings.unavailable}
        </p>
      )}
      {verified &&
        current.links
          .filter((link) => /^\/(quran|hadith|fiqh)\//.test(link.href))
          .map((link) => (
            <div key={link.canonical_id} style={{ marginTop: 6 }}>
              <a href={link.href} style={{ color: 'var(--paper-accent)', fontSize: 13 }}>
                {link.title}
              </a>
            </div>
          ))}
    </div>
  );
}
