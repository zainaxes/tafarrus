import React, { useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ENCORE } from '../constants/encoreTheme';
import { LawaihMarkSvg } from '../components/encore/GlobalTopBar';
import { LAWAIH_TOKENS } from '../theme/tokens';

interface ReleaseAsset {
  name: string;
  browser_download_url: string;
  size: number;
}

interface GithubReleaseData {
  tag_name?: string;
  html_url?: string;
  published_at?: string;
  assets?: ReleaseAsset[];
}

type PlatformKey = 'android' | 'ios' | 'windows' | 'macos' | 'linux' | 'ipados';

interface PlatformDownloadCard {
  key: PlatformKey;
  name: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
  primaryPattern: RegExp;
  secondaryPattern?: RegExp;
  fallbackLabel: string;
  altLabel?: string;
  instructions: string;
}

const PLATFORMS: PlatformDownloadCard[] = [
  {
    key: 'android',
    name: 'Android',
    subtitle: 'Android 7.0+ · Phones & tablets',
    icon: 'logo-android',
    primaryPattern: /\.apk$/i,
    secondaryPattern: /\.aab$/i,
    fallbackLabel: 'Download APK',
    altLabel: 'Play Store AAB',
    instructions: 'Supports background audio, lock screen controls, and local offline storage.',
  },
  {
    key: 'ios',
    name: 'iPhone (iOS)',
    subtitle: 'iOS 15.0+ · Audio & CarPlay',
    icon: 'logo-apple',
    primaryPattern: /\.ipa$/i,
    fallbackLabel: 'Download iOS IPA',
    instructions: 'Signed IPA for TestFlight / App Store or AltStore / SideStore installation.',
  },
  {
    key: 'ipados',
    name: 'iPadOS',
    subtitle: '3-column & Split View UI',
    icon: 'tablet-landscape-outline',
    primaryPattern: /\.ipa$/i,
    fallbackLabel: 'Download iPadOS IPA',
    instructions: 'Full Stage Manager, Apple Magic Keyboard shortcuts, and trackpad support.',
  },
  {
    key: 'windows',
    name: 'Windows',
    subtitle: 'Windows 10 & 11 (x64)',
    icon: 'logo-windows',
    primaryPattern: /setup.*\.exe$|\.exe$/i,
    secondaryPattern: /\.msi$/i,
    fallbackLabel: 'Download installer (.exe)',
    altLabel: 'Enterprise (.msi)',
    instructions: 'System tray background playback, Windows media controls, and auto-updates.',
  },
  {
    key: 'macos',
    name: 'macOS',
    subtitle: 'Apple Silicon (M1–M4) & Intel',
    icon: 'laptop-outline',
    primaryPattern: /\.dmg$/i,
    fallbackLabel: 'Download universal .dmg',
    instructions: 'macOS 11+ universal binary with Now Playing integration and menu bar controls.',
  },
  {
    key: 'linux',
    name: 'Linux',
    subtitle: 'Ubuntu, Mint, Debian, Fedora (x86_64)',
    icon: 'terminal-outline',
    primaryPattern: /\.AppImage$/i,
    secondaryPattern: /\.deb$/i,
    fallbackLabel: 'Download AppImage',
    altLabel: 'Debian / Ubuntu (.deb)',
    instructions: 'MPRIS D-Bus lock-screen controls, tray icon, and local library downloads.',
  },
];

function detectVisitorPlatform(): PlatformKey {
  if (typeof navigator === 'undefined') return 'android';
  const ua = (navigator.userAgent || '').toLowerCase();
  const maxTouch = typeof navigator.maxTouchPoints === 'number' ? navigator.maxTouchPoints : 0;

  if (/ipad/.test(ua) || (/macintosh/.test(ua) && maxTouch > 1)) return 'ipados';
  if (/iphone|ipod/.test(ua)) return 'ios';
  if (/android/.test(ua)) return 'android';
  if (/win/.test(ua)) return 'windows';
  if (/mac/.test(ua)) return 'macos';
  if (/linux|x11/.test(ua)) return 'linux';
  return 'android';
}

function formatSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const DownloadScreen: React.FC<{ onNavigate?: (path: string) => void }> = ({
  onNavigate,
}) => {
  const [release, setRelease] = useState<GithubReleaseData | null>(null);
  const [loading, setLoading] = useState(true);
  const detectedKey = useMemo(() => detectVisitorPlatform(), []);

  useEffect(() => {
    let active = true;
    fetch('/releases/latest.json', { headers: { Accept: 'application/json' } })
      .then((r) => {
        const ct = (r.headers.get('content-type') || '').toLowerCase();
        return r.ok && ct.includes('json') ? r.json() : null;
      })
      .then((manifest) => {
        if (!active || !manifest) return;
        const syntheticAssets: ReleaseAsset[] = [];
        const addUrl = (url?: string) => {
          if (!url || typeof url !== 'string') return;
          const name = url.split('/').pop() || '';
          if (name) syntheticAssets.push({ name, browser_download_url: url, size: 0 });
        };
        addUrl(manifest?.android?.apk_url);
        addUrl(manifest?.android?.aab_url);
        addUrl(manifest?.ios?.ipa_url);
        addUrl(manifest?.platforms?.['windows-x86_64']?.installer_url || manifest?.platforms?.['windows-x86_64']?.url);
        addUrl(manifest?.platforms?.['windows-x86_64']?.msi_url);
        addUrl(manifest?.platforms?.['darwin-universal']?.installer_url || manifest?.platforms?.['darwin-universal']?.url);
        addUrl(manifest?.platforms?.['linux-x86_64']?.installer_url || manifest?.platforms?.['linux-x86_64']?.url);
        addUrl(manifest?.platforms?.['linux-x86_64']?.deb_url);
        const ver = String(manifest?.version || '1.0.72').replace(/^v/i, '');
        setRelease({
          tag_name: `v${ver}`,
          html_url: `https://github.com/zainaxes/tafarrus/releases/tag/v${ver}`,
          published_at: manifest?.pub_date,
          assets: syntheticAssets,
        });
      })
      .catch((err) => {
        console.warn('[DownloadScreen] Failed to load /releases/latest.json:', err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (Platform.OS !== 'web') {
    return null;
  }

  const assets = release?.assets || [];
  const releasesFallbackUrl =
    release?.html_url || 'https://github.com/zainaxes/tafarrus/releases/latest';

  const findAsset = (re?: RegExp) => (re ? assets.find((a) => re.test(a.name)) : undefined);
  const heroCard = PLATFORMS.find((p) => p.key === detectedKey) || PLATFORMS[0];
  const heroAsset = findAsset(heroCard.primaryPattern);

  return (
    <div
      style={{
        minHeight: '100%',
        backgroundColor: ENCORE.bgBase,
        color: ENCORE.textPrimary,
        padding: '32px 24px 72px',
        maxWidth: 1120,
        margin: '0 auto',
      }}
    >
      {/* Hero Banner */}
      <div
        style={{
          backgroundColor: ENCORE.bgSurface,
          border: `1px solid ${ENCORE.borderSubtle}`,
          borderRadius: 16,
          padding: '32px 28px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 24,
          marginBottom: 32,
        }}
      >
        <div style={{ maxWidth: 620 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
            <LawaihMarkSvg size={44} />
            {release?.tag_name ? (
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  color: ENCORE.textPrimary,
                  backgroundColor: ENCORE.bgCharcoal,
                  padding: '4px 12px',
                  borderRadius: 9999,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {release.tag_name}
              </span>
            ) : null}
          </div>
          <h1 style={{ fontSize: 32, fontWeight: 700, margin: '0 0 12px', lineHeight: 1.15 }}>
            Get Taffarus for {heroCard.name}
          </h1>
          <p style={{ color: ENCORE.textSecondary, fontSize: 16, margin: '0 0 24px', lineHeight: 1.55 }}>
            Listen to Quran Tilawat, Naat Sharif, Bayans, and read classical Sunni Kutub with
            background playback, lock screen controls, offline storage, and OTA updates. 100% free,
            zero ads.
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
            <a
              href={heroAsset?.browser_download_url || releasesFallbackUrl}
              target={heroAsset ? undefined : '_blank'}
              rel="noreferrer"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                backgroundColor: LAWAIH_TOKENS.accentPrimary,
                color: LAWAIH_TOKENS.accentOnPrimary,
                fontWeight: 600,
                fontSize: 14,
                padding: '12px 24px',
                borderRadius: 9999,
                textDecoration: 'none',
              }}
            >
              <Ionicons name="download-outline" size={18} color="currentColor" aria-hidden={true} />
              <span>
                {heroCard.fallbackLabel}
                {heroAsset?.size ? ` (${formatSize(heroAsset.size)})` : ''}
              </span>
            </a>

            <a
              href={releasesFallbackUrl}
              target="_blank"
              rel="noreferrer"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                backgroundColor: ENCORE.bgCharcoal,
                border: `1px solid ${ENCORE.borderSubtle}`,
                color: ENCORE.textPrimary,
                fontWeight: 600,
                fontSize: 14,
                padding: '12px 20px',
                borderRadius: 9999,
                textDecoration: 'none',
              }}
            >
              <span>All releases & checksums</span>
              <Ionicons name="open-outline" size={15} color="currentColor" aria-hidden={true} />
            </a>
          </div>
        </div>

        <div
          style={{
            minWidth: 220,
            padding: 16,
            borderRadius: 12,
            backgroundColor: ENCORE.bgElevated,
            border: `1px solid ${ENCORE.borderSubtle}`,
            fontSize: 13,
            color: ENCORE.textSecondary,
            lineHeight: 1.6,
          }}
        >
          <div style={{ color: ENCORE.textPrimary, fontWeight: 600, marginBottom: 8 }}>
            Detected platform
          </div>
          <div>{heroCard.name}</div>
          <div style={{ fontSize: 12, opacity: 0.85, marginTop: 4 }}>{heroCard.instructions}</div>
        </div>
      </div>

      {/* All 6 Platforms Grid */}
      <h2 style={{ fontSize: 20, fontWeight: 600, margin: '0 0 16px' }}>All supported platforms</h2>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
          gap: 16,
        }}
      >
        {PLATFORMS.map((p) => {
          const primary = findAsset(p.primaryPattern);
          const secondary = findAsset(p.secondaryPattern);
          const isCurrent = p.key === detectedKey;

          return (
            <div
              key={p.key}
              style={{
                backgroundColor: ENCORE.bgElevated || LAWAIH_TOKENS.bgEditorial,
                border: isCurrent
                  ? `1px solid ${ENCORE.borderStrong}`
                  : `1px solid ${ENCORE.borderSubtle}`,
                borderRadius: 12,
                padding: 20,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 16,
              }}
            >
              <div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 8,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <Ionicons name={p.icon} size={22} color={ENCORE.textPrimary} aria-hidden={true} />
                    <span style={{ fontSize: 18, fontWeight: 600 }}>{p.name}</span>
                  </div>
                  {isCurrent ? (
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        color: ENCORE.textPrimary,
                        backgroundColor: ENCORE.bgCharcoal,
                        padding: '2px 8px',
                        borderRadius: 9999,
                      }}
                    >
                      Your device
                    </span>
                  ) : null}
                </div>
                <div style={{ fontSize: 13, color: ENCORE.textSecondary, marginBottom: 8 }}>
                  {p.subtitle}
                </div>
                <div style={{ fontSize: 13, color: ENCORE.textSecondary, lineHeight: 1.45 }}>
                  {p.instructions}
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, paddingTop: 4 }}>
                <a
                  href={primary?.browser_download_url || releasesFallbackUrl}
                  target={primary ? undefined : '_blank'}
                  rel="noreferrer"
                  style={{
                    flex: 1,
                    minWidth: 150,
                    textAlign: 'center',
                    backgroundColor: isCurrent ? ENCORE.accentPrimary : ENCORE.bgSurface,
                    border: isCurrent ? 'none' : `1px solid ${ENCORE.borderSubtle}`,
                    color: isCurrent ? ENCORE.accentOnPrimary : ENCORE.textPrimary,
                    fontWeight: 600,
                    fontSize: 13,
                    padding: '8px 16px',
                    borderRadius: 9999,
                    textDecoration: 'none',
                  }}
                >
                  {loading
                    ? p.fallbackLabel
                    : primary
                    ? `${p.fallbackLabel} · ${formatSize(primary.size)}`
                    : `${p.fallbackLabel} (GitHub)`}
                </a>

                {p.altLabel ? (
                  <a
                    href={secondary?.browser_download_url || releasesFallbackUrl}
                    target={secondary ? undefined : '_blank'}
                    rel="noreferrer"
                    style={{
                      textAlign: 'center',
                      backgroundColor: ENCORE.bgSurface,
                      border: `1px solid ${ENCORE.borderSubtle}`,
                      color: ENCORE.textSecondary,
                      fontWeight: 600,
                      fontSize: 13,
                      padding: '8px 12px',
                      borderRadius: 9999,
                      textDecoration: 'none',
                    }}
                  >
                    {p.altLabel}
                  </a>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      {onNavigate ? (
        <div style={{ marginTop: 28, textAlign: 'center' }}>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            style={{
              background: 'transparent',
              border: 'none',
              color: ENCORE.textSecondary,
              fontSize: 14,
              fontWeight: 600,
              cursor: 'pointer',
              textDecoration: 'underline',
            }}
          >
            Continue using Taffarus web player
          </button>
        </div>
      ) : null}
    </div>
  );
};
