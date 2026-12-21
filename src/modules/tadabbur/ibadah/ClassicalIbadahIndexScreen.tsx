/**
 * Taffarus Tadabbur — Classical Ibadah Guide & Du'a Index Screen
 *
 * Minimalist grouped card grid for Hanafi worship guides and Du'a collections.
 */

import React, { useMemo, useState } from 'react';
import { useTadabburLanguage } from '../../../context/TadabburLanguageContext';
import {
  ClassicalBookShell,
  ClassicalIndexTopBar,
  useReaderTheme,
  type ClassicalIndexEntry,
} from '../classical-engine';
import { useLocalizedTadabburData } from '../localized/useLocalizedTadabburData';
import {
  buildIbadahUnifiedSections,
  deepSearchIbadah,
  type IbadahDeepSearchHit,
  type IbadahIndexSection,
} from '../phase5KnowledgeLogic';
import { useIbadahStore } from '../ibadah/state/useIbadahStore';
import { CANONICAL_GUIDE_REGISTRY } from '../ibadah/data/canonicalGuideRegistry';
import type { GuideRecord, GuideVariantKey, GuideVariantPayload } from '../ibadah/types/ibadah.types';

export interface ClassicalIbadahIndexScreenProps {
  onBackToHub: () => void;
  onOpenSection: (sectionType: 'guide' | 'dua_category', sectionId: string, focusItemId?: string) => void;
}

type IbadahIndexRow =
  | { kind: 'section'; section: IbadahIndexSection }
  | { kind: 'search_hit'; hit: IbadahDeepSearchHit };

export function buildCompleteGuideRecords(packGuides: readonly GuideRecord[]): GuideRecord[] {
  const byId = new Map<string, GuideRecord>();
  for (const g of packGuides) {
    byId.set(g.id, g);
  }
  return CANONICAL_GUIDE_REGISTRY.map((entry) => {
    const existing = byId.get(entry.id);
    if (existing) return existing;
    const variants: Partial<Record<GuideVariantKey, GuideVariantPayload>> &
      Record<string, GuideVariantPayload> = {};
    for (const [k, v] of Object.entries(entry.variants)) {
      if (!v) continue;
      variants[k] = {
        summaryCounts: v.summaryCounts,
        video: v.video,
        steps: [
          {
            stepNo: 1,
            rulingType: 'fard',
            heading: entry.title,
            instruction: {
              en: [
                v.summaryCounts.fard ? `${v.summaryCounts.fard} Fard` : '',
                v.summaryCounts.wajib ? `${v.summaryCounts.wajib} Wajib` : '',
                v.summaryCounts.sunnah ? `${v.summaryCounts.sunnah} Sunnah` : '',
              ].filter(Boolean).join(' · '),
              ur: [
                v.summaryCounts.fard ? `${v.summaryCounts.fard} فرض` : '',
                v.summaryCounts.wajib ? `${v.summaryCounts.wajib} واجب` : '',
                v.summaryCounts.sunnah ? `${v.summaryCounts.sunnah} سنت` : '',
              ].filter(Boolean).join(' · '),
            },
            clip: { startSec: 0, endSec: Math.max(30, v.video.durationSec) },
          },
        ],
      };
    }
    return {
      id: entry.id,
      group: entry.group,
      title: entry.title,
      variantType: entry.variantType,
      variants,
      orderIndex: entry.orderIndex,
    };
  });
}

