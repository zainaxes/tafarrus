import React from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { DecorativeIonicons as Ionicons } from '../DecorativeIonicons';
import { ENCORE, Z_LAYERS, getUiTextAlign, getUiTextDir, isRtlText } from '../../constants/encoreTheme';
import { SmartArtwork } from '../SmartArtwork';
import { LAWAIH_TOKENS } from '../../theme/tokens';

export interface RadioCircleItem {
  uri?: string | null;
  title?: string;
  categoryHint?: string | null;
  isPortrait?: boolean;
}

export interface RadioMixCardProps {
  title: string;
  subtitle: string;
  badge?: 'RADIO' | 'MIX' | 'LIVE';
  colorIndex?: number;
  imageUri?: string | null;
  circleItems?: RadioCircleItem[];
  categoryHint?: string | null;
  isLive?: boolean;
  isPlaying?: boolean;
  connectionState?: 'idle' | 'connecting' | 'live' | 'error';
  compact?: boolean;
  onPress: () => void;
  onPlayPress: () => void;
}

/**
 * Dull Matte Black 24/7 Haramain & Scholar Radio Card:
 * #1D1D1D matte card with subtle ceramic-teal border, single clean centered circular
 * visual on #141414 canvas (zero pastel blocks, zero flanking unrelated portraits),
 * compact top-left ● LIVE / 24/7 badges, and 2-line title + 1-line subtitle below.
 */
