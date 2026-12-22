import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

export const OFFICIAL_PROFILE_ID = '0d2cbde6-a314-4440-8a3e-3636d17f6609';
export const OFFICIAL_PROFILE_NAME = 'Taffarus';
export const OFFICIAL_PROFILE_HANDLE = 'taffarus';
export const OFFICIAL_DEFAULT_AVATAR = '/logo-mark.png';
export const BLUE_TICK_TEXT = 'Verified Ahle Sunnah';

export const SOCIAL_MONO = {
  bg: '#0A0A0A',
  surface: '#141414',
  surfaceElevated: '#1A1A1A',
  border: '#262626',
  borderStrong: '#383838',
  text: '#F5F5F5',
  textMuted: '#A3A3A3',
  textSubtle: '#737373',
  verifiedGreen: '#22C55E',
  officialBlue: '#2563EB',
  danger: '#EF4444',
  warning: '#F59E0B',
} as const;

interface TickProps {
  size?: number;
  label?: string;
}

/**
 * Blue Tick (#2563EB) — strictly represents manual "Verified Ahle Sunnah" status.
 */
export const BlueTick: React.FC<TickProps> = ({
  size = 16,
  label = BLUE_TICK_TEXT,
}) => {
  if (Platform.OS === 'web') {
    return (
      <span
        role="img"
        aria-label={label}
        title={label}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          lineHeight: 0,
        }}
      >
        <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <circle cx="10" cy="10" r="9" fill={SOCIAL_MONO.officialBlue} />
          <path
            d="M6.2 10.2L8.7 12.7L14 7.4"
            stroke="#FFFFFF"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    );
  }
  return (
    <View
      accessibilityLabel={label}
      accessibilityRole="image"
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: SOCIAL_MONO.officialBlue,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: '#FFFFFF', fontSize: Math.max(9, size - 6), fontWeight: '700' }}>
        ✓
      </Text>
    </View>
  );
};

/**
 * Green Tick (#22C55E) — achievement tick for supporters, donors, or paid accounts.
 * Never renders any accompanying text label — only the green circular avatar ring,
 * green tick icon, and green profile name text.
 */
export const GreenTick: React.FC<TickProps> = ({ size = 16 }) => {
  if (Platform.OS === 'web') {
    return (
      <span
        role="img"
        aria-label="Supporter"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          lineHeight: 0,
        }}
      >
        <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <circle cx="10" cy="10" r="9" fill={SOCIAL_MONO.verifiedGreen} />
          <path
            d="M6.2 10.2L8.7 12.7L14 7.4"
            stroke="#0A0A0A"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    );
  }
  return (
    <View
      accessibilityLabel="Supporter"
      accessibilityRole="image"
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: SOCIAL_MONO.verifiedGreen,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: SOCIAL_MONO.bg, fontSize: Math.max(9, size - 6), fontWeight: '700' }}>
        ✓
      </Text>
    </View>
  );
};

/** Backwards-compatible alias rendering the Green Tick icon (no text). */
export const OfficialVerifiedTick: React.FC<TickProps> = ({ size = 16 }) => (
  <GreenTick size={size} />
);

interface OfficialAvatarProps {
  src?: string | null;
  alt?: string;
  size?: number;
  isGreenTick?: boolean;
  /** @deprecated Prefer `isGreenTick`; kept for callers still passing `isOfficial`. */
  isOfficial?: boolean;
  ringOffsetColor?: string;
}

/**
 * Circular avatar. When `isGreenTick` (achievement/supporter/paid account) is true,
 * renders the solid GREEN circular frame (`#22C55E`) around the profile picture.
 */
