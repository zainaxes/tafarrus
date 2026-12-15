import { devices } from '../../shared/installOptions';
export { devices };
export type InstallerPlatform = keyof typeof devices;
export type Device = InstallerPlatform | 'ios' | 'web';

export function detectDevice(ua: string, touches: number): Device {
  if (/Android/i.test(ua)) return 'android';
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && touches > 1)) return 'ios';
  if (/Windows/i.test(ua)) return 'windows';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'macos';
  if (/Linux/i.test(ua) && !/arm|aarch64/i.test(ua)) return 'linux';
  return 'web';
}

export const releases = 'https://github.com/zainaxes/tafarrus/releases';
const extensions = {
  android: /\.apk$/i, windows: /\.(exe|msi)$/i,
  macos: /\.dmg$/i, linux: /\.(AppImage|deb)$/i,
};
export type Installer = { url: string; version: string; bytes: number; signatureUrl?: string };
export type Downloads = Partial<Record<InstallerPlatform, Installer>>;
export const platforms = Object.keys(devices) as InstallerPlatform[];

export function readInstallers(data: unknown): Downloads {
  const result: Downloads = {};
  if (!data || typeof data !== 'object' || !('downloads' in data)) return result;
  const files = data.downloads as Downloads;
  for (const id of platforms) {
    const file = files?.[id];
    if (!file || typeof file.url !== 'string' || typeof file.version !== 'string' ||
        !/^\d+\.\d+\.\d+$/.test(file.version) || !Number.isSafeInteger(file.bytes) || file.bytes <= 0) continue;
    const prefix = releases + '/download/v' + file.version + '/';
    const name = file.url.slice(prefix.length);
    if (!file.url.startsWith(prefix) || !/^[\w.-]+$/.test(name) || !extensions[id].test(name)) continue;
    result[id] = { ...file, signatureUrl: file.signatureUrl === file.url + '.sig' ? file.signatureUrl : undefined };
  }
  return result;
}