export const RadioMixCard: React.FC<RadioMixCardProps> = ({
  title,
  subtitle,
  badge = 'RADIO',
  imageUri,
  circleItems,
  categoryHint,
  isLive = false,
  isPlaying = false,
  connectionState,
  compact = false,
  onPress,
  onPlayPress,
}) => {
  const cardWidth = compact ? 152 : 184;
  const artSize = cardWidth - 24;
  const centerSize = Math.round(artSize * 0.58);
  const rtl = isRtlText(title);
  const uiDir = getUiTextDir();
  const uiAlign = getUiTextAlign();

  const centerCircle: RadioCircleItem = circleItems?.[0] || {
    uri: imageUri,
    title,
    categoryHint,
    isPortrait: !isLive,
  };

  if (Platform.OS === 'web') {
    return (
      <div
        className="lawaih-radio-card"
        role="button"
        tabIndex={0}
        onClick={onPress}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onPress();
          }
        }}
        style={{
          width: cardWidth,
          flexShrink: 0,
          padding: 0,
          borderRadius: 6,
          backgroundColor: 'transparent',
          border: 'none',
          transition: 'opacity 180ms cubic-bezier(0.2, 0, 0, 1)',
          cursor: 'pointer',
          display: 'flex',
          flexDirection: 'column',
          boxSizing: 'border-box',
        }}
      >
        {/* Raw Radio Cover Canvas */}
        <div
          style={{
            position: 'relative',
            width: artSize,
            height: artSize,
            borderRadius: 6,
            backgroundColor: ENCORE.bgSurface,
            border: `1px solid ${ENCORE.borderSubtle}`,
            marginBottom: 8,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            padding: 8,
            boxSizing: 'border-box',
          }}
        >
          {/* Top Row: LIVE / Radio icon + 24/7 or RADIO pill badge */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              zIndex: 3,
            }}
          >
            {isLive ? (
              connectionState === 'live' || (connectionState === undefined && isPlaying) ? (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    backgroundColor: ENCORE.stateDangerSurface,
                    border: `1px solid ${ENCORE.stateDanger}`,
                    color: ENCORE.stateDanger,
                    borderRadius: 4,
                    padding: '2px 8px',
                    fontSize: 11,
                    fontWeight: 600,
                    letterSpacing: 0.6,
                  }}
                >
                  <span
                    className="encore-live-dot"
                    style={{
                      width: 5,
                      height: 5,
                      borderRadius: '50%',
                      backgroundColor: ENCORE.accentLive,
                    }}
                  />
                  LIVE
                </span>
              ) : (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    backgroundColor: ENCORE.bgElevated,
                    border: `1px solid ${ENCORE.borderSubtle}`,
                    color: ENCORE.textSecondary,
                    borderRadius: 4,
                    padding: '2px 8px',
                    fontSize: 11,
                    fontWeight: 600,
                  }}
                >
                  {connectionState === 'connecting'
                    ? 'Connecting'
                    : connectionState === 'error'
                    ? 'Unavailable'
                    : 'Stream'}
                </span>
              )
            ) : (
              <Ionicons name="radio-outline" size={14} color={LAWAIH_TOKENS.textSecondary} />
            )}

            <span
              style={{
                backgroundColor: ENCORE.bgElevated,
                border: `1px solid ${ENCORE.borderSubtle}`,
                color: ENCORE.textSecondary,
                borderRadius: 4,
                padding: '2px 8px',
                fontSize: 11,
                fontWeight: 600,
                fontVariantNumeric: 'tabular-nums',
                letterSpacing: 0.9,
              }}
            >
              {isLive && badge === 'LIVE' ? '24/7' : badge}
            </span>
          </div>

          {/* Single Centered Visual */}
          <div
            style={{
              position: 'absolute',
              top: '53%',
              left: 0,
              right: 0,
              height: centerSize + 12,
              transform: 'translateY(-50%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              pointerEvents: 'none',
              zIndex: 1,
            }}
          >
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                width: centerSize + 12,
                height: centerSize + 12,
                borderRadius: '50%',
                border: `1px solid ${ENCORE.borderSubtle}`,
                pointerEvents: 'none',
              }}
            />
            <div
              style={{
                position: 'relative',
                width: centerSize,
                height: centerSize,
                borderRadius: '50%',
                border: `2px solid ${LAWAIH_TOKENS.bgCanvas}`,
                boxShadow: ENCORE.shadowMd,
                overflow: 'hidden',
                backgroundColor: LAWAIH_TOKENS.bgEditorial,
                zIndex: 2,
              }}
            >
              <SmartArtwork
                uri={centerCircle.uri}
                title={centerCircle.title || title}
                categoryHint={centerCircle.categoryHint || categoryHint}
                size={centerSize}
                borderRadius={centerSize / 2}
                isPortrait={centerCircle.isPortrait ?? !isLive}
              />
            </div>
          </div>

          {/* Hover-only Play/Pause FAB */}
          <button
            type="button"
            aria-label={isPlaying ? `Pause ${title}` : `Play ${title}`}
            className={`encore-card-fab play-btn${isPlaying ? ' is-playing' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              onPlayPress();
            }}
            style={{
              position: 'absolute',
              right: 8,
              bottom: 8,
              width: 40,
              height: 40,
              borderRadius: '50%',
              backgroundColor: LAWAIH_TOKENS.accentPrimary,
              border: 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              boxShadow: ENCORE.shadowMd,
              padding: 0,
              zIndex: Z_LAYERS.cardOverlay,
            }}
          >
            <Ionicons
              name={isPlaying ? 'pause' : 'play'}
              size={18}
              color={LAWAIH_TOKENS.accentOnPrimary}
              style={isPlaying ? undefined : { marginLeft: 2 }}
            />
          </button>
        </div>

        {/* Clean 2-Line Title + 1-Line Subtitle Below Artwork */}
        <div
          dir={uiDir}
          title={title}
          style={{
            width: '100%',
            color: LAWAIH_TOKENS.textPrimary,
            fontSize: 14,
            fontWeight: 600,
            lineHeight: rtl ? 1.55 : 1.32,
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
            textAlign: uiAlign,
          }}
        >
          <bdi style={{ unicodeBidi: 'isolate' }}>{title}</bdi>
        </div>
        <div
          dir={uiDir}
          title={subtitle}
          style={{
            width: '100%',
            color: LAWAIH_TOKENS.textSubdued,
            fontSize: 13,
            fontWeight: 400,
            lineHeight: 1.35,
            marginTop: 4,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            textAlign: uiAlign,
          }}
        >
          <bdi style={{ unicodeBidi: 'isolate' }}>{subtitle}</bdi>
        </div>
      </div>
    );
  }

  // Native fallback
  return (
    <TouchableOpacity
      accessibilityRole="button"
      style={[styles.nativeCard, { width: cardWidth }]}
      onPress={onPress}
      activeOpacity={0.85}
    >
      <View style={[styles.nativeCover, { width: artSize, height: artSize }]}>
        <Text style={styles.nativeBadge}>{isLive && badge === 'LIVE' ? '24/7' : badge}</Text>
        <View style={styles.nativeTrioRow}>
          <View
            style={[
              styles.nativeCenterCircle,
              {
                width: centerSize,
                height: centerSize,
                borderRadius: centerSize / 2,
              },
            ]}
          >
            <SmartArtwork
              uri={centerCircle.uri}
              title={centerCircle.title || title}
              size={centerSize}
              borderRadius={centerSize / 2}
              isPortrait={centerCircle.isPortrait ?? !isLive}
            />
          </View>
        </View>
        <View style={{ height: 4 }} />
      </View>
      <Text style={styles.nativeTitle} numberOfLines={2}>
        {title}
      </Text>
      <Text style={styles.nativeSub} numberOfLines={1}>
        {subtitle}
      </Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  nativeCard: {
    padding: 12,
    borderRadius: 8,
    backgroundColor: LAWAIH_TOKENS.bgSurface,
    borderWidth: 1,
    borderColor: LAWAIH_TOKENS.borderSubtle,
  },
  nativeCover: {
    borderRadius: 6,
    padding: 8,
    backgroundColor: LAWAIH_TOKENS.bgCanvas,
    justifyContent: 'space-between',
    marginBottom: 12,
    overflow: 'hidden',
  },
  nativeBadge: {
    alignSelf: 'flex-end',
    color: LAWAIH_TOKENS.textSecondary,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.9,
  },
  nativeTrioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nativeCenterCircle: {
    borderWidth: 2,
    borderColor: LAWAIH_TOKENS.bgCanvas,
    overflow: 'hidden',
  },
  nativeTitle: {
    color: LAWAIH_TOKENS.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  nativeSub: {
    color: LAWAIH_TOKENS.textSubdued,
    fontSize: 13,
    marginTop: 4,
  },
});