export const OfficialAvatar: React.FC<OfficialAvatarProps> = ({
  src,
  alt = OFFICIAL_PROFILE_NAME,
  size = 36,
  isGreenTick = false,
  isOfficial = false,
  ringOffsetColor = SOCIAL_MONO.bg,
}) => {
  const showGreenRing = Boolean(isGreenTick || isOfficial);
  const safeSrc = src && src.trim() ? src.trim() : OFFICIAL_DEFAULT_AVATAR;

  if (Platform.OS === 'web') {
    return (
      <div
        style={{
          width: size,
          height: size,
          borderRadius: '50%',
          overflow: 'hidden',
          flexShrink: 0,
          backgroundColor: SOCIAL_MONO.surface,
          border: showGreenRing ? `2px solid ${ringOffsetColor}` : `1px solid ${SOCIAL_MONO.border}`,
          boxShadow: showGreenRing ? `0 0 0 2px ${SOCIAL_MONO.verifiedGreen}` : 'none',
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <img
          src={safeSrc}
          alt={alt}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            display: 'block',
          }}
        />
      </div>
    );
  }

  return (
    <View
      style={[
        nativeStyles.avatarOuter,
        {
          width: size + (showGreenRing ? 8 : 0),
          height: size + (showGreenRing ? 8 : 0),
          borderRadius: (size + (showGreenRing ? 8 : 0)) / 2,
          borderWidth: showGreenRing ? 2 : 0,
          borderColor: showGreenRing ? SOCIAL_MONO.verifiedGreen : 'transparent',
          backgroundColor: ringOffsetColor,
        },
      ]}
    >
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: SOCIAL_MONO.surface,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ color: SOCIAL_MONO.text, fontWeight: '700', fontSize: Math.max(12, size * 0.42) }}>
          {(alt || 'T').slice(0, 1).toUpperCase()}
        </Text>
      </View>
    </View>
  );
};

interface OfficialProfileHeaderProps {
  name?: string;
  handle?: string | null;
  avatarUrl?: string | null;
  isBlueTick?: boolean;
  isGreenTick?: boolean;
  isOfficial?: boolean;
  subtitle?: string | null;
  avatarSize?: number;
  ringOffsetColor?: string;
}

/**
 * Header row enforcing the exact two-tick display contract:
 * - Blue Tick: blue checkmark + "Verified Ahle Sunnah" text.
 * - Green Tick: circular green avatar frame + green checkmark + green profile name text (no extra text).
 */
export const OfficialProfileHeader: React.FC<OfficialProfileHeaderProps> = ({
  name = OFFICIAL_PROFILE_NAME,
  handle = OFFICIAL_PROFILE_HANDLE,
  avatarUrl = OFFICIAL_DEFAULT_AVATAR,
  isBlueTick = false,
  isGreenTick = false,
  isOfficial = false,
  subtitle,
  avatarSize = 36,
  ringOffsetColor = SOCIAL_MONO.bg,
}) => {
  const greenActive = Boolean(isGreenTick || isOfficial);
  const nameColor = greenActive ? SOCIAL_MONO.verifiedGreen : SOCIAL_MONO.text;

  if (Platform.OS === 'web') {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
        <OfficialAvatar
          src={avatarUrl}
          alt={name}
          size={avatarSize}
          isGreenTick={greenActive}
          ringOffsetColor={ringOffsetColor}
        />
        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flexWrap: 'wrap' }}>
            <span
              style={{
                color: nameColor,
                fontSize: 14,
                fontWeight: 600,
                lineHeight: 1.2,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {name}
            </span>
            {isBlueTick ? <BlueTick size={15} label={BLUE_TICK_TEXT} /> : null}
            {greenActive ? <GreenTick size={15} /> : null}
          </div>
          {isBlueTick ? (
            <span
              style={{
                color: SOCIAL_MONO.officialBlue,
                fontSize: 11,
                fontWeight: 600,
                lineHeight: 1.3,
                marginTop: 2,
              }}
            >
              {BLUE_TICK_TEXT}
            </span>
          ) : null}
          {subtitle ? (
            <span
              style={{
                color: SOCIAL_MONO.textMuted,
                fontSize: 12,
                lineHeight: 1.3,
                marginTop: 2,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {subtitle}
            </span>
          ) : handle ? (
            <span
              style={{
                color: SOCIAL_MONO.textSubtle,
                fontSize: 12,
                lineHeight: 1.3,
                marginTop: 1,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              @{handle}
            </span>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <OfficialAvatar
        src={avatarUrl}
        alt={name}
        size={avatarSize}
        isGreenTick={greenActive}
        ringOffsetColor={ringOffsetColor}
      />
      <View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={{ color: nameColor, fontSize: 14, fontWeight: '600' }}>{name}</Text>
          {isBlueTick ? <BlueTick size={14} label={BLUE_TICK_TEXT} /> : null}
          {greenActive ? <GreenTick size={14} /> : null}
        </View>
        {isBlueTick ? (
          <Text style={{ color: SOCIAL_MONO.officialBlue, fontSize: 11, fontWeight: '600' }}>
            {BLUE_TICK_TEXT}
          </Text>
        ) : null}
        {subtitle || handle ? (
          <Text style={{ color: SOCIAL_MONO.textMuted, fontSize: 12 }}>
            {subtitle || `@${handle}`}
          </Text>
        ) : null}
      </View>
    </View>
  );
};

const nativeStyles = StyleSheet.create({
  avatarOuter: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
