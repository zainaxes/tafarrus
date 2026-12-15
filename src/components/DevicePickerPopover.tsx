/**
 * Taffarus Phase 4 — "Taffarus Connect" Device Picker & Stream Quality Popover
 *
 * Clean Spotify-style device switcher popover anchored to the Player Bar:
 *  - Shows all live devices connected to `UserConnectDO`
 *  - One-tap "Listen on This Device" (atomic <200ms transfer_playback)
 *  - One-tap "Control Remotely" (sends remote commands without moving audio)
 *  - Quick Adaptive Stream Quality selector (`Auto`, `Data Saver`, `Standard`, `High`)
 *  - One-tap Drive / Commute Mode trigger
 */

import React, { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ENCORE, Z_INDEX } from '../constants/encoreTheme';
import {
  ConnectPlaybackSnapshot,
  connectService,
} from '../services/connectService';
import {
  adaptiveStreamService,
  formatQualityBadge,
  StreamQualityPreference,
  StreamQualityTier,
} from '../services/adaptiveStreamService';
import { LAWAIH_TOKENS } from '../theme/tokens';

interface DevicePickerPopoverProps {
  open: boolean;
  onClose: () => void;
  onOpenDriveMode: () => void;
  onShowToast?: (msg: string) => void;
}

const QUALITY_OPTIONS: Array<{ id: StreamQualityPreference; label: string; sub: string }> = [
  { id: 'auto', label: 'Auto', sub: 'Adapts to connection' },
  { id: 'low', label: 'Data saver', sub: '48–64 kbps · ~0.4 MB/min' },
  { id: 'medium', label: 'Standard', sub: '128 kbps' },
  { id: 'high', label: 'High', sub: '256–320 kbps' },
];

