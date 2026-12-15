import React, { useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ENCORE } from '../constants/encoreTheme';
import { LAWAIH_TOKENS } from '../theme/tokens';

interface NotFoundScreenProps {
  attemptedPath: string;
  onNavigate: (path: string) => void;
}

export const NotFoundScreen: React.FC<NotFoundScreenProps> = ({
  attemptedPath,
  onNavigate,
}) => {
  const [query, setQuery] = useState('');

  if (Platform.OS !== 'web') {
    return (
      <View style={styles.nativeWrap}>
        <Text style={styles.nativeCode}>404</Text>
        <Text style={styles.nativeTitle}>Page not found</Text>
        <Text style={styles.nativeSub}>
          We could not find a recording, scholar, or book at {attemptedPath}.
        </Text>
        <TouchableOpacity style={styles.nativeBtn} onPress={() => onNavigate('/')}>
          <Text style={styles.nativeBtnText}>Back to home</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <div
      style={{
        minHeight: '100%',
        backgroundColor: ENCORE.bgBase,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '48px 24px 120px',
        textAlign: 'center',
      }}
    >
      <div
        style={{
          maxWidth: 520,
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 16,
        }}
      >
        <h1
          style={{
            margin: 0,
            color: ENCORE.textPrimary,
            fontSize: 'clamp(24px, 4vw, 40px)',
            fontWeight: 600,
            letterSpacing: '-0.02em',
            lineHeight: 1.1,
          }}
        >
          We couldn&apos;t find that page
        </h1>

        <p
          style={{
            margin: 0,
            color: ENCORE.textSecondary,
            fontSize: 16,
            lineHeight: 1.6,
          }}
        >
          The link <code style={{ color: ENCORE.textPrimary }}>{attemptedPath}</code> does not match an active recording, scholar, or Sunni Kutub volume.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const q = query.trim();
            onNavigate(q ? `/search?q=${encodeURIComponent(q)}` : '/search');
          }}
          style={{
            width: '100%',
            maxWidth: 420,
            marginTop: 8,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            backgroundColor: ENCORE.bgElevated,
            border: `1px solid ${ENCORE.borderSubtle}`,
            borderRadius: 9999,
            padding: '4px 8px 4px 16px',
          }}
        >
          <Ionicons name="search" size={18} color={ENCORE.textSecondary} aria-hidden={true} />
          <input
            type="search"
            name="q"
            autoComplete="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Quran, Naats, Bayans, or Kutub…"
            aria-label="Search Taffarus catalog"
            style={{
              flex: 1,
              minWidth: 0,
              height: 36,
              background: 'transparent',
              border: 'none',
              color: ENCORE.textPrimary,
              fontSize: 14,
            }}
          />
          <button
            type="submit"
            style={{
              height: 34,
              padding: '0 16px',
              borderRadius: 9999,
              border: 'none',
              backgroundColor: ENCORE.accentPrimary,
              color: ENCORE.accentOnPrimary,
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Search
          </button>
        </form>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            marginTop: 12,
          }}
        >
          <button
            type="button"
            onClick={() => onNavigate('/')}
            style={{
              height: 40,
              padding: '0 24px',
              borderRadius: 9999,
              border: 'none',
              backgroundColor: ENCORE.accentPrimary,
              color: ENCORE.accentOnPrimary,
              fontSize: 14,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Home
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/books')}
            style={{
              height: 40,
              padding: '0 20px',
              borderRadius: 9999,
              border: `1px solid ${ENCORE.borderStrong}`,
              backgroundColor: 'transparent',
              color: LAWAIH_TOKENS.textPrimary,
              fontSize: 14,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Sunni Kutub
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/scholars')}
            style={{
              height: 40,
              padding: '0 20px',
              borderRadius: 9999,
              border: `1px solid ${ENCORE.borderStrong}`,
              backgroundColor: 'transparent',
              color: LAWAIH_TOKENS.textPrimary,
              fontSize: 14,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Scholars
          </button>
        </div>
      </div>
    </div>
  );
};

const styles = StyleSheet.create({
  nativeWrap: {
    flex: 1,
    backgroundColor: ENCORE.bgBase,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  nativeCode: {
    color: ENCORE.textSecondary,
    fontSize: 14,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  nativeTitle: {
    color: LAWAIH_TOKENS.textPrimary,
    fontSize: 24,
    fontWeight: '700',
  },
  nativeSub: {
    color: ENCORE.textSecondary,
    fontSize: 14,
    textAlign: 'center',
  },
  nativeBtn: {
    marginTop: 8,
    backgroundColor: ENCORE.accentPrimary,
    borderRadius: 9999,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  nativeBtnText: {
    color: ENCORE.accentOnPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
});
