import React from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Z_INDEX, slugifyLabel } from '../../constants/encoreTheme';
import { LYRICS_LANGUAGE_GROUPS } from '../../services/lyricsService';
import { BACKDROP_SCENE_OPTIONS, BackdropSelection } from '../../services/clipBackdropService';
import { LamhatClip, lamhatClipToTrack } from '../../services/phase2Service';
import { Track } from '../../types/catalog';
import { TABULAR_NUMS_STYLE } from '../../theme/tokens';
import { isCapacitorNative } from '../../platform/detect';
import {
  cancelExportJob,
  dismissExportJob,
  type ExportJob,
} from '../../lib/backgroundExportQueue';
import {
  triggerVideoDownload,
  tryNativeVideoShareDetailed,
} from '../../utils/lamhatVideoExporter';
import { buildShortShareMeta } from '../../utils/clipTitleFormat';
import {
  CLIPS_TOPIC_OPTIONS,
  QUICK_TRANSLATION_LANGS,
  buildSocialLinksFallback,
  saveTranslationLangPref,
} from './lamhatHelpers';

// Clips overlays always stay matte dark regardless of the global app theme.
const CLIPS_SHEET_COLORS = {
  overlay: 'rgba(10, 11, 12, 0.72)',
  bg: '#141416',
  surface: '#1C1D20',
  elevated: '#242528',
  border: 'rgba(255, 255, 255, 0.08)',
  borderStrong: 'rgba(255, 255, 255, 0.14)',
  text: '#E5E5E7',
  heading: '#FFFFFF',
  muted: '#8E9696',
  accent: '#348888',
  primaryBg: '#FFFFFF',
  primaryText: '#0A0B0C',
  danger: '#F87171',
  shadowMd: '0 8px 24px rgba(0, 0, 0, 0.52), 0 2px 6px rgba(0, 0, 0, 0.34)',
  shadowLg: '0 18px 44px rgba(0, 0, 0, 0.68), 0 4px 12px rgba(0, 0, 0, 0.45)',
} as const;

export interface LamhatExportStatusPillProps {
  activeExportJob: ExportJob | null;
  isDesktop: boolean;
  showToast: (msg: string) => void;
}

