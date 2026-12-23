import React, { useEffect, useState } from 'react';
import { Platform, ScrollView, Text } from 'react-native';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { LAWAIH_TOKENS as colors } from '../theme/tokens';
import { appleWebLabel, installTitle } from '../../shared/installOptions';
import {
  detectDevice, devices, platforms, readInstallers, releases,
  type Downloads, type InstallerPlatform,
} from '../platform/installers';

const formats = { android: 'APK', windows: 'x64', macos: 'Apple silicon and Intel', linux: 'x64' };

export function DownloadPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const pwa = usePWAInstall();
  const [feedback, setFeedback] = useState('');
  const [downloads, setDownloads] = useState<Downloads | null>(null);
  const [attempt, setAttempt] = useState(0);
  const device = typeof navigator === 'undefined' ? 'web' : detectDevice(navigator.userAgent, navigator.maxTouchPoints);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const controller = new AbortController();
    let active = true;
    const timer = setTimeout(() => controller.abort(), 12000);
    fetch('/releases/latest.json', { signal: controller.signal, headers: { Accept: 'application/json' } })
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (active) setDownloads(readInstallers(data)); })
      .catch(() => { if (active) setDownloads({}); })
      .finally(() => clearTimeout(timer));
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [attempt]);

  if (Platform.OS !== 'web') {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: colors.bgVoid }} contentContainerStyle={{ padding: 20 }}>
        <Text style={{ color: colors.textPrimary, fontSize: 20 }}>You’re using the Taffarus app.</Text>
      </ScrollView>
    );
  }

  const offerWebInstall = async () => {
    try {
      const result = await pwa.install();
      setFeedback(result === 'accepted' ? 'Installation requested.' :
        result === 'dismissed' ? 'Installation cancelled.' : 'Check your browser menu for installation options.');
    } catch {
      setFeedback('The install prompt could not open. Try your browser menu.');
    }
  };

  function renderInstaller(id: InstallerPlatform) {
    const file = downloads?.[id];
    if (!file) return null;
    const format = file.url.split('.').pop()?.toUpperCase().replace('APPIMAGE', 'AppImage');
    const label = id === 'android' ? formats.android : formats[id] + ' · ' + format;
    const firstRunNote =
      id === 'windows'
        ? 'If SmartScreen appears on first launch, choose More info → Run anyway. No admin rights needed for future updates.'
        : id === 'macos'
        ? 'On first open, right-click Taffarus → Open (or System Settings → Privacy & Security → Open Anyway). Or install the web app below with zero warning.'
        : id === 'android'
        ? 'Allow “Install unknown apps” once. Future UI and content updates install automatically in the background.'
        : 'Mark the AppImage executable (chmod +x) or install the web app below.';
    return (
      <section className="installer" key={id} data-platform={id}>
        <div className="installer-copy">
          <h2>{devices[id]}</h2>
          <p>{label} · v{file.version} · <span style={{ whiteSpace: 'nowrap' }}>{(file.bytes / 1e6).toFixed(1)} MB</span></p>
          <p className="hint">{firstRunNote}</p>
        </div>
        <div className="installer-actions">
          <a className={id === device ? 'primary' : 'action'} href={file.url}>Download for {devices[id]}</a>
          {file.signatureUrl && <a href={file.signatureUrl}>Signature</a>}
        </div>
      </section>
    );
  }

  const apple = (
    <section data-platform="ios">
      <h2>{appleWebLabel}</h2>
      {device === 'ios' && pwa.isInstalled ? <p>Installed on this device</p> : (
        <p>Open Taffarus in Safari, tap Share, then choose Add to Home Screen. The web app updates when you reopen it online.</p>
      )}
    </section>
  );
  const web = (
    <section data-platform="web">
      <h2>Web app</h2>
      <p>Use Taffarus in your browser. Reopen it online for updates.</p>
      {pwa.isInstalled ? <p>Installed on this device</p> : pwa.isInstallable ?
        <button type="button" className="primary" onClick={offerWebInstall}>Install web app</button> :
        <p>If your browser supports installation, choose Install app in its menu.</p>}
      <div role="status">{feedback}</div>
    </section>
  );
  const recommended = device === 'ios' ? apple : device === 'web' ? web : renderInstaller(device);
  const unavailable = platforms.filter(id => !downloads?.[id]);
  return (
    <article className="downloads">
      <style>{`
        .downloads { max-width: 760px; margin: auto; padding: clamp(32px,5vw,48px) 20px 196px;
          font-size: 16px; line-height: 1.6; color: ${colors.textPrimary}; overflow-wrap: anywhere; }
        .downloads :is(h1,h2) { margin: 0; line-height: 1.25; font-weight: 600; letter-spacing: -.025em; text-wrap: balance; }
        .downloads h1 { font-size: clamp(32px,5vw,44px); margin-bottom: 24px; }
        .downloads h2 { font-size: 20px; }
        .downloads p { margin: 6px 0 0; color: ${colors.textSecondary}; }
        .downloads .hint { font-size: 13.5px; color: ${colors.textSubdued}; max-width: 48ch; }
        .downloads .installer-copy { flex: 1; min-width: 220px; }
        .downloads [role="status"] { line-height: 1.5; }
        .downloads section { padding-block: 22px; }
        .downloads .installer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px 24px; }
        .downloads .installer-actions { display: flex; align-items: center; gap: 8px 16px; flex-wrap: wrap; }
        .downloads a, .downloads button { font: inherit; font-size: 15px; font-weight: 500; display: inline-flex;
          align-items: center; min-height: 44px; color: inherit; text-underline-offset: .2em; }
        .downloads button { background: none; padding: 0; border: 0; text-decoration: underline; cursor: pointer; }
        .downloads :is(.primary,.action) { padding: 8px 20px; border: 0; border-radius: 9999px;
          text-decoration: none; font-weight: 600; background: ${colors.bgElevated}; color: ${colors.textPrimary}; }
        .downloads .primary { background: ${colors.textPrimary}; color: ${colors.textInverse}; }
        .downloads :is(button,a):hover { opacity: 0.86; }
        .downloads :focus-visible { outline: 2px solid ${colors.textPrimary}; outline-offset: 3px; }
        .downloads [data-platform="web"] button { margin-top: 12px; }
      `}</style>
      <h1>{installTitle}</h1>
      {recommended}
      <div role="status">
        {downloads === null ? 'Checking available installers…' : unavailable.length > 0 && (
          <section>
            <h2>Direct installer pending</h2>
            <p>
              No signed direct installer is currently listed for {unavailable.map(id => devices[id]).join(', ')}. Use the web app below or check all releases.
            </p>
            <button type="button" onClick={() => { setDownloads(null); setAttempt(n => n + 1); }}>Refresh status</button>
          </section>
        )}
      </div>
      {platforms.filter(id => id !== device).map(renderInstaller)}
      {device !== 'ios' && apple}
      {device !== 'web' && device !== 'ios' && web}
      <section>
        <h2>Releases and updates</h2>
        <p>Android and desktop apps check for updates when they open. You can also install a newer version from this page.</p>
        <p>To verify an installer, use the signature for that exact file. A signature is a separate download ending in .sig.</p>
        <a href={releases}>All releases and installation files</a>
      </section>
      <button type="button" onClick={() => onNavigate('/')}>Return to Taffarus</button>
    </article>
  );
}
