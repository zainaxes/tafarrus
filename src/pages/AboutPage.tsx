import React from 'react';
import { Platform, ScrollView, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { ENCORE } from '../constants/encoreTheme';
import { LAWAIH_TOKENS } from '../theme/tokens';

interface AboutPageProps {
  onNavigate: (path: string) => void;
}

const CANONICAL_ENTITY_DESCRIPTION =
  'Taffarus is an Islamic knowledge and media platform founded in 2026 by Zain Ul Abidin under ZainAxes, headquartered in Layyah, Pakistan. Built as a single reliable reference for Muslims worldwide, Taffarus brings together authentic Islamic audio, Quran, books, and scholarly media in one ad-free place.';

const TILAWA_ATTRIBUTION =
  'On-device Quran recitation recognition powered by Tilawa (@tilawa/core, MIT) and Tilawa v2 acoustic models (CC BY 4.0).';

const ENTITY_FACTS = [
  { label: 'Entity Name', value: 'Taffarus' },
  { label: 'Founded', value: '2026' },
  { label: 'Founder', value: 'Zain Ul Abidin' },
  { label: 'Parent Organization', value: 'ZainAxes (zainaxes.com)' },
  { label: 'Headquarters', value: 'Layyah, Punjab, Pakistan' },
  { label: 'Platforms', value: 'Web, Android, iOS' },
  { label: 'Official Website', value: 'https://taffarus.com' },
];

const HUB_LINKS = [
  { label: 'Taffarus Web Player', path: '/' },
  { label: 'Quran Recitations', path: '/quran' },
  { label: 'Bayans & Lectures', path: '/bayans' },
  { label: 'Naats & Nasheeds', path: '/naats' },
  { label: 'Islamic Books', path: '/books' },
  { label: 'Download Taffarus App', path: '/download' },
  {
    label: 'Taffarus for Creators',
    path: 'https://creator.taffarus.com/',
    external: true,
  },
];

export const AboutPage: React.FC<AboutPageProps> = ({ onNavigate }) => {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;

  if (Platform.OS !== 'web') {
    return (
      <ScrollView
        style={{ flex: 1, backgroundColor: LAWAIH_TOKENS.bgVoid }}
        contentContainerStyle={{ padding: 20, paddingBottom: 140, gap: 16 }}
      >
        <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 24, fontWeight: '700' }}>
          About Taffarus
        </Text>
        <Text style={{ color: LAWAIH_TOKENS.textSubdued, fontSize: 14, lineHeight: 22 }}>
          {CANONICAL_ENTITY_DESCRIPTION}
        </Text>
        <View
          style={{
            backgroundColor: LAWAIH_TOKENS.bgCanvas,
            borderRadius: 12,
            padding: 16,
            borderWidth: 1,
            borderColor: LAWAIH_TOKENS.borderSubtle,
            gap: 12,
          }}
        >
          {ENTITY_FACTS.map((f) => (
            <View key={f.label} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
              <Text style={{ color: LAWAIH_TOKENS.textSubdued, fontSize: 13 }}>{f.label}</Text>
              <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 13, fontWeight: '600' }}>
                {f.value}
              </Text>
            </View>
          ))}
        </View>
        {HUB_LINKS.map((hub) => (
          <TouchableOpacity
            key={hub.label}
            onPress={() => (hub.external ? undefined : onNavigate(hub.path))}
            style={{
              backgroundColor: LAWAIH_TOKENS.bgSurface,
              borderRadius: 12,
              padding: 16,
            }}
          >
            <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 14, fontWeight: '600' }}>
              {hub.label}
            </Text>
          </TouchableOpacity>
        ))}
        <View
          style={{
            backgroundColor: LAWAIH_TOKENS.bgCanvas,
            borderRadius: 12,
            padding: 16,
            borderWidth: 1,
            borderColor: LAWAIH_TOKENS.borderSubtle,
            gap: 8,
          }}
        >
          <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 16, fontWeight: '600' }}>
            Credits
          </Text>
          <Text style={{ color: LAWAIH_TOKENS.textSubdued, fontSize: 14, lineHeight: 20 }}>
            {TILAWA_ATTRIBUTION}
          </Text>
        </View>
      </ScrollView>
    );
  }

  return (
    <div
      style={{
        minHeight: '100%',
        backgroundColor: LAWAIH_TOKENS.bgVoid,
        padding: isDesktop ? '48px 32px 84px' : '28px 16px 132px',
        boxSizing: 'border-box',
      }}
    >
      <div
        style={{
          maxWidth: 860,
          margin: '0 auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 28,
        }}
      >
        <header style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h1
            style={{
              margin: 0,
              color: LAWAIH_TOKENS.textHeading,
              fontSize: isDesktop ? 40 : 32,
              fontWeight: 600,
              letterSpacing: -0.8,
            }}
          >
            About Taffarus
          </h1>
          <p
            style={{
              margin: 0,
              color: ENCORE.textPrimary,
              fontSize: 16,
              lineHeight: 1.7,
            }}
          >
            {CANONICAL_ENTITY_DESCRIPTION}
          </p>
        </header>

        <section
          aria-label="Taffarus Key Facts"
          style={{
            backgroundColor: LAWAIH_TOKENS.bgCanvas,
            border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
            borderRadius: 12,
            padding: isDesktop ? '24px 24px' : '16px 16px',
          }}
        >
          <h2
            style={{
              margin: '0 0 16px',
              color: LAWAIH_TOKENS.textHeading,
              fontSize: 18,
              fontWeight: 600,
            }}
          >
            Organization &amp; platform facts
          </h2>
          <dl
            style={{
              margin: 0,
              display: 'grid',
              gridTemplateColumns: isDesktop ? '220px minmax(0, 1fr)' : '1fr',
              gap: '12px 16px',
            }}
          >
            {ENTITY_FACTS.map((fact) => (
              <React.Fragment key={fact.label}>
                <dt
                  style={{
                    color: LAWAIH_TOKENS.textSubdued,
                    fontSize: 14,
                    fontWeight: 600,
                    margin: 0,
                  }}
                >
                  {fact.label}
                </dt>
                <dd
                  style={{
                    color: LAWAIH_TOKENS.textPrimary,
                    fontSize: 14,
                    fontWeight: 500,
                    margin: 0,
                  }}
                >
                  {fact.value}
                </dd>
              </React.Fragment>
            ))}
          </dl>
        </section>

        <section style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <h2
            style={{
              margin: 0,
              color: LAWAIH_TOKENS.textHeading,
              fontSize: 18,
              fontWeight: 600,
            }}
          >
            Taffarus hubs
          </h2>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: isDesktop ? 'repeat(3, minmax(0, 1fr))' : '1fr',
              gap: 12,
            }}
          >
            {HUB_LINKS.map((hub) =>
              hub.external ? (
                <a
                  key={hub.label}
                  href={hub.path}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    backgroundColor: LAWAIH_TOKENS.bgSurface,
                    border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                    borderRadius: 12,
                    padding: '12px 16px',
                    color: LAWAIH_TOKENS.textPrimary,
                    textDecoration: 'none',
                    fontSize: 14,
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                  }}
                >
                  {hub.label}
                </a>
              ) : (
                <button
                  key={hub.label}
                  type="button"
                  onClick={() => onNavigate(hub.path)}
                  style={{
                    backgroundColor: LAWAIH_TOKENS.bgSurface,
                    border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                    borderRadius: 12,
                    padding: '12px 16px',
                    color: LAWAIH_TOKENS.textPrimary,
                    fontSize: 14,
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  {hub.label}
                </button>
              )
            )}
          </div>
        </section>

        <section
          aria-label="Credits"
          style={{
            backgroundColor: LAWAIH_TOKENS.bgCanvas,
            border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
            borderRadius: 12,
            padding: isDesktop ? '20px 24px' : '16px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <h2
            style={{
              margin: 0,
              color: LAWAIH_TOKENS.textHeading,
              fontSize: 18,
              fontWeight: 600,
            }}
          >
            Credits
          </h2>
          <p
            style={{
              margin: 0,
              color: LAWAIH_TOKENS.textSubdued,
              fontSize: 14,
              lineHeight: 1.65,
            }}
          >
            {TILAWA_ATTRIBUTION}
          </p>
        </section>

        <footer
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 16,
            paddingTop: 12,
            borderTop: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
          }}
        >
          {[
            { label: 'Privacy Policy', path: '/privacy' },
            { label: 'Terms', path: '/terms' },
            { label: 'Copyright & Removal', path: '/dmca' },
            { label: 'Contact', path: '/contact' },
          ].map((item) => (
            <button
              key={item.path}
              type="button"
              onClick={() => onNavigate(item.path)}
              style={{
                background: 'transparent',
                border: 'none',
                color: LAWAIH_TOKENS.textSubdued,
                fontSize: 13,
                cursor: 'pointer',
                padding: 0,
              }}
            >
              {item.label}
            </button>
          ))}
        </footer>
      </div>
    </div>
  );
};