export const ClassicalIbadahIndexScreen: React.FC<ClassicalIbadahIndexScreenProps> = ({
  onBackToHub,
  onOpenSection,
}) => {
  const { language, dir, dict, formatNumber } = useTadabburLanguage();
  const { theme: paperTheme, setTheme: setPaperTheme } = useReaderTheme();
  const localized = useLocalizedTadabburData('ibadah', language);
  const ibadah = useIbadahStore();

  const [searchQuery, setSearchQuery] = useState<string>('');

  const guides = useMemo(
    () => buildCompleteGuideRecords(ibadah.pack.guides),
    [ibadah.pack.guides]
  );

  const duas = ibadah.pack.duas;
  const isSearching = searchQuery.trim().length > 0;

  const sections = useMemo(
    () =>
      buildIbadahUnifiedSections(
        guides,
        duas,
        language,
        { guidesLabel: dict.guides, duasLabel: dict.duas },
        localized.pack
      ),
    [guides, duas, language, dict.guides, dict.duas, localized.pack]
  );

  const searchHits = useMemo(() => {
    if (!isSearching) return [];
    return deepSearchIbadah(
      searchQuery,
      guides,
      duas,
      language,
      { guidesLabel: dict.guides, duasLabel: dict.duas },
      localized.pack
    );
  }, [isSearching, searchQuery, guides, duas, language, dict.guides, dict.duas, localized.pack]);

  const wrappedEntries = useMemo<ClassicalIndexEntry<IbadahIndexRow>[]>(() => {
    if (isSearching) {
      return searchHits.map((hit, idx) => ({
        id: hit.id,
        anchorId: `ibadah-hit:${hit.id}`,
        number: idx + 1,
        primaryTitle: hit.title,
        secondaryTitle: hit.subtitle,
        metaText: hit.badgeText,
        data: { kind: 'search_hit', hit },
      }));
    }
    return sections.map((sec, idx) => ({
      id: sec.id,
      anchorId: `ibadah-sec:${sec.id}`,
      number: idx + 1,
      primaryTitle: sec.title,
      secondaryTitle: sec.subtitle,
      metaText: sec.badgeText,
      data: { kind: 'section', section: sec },
    }));
  }, [isSearching, searchHits, sections]);

  const groupedSections = useMemo(() => {
    const isRtlUi = dir === 'rtl';
    if (isSearching) {
      return [{ id: 'search', heading: isRtlUi ? 'نتائج' : 'Results', rows: wrappedEntries }];
    }
    const groups: Array<{ id: string; heading: string; rows: typeof wrappedEntries }> = [
      { id: 'purification', heading: isRtlUi ? 'طہارت و وضو' : 'Purification & Ablution', rows: [] },
      { id: 'obligatory', heading: isRtlUi ? 'فرض و واجب نمازیں' : 'Obligatory & Witr Prayers', rows: [] },
      { id: 'sunnah', heading: isRtlUi ? 'نوافل و خصوصی نمازیں' : 'Sunnah & Special Prayers', rows: [] },
      { id: 'duas', heading: isRtlUi ? 'دعائیں اور اذکار' : "Du'as & Azkar", rows: [] },
    ];
    for (const entry of wrappedEntries) {
      const row = entry.data;
      if (row.kind !== 'section') continue;
      if (row.section.sectionType === 'dua_category') {
        groups[3].rows.push(entry);
        continue;
      }
      const key = `${row.section.sectionId} ${row.section.title}`.toLowerCase();
      if (/wudu|ghusl|tayammum|tahar|purif|وضو|غسل|تیمم|طہارت/.test(key)) {
        groups[0].rows.push(entry);
      } else if (/fajr|dhuhr|zuhr|asr|maghrib|isha|witr|jumuah|jummah|فرض|واجب|وتر|فجر|ظہر|عصر|مغرب|عشاء|جمعہ/.test(key)) {
        groups[1].rows.push(entry);
      } else {
        groups[2].rows.push(entry);
      }
    }
    return groups.filter((g) => g.rows.length > 0);
  }, [dir, isSearching, wrappedEntries]);

  return (
    <ClassicalBookShell
      paperTheme={paperTheme}
      testId="classical-ibadah-index"
      topBar={
        <ClassicalIndexTopBar
          onBack={onBackToHub}
          backLabel={dict.back}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          searchPlaceholder={dict.searchIbadahPlaceholder}
          paperTheme={paperTheme}
          onSelectPaperTheme={setPaperTheme}
          selectorSlot={
            <span
              data-testid="ibadah-index-title-badge"
              style={{
                fontSize: 15,
                fontWeight: 700,
                color: 'var(--taffarus-text-heading, var(--paper-ink))',
                whiteSpace: 'nowrap',
              }}
            >
              {dict.ibadah}
            </span>
          }
        />
      }
      bottomBar={null}
    >
      <div
        data-testid="ibadah-index-frame"
        dir={dir}
        style={{
          flex: 1,
          minHeight: 0,
          width: '100%',
          overflowY: 'auto',
          overflowX: 'hidden',
          padding: '16px clamp(16px, 3vw, 28px) 36px',
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            maxWidth: 1160,
            margin: '0 auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 24,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
            <h1
              style={{
                margin: 0,
                fontSize: 28,
                fontWeight: 700,
                letterSpacing: '-0.02em',
                color: 'var(--taffarus-text-heading, var(--paper-ink))',
              }}
            >
              {dict.ibadah}
            </h1>
            <span
              style={{
                fontSize: 13,
                fontWeight: 600,
                color: 'var(--taffarus-text-secondary, var(--paper-ink-muted))',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {isSearching
                ? formatNumber(searchHits.length)
                : formatNumber(guides.length + duas.length)}
            </span>
          </div>

          {wrappedEntries.length === 0 ? (
            <div
              data-testid="ibadah-index-empty"
              style={{
                padding: '64px 0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--paper-ink-muted)',
                fontSize: 14,
              }}
            >
              {dict.noResults}
            </div>
          ) : (
            <div data-testid="ibadah-index-grid" style={{ display: 'flex', flexDirection: 'column', gap: 26 }}>
              {groupedSections.map((group) => (
                <section key={group.id} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <h2
                    style={{
                      margin: 0,
                      fontSize: 17,
                      fontWeight: 700,
                      letterSpacing: '-0.015em',
                      color: 'var(--taffarus-text-heading, var(--paper-ink))',
                    }}
                  >
                    {group.heading}
                  </h2>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
                      gap: 12,
                    }}
                  >
                    {group.rows.map((entry) => {
                      const row = entry.data;
                      const onClick = () => {
                        if (row.kind === 'section') {
                          onOpenSection(row.section.sectionType, row.section.sectionId);
                        } else {
                          onOpenSection(
                            row.hit.sectionType,
                            row.hit.sectionId,
                            row.hit.focusItemId
                          );
                        }
                      };
                      const countPill =
                        row.kind === 'section' && row.section.sectionType === 'dua_category' && row.section.count > 0
                          ? formatNumber(row.section.count)
                          : null;
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          className="taffarus-surah-card"
                          data-testid={`ibadah-index-item-${entry.id}`}
                          onClick={onClick}
                          style={{
                            width: '100%',
                            padding: 16,
                            borderRadius: 12,
                            border: 'none',
                            backgroundColor: 'var(--taffarus-bg-editorial, #181818)',
                            color: 'var(--taffarus-text-primary, #FFFFFF)',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 12,
                            textAlign: 'start',
                            fontFamily: 'inherit',
                          }}
                        >
                          <div
                            style={{
                              fontSize: 15,
                              fontWeight: 600,
                              color: 'var(--taffarus-text-heading, #FFFFFF)',
                              minWidth: 0,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {entry.primaryTitle}
                          </div>
                          {countPill ? (
                            <span
                              style={{
                                fontSize: 12,
                                fontWeight: 600,
                                color: 'var(--taffarus-text-secondary, #B3B3B3)',
                                backgroundColor: 'var(--taffarus-bg-charcoal, #252525)',
                                padding: '3px 10px',
                                borderRadius: 9999,
                                fontVariantNumeric: 'tabular-nums',
                                flexShrink: 0,
                              }}
                            >
                              {countPill}
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      </div>
    </ClassicalBookShell>
  );
};
