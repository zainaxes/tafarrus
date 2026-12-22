import { describe, expect, it } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (rel: string) => readFileSync(resolve(process.cwd(), rel), 'utf8');

describe('Backdrop scene selector removal & trust/legal audit fixes', () => {
  it('completely removes the Backdrop scene selector from Clips UI and service while keeping automatic backdrops', () => {
    const sheets = read('src/components/lamhat/LamhatSheets.tsx');
    const player = read('src/components/LamhatPlayer.tsx');
    const overlay = read('src/components/lamhat/LamhatSafeZoneOverlay.tsx');
    const backdropSvc = read('src/services/clipBackdropService.ts');

    expect(sheets).not.toContain('Backdrop scene');
    expect(sheets).not.toContain('backdropSheetOpen');
    expect(sheets).not.toContain('BACKDROP_SCENE_OPTIONS');
    expect(player).not.toContain('backdropSheetOpen');
    expect(player).not.toContain('backdropSelection');
    expect(player).not.toContain('handleOpenBackdropMenu');
    expect(player).toContain('resolveClipBackdrop');
    expect(overlay).not.toContain('onOpenBackdropMenu');
    expect(backdropSvc).not.toContain('BACKDROP_SCENE_OPTIONS');
    expect(backdropSvc).not.toContain('BackdropSelection');
  });

  it('removes SaaS template leftovers and advertising-cookie boilerplate from creator.taffarus.com', () => {
    const marketing = read('public/marketing/index.html');
    const legalNotice = read('public/marketing/legal-notice/index.html');
    const worker = read('worker/index.js');

    expect(marketing).not.toContain('We simplify');
    expect(marketing).not.toMatch(/>\s*Agreements\s*</);
    expect(marketing).not.toContain('Advertising cookies');
    expect(marketing).not.toContain('Live on Web · Apps next');
    expect(marketing).not.toContain('Android &amp; iOS apps next');
    expect(marketing).toContain('taffarus.com/contact');
    expect(legalNotice).not.toContain('Advertising cookies');
    expect(legalNotice).toContain('https://taffarus.com/terms');
    expect(worker).toContain("'/creators': 'https://creator.taffarus.com/'");
    expect(worker).toContain("pathname.startsWith('/marketing/legal-notice')");
    expect(worker).toContain("'/account-deletion'");
  });

  it('upgrades privacy, terms, dmca, contact, guidelines, and adds /account-deletion', () => {
    const legalScreen = read('src/screens/LegalPageScreen.tsx');
    const privacyHtml = read('public/privacy.html');
    const termsHtml = read('public/terms.html');
    const guidelines = read('src/screens/CreatorGuidelinesScreen.tsx');
    const verify = read('src/modules/tadabbur/verify/VerifyScreen.tsx');

    expect(existsSync(resolve(process.cwd(), 'public/account-deletion.html'))).toBe(true);
    expect(legalScreen).toContain('Halal Scanner');
    expect(legalScreen).toContain('30 calendar days');
    expect(legalScreen).toContain('/account-deletion');
    expect(legalScreen).toContain('License Grant');
    expect(legalScreen).toContain('Governing Law');
    expect(legalScreen).toContain('Counter-Notice');
    expect(legalScreen).not.toContain('Source Code Status');
    expect(legalScreen).not.toContain('report@zainaxes.com');
    expect(legalScreen).not.toContain('security agencies or government authorities');

    expect(privacyHtml).toContain('Halal Scanner');
    expect(privacyHtml).toContain('30 calendar days');
    expect(privacyHtml).toContain('/account-deletion');
    expect(privacyHtml).not.toContain('security agencies or government authorities');

    expect(termsHtml).not.toContain('Source Code Status');
    expect(termsHtml).toContain('License Grant');
    expect(termsHtml).toContain('Governing Law');

    expect(guidelines).not.toContain('report@zainaxes.com');
    expect(guidelines).toContain('contact@taffarus.com');

    expect(verify).toContain('accessibilityRole="header"');
    expect(verify).toContain('Noto Naskh Arabic');
    expect(verify).toContain('not fatwas');
  });

  it('serves all 12 institutional/legal pages under the unified standalone document shell', () => {
    const pages = [
      'about',
      'privacy',
      'terms',
      'dmca',
      'contact',
      'creator-guidelines',
      'account-deletion',
      'help',
      'methodology',
      'report',
      'open-source',
      'support',
    ];
    const worker = read('worker/index.js');
    const sitemap = read('worker/routes/legacySeo.js');
    const footer = read('src/components/AppFooter.tsx');
    const marketing = read('public/marketing/index.html');

    for (const p of pages) {
      const htmlPath = resolve(process.cwd(), `public/${p}.html`);
      expect(existsSync(htmlPath)).toBe(true);
      const html = readFileSync(htmlPath, 'utf8');
      expect(html).toContain('href="/document.css"');
      expect(html).toContain('src="/appearance.js"');
      expect(html).not.toContain('report@zainaxes.com');
      expect(worker).toContain(`'/${p}'`);
      expect(sitemap).toContain(`'/${p}'`);
    }

    expect(worker).toContain("'/faq': '/help'");
    expect(worker).toContain("'/editorial-standards': '/methodology'");
    expect(worker).toContain("'/corrections': '/report'");
    expect(worker).toContain("'/credits': '/open-source'");
    expect(footer).toContain("'/help'");
    expect(footer).toContain("'/account-deletion'");
    expect(marketing).not.toContain('apps rolling out next');
  });
});
