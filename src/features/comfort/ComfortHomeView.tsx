/**
 * Simplified 4-Card Calm Home Layout for Comfort View (`ComfortHomeView.tsx`).
 * Large readable typography, >= 56px hit targets, zero visual noise, zero horizontal overflow at 360px.
 */

import React, { useMemo } from 'react';
import { BookOpen, Bookmark, Headphones, Sparkles } from 'lucide-react';
import { useVaultSnapshot } from '../vault/useVault';
import { NOTIF_CONTEXT_LS_KEY } from '../notifications/NotificationEngine';
import type { TadabburReadingContext } from '../notifications/types';
import { useComfortMode } from './ComfortModeProvider';
import './comfortMode.css';

interface ComfortHomeViewProps {
  onNavigate: (path: string) => void;
}

export const ComfortHomeView: React.FC<ComfortHomeViewProps> = ({ onNavigate }) => {
  const vault = useVaultSnapshot();
  const { setComfortView } = useComfortMode();

  const lastQuran = useMemo(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(NOTIF_CONTEXT_LS_KEY);
        if (raw) {
          const ctx = JSON.parse(raw) as TadabburReadingContext;
          if (ctx?.quranLastRead?.surahNum) {
            return ctx.quranLastRead;
          }
        }
      }
    } catch {
      // ignore
    }
    const item = vault.items.find((i) => i.entity_type === 'ayah' && i.relation === 'last_read');
    if (item) {
      const m = /^surah:(\d+):ayah:(\d+)$/.exec(item.entity_id);
      if (m) {
        return {
          surahNum: Number(m[1]),
          surahName: item.snapshot.subtitle || item.snapshot.title,
          ayahNum: Number(m[2]),
          updatedAtMs: Date.now(),
        };
      }
    }
    return null;
  }, [vault.items]);

  const cards = [
    {
      id: 'quran',
      icon: BookOpen,
      label: 'Continue Quran',
      urdu: 'قرآن پاک پڑھیں',
      sub: lastQuran ? `${lastQuran.surahName} · Ayah ${lastQuran.ayahNum}` : 'Surah Al-Fatihah',
      path: lastQuran ? `/tadabbur/quran/${lastQuran.surahNum}?ayah=${lastQuran.ayahNum}` : '/tadabbur/quran/1',
    },
    {
      id: 'listen',
      icon: Headphones,
      label: 'Listen',
      urdu: 'تلاوت، نعت اور بیان سنیں',
      sub: 'Recitations, Naats & Bayans',
      path: '/explore',
    },
    {
      id: 'duas',
      icon: Sparkles,
      label: 'Daily Duas & Azkar',
      urdu: 'مسنون دعائیں اور اذکار',
      sub: 'Morning, Evening & Sleeping',
      path: '/tadabbur/ibadah',
    },
    {
      id: 'saved',
      icon: Bookmark,
      label: 'Saved Library',
      urdu: 'محفوظ شدہ فہرست',
      sub: `${vault.summary.total_items} saved items`,
      path: '/library',
    },
  ] as const;

  return (
    <section className="comfort-home-wrap" data-testid="comfort-home-view" aria-label="Comfort View Home">
      <div className="comfort-home-header">
        <h1 className="comfort-home-title">Comfort View</h1>
        <button
          type="button"
          className="comfort-home-exit-btn"
          data-comfort-target="1"
          onClick={() => setComfortView(false)}
        >
          Standard View
        </button>
      </div>

      <div className="comfort-home-grid">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <button
              key={c.id}
              type="button"
              className="comfort-home-card"
              data-comfort-target="1"
              onClick={() => onNavigate(c.path)}
            >
              <div className="comfort-home-card-icon" aria-hidden="true">
                <Icon size={28} strokeWidth={2} />
              </div>
              <div style={{ width: '100%', minWidth: 0 }}>
                <div className="comfort-home-card-label">{c.label}</div>
                <div className="comfort-home-card-ur urdu-nastaleeq" lang="ur" dir="rtl">
                  {c.urdu}
                </div>
                <div className="comfort-home-card-sub" dir="auto">
                  {c.sub}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
