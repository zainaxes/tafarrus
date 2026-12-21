import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

export const OFFICIAL_PROFILE_ID = '0d2cbde6-a314-4440-8a3e-3636d17f6609';
export const OFFICIAL_PROFILE_NAME = 'Taffarus';
export const OFFICIAL_PROFILE_HANDLE = 'taffarus';
export const OFFICIAL_DEFAULT_AVATAR = '/logo-mark.png';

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

interface OfficialVerifiedTickProps {
  size?: number;
  label?: string;
}

/**
 * Crisp green verified checkmark icon (#22C55E) with accessible label & tooltip
 * reading "Official Profile". Renders consistently across web & native.
 */
export const OfficialVerifiedTick: React.FC<OfficialVerifiedTickProps> = ({
  size = 16,
  label = 'Official Profile',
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
        <svg
          width={size}
          height={size}
          viewBox="0 0 20 20"
          fill="none"
          aria-hidden="true"
        >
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
      accessibilityLabel={label}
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

interface OfficialAvatarProps {
  src?: string | null;
  alt?: string;
  size?: number;
  isOfficial?: boolean;
  ringOffsetColor?: string;
}

/**
 * Clean circular avatar. When `isOfficial` is true, renders the solid blue
 * circular frame (`#2563EB`) with crisp `2px` offset (`#0A0A0A`).
 */
export const OfficialAvatar: React.FC<OfficialAvatarProps> = ({
  src,
  alt = OFFICIAL_PROFILE_NAME,
  size = 36,
  isOfficial = false,
  ringOffsetColor = SOCIAL_MONO.bg,
}) => {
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
          border: isOfficial ? `2px solid ${ringOffsetColor}` : `1px solid ${SOCIAL_MONO.border}`,
          boxShadow: isOfficial
            ? `0 0 0 2px ${SOCIAL_MONO.officialBlue}`
            : 'none',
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
          width: size + (isOfficial ? 8 : 0),
          height: size + (isOfficial ? 8 : 0),
          borderRadius: (size + (isOfficial ? 8 : 0)) / 2,
          borderWidth: isOfficial ? 2 : 0,
          borderColor: isOfficial ? SOCIAL_MONO.officialBlue : 'transparent',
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
  isOfficial?: boolean;
  subtitle?: string | null;
  avatarSize?: number;
  ringOffsetColor?: string;
}

/**
 * Compact header row pairing OfficialAvatar + display name + OfficialVerifiedTick.
 */
export const OfficialProfileHeader: React.FC<OfficialProfileHeaderProps> = ({
  name = OFFICIAL_PROFILE_NAME,
  handle = OFFICIAL_PROFILE_HANDLE,
  avatarUrl = OFFICIAL_DEFAULT_AVATAR,
  isOfficial = true,
  subtitle,
  avatarSize = 36,
  ringOffsetColor = SOCIAL_MONO.bg,
}) => {
  if (Platform.OS === 'web') {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
        <OfficialAvatar
          src={avatarUrl}
          alt={name}
          size={avatarSize}
          isOfficial={isOfficial}
          ringOffsetColor={ringOffsetColor}
        />
        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <span
              style={{
                color: SOCIAL_MONO.text,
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
            {isOfficial ? <OfficialVerifiedTick size={15} label="Official Profile" /> : null}
          </div>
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
        isOfficial={isOfficial}
        ringOffsetColor={ringOffsetColor}
      />
      <View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={{ color: SOCIAL_MONO.text, fontSize: 14, fontWeight: '600' }}>{name}</Text>
          {isOfficial ? <OfficialVerifiedTick size={14} label="Official Profile" /> : null}
        </View>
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