export const LamhatExportStatusPill: React.FC<LamhatExportStatusPillProps> = ({
  activeExportJob,
  isDesktop,
  showToast,
}) => (
  <>
      {/* Non-Blocking MP4 Download Progress / Ready / Error Pill */}
      {activeExportJob ? (
        <div
          role="status"
          aria-live="polite"
          data-testid="clip-download-status-pill"
          style={{
            position: 'fixed',
            bottom: isDesktop ? 24 : 'calc(34px + env(safe-area-inset-bottom, 0px))',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: Z_INDEX.TOAST,
            padding: '8px 16px',
            borderRadius: 14,
            backgroundColor: CLIPS_SHEET_COLORS.bg,
            border:
              activeExportJob.status === 'error'
                ? `1px solid ${CLIPS_SHEET_COLORS.danger}`
                : `1px solid ${CLIPS_SHEET_COLORS.border}`,
            color: CLIPS_SHEET_COLORS.text,
            fontSize: 13,
            fontWeight: 600,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            maxWidth: 'calc(100vw - 24px)',
            minWidth: isDesktop ? 220 : 200,
            boxShadow: CLIPS_SHEET_COLORS.shadowMd,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          {activeExportJob.status === 'ready' ? (
            <>
              <span style={{ whiteSpace: 'nowrap' }}>
                {activeExportJob.savedNativePath
                  ? `Saved · ${activeExportJob.savedNativePath}`
                  : 'Download ready'}
              </span>
              {activeExportJob.blob && activeExportJob.filename ? (
                <>
                  <button
                    type="button"
                    onClick={async () => {
                      const outcome = await tryNativeVideoShareDetailed({
                        blob: activeExportJob.blob!,
                        filename: activeExportJob.filename!,
                        title: activeExportJob.shareTitle || activeExportJob.title,
                      });
                      if (outcome === 'shared') {
                        dismissExportJob(activeExportJob.clipId);
                      } else if (outcome === 'unsupported') {
                        // Never silently trigger a download when Share is tapped
                        showToast(
                          'Direct share unavailable. Tap Download.'
                        );
                      }
                    }}
                    style={{
                      background: CLIPS_SHEET_COLORS.primaryBg,
                      border: 'none',
                      borderRadius: 9999,
                      padding: '4px 12px',
                      color: CLIPS_SHEET_COLORS.primaryText,
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    Share
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerVideoDownload(activeExportJob.blob!, activeExportJob.filename!);
                      dismissExportJob(activeExportJob.clipId);
                    }}
                    style={{
                      background: CLIPS_SHEET_COLORS.surface,
                      border: `1px solid ${CLIPS_SHEET_COLORS.border}`,
                      borderRadius: 9999,
                      padding: '4px 12px',
                      color: CLIPS_SHEET_COLORS.text,
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    Download
                  </button>
                </>
              ) : null}
              <button
                type="button"
                aria-label="Dismiss download notification"
                onClick={() => dismissExportJob(activeExportJob.clipId)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  padding: '4px 8px',
                  color: CLIPS_SHEET_COLORS.muted,
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <span aria-hidden="true">×</span>
              </button>
            </>
          ) : activeExportJob.status === 'error' ? (
            <>
              <span style={{ color: CLIPS_SHEET_COLORS.danger }}>
                {activeExportJob.error || 'Clip download failed'}
              </span>
              <button
                type="button"
                onClick={() => dismissExportJob(activeExportJob.clipId)}
                style={{
                  background: CLIPS_SHEET_COLORS.surface,
                  border: `1px solid ${CLIPS_SHEET_COLORS.border}`,
                  borderRadius: 9999,
                  padding: '4px 12px',
                  color: CLIPS_SHEET_COLORS.text,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Dismiss
              </button>
            </>
          ) : (
            <>
              <span style={TABULAR_NUMS_STYLE}>
                Downloading · {Math.round(Math.max(0, Math.min(1, activeExportJob.progress)) * 100)}%
              </span>
              <button
                type="button"
                onClick={() => cancelExportJob(activeExportJob.clipId)}
                style={{
                  background: CLIPS_SHEET_COLORS.surface,
                  border: `1px solid ${CLIPS_SHEET_COLORS.border}`,
                  borderRadius: 9999,
                  padding: '4px 12px',
                  color: CLIPS_SHEET_COLORS.text,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
            </>
          )}
          </div>
          {activeExportJob.status !== 'ready' && activeExportJob.status !== 'error' ? (
            <div
              style={{
                width: '100%',
                height: 3,
                borderRadius: 9999,
                backgroundColor: CLIPS_SHEET_COLORS.border,
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  height: '100%',
                  width: `${Math.round(Math.max(0, Math.min(1, activeExportJob.progress)) * 100)}%`,
                  backgroundColor: CLIPS_SHEET_COLORS.accent,
                  transition: 'width 120ms linear',
                }}
              />
            </div>
          ) : null}
        </div>
      ) : null}
  </>
);

export interface LamhatOverlaySheetsProps {
  isDesktop: boolean;
  filterSheetOpen: boolean;
  setFilterSheetOpen: (open: boolean) => void;
  topicFilter: string | null;
  setTopicFilter: (topic: string | null) => void;
  backdropSheetOpen: boolean;
  setBackdropSheetOpen: (open: boolean) => void;
  backdropSelection: BackdropSelection;
  setBackdropSelection: (sel: BackdropSelection) => void;
  translateSheetOpen: boolean;
  setTranslateSheetOpen: (open: boolean) => void;
  translationLang: string;
  setTranslationLang: (lang: string) => void;
  shareSheetClip: LamhatClip | null;
  setShareSheetClip: (clip: LamhatClip | null) => void;
  moreMenuClip: LamhatClip | null;
  setMoreMenuClip: (clip: LamhatClip | null) => void;
  playlistPickerClip: LamhatClip | null;
  setPlaylistPickerClip: (clip: LamhatClip | null) => void;
  exportState: { trackId: string; progress: number } | null;
  isMuted: boolean;
  setIsMuted: (muted: boolean) => void;
  handleUnmuteTap: () => void;
  handleConvertToFullTrack: (clip: LamhatClip) => void;
  runClipExport: (clip: LamhatClip, mode: 'share' | 'download') => void;
  handleDislikeOrNotInterested: (clip: LamhatClip) => void;
  isCollectionItemSaved: (collection: 'save_for_later', kind: 'clip', id: string) => boolean;
  toggleSaveCollectionItem: (collection: 'save_for_later', kind: 'clip', id: string, meta: any) => void;
  playlists: Array<{ id: string; name: string; trackIds: string[] }>;
  createPlaylist: (name: string) => Promise<{ id: string }>;
  addTrackToPlaylist: (playlistId: string, trackId: string) => Promise<void>;
  openReportModal: (track: Track) => void;
  showToast: (msg: string) => void;
  onNavigate?: (path: string) => void;
  onClose?: () => void;
}

export const LamhatOverlaySheets: React.FC<LamhatOverlaySheetsProps> = ({
  isDesktop,
  filterSheetOpen,
  setFilterSheetOpen,
  topicFilter,
  setTopicFilter,
  backdropSheetOpen,
  setBackdropSheetOpen,
  backdropSelection,
  setBackdropSelection,
  translateSheetOpen,
  setTranslateSheetOpen,
  translationLang,
  setTranslationLang,
  shareSheetClip,
  setShareSheetClip,
  moreMenuClip,
  setMoreMenuClip,
  playlistPickerClip,
  setPlaylistPickerClip,
  exportState,
  isMuted,
  setIsMuted,
  handleUnmuteTap,
  handleConvertToFullTrack,
  runClipExport,
  handleDislikeOrNotInterested,
  isCollectionItemSaved,
  toggleSaveCollectionItem,
  playlists,
  createPlaylist,
  addTrackToPlaylist,
  openReportModal,
  showToast,
  onNavigate,
  onClose,
}) => (
  <>
      {/* Discrete Filter Sheet / Popover (All (Auto) | Quran | Bayan | Naat | Hadith) */}
      {filterSheetOpen ? (
        <div
          onClick={() => setFilterSheetOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: Z_INDEX.MODAL_CONTENT,
            backgroundColor: 'rgba(10, 11, 12, 0.72)',
            display: 'flex',
            alignItems: isDesktop ? 'center' : 'flex-end',
            justifyContent: 'center',
            padding: isDesktop ? 16 : 0,
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Filter clips"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: isDesktop ? 340 : '100%',
              borderRadius: isDesktop ? 14 : '14px 14px 0 0',
              backgroundColor: '#141416',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              padding: 16,
              paddingBottom: isDesktop ? 16 : 'calc(18px + env(safe-area-inset-bottom, 0px))',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ color: '#E5E5E7', fontSize: 15, fontWeight: 600 }}>Topic</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {topicFilter ? (
                  <button
                    type="button"
                    onClick={() => {
                      setTopicFilter(null);
                      setFilterSheetOpen(false);
                    }}
                    style={{
                      height: 26,
                      padding: '0 8px',
                      borderRadius: 6,
                      border: '1px solid rgba(52, 136, 136, 0.5)',
                      backgroundColor: '#1C1D20',
                      color: '#E5E5E7',
                      fontSize: 12,
                      fontWeight: 500,
                      cursor: 'pointer',
                    }}
                  >
                    {topicFilter} ×
                  </button>
                ) : null}
                <button
                  type="button"
                  aria-label="Close Filter"
                  onClick={() => setFilterSheetOpen(false)}
                  style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: 4 }}
                >
                  <Ionicons name="close" size={18} color="#8E9696" aria-hidden={true} />
                </button>
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {CLIPS_TOPIC_OPTIONS.map((opt) => {
                const selected = topicFilter === opt.id;
                return (
                  <button
                    key={opt.id || 'auto'}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setTopicFilter(opt.id);
                      setFilterSheetOpen(false);
                    }}
                    style={{
                      height: 40,
                      padding: '0 12px',
                      borderRadius: 8,
                      border: selected
                        ? '1px solid #348888'
                        : '1px solid rgba(255, 255, 255, 0.08)',
                      backgroundColor: selected ? '#1C1D20' : '#141416',
                      color: selected ? '#E5E5E7' : '#8E9696',
                      fontSize: 13,
                      fontWeight: selected ? 600 : 500,
                      cursor: 'pointer',
                      textAlign: 'left',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <span>{opt.label}</span>
                    {selected ? (
                      <span
                        aria-hidden="true"
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: 9999,
                          backgroundColor: '#348888',
                        }}
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}

      {/* Backdrop Switcher Sheet (virtual_extract only) */}
      {backdropSheetOpen ? (
        <div
          onClick={() => setBackdropSheetOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: Z_INDEX.MODAL_CONTENT,
            backgroundColor: CLIPS_SHEET_COLORS.overlay,
            display: 'flex',
            alignItems: isDesktop ? 'center' : 'flex-end',
            justifyContent: 'center',
            padding: isDesktop ? 16 : 0,
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Backdrop scene"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: isDesktop ? 360 : '100%',
              borderRadius: isDesktop ? 14 : '14px 14px 0 0',
              backgroundColor: CLIPS_SHEET_COLORS.bg,
              border: `1px solid ${CLIPS_SHEET_COLORS.border}`,
              boxShadow: CLIPS_SHEET_COLORS.shadowLg,
              padding: 16,
              paddingBottom: isDesktop ? 16 : 'calc(16px + env(safe-area-inset-bottom, 0px))',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              overscrollBehavior: 'contain',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ color: CLIPS_SHEET_COLORS.heading, fontSize: 16, fontWeight: 600 }}>
                Backdrop scene
              </span>
              <button
                type="button"
                aria-label="Close Backdrop selector"
                onClick={() => setBackdropSheetOpen(false)}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer' }}
              >
                <Ionicons name="close" size={20} color={CLIPS_SHEET_COLORS.muted} aria-hidden={true} />
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {BACKDROP_SCENE_OPTIONS.map((opt) => {
                const selected = backdropSelection === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setBackdropSelection(opt.key);
                      setBackdropSheetOpen(false);
                    }}
                    style={{
                      height: 38,
                      padding: '0 12px',
                      borderRadius: 8,
                      border: selected
                        ? `1px solid ${CLIPS_SHEET_COLORS.accent}`
                        : `1px solid ${CLIPS_SHEET_COLORS.border}`,
                      backgroundColor: selected
                        ? CLIPS_SHEET_COLORS.surface
                        : CLIPS_SHEET_COLORS.bg,
                      color: selected ? CLIPS_SHEET_COLORS.heading : CLIPS_SHEET_COLORS.text,
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}

      {/* Translation Language Switcher Sheet (virtual_extract only) */}
      {translateSheetOpen ? (
        <div
          onClick={() => setTranslateSheetOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: Z_INDEX.MODAL_CONTENT,
            backgroundColor: CLIPS_SHEET_COLORS.overlay,
            display: 'flex',
            alignItems: isDesktop ? 'center' : 'flex-end',
            justifyContent: 'center',
            padding: isDesktop ? 16 : 0,
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Translation language"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: isDesktop ? 380 : '100%',
              maxHeight: isDesktop ? '76dvh' : '82dvh',
              borderRadius: isDesktop ? 14 : '14px 14px 0 0',
              backgroundColor: CLIPS_SHEET_COLORS.bg,
              border: `1px solid ${CLIPS_SHEET_COLORS.border}`,
              boxShadow: CLIPS_SHEET_COLORS.shadowLg,
              padding: 16,
              paddingBottom: isDesktop ? 16 : 'calc(16px + env(safe-area-inset-bottom, 0px))',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              overflow: 'hidden',
              overscrollBehavior: 'contain',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ color: CLIPS_SHEET_COLORS.heading, fontSize: 16, fontWeight: 600 }}>
                Translation language
              </span>
              <button
                type="button"
                aria-label="Close Translation selector"
                onClick={() => setTranslateSheetOpen(false)}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer' }}
              >
                <Ionicons name="close" size={20} color={CLIPS_SHEET_COLORS.muted} aria-hidden={true} />
              </button>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {QUICK_TRANSLATION_LANGS.map((ql) => {
                const selected = translationLang === ql.code;
                return (
                  <button
                    key={ql.code}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setTranslationLang(ql.code);
                      saveTranslationLangPref(ql.code);
                      setTranslateSheetOpen(false);
                    }}
                    style={{
                      height: 32,
                      padding: '0 12px',
                      borderRadius: 9999,
                      border: selected
                        ? `1px solid ${CLIPS_SHEET_COLORS.accent}`
                        : `1px solid ${CLIPS_SHEET_COLORS.border}`,
                      backgroundColor: selected
                        ? CLIPS_SHEET_COLORS.surface
                        : CLIPS_SHEET_COLORS.bg,
                      color: selected ? CLIPS_SHEET_COLORS.heading : CLIPS_SHEET_COLORS.text,
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {ql.label}
                  </button>
                );
              })}
            </div>

            <div
              style={{
                overflowY: 'auto',
                overscrollBehavior: 'contain',
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 8,
                paddingTop: 4,
              }}
            >
              {LYRICS_LANGUAGE_GROUPS.filter((g) => g.id !== 'original')
                .flatMap((g) => g.options)
                .map((opt) => {
                  const selected = translationLang === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        setTranslationLang(opt.code);
                        saveTranslationLangPref(opt.code);
                        setTranslateSheetOpen(false);
                      }}
                      style={{
                        padding: '8px 12px',
                        borderRadius: 8,
                        border: selected
                          ? `1px solid ${CLIPS_SHEET_COLORS.accent}`
                          : `1px solid ${CLIPS_SHEET_COLORS.border}`,
                        backgroundColor: selected
                          ? CLIPS_SHEET_COLORS.surface
                          : CLIPS_SHEET_COLORS.bg,
                        color: selected ? CLIPS_SHEET_COLORS.heading : CLIPS_SHEET_COLORS.text,
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      {opt.name}
                    </button>
                  );
                })}
            </div>
          </div>
        </div>
      ) : null}

      {/* Social Share Sheet */}
      {shareSheetClip ? (
        <div
          onClick={() => setShareSheetClip(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: Z_INDEX.MODAL_CONTENT,
            backgroundColor: CLIPS_SHEET_COLORS.overlay,
            display: 'flex',
            alignItems: isDesktop ? 'center' : 'flex-end',
            justifyContent: 'center',
            padding: isDesktop ? 16 : 0,
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Share clip"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: isDesktop ? 380 : '100%',
              borderRadius: isDesktop ? 12 : '16px 16px 0 0',
              backgroundColor: CLIPS_SHEET_COLORS.bg,
              border: `1px solid ${CLIPS_SHEET_COLORS.border}`,
              boxShadow: CLIPS_SHEET_COLORS.shadowLg,
              padding: 16,
              paddingBottom: isDesktop ? 16 : 'calc(16px + env(safe-area-inset-bottom, 0px))',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              overscrollBehavior: 'contain',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
              <span style={{ color: CLIPS_SHEET_COLORS.heading, fontSize: 16, fontWeight: 600 }}>
                Share clip
              </span>
              <button
                type="button"
                aria-label="Close share sheet"
                onClick={() => setShareSheetClip(null)}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer' }}
              >
                <Ionicons name="close" size={20} color={CLIPS_SHEET_COLORS.muted} aria-hidden={true} />
              </button>
            </div>
            {(() => {
              const link =
                shareSheetClip.deep_link ||
                `https://taffarus.com/clips/${encodeURIComponent(shareSheetClip.track_id)}`;
              const { shareTitle } = buildShortShareMeta(
                shareSheetClip.title,
                shareSheetClip.reciter_name,
                link
              );
              const urls = buildSocialLinksFallback(link, shareTitle);
              const canFileShare =
                isCapacitorNative() ||
                (typeof navigator !== 'undefined' &&
                  typeof navigator.share === 'function' &&
                  typeof navigator.canShare === 'function');
              return (
                <>
                  {shareSheetClip.clip_source !== 'native_clip' ? (
                    <>
                      {canFileShare ? (
                        <button
                          type="button"
                          onClick={() => {
                            const c = shareSheetClip;
                            setShareSheetClip(null);
                            void runClipExport(c, 'share');
                          }}
                          style={{
                            height: 40,
                            borderRadius: 8,
                            border: 'none',
                            backgroundColor: CLIPS_SHEET_COLORS.primaryBg,
                            color: CLIPS_SHEET_COLORS.primaryText,
                            fontSize: 14,
                            fontWeight: 600,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 8,
                          }}
                        >
                          <Ionicons
                            name="share-social-outline"
                            size={16}
                            color={CLIPS_SHEET_COLORS.primaryText}
                            aria-hidden={true}
                          />
                            <span>Share</span>
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => {
                          const c = shareSheetClip;
                          setShareSheetClip(null);
                          runClipExport(c, 'download');
                        }}
                        style={{
                          height: 40,
                          borderRadius: 8,
                          border: canFileShare ? `1px solid ${CLIPS_SHEET_COLORS.border}` : 'none',
                          backgroundColor: canFileShare
                            ? CLIPS_SHEET_COLORS.surface
                            : CLIPS_SHEET_COLORS.primaryBg,
                          color: canFileShare
                            ? CLIPS_SHEET_COLORS.text
                            : CLIPS_SHEET_COLORS.primaryText,
                          fontSize: 14,
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 8,
                        }}
                      >
                        <Ionicons
                          name="download-outline"
                          size={16}
                          color={
                            canFileShare
                              ? CLIPS_SHEET_COLORS.text
                              : CLIPS_SHEET_COLORS.primaryText
                          }
                          aria-hidden={true}
                        />
                        <span>Download</span>
                      </button>
                    </>
                  ) : shareSheetClip.video_url ? (
                    <button
                      type="button"
                      onClick={() => {
                        const clip = shareSheetClip;
                        setShareSheetClip(null);
                        runClipExport(clip, 'download');
                      }}
                      style={{
                        height: 40,
                        borderRadius: 8,
                        backgroundColor: CLIPS_SHEET_COLORS.primaryBg,
                        color: CLIPS_SHEET_COLORS.primaryText,
                        fontSize: 14,
                        fontWeight: 600,
                        textDecoration: 'none',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8,
                      }}
                    >
                      <Ionicons
                        name="download-outline"
                        size={16}
                        color={CLIPS_SHEET_COLORS.primaryText}
                        aria-hidden={true}
                      />
                      <span>Download</span>
                    </button>
                  ) : null}

                  {[
                    { label: 'Share to WhatsApp', href: urls.whatsapp, icon: 'logo-whatsapp' as const },
                    { label: 'Share to Telegram', href: urls.telegram, icon: 'paper-plane-outline' as const },
                    { label: 'Share to Facebook', href: urls.facebook, icon: 'logo-facebook' as const },
                    { label: 'Share to X', href: urls.x, icon: 'logo-twitter' as const },
                  ].map((s) => (
                    <a
                      key={s.label}
                      href={s.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setShareSheetClip(null)}
                      style={{
                        height: 38,
                        padding: '0 16px',
                        borderRadius: 8,
                        backgroundColor: CLIPS_SHEET_COLORS.surface,
                        color: CLIPS_SHEET_COLORS.text,
                        fontSize: 14,
                        fontWeight: 600,
                        textDecoration: 'none',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                      }}
                    >
                      <Ionicons name={s.icon} size={17} color={CLIPS_SHEET_COLORS.muted} aria-hidden={true} />
                      <span>{s.label}</span>
                    </a>
                  ))}
                  <button
                    type="button"
                    onClick={async () => {
                      if (navigator.clipboard?.writeText) {
                        await navigator.clipboard.writeText(link).catch(() => {});
                        showToast('Clip link copied');
                      }
                      setShareSheetClip(null);
                    }}
                    style={{
                      height: 38,
                      padding: '0 16px',
                      borderRadius: 8,
                      border: `1px solid ${CLIPS_SHEET_COLORS.border}`,
                      backgroundColor: 'transparent',
                      color: CLIPS_SHEET_COLORS.text,
                      fontSize: 14,
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                    }}
                  >
                    <Ionicons name="link-outline" size={17} color={CLIPS_SHEET_COLORS.muted} aria-hidden={true} />
                    <span>Copy link</span>
                  </button>
                </>
              );
            })()}
          </div>
        </div>
      ) : null}

      {/* Overflow Three-Dot Menu (Branches cleanly on native_clip vs virtual_extract) */}
      {moreMenuClip ? (
        <div
          onClick={() => setMoreMenuClip(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: Z_INDEX.MODAL_CONTENT,
            backgroundColor: CLIPS_SHEET_COLORS.overlay,
            display: 'flex',
            alignItems: isDesktop ? 'center' : 'flex-end',
            justifyContent: 'center',
            padding: isDesktop ? 16 : 0,
          }}
        >
          <div
            role="menu"
            aria-label="Clip options"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: isDesktop ? 320 : '100%',
              borderRadius: isDesktop ? 12 : '16px 16px 0 0',
              backgroundColor: CLIPS_SHEET_COLORS.bg,
              border: `1px solid ${CLIPS_SHEET_COLORS.border}`,
              boxShadow: CLIPS_SHEET_COLORS.shadowLg,
              padding: 8,
              paddingBottom: isDesktop ? 8 : 'calc(16px + env(safe-area-inset-bottom, 0px))',
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
              overscrollBehavior: 'contain',
            }}
          >
            {[
              ...(moreMenuClip.clip_source !== 'native_clip'
                ? [
                    {
                      icon: 'play-circle-outline' as const,
                      label: 'Listen full track',
                      onPress: () => {
                        const c = moreMenuClip;
                        setMoreMenuClip(null);
                        handleConvertToFullTrack(c);
                      },
                    },
                    {
                      icon: 'images-outline' as const,
                      label: 'Backdrop scene',
                      onPress: () => {
                        setMoreMenuClip(null);
                        setBackdropSheetOpen(true);
                      },
                    },
                    {
                      icon: 'share-social-outline' as const,
                      label:
                        exportState &&
                        (exportState.trackId === (moreMenuClip.clip_id || moreMenuClip.track_id) ||
                          exportState.trackId === moreMenuClip.track_id)
                          ? `Preparing · ${Math.round((exportState.progress || 0) * 100)}%`
                          : 'Share',
                      onPress: () => {
                        const c = moreMenuClip;
                        setMoreMenuClip(null);
                        runClipExport(c, 'share');
                      },
                    },
                    {
                      icon: 'add-circle-outline' as const,
                      label: 'Save to playlist',
                      onPress: () => {
                        const c = moreMenuClip;
                        setMoreMenuClip(null);
                        setPlaylistPickerClip(c);
                      },
                    },
                  ]
                : []),
              {
                icon: 'download-outline' as const,
                label:
                  exportState &&
                  (exportState.trackId === (moreMenuClip.clip_id || moreMenuClip.track_id) ||
                    exportState.trackId === moreMenuClip.track_id)
                    ? `Downloading · ${Math.round((exportState.progress || 0) * 100)}%`
                    : 'Download',
                onPress: () => {
                  const c = moreMenuClip;
                  setMoreMenuClip(null);
                  runClipExport(c, 'download');
                },
              },
              {
                icon: 'link-outline' as const,
                label: 'Copy link',
                onPress: async () => {
                  const link =
                    moreMenuClip.deep_link ||
                    `https://taffarus.com/clips/${encodeURIComponent(moreMenuClip.track_id)}`;
                  if (navigator.clipboard?.writeText) {
                    await navigator.clipboard.writeText(link).catch(() => {});
                    showToast('Clip link copied');
                  }
                  setMoreMenuClip(null);
                },
              },
              {
                icon: isCollectionItemSaved(
                  'save_for_later',
                  'clip',
                  moreMenuClip.clip_id || moreMenuClip.track_id
                )
                  ? ('bookmark' as const)
                  : ('bookmark-outline' as const),
                label: isCollectionItemSaved(
                  'save_for_later',
                  'clip',
                  moreMenuClip.clip_id || moreMenuClip.track_id
                )
                  ? 'Saved for later'
                  : 'Save for later',
                onPress: () => {
                  const clipKeyId = moreMenuClip.clip_id || moreMenuClip.track_id;
                  const wasSaved = isCollectionItemSaved('save_for_later', 'clip', clipKeyId);
                  toggleSaveCollectionItem('save_for_later', 'clip', clipKeyId, {
                    title: moreMenuClip.title,
                    subtitle: moreMenuClip.reciter_name,
                    cover_url: moreMenuClip.artwork_url || moreMenuClip.reciter_avatar_url || null,
                    track_id: moreMenuClip.track_id,
                  });
                  showToast(wasSaved ? 'Removed from Save for later' : 'Saved for later');
                  setMoreMenuClip(null);
                },
              },
              {
                icon: isMuted ? ('volume-high-outline' as const) : ('volume-mute-outline' as const),
                label: isMuted ? 'Unmute' : 'Mute',
                onPress: () => {
                  if (isMuted) {
                    handleUnmuteTap();
                    showToast('Clip unmuted');
                  } else {
                    setIsMuted(true);
                    showToast('Clip muted');
                  }
                  setMoreMenuClip(null);
                },
              },
              {
                icon: 'thumbs-down-outline' as const,
                label: 'Not interested',
                onPress: () => handleDislikeOrNotInterested(moreMenuClip),
              },
              ...(onNavigate
                ? [
                    {
                      icon: 'person-outline' as const,
                      label: 'Go to creator profile',
                      onPress: () => {
                        const slug =
                          moreMenuClip.reciter_slug || slugifyLabel(moreMenuClip.reciter_name || 'scholar');
                        setMoreMenuClip(null);
                        onClose?.();
                        onNavigate(`/scholar/${encodeURIComponent(slug)}`);
                      },
                    },
                  ]
                : []),
              {
                icon: 'flag-outline' as const,
                label: 'Report',
                onPress: () => {
                  const tr = lamhatClipToTrack(moreMenuClip);
                  setMoreMenuClip(null);
                  openReportModal(tr);
                },
              },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                onClick={item.onPress}
                style={{
                  height: 38,
                  padding: '0 12px',
                  borderRadius: 8,
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: CLIPS_SHEET_COLORS.text,
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  textAlign: 'left',
                }}
              >
                <Ionicons name={item.icon} size={17} color={CLIPS_SHEET_COLORS.muted} aria-hidden={true} />
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {/* Add-to-Playlist Modal */}
      {playlistPickerClip ? (
        <div
          onClick={() => setPlaylistPickerClip(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: Z_INDEX.MODAL_CONTENT,
            backgroundColor: CLIPS_SHEET_COLORS.overlay,
            display: 'flex',
            alignItems: isDesktop ? 'center' : 'flex-end',
            justifyContent: 'center',
            padding: isDesktop ? 16 : 0,
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Add to playlist"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: isDesktop ? 380 : '100%',
              borderRadius: isDesktop ? 12 : '16px 16px 0 0',
              backgroundColor: CLIPS_SHEET_COLORS.bg,
              border: `1px solid ${CLIPS_SHEET_COLORS.border}`,
              boxShadow: CLIPS_SHEET_COLORS.shadowLg,
              padding: 16,
              paddingBottom: isDesktop ? 16 : 'calc(16px + env(safe-area-inset-bottom, 0px))',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              overscrollBehavior: 'contain',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ color: CLIPS_SHEET_COLORS.heading, fontSize: 16, fontWeight: 600 }}>
                Add to playlist
              </span>
              <button
                type="button"
                aria-label="Close playlist modal"
                onClick={() => setPlaylistPickerClip(null)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: CLIPS_SHEET_COLORS.muted,
                  cursor: 'pointer',
                }}
              >
                <Ionicons name="close" size={20} color={CLIPS_SHEET_COLORS.muted} aria-hidden={true} />
              </button>
            </div>

            <button
              type="button"
              onClick={async () => {
                const pl = await createPlaylist('Saved from Clips');
                await addTrackToPlaylist(pl.id, playlistPickerClip.track_id);
                showToast('Added to "Saved from Clips"');
                setPlaylistPickerClip(null);
              }}
              style={{
                height: 40,
                borderRadius: 8,
                border: `1px solid ${CLIPS_SHEET_COLORS.borderStrong}`,
                backgroundColor: CLIPS_SHEET_COLORS.surface,
                color: CLIPS_SHEET_COLORS.text,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              + Create &quot;Saved from Clips&quot;
            </button>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                maxHeight: 220,
                overflowY: 'auto',
                overscrollBehavior: 'contain',
              }}
            >
              {playlists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={async () => {
                    await addTrackToPlaylist(pl.id, playlistPickerClip.track_id);
                    showToast(`Added to ${pl.name}`);
                    setPlaylistPickerClip(null);
                  }}
                  style={{
                    padding: '12px 12px',
                    borderRadius: 8,
                    border: 'none',
                    backgroundColor: CLIPS_SHEET_COLORS.elevated,
                    color: CLIPS_SHEET_COLORS.text,
                    textAlign: 'left',
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {pl.name} ({pl.trackIds.length})
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}
  </>
);