export const DevicePickerPopover: React.FC<DevicePickerPopoverProps> = ({
  open,
  onClose,
  onOpenDriveMode,
  onShowToast,
}) => {
  const [snapshot, setSnapshot] = useState<ConnectPlaybackSnapshot>(() => connectService.getSnapshot());
  const [connected, setConnected] = useState<boolean>(() => connectService.isConnected());
  const [qualityPref, setQualityPref] = useState<StreamQualityPreference>(() =>
    adaptiveStreamService.getPreference()
  );
  const [activeTier, setActiveTier] = useState<StreamQualityTier>(() =>
    adaptiveStreamService.getEffectiveTier()
  );

  const thisDevice = connectService.getDevice();

  useEffect(() => {
    const unsubConnect = connectService.subscribe((snap, isConn) => {
      setSnapshot(snap);
      setConnected(isConn);
    });
    const unsubStream = adaptiveStreamService.subscribe((tier, pref) => {
      setActiveTier(tier);
      setQualityPref(pref);
    });
    return () => {
      unsubConnect();
      unsubStream();
    };
  }, []);

  if (!open || Platform.OS !== 'web') return null;

  const deviceList =
    snapshot.devices.length > 0
      ? snapshot.devices
      : [thisDevice];

  const isThisActive =
    !snapshot.active_device_id || snapshot.active_device_id === thisDevice.id;

  const iconForType = (type: string): keyof typeof Ionicons.glyphMap => {
    if (type === 'android' || type === 'ios') return 'phone-portrait-outline';
    return 'desktop-outline';
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: Z_INDEX.POPOVER_MENU,
        backgroundColor: ENCORE.bgOverlay,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'fixed',
          right: 16,
          bottom: 84,
          width: 312,
          maxWidth: 'calc(100vw - 32px)',
          backgroundColor: ENCORE.bgCharcoal,
          border: `1px solid ${ENCORE.borderSubtle}`,
          borderRadius: 12,
          padding: 16,
          boxShadow: ENCORE.shadowLg,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <div style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 16, fontWeight: 600 }}>
              Taffarus Connect
            </div>
            <div style={{ color: ENCORE.textSecondary, fontSize: 12 }}>
              {connected ? 'Synced across devices' : 'Local playback'}
            </div>
          </div>
          <button
            type="button"
            aria-label="Close device picker"
            onClick={onClose}
            style={{
              width: 32,
              height: 32,
              borderRadius: '50%',
              border: 'none',
              background: 'transparent',
              color: ENCORE.textSecondary,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="close" size={18} color={ENCORE.textSecondary} aria-hidden={true} />
          </button>
        </div>

        {/* Connected Devices List */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {deviceList.map((dev) => {
            const active = dev.id === (snapshot.active_device_id || thisDevice.id);
            const isSelf = dev.id === thisDevice.id;
            return (
              <div
                key={dev.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '8px 12px',
                  borderRadius: 8,
                  backgroundColor: active ? ENCORE.bgSurfaceHover : ENCORE.bgSurface,
                  border: `1px solid ${active ? ENCORE.borderStrong : ENCORE.borderSubtle}`,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <Ionicons
                    name={iconForType(dev.type)}
                    size={20}
                    color={active ? ENCORE.accentPrimary : ENCORE.textPrimary}
                    aria-hidden={true}
                  />
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        color: active ? ENCORE.accentPrimary : ENCORE.textPrimary,
                        fontSize: 14,
                        fontWeight: 600,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {dev.name} {isSelf ? '(This device)' : ''}
                    </div>
                    <div style={{ color: ENCORE.textSecondary, fontSize: 12 }}>
                      {active ? 'Active playback' : 'Available'}
                    </div>
                  </div>
                </div>

                {!active ? (
                  <button
                    type="button"
                    onClick={() => {
                      connectService.transferPlayback(dev.id, true);
                      onShowToast?.(
                        isSelf ? 'Switched playback to this device' : `Transferred playback to ${dev.name}`
                      );
                      onClose();
                    }}
                    style={{
                      height: 30,
                      padding: '0 12px',
                      borderRadius: 9999,
                      border: 'none',
                      backgroundColor: ENCORE.accentPrimary,
                      color: ENCORE.accentOnPrimary,
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {isSelf ? 'Listen here' : 'Transfer'}
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>

        {/* Remote Control Strip when another device is active */}
        {!isThisActive ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '8px 12px',
              borderRadius: 8,
              backgroundColor: ENCORE.bgSurface,
            }}
          >
            <span style={{ color: ENCORE.textSecondary, fontSize: 12, fontWeight: 600 }}>
              Control remotely
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                aria-label="Remote previous"
                onClick={() => connectService.sendRemoteCommand('prev')}
                style={{ width: 32, height: 32, borderRadius: '50%', border: 'none', backgroundColor: LAWAIH_TOKENS.bgEditorial, color: LAWAIH_TOKENS.textPrimary, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <Ionicons name="play-skip-back" size={14} color={ENCORE.textPrimary} aria-hidden={true} />
              </button>
              <button
                type="button"
                aria-label="Remote play or pause"
                onClick={() =>
                  connectService.sendRemoteCommand(snapshot.is_playing ? 'pause' : 'play')
                }
                style={{ width: 32, height: 32, borderRadius: '50%', border: 'none', backgroundColor: ENCORE.accentPrimary, color: ENCORE.accentOnPrimary, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <Ionicons name={snapshot.is_playing ? 'pause' : 'play'} size={14} color={ENCORE.accentOnPrimary} aria-hidden={true} />
              </button>
              <button
                type="button"
                aria-label="Remote next"
                onClick={() => connectService.sendRemoteCommand('next')}
                style={{ width: 32, height: 32, borderRadius: '50%', border: 'none', backgroundColor: LAWAIH_TOKENS.bgEditorial, color: LAWAIH_TOKENS.textPrimary, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <Ionicons name="play-skip-forward" size={14} color={ENCORE.textPrimary} aria-hidden={true} />
              </button>
            </div>
          </div>
        ) : null}

        {/* Adaptive Stream Quality Selector */}
        <div style={{ borderTop: `1px solid ${ENCORE.borderSubtle}`, paddingTop: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ color: LAWAIH_TOKENS.textPrimary, fontSize: 13, fontWeight: 600 }}>
              Stream quality
            </span>
            <span style={{ color: LAWAIH_TOKENS.accentPrimaryHover, fontSize: 12, fontWeight: 600 }}>
              {formatQualityBadge(qualityPref, activeTier)}
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {QUALITY_OPTIONS.map((opt) => {
              const selected = qualityPref === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    adaptiveStreamService.setPreference(opt.id);
                    onShowToast?.(`Audio quality set to ${opt.label}`);
                  }}
                  style={{
                    padding: '8px 12px',
                    borderRadius: 8,
                    border: 'none',
                    backgroundColor: selected ? ENCORE.accentPrimary : ENCORE.bgSurface,
                    color: selected ? ENCORE.accentOnPrimary : ENCORE.textPrimary,
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{opt.label}</div>
                  <div
                    style={{
                      fontSize: 11,
                      color: selected ? ENCORE.accentOnPrimary : ENCORE.textSecondary,
                      opacity: selected ? 0.8 : 1,
                      marginTop: 2,
                    }}
                  >
                    {opt.sub}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* One-Tap Car / Commute Drive Mode */}
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenDriveMode();
          }}
          style={{
            height: 40,
            borderRadius: 9999,
            border: 'none',
            backgroundColor: ENCORE.bgSurfaceHover,
            color: LAWAIH_TOKENS.textPrimary,
            fontSize: 13,
            fontWeight: 600,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
          }}
        >
          <Ionicons name="car-outline" size={18} color={ENCORE.accentPrimary} aria-hidden={true} />
          Car mode
        </button>
      </div>
    </div>
  );
};
