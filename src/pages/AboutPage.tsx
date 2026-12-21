import React from 'react';
import { installSummary } from '../../shared/installOptions';
import { Linking, Platform, ScrollView, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { LAWAIH_TOKENS } from '../theme/tokens';

interface AboutPageProps {
  onNavigate: (path: string) => void;
}

const INTRO = 'Taffarus brings Quran recitations, Bayans, Naats and classical books from the Ahl-us-Sunnah wal-Jama’ah tradition together in one free, ad-free library.';
const SOURCES = 'The library includes works from public archives and creator submissions. Our publishing guidelines require accurate attribution to the scholar, author or reciter. Flagged submissions stay private during review.';
const CORRECTIONS = 'If a name, recording or reference is wrong, send the item link, the timestamp or page, and the source for your correction.';

const TILAWA_ATTRIBUTION =
  'On-device Quran recitation recognition powered by Tilawa (@tilawa/core, MIT) and Tilawa v3 acoustic models (CC BY 4.0).';

const ENTITY_FACTS = [
  { label: 'Entity Name', value: 'Taffarus' },
  { label: 'Founded', value: '2026' },
  { label: 'Founder', value: 'Zain Ul Abidin' },
  { label: 'Parent Organization', value: 'ZainAxes (zainaxes.com)' },
  { label: 'Headquarters', value: 'Layyah, Punjab, Pakistan' },
  { label: 'Official Website', value: 'https://taffarus.com' },
];

const HUB_LINKS = [
  { label: 'Taffarus Web Player', path: '/' },
  { label: 'Quran Recitations', path: '/quran' },
  { label: 'Bayans & Lectures', path: '/bayans' },
  { label: 'Naats & Nasheeds', path: '/naats' },
  { label: 'Islamic Books', path: '/books' },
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
          {INTRO}
        </Text>
        <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 18, fontWeight: '600' }}>
          Sources and corrections
        </Text>
        <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 16, lineHeight: 24 }}>
          {SOURCES} {CORRECTIONS}
        </Text>
        <TouchableOpacity accessibilityRole="link" onPress={() => onNavigate('/contact')} style={{ minHeight: 44 }}>
          <Text style={{ color: LAWAIH_TOKENS.textPrimary, textDecorationLine: 'underline' }}>
            Send a correction
          </Text>
        </TouchableOpacity>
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
        <Text style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 16 }}>{installSummary}</Text>
        <TouchableOpacity accessibilityRole="link" onPress={() => onNavigate('/download')} style={{ minHeight: 44 }}>
          <Text style={{ color: LAWAIH_TOKENS.textPrimary, textDecorationLine: 'underline' }}>Download Taffarus</Text>
        </TouchableOpacity>
        {HUB_LINKS.map((hub) => (
          <TouchableOpacity
            key={hub.label}
            onPress={() => (hub.external ? Linking.openURL(hub.path) : onNavigate(hub.path))}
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

  const link = (label: string, path: string) => (
    <a
      key={path}
      href={path}
      onClick={event => {
        if (!path.startsWith('/') || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        onNavigate(path);
      }}
    >
      {label}
    </a>
  );

  return (
    <article
      className="about-taffarus"
      style={{
        maxWidth: 792,
        marginInline: 'auto',
        padding: isDesktop ? '48px 36px 156px' : '32px 20px 196px',
        color: LAWAIH_TOKENS.textPrimary,
        lineHeight: 1.7,
        fontSize: 16,
        overflowWrap: 'anywhere',
      }}
    >
      <style>{`
        .about-taffarus :is(section, footer) {
          border-top: 1px solid ${LAWAIH_TOKENS.borderSubtle}; margin-top: 32px; padding-top: 28px;
        }
        .about-taffarus :is(h1, h2) { letter-spacing: -.028em; font-weight: 600; margin: 0; line-height: 1.25; }
        .about-taffarus h1 { font-size: clamp(32px, 5vw, 44px); }
        .about-taffarus h2 { font-size: clamp(19px, 3vw, 23px); }
        .about-taffarus p { margin: 14px 0 0; }
        .about-taffarus a {
          color: inherit; text-decoration: underline; text-underline-offset: .2em;
          display: inline-flex; align-items: center; min-height: 44px;
        }
        .about-taffarus a:hover { text-decoration-thickness: 2px; }
        .about-taffarus a:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
        .about-taffarus nav { display: flex; flex-wrap: wrap; gap: 0 24px; margin-top: 12px; }
      `}</style>
      <h1>About Taffarus</h1>
      <p style={{ fontSize: 18, lineHeight: 1.6 }}>{INTRO}</p>
      <section>
        <h2>Sources and corrections</h2>
        <p>{SOURCES}</p>
        <p>{CORRECTIONS}</p>
        <nav aria-label="Corrections and rights">
          {link('Publishing guidelines', '/creator-guidelines')}
          {link('Send a correction', '/contact')}
          {link('Request removal', '/dmca')}
        </nav>
      </section>
      <section>
        <h2>Listen and study</h2>
        <nav aria-label="Library and apps">
          {HUB_LINKS.map(hub => link(hub.label, hub.path))}
          {link('Tadabbur', '/tadabbur')}
        </nav>
      </section>
      <section>
        <h2>Use Taffarus on your devices</h2>
        <p>{installSummary}</p>
        {link('Download Taffarus', '/download')}
      </section>
      <section>
        <h2>Who runs Taffarus?</h2>
        <p>Zain Ul Abidin founded Taffarus in 2026 under ZainAxes in Layyah, Punjab, Pakistan.</p>
        {link('Visit ZainAxes', 'https://zainaxes.com')}
      </section>
      <section>
        <h2>Credits</h2>
        <p>{TILAWA_ATTRIBUTION}</p>
      </section>
      <footer>
        <nav aria-label="Legal and contact">
          {link('Privacy', '/privacy')}
          {link('Terms', '/terms')}
          {link('Copyright', '/dmca')}
          {link('Contact', '/contact')}
        </nav>
      </footer>
    </article>
  );
};
