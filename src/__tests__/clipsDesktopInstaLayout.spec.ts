import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (rel: string) => readFileSync(resolve(process.cwd(), rel), 'utf8');

describe('Clips desktop Instagram-inspired layout & controls', () => {
  const appShellSrc = read('src/components/AppShell.tsx');
  const cssSrc = read('src/styles/lamhatPlayer.css');
  const overlaySrc = read('src/components/lamhat/LamhatSafeZoneOverlay.tsx');
  const sheetsSrc = read('src/components/lamhat/LamhatSheets.tsx');
  const playerSrc = read('src/components/LamhatPlayer.tsx');

  it('keeps Sidebar mounted on /clips by rendering LamhatPlayer inside <main>', () => {
    const mainOpenIdx = appShellSrc.indexOf('<main');
    const mainCloseIdx = appShellSrc.indexOf('</main>');
    const lamhatMountIdx = appShellSrc.indexOf('<LamhatPlayer');
    expect(mainOpenIdx).toBeGreaterThan(-1);
    expect(mainCloseIdx).toBeGreaterThan(mainOpenIdx);
    expect(lamhatMountIdx).toBeGreaterThan(mainOpenIdx);
    expect(lamhatMountIdx).toBeLessThan(mainCloseIdx);
    expect(appShellSrc).toMatch(/const showRightPanel =[\s\S]{0,120}router\.route\.name !== 'lamhat'/);
    expect(appShellSrc).toContain('DevicePickerPopover');
    expect(appShellSrc).toContain('DriveModeOverlay');
    expect(appShellSrc).toContain('LawaihPlusModal');
  });

  it('uses subtle 2px rounded corners on desktop clips frame and defines heart burst animation', () => {
    expect(cssSrc).toMatch(/\.clips-desktop-stage\s*\{[^}]*border-radius:\s*2px;/s);
    expect(cssSrc).toContain('@keyframes lawaihHeartPulse');
    expect(cssSrc).toContain('.clips-more-popover');
    expect(cssSrc).toContain('[data-theme="light"] .clips-more-popover');
  });

  it('renders external creator meta with verified ticks and exact action rail order without social clutter', () => {
    expect(overlaySrc).toContain('BlueTick');
    expect(overlaySrc).toContain('GreenTick');
    expect(overlaySrc).toContain('clips-desktop-side-meta');
    expect(overlaySrc).toContain('clips-desktop-action-rail');

    const likeIdx = overlaySrc.indexOf('aria-label="Like clip"');
    const downloadIdx = overlaySrc.indexOf('data-testid="clip-download-button"');
    const shareIdx = overlaySrc.indexOf('aria-label="Share clip"');
    const saveIdx = overlaySrc.indexOf("isSaved ? 'Remove saved clip' : 'Save clip'");
    const moreIdx = overlaySrc.indexOf('data-testid="clip-more-button"');
    const fullTrackIdx = overlaySrc.indexOf('data-testid="clip-full-track-button"');

    expect(likeIdx).toBeGreaterThan(-1);
    expect(downloadIdx).toBeGreaterThan(likeIdx);
    expect(shareIdx).toBeGreaterThan(downloadIdx);
    expect(saveIdx).toBeGreaterThan(shareIdx);
    expect(moreIdx).toBeGreaterThan(saveIdx);
    expect(fullTrackIdx).toBeGreaterThan(moreIdx);

    // No comments, repost, or messages buttons on the rail
    const railSlice = overlaySrc.slice(likeIdx, fullTrackIdx + 200);
    expect(railSlice).not.toMatch(/comment|repost|messages/i);
  });

  it('uses rounded popover with Report first and Auto-scroll toggle', () => {
    expect(sheetsSrc).toContain('className="clips-more-popover"');
    const reportIdx = sheetsSrc.indexOf("label: 'Report'");
    const autoScrollIdx = sheetsSrc.indexOf("label: 'Auto-scroll'");
    expect(reportIdx).toBeGreaterThan(-1);
    expect(autoScrollIdx).toBeGreaterThan(reportIdx);
    expect(sheetsSrc).toContain("'clips-autoscroll-toggle'");
    expect(sheetsSrc).not.toContain("label: 'Embed'");
    expect(sheetsSrc).not.toContain("label: 'Share to...'");
  });

  it('wires right-edge 2x hold/lock/unlock gestures and persisted Auto-scroll', () => {
    expect(playerSrc).toContain('taffarus_clips_autoscroll_v1');
    expect(playerSrc).toContain('autoScrollRef.current && activeIndexRef.current + 1 < clipsLengthRef.current');
    expect(playerSrc).toContain('rect.width * 0.72');
    expect(playerSrc).toContain('dy >= 56');
    expect(playerSrc).toContain('dy <= -56');
    expect(playerSrc).toContain("setSpeed2xMode('locked')");
    expect(playerSrc).toContain('handleStagePointerMove');
    expect(playerSrc).toContain('isWideDesktop');
  });
});
