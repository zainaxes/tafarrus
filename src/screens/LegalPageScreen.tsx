import React, { useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ENCORE } from '../constants/encoreTheme';
import { useLawaih } from '../context/LawaihContext';
import { sendContactViaFormSubmit } from '../services/formSubmitService';
import { LAWAIH_TOKENS } from '../theme/tokens';

export type LegalPageKey = 'about' | 'privacy' | 'terms' | 'dmca' | 'contact';

interface LegalPageScreenProps {
  page: LegalPageKey;
  onNavigate: (path: string) => void;
}

const NAV_TABS: Array<{ key: LegalPageKey; label: string; path: string }> = [
  { key: 'about', label: 'About', path: '/about' },
  { key: 'privacy', label: 'Privacy', path: '/privacy' },
  { key: 'terms', label: 'Terms', path: '/terms' },
  { key: 'dmca', label: 'Copyright & DMCA', path: '/dmca' },
  { key: 'contact', label: 'Contact', path: '/contact' },
];

interface SectionBlock {
  heading: string;
  body: string[];
}

const PAGE_DATA: Record<
  LegalPageKey,
  { title: string; updated?: string; lead: string; sections: SectionBlock[] }
> = {
  about: {
    title: 'About Taffarus',
    lead: 'Taffarus is a free, ad-free platform created to spread authentic Ahl-us-Sunnah wal-Jama’ah Islamic knowledge—Quran Tilawat, Bayans, Naat Sharif, and classical Sunni books.',
    sections: [
      {
        heading: 'Purpose',
        body: [
          'Taffarus exists solely to make authentic Islamic audio and classical books freely accessible without ads, paywalls, or account sign-ups.',
        ],
      },
      {
        heading: 'No Media Hosting',
        body: [
          'Taffarus does not host audio files or PDF books on its servers. Content is indexed from and streamed directly through publicly available third-party archives. All rights and licenses remain with their respective owners.',
        ],
      },
      {
        heading: 'Publisher',
        body: [
          'Published by Taffarus (taffarus.com).',
        ],
      },
      {
        heading: 'Credits',
        body: [
          'On-device Quran recitation recognition powered by Tilawa (@tilawa/core, MIT) and Tilawa v2 acoustic models (CC BY 4.0).',
        ],
      },
      {
        heading: 'Contact & Reports',
        body: [
          'General contact: contact@taffarus.com',
          'Content & copyright reports: report@zainaxes.com',
        ],
      },
    ],
  },
  privacy: {
    title: 'Privacy Policy — Taffarus',
    updated: 'Effective / Last Updated: December 11, 2026 · Maintained By: Zain Ul Abidin (ZainAxes) — Layyah, Pakistan',
    lead: 'Taffarus (taffarus.com) is a non-profit, non-commercial Islamic educational platform. Protecting user privacy is a core principle of the project. This Privacy Policy explains what data is processed, how third-party infrastructure supports the platform, and what choices you have.',
    sections: [
      {
        heading: '1. Zero Commercial Use or Data Selling',
        body: [
          'Taffarus never sells, rents, or trades your personal data to advertisers, data brokers, or marketers. Information is used exclusively to operate the platform, keep features working reliably, and maintain community safety.',
        ],
      },
      {
        heading: '2. Information We Process',
        body: [
          'Guest (Non-Account) Usage: You can browse and use core features without creating an account. Preferences, bookmarks, and local settings remain stored on your own device.',
          'Account Data: If you choose to create an account, we store your account credentials and synced platform data (such as saved items, history, and preferences) using Supabase.',
          'Technical and Security Logs: Standard technical metadata (such as IP address, browser/device type, request timestamps, and error logs) is processed strictly for security, DDoS protection, abuse prevention, and platform stability.',
          'Creator Uploads: Content submitted by creators is processed through automated screening checks before publication to enforce platform safety standards.',
        ],
      },
      {
        heading: '3. Voice Search and Camera (Barcode Scanner) Permissions',
        body: [
          'Voice Search: When you use voice search, audio input is transmitted solely for speech-to-text transcription and is not stored or retained afterward.',
          'Camera and Barcode Scanning: Camera access is used exclusively to scan product barcodes locally on your device to run product lookups (such as via Open Food Facts). Taffarus does not record, upload, or store camera images or video feeds.',
        ],
      },
      {
        heading: '4. Google Sign-In & Google API Services User Data Policy',
        body: [
          'If you sign in with Google OAuth, Taffarus requests only minimal identity scopes (openid, email, profile) to authenticate your account via Supabase Auth and sync your saved library across devices. Taffarus strictly adheres to the Google API Services User Data Policy, including the Limited Use requirements.',
        ],
      },
      {
        heading: '5. Third-Party Infrastructure and Services',
        body: [
          'Cloudflare: Content delivery (CDN), DNS, security, and network protection.',
          'Supabase: User authentication, database hosting, and account data syncing.',
          'Internet Archive: Hosting and retrieval of archived educational media and texts.',
          'Groq: AI processing and voice search transcription.',
          'Open Food Facts: Product database lookups for barcode scanning.',
        ],
      },
      {
        heading: '6. Legal Compliance and Platform Safety',
        body: [
          'While Taffarus minimizes data collection, stored account details or technical logs may be accessed, preserved, or disclosed to security agencies or government authorities when required by applicable law, valid legal process, or when necessary to protect the safety of users and the platform.',
        ],
      },
      {
        heading: '7. Data Retention and Account Deletion',
        body: [
          'Account data is kept only while your account remains active. You may request full account removal and deletion of your associated data at any time by emailing contact@taffarus.com. Requests are processed within a reasonable timeframe unless retention is legally required.',
        ],
      },
      {
        heading: '8. Policy Updates and Contact',
        body: [
          'This Privacy Policy may be updated as Taffarus adds or refines features. Continued use of the platform indicates acceptance of the revised policy. For privacy questions or deletion requests, contact Zain Ul Abidin (ZainAxes) at contact@taffarus.com.',
        ],
      },
    ],
  },
  terms: {
    title: 'Terms of Use — Taffarus',
    updated: 'Effective / Last Updated: December 11, 2026 · Maintained By: Zain Ul Abidin (ZainAxes) — Layyah, Pakistan',
    lead: 'By accessing or using Taffarus (taffarus.com), you agree to these Terms of Use. If you do not agree, please discontinue use of the platform.',
    sections: [
      {
        heading: '1. Mission and Non-Commercial Framework',
        body: [
          'Taffarus is an independent, non-profit, non-commercial Islamic educational project maintained by Zain Ul Abidin in Layyah, Pakistan. Access is provided strictly for personal, educational, and non-commercial use. You may not commercially resell, exploit, or redistribute platform services without prior written consent.',
        ],
      },
      {
        heading: '2. Ownership and Intellectual Property',
        body: [
          'Taffarus and ZainAxes Assets: Zain Ul Abidin / ZainAxes retains all rights, title, and interest in the Taffarus name, logo, visual identity, interface design, and all self-built tools and proprietary software. You may not copy, alter, imitate, or misuse any brand assets without explicit permission.',
          'Third-Party Educational Content: Books, audio, video, and other third-party materials indexed, embedded, or made accessible on Taffarus remain the intellectual property of their respective authors, publishers, or rights holders and are surfaced strictly for educational benefit. Copyright concerns or takedown requests can be submitted to contact@taffarus.com.',
        ],
      },
      {
        heading: '3. Source Code Status',
        body: [
          'Taffarus is maintained as a closed-source project owned by Zain Ul Abidin / ZainAxes. Regardless of whether any component or repository is made publicly viewable at any point, Taffarus reserves the unilateral right to keep code proprietary or transition any component between open-source and closed-source status at any time without prior notice.',
        ],
      },
      {
        heading: '4. Creator Uploads and Content Moderation',
        body: [
          'Users who contribute or upload content represent that their submissions comply with applicable law and Taffarus standards. All creator uploads are subject to automated pre-publication checks and community reporting.',
          'Taffarus reserves the sole right to reject, hide, or permanently remove any uploaded content—and to restrict, suspend, or terminate any account—at any time, with or without prior notice, to protect platform integrity and user safety.',
        ],
      },
      {
        heading: '5. Voluntary Support & Strict Islamic Charity Disclaimer (No Zakah or Sadaqah-e-Wajibah)',
        body: [
          'Taffarus operates as an independent technical and educational initiative, not a Zakah-distributing charity.',
          'Strictly Prohibited: Taffarus does not accept Zakah (Zakat) or any form of Sadaqah-e-Wajibah (including Kaffarah, Fidyah, Nazr, or Sadaqat al-Fitr). Do not send obligatory Islamic charity funds to this platform.',
          'Permitted Support: Any financial contribution must strictly be a voluntary general contribution (non-obligatory support / Sadaqah Nafilah or personal gift) given without Zakah intention.',
          'How Contributions Are Used: All voluntary funds are used at the sole discretion of Taffarus / ZainAxes to sustain and grow the initiative, including covering platform expenses (servers, domains, hosting, APIs, and maintenance) as well as supporting and compensating the founder, developers, and contributors who build, moderate, and run Taffarus.',
        ],
      },
      {
        heading: '6. "As-Is" Service and Limitation of Liability',
        body: [
          'Taffarus, its tools, and all third-party content or product lookup data (including barcode scan results from Open Food Facts) are provided strictly on an "as-is" and "as-available" basis without warranties of any kind, express or implied.',
          'To the fullest extent permitted by law, Zain Ul Abidin and ZainAxes carry no legal liability for service interruptions, data loss, inaccuracies in third-party educational or product information, or any direct, indirect, or incidental damages arising from your use of the platform.',
        ],
      },
      {
        heading: '7. Modifications and Contact',
        body: [
          'Taffarus may modify these Terms of Use at any time to reflect platform changes. Updated terms take effect upon posting on taffarus.com. For legal inquiries, takedown notices, or support, contact contact@taffarus.com.',
        ],
      },
    ],
  },
  dmca: {
    title: 'Copyright, Licensing & Removal',
    updated: 'Last updated: December 11, 2026',
    lead: 'All licenses and copyrights belong to their respective owners. Taffarus (taffarus.com) is a non-profit Islamic educational platform.',
    sections: [
      {
        heading: 'Respective Owners',
        body: [
          'Every Quran recitation, lecture, naat, and book indexed on Taffarus remains the intellectual property of its original scholar, reciter, author, or publisher. Taffarus surfaces publicly available educational materials strictly for non-commercial Islamic learning.',
        ],
      },
      {
        heading: 'How to Request Removal',
        body: [
          'Send a removal or content report email to contact@taffarus.com or report@zainaxes.com (or use the in-app Report button) containing:',
          '1. The title or link of the item on Taffarus.',
          '2. Your reason for removal (copyright ownership, unauthorized upload, musical instruments, or doctrinal issue).',
          '3. Your contact email for confirmation.',
        ],
      },
      {
        heading: 'Response',
        body: [
          'Valid takedown and content reports are reviewed and delisted promptly from Taffarus.',
        ],
      },
    ],
  },
  contact: {
    title: 'Contact',
    lead: 'Reach Zain Ul Abidin (ZainAxes) for Taffarus support, privacy/deletion requests, or content removal notices.',
    sections: [
      {
        heading: 'Support, Legal & Account Deletion',
        body: ['Email: contact@taffarus.com'],
      },
      {
        heading: 'Content & Copyright Reports',
        body: ['Email: report@zainaxes.com'],
      },
      {
        heading: 'Platform & Location',
        body: [
          'Taffarus — https://taffarus.com · Zain Ul Abidin (ZainAxes), Layyah, Pakistan',
        ],
      },
    ],
  },
};

function legalLinks(text: string) {
  const links: Record<string, string> = {
    'contact@taffarus.com': 'mailto:contact@taffarus.com',
    'report@zainaxes.com': 'mailto:report@zainaxes.com',
    'https://taffarus.com': '/',
    'Google API Services User Data Policy': 'https://developers.google.com/terms/api-services-user-data-policy',
  };
  return text.split(/(contact@taffarus\.com|report@zainaxes\.com|https:\/\/taffarus\.com|Google API Services User Data Policy)/g)
    .map((part, i) => i % 2 ? <a href={links[part]} key={i}>{part}</a> : part);
}

export const LegalPageScreen: React.FC<LegalPageScreenProps> = ({
  page,
  onNavigate,
}) => {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;
  const { openReportModal } = useLawaih();
  const content = PAGE_DATA[page];

  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactSubject, setContactSubject] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSending, setContactSending] = useState(false);
  const [contactSent, setContactSent] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);

  const handleContactSubmit = async (e?: any) => {
    if (e?.preventDefault) e.preventDefault();
    if (contactSending) return;
    setContactSending(true);
    setContactError(null);
    try {
      await sendContactViaFormSubmit({
        name: contactName,
        email: contactEmail,
        subject: contactSubject,
        message: contactMessage,
      });
      setContactSent(true);
      setContactName('');
      setContactEmail('');
      setContactSubject('');
      setContactMessage('');
    } catch (err: any) {
      setContactError(
        err?.message || 'Could not send message. Please email contact@taffarus.com.'
      );
    } finally {
      setContactSending(false);
    }
  };

  if (Platform.OS === 'web') {
    return (
      <article
        className="legal-document"
        style={{
          marginInline: 'auto',
          paddingInline: isDesktop ? 36 : 20,
          paddingBottom: isDesktop
            ? 'calc(var(--player-bar-height, 88px) + 48px)'
            : 'calc(var(--player-bar-height, 88px) + 96px)',
          maxWidth: 792,
          color: ENCORE.textPrimary,
          overflowWrap: 'anywhere',
        }}
      >
        <style>{`
          .legal-document a { color: inherit; text-decoration: underline; text-underline-offset: .2em; }
          .legal-document :focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
          .legal-document nav {
            display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 8px;
            border-bottom: 1px solid ${ENCORE.borderSubtle}; margin-bottom: 32px; padding-block: 4px;
          }
          .legal-document nav a {
            display: inline-flex; align-items: center; min-height: 44px; color: ${ENCORE.textSecondary};
            font-size: 14px; font-weight: 500; text-decoration: none;
          }
          .legal-document nav a[aria-current], .legal-document nav a:hover {
            color: ${ENCORE.textPrimary}; text-decoration: underline 2px; text-underline-offset: .55em;
          }
          .legal-document label { display: grid; gap: 6px; font-size: 14px; font-weight: 500; min-width: 0; }
          .legal-document :is(input, textarea) { min-width: 0; width: 100%; font-family: inherit; }
          .legal-document :is(input, textarea, button) { scroll-margin-block: 90px 176px; }
        `}</style>
        <nav aria-label="Legal and contact">
          {NAV_TABS.filter(tab => tab.key !== 'about').map(tab => (
            <a
              key={tab.key}
              href={tab.path}
              aria-current={tab.key === page ? 'page' : undefined}
              onClick={event => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
                event.preventDefault();
                onNavigate(tab.path);
              }}
            >
              {tab.key === 'dmca' ? 'Copyright' : tab.label}
            </a>
          ))}
        </nav>

        {/* Heading */}
        <h1
          style={{
            margin: 0,
            color: ENCORE.textPrimary,
            fontSize: isDesktop ? 44 : 32,
            fontWeight: 600,
            letterSpacing: '-0.02em',
            lineHeight: 1.15,
          }}
        >
          {content.title.replace(' — Taffarus', '')}
        </h1>

        {content.updated ? (
          <div
            style={{
              color: ENCORE.textSecondary,
              fontSize: 14,
              lineHeight: 1.6,
              marginTop: 12,
            }}
          >
            {content.updated}
          </div>
        ) : null}

        <p
          style={{
            margin: '24px 0 32px',
            color: ENCORE.textPrimary,
            fontSize: 18,
            lineHeight: 1.6,
          }}
        >
          {content.lead}
        </p>

        {/* Sections */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>
          {content.sections.map((sec) => (
            <section
              key={sec.heading}
              style={{
                borderTop: `1px solid ${ENCORE.borderSubtle}`,
                paddingTop: 28,
              }}
            >
              <h2
                style={{
                  margin: '0 0 8px',
                  color: ENCORE.textPrimary,
                  fontSize: isDesktop ? 23 : 19,
                  lineHeight: 1.32,
                  fontWeight: 600,
                  letterSpacing: '-0.01em',
                }}
              >
                {sec.heading}
              </h2>
              {sec.body.map((para, idx) => (
                <p
                  key={idx}
                  style={{
                    margin: idx === 0 ? 0 : '8px 0 0',
                    color: ENCORE.textPrimary,
                    fontSize: 16,
                    lineHeight: 1.65,
                  }}
                >
                  {legalLinks(para)}
                </p>
              ))}
            </section>
          ))}
        </div>

        {/* Contact Form (FormSubmit -> contact@taffarus.com) */}
        {page === 'contact' ? (
          <section
            style={{
              marginTop: 28,
              paddingTop: 24,
              borderTop: `1px solid ${ENCORE.borderSubtle}`,
            }}
          >
            <h2
              style={{
                margin: '0 0 16px',
                color: ENCORE.textPrimary,
                fontSize: isDesktop ? 23 : 19,
                lineHeight: 1.32,
                fontWeight: 600,
              }}
            >
              Send a message
            </h2>

            {contactSent ? (
              <div
                role="status"
                style={{
                  padding: '16px 20px',
                  borderRadius: 8,
                  backgroundColor: ENCORE.bgElevated,
                  border: `1px solid ${ENCORE.borderSubtle}`,
                }}
              >
                <div
                  style={{
                    color: ENCORE.stateSuccess,
                    fontSize: 14,
                    fontWeight: 600,
                    marginBottom: 4,
                  }}
                >
                  Message sent
                </div>
                <div style={{ color: ENCORE.textSecondary, fontSize: 14 }}>
                  Your message was submitted for delivery to contact@taffarus.com.
                </div>
                <button
                  type="button"
                  onClick={() => setContactSent(false)}
                  style={{
                    marginTop: 12,
                    minHeight: 44,
                    padding: '0 16px',
                    borderRadius: 6,
                    border: `1px solid ${ENCORE.borderSubtle}`,
                    backgroundColor: 'transparent',
                    color: ENCORE.textPrimary,
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Send another
                </button>
              </div>
            ) : (
              <form
                onSubmit={handleContactSubmit}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                  maxWidth: 520,
                }}
              >
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))',
                    gap: 12,
                  }}
                >
                  <label>
                    Your name
                    <input
                      type="text"
                      name="name"
                      autoComplete="name"
                      maxLength={120}
                      required
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                      style={{
                        minHeight: 44,
                        padding: '0 12px',
                        borderRadius: 6,
                        border: `1px solid ${ENCORE.textSubdued}`,
                        backgroundColor: ENCORE.bgElevated,
                        color: ENCORE.textPrimary,
                        fontSize: 16,
                      }}
                    />
                  </label>
                  <label>
                    Your email
                    <input
                      type="email"
                      name="email"
                      autoComplete="email"
                      spellCheck={false}
                      maxLength={160}
                      required
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      style={{
                        minHeight: 44,
                        padding: '0 12px',
                        borderRadius: 6,
                        border: `1px solid ${ENCORE.textSubdued}`,
                        backgroundColor: ENCORE.bgElevated,
                        color: ENCORE.textPrimary,
                        fontSize: 16,
                      }}
                    />
                  </label>
                </div>
                <label>
                  Subject (optional)
                  <input
                    type="text"
                    name="subject"
                    autoComplete="off"
                    maxLength={160}
                    value={contactSubject}
                    onChange={(e) => setContactSubject(e.target.value)}
                    style={{
                      minHeight: 44,
                      padding: '0 12px',
                      borderRadius: 6,
                      border: `1px solid ${ENCORE.textSubdued}`,
                      backgroundColor: ENCORE.bgElevated,
                      color: ENCORE.textPrimary,
                      fontSize: 16,
                    }}
                  />
                </label>
                <label>
                  Your message
                  <textarea
                    name="message"
                    maxLength={3000}
                    required
                    rows={4}
                    value={contactMessage}
                    onChange={(e) => setContactMessage(e.target.value)}
                    style={{
                      padding: '12px 12px',
                      borderRadius: 6,
                      border: `1px solid ${ENCORE.textSubdued}`,
                      backgroundColor: ENCORE.bgElevated,
                      color: ENCORE.textPrimary,
                      fontSize: 16,
                      fontFamily: 'inherit',
                      resize: 'vertical',
                    }}
                  />
                </label>
                {contactError ? (
                  <div role="alert" style={{ color: ENCORE.stateDanger, fontSize: 13 }}>
                    {contactError} Your draft is still here. Try again or{' '}
                    <a href="mailto:contact@taffarus.com">email support</a>.
                  </div>
                ) : null}
                <div>
                  <button
                    type="submit"
                    disabled={contactSending}
                    style={{
                      minHeight: 44,
                      padding: '0 20px',
                      borderRadius: 9999,
                      border: 'none',
                      backgroundColor: ENCORE.accentPrimary,
                      color: ENCORE.accentOnPrimary,
                      fontSize: 14,
                      fontWeight: 600,
                      cursor: contactSending ? 'not-allowed' : 'pointer',
                      opacity: contactSending ? 0.5 : 1,
                    }}
                  >
                    {contactSending ? 'Sending…' : 'Send message'}
                  </button>
                </div>
              </form>
            )}
          </section>
        ) : null}

        {/* Direct Action Links */}
        <div
          style={{
            marginTop: 32,
            paddingTop: 20,
            borderTop: `1px solid ${ENCORE.borderSubtle}`,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <a href="/" onClick={event => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            onNavigate('/');
          }} style={{ fontSize: 14, minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>
            Return to Taffarus
          </a>
          <a href="/about" style={{ fontSize: 14 }}>About</a>
          <a
            href="mailto:contact@taffarus.com"
            style={{
              color: ENCORE.textPrimary,
              fontSize: 14,
              fontWeight: 600,
              textDecoration: 'underline',
            }}
          >
            contact@taffarus.com
          </a>
          <span style={{ color: ENCORE.textSecondary }}>·</span>
          <a
            href="mailto:report@zainaxes.com"
            style={{
              color: ENCORE.textPrimary,
              fontSize: 14,
              fontWeight: 600,
              textDecoration: 'underline',
            }}
          >
            report@zainaxes.com
          </a>
          <span style={{ color: ENCORE.textSecondary }}>·</span>
          <a
            href="https://zainaxes.com"
            target="_blank"
            rel="noopener noreferrer"
            style={{
              color: ENCORE.textPrimary,
              fontSize: 14,
              fontWeight: 600,
              textDecoration: 'underline',
            }}
          >
            zainaxes.com
          </a>

          {page === 'dmca' || page === 'contact' ? (
            <button
              type="button"
              onClick={() => openReportModal(null)}
              style={{
                marginLeft: 'auto',
                minHeight: 44,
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
              Submit report
            </button>
          ) : null}
        </div>
      </article>
    );
  }

  // Native Android / iOS View
  return (
    <ScrollView
      style={nativeStyles.root}
      contentContainerStyle={nativeStyles.content}
    >
      <View style={nativeStyles.topBar}>
        <TouchableOpacity
          style={nativeStyles.backBtn}
          onPress={() => onNavigate('/')}
        >
          <Ionicons name="arrow-back" size={18} color={ENCORE.textPrimary} />
          <Text style={nativeStyles.backText}>Home</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={nativeStyles.tabRow}
      >
        {NAV_TABS.map((tab) => {
          const active = tab.key === page;
          return (
            <TouchableOpacity
              key={tab.key}
              style={[nativeStyles.tabBtn, active && nativeStyles.tabBtnActive]}
              onPress={() => onNavigate(tab.path)}
            >
              <Text
                style={[
                  nativeStyles.tabText,
                  active && nativeStyles.tabTextActive,
                ]}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <Text style={nativeStyles.title}>{content.title}</Text>
      {content.updated ? (
        <Text style={nativeStyles.updated}>{content.updated}</Text>
      ) : null}
      <Text style={nativeStyles.lead}>{content.lead}</Text>

      {content.sections.map((sec) => (
        <View key={sec.heading} style={nativeStyles.section}>
          <Text style={nativeStyles.heading}>{sec.heading}</Text>
          {sec.body.map((para, idx) => (
            <Text key={idx} style={nativeStyles.body}>
              {para}
            </Text>
          ))}
        </View>
      ))}

      {page === 'contact' ? (
        <View style={nativeStyles.section}>
          <Text style={nativeStyles.heading}>Send a message</Text>
          {contactSent ? (
            <View style={nativeStyles.sentBox}>
              <Text style={nativeStyles.sentTitle}>Message sent</Text>
              <Text style={nativeStyles.body}>
                Your message has been delivered to contact@taffarus.com.
              </Text>
              <TouchableOpacity
                style={nativeStyles.secondaryBtn}
                onPress={() => setContactSent(false)}
              >
                <Text style={nativeStyles.secondaryBtnText}>Send another</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={nativeStyles.formBox}>
              <TextInput
                style={nativeStyles.input}
                placeholder="Your name"
                placeholderTextColor={ENCORE.textSubdued}
                value={contactName}
                onChangeText={setContactName}
              />
              <TextInput
                style={nativeStyles.input}
                placeholder="Your email"
                placeholderTextColor={ENCORE.textSubdued}
                keyboardType="email-address"
                autoCapitalize="none"
                value={contactEmail}
                onChangeText={setContactEmail}
              />
              <TextInput
                style={nativeStyles.input}
                placeholder="Subject (optional)"
                placeholderTextColor={ENCORE.textSubdued}
                value={contactSubject}
                onChangeText={setContactSubject}
              />
              <TextInput
                style={nativeStyles.textarea}
                placeholder="Write your message…"
                placeholderTextColor={ENCORE.textSubdued}
                multiline
                value={contactMessage}
                onChangeText={setContactMessage}
              />
              {contactError ? (
                <Text style={nativeStyles.errorText}>{contactError}</Text>
              ) : null}
              <TouchableOpacity
                style={nativeStyles.reportBtn}
                onPress={() => handleContactSubmit()}
                disabled={contactSending}
              >
                {contactSending ? (
                  <ActivityIndicator color={ENCORE.accentOnPrimary} />
                ) : (
                  <Text style={nativeStyles.reportBtnText}>Send message</Text>
                )}
              </TouchableOpacity>
            </View>
          )}
        </View>
      ) : null}

      <View style={nativeStyles.linksBox}>
        <TouchableOpacity
          onPress={() => Linking.openURL('mailto:contact@taffarus.com')}
        >
          <Text style={nativeStyles.link}>contact@taffarus.com</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => Linking.openURL('mailto:report@zainaxes.com')}
        >
          <Text style={nativeStyles.link}>report@zainaxes.com</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => Linking.openURL('https://zainaxes.com')}
        >
          <Text style={nativeStyles.linkWhite}>zainaxes.com</Text>
        </TouchableOpacity>
        {page === 'dmca' || page === 'contact' ? (
          <TouchableOpacity
            style={nativeStyles.reportBtn}
            onPress={() => openReportModal(null)}
          >
            <Text style={nativeStyles.reportBtnText}>Submit report</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </ScrollView>
  );
};

const nativeStyles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: ENCORE.bgBase,
  },
  content: {
    padding: 20,
    paddingBottom: 120,
  },
  topBar: {
    marginBottom: 16,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
  },
  backText: {
    color: LAWAIH_TOKENS.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  tabRow: {
    gap: 8,
    paddingBottom: 16,
  },
  tabBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 6,
    backgroundColor: ENCORE.bgElevated,
  },
  tabBtnActive: {
    backgroundColor: ENCORE.accentPrimary,
  },
  tabText: {
    color: ENCORE.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  tabTextActive: {
    color: ENCORE.accentOnPrimary,
    fontWeight: '600',
  },
  title: {
    color: LAWAIH_TOKENS.textPrimary,
    fontSize: 24,
    fontWeight: '700',
    marginTop: 8,
  },
  updated: {
    color: ENCORE.textSecondary,
    fontSize: 12,
    marginTop: 8,
  },
  lead: {
    color: ENCORE.textPrimary,
    fontSize: 14,
    lineHeight: 22,
    marginTop: 16,
    marginBottom: 20,
  },
  section: {
    borderTopWidth: 1,
    borderTopColor: ENCORE.borderSubtle,
    paddingTop: 16,
    marginBottom: 16,
  },
  heading: {
    color: LAWAIH_TOKENS.textPrimary,
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 8,
  },
  body: {
    color: ENCORE.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 4,
  },
  linksBox: {
    borderTopWidth: 1,
    borderTopColor: ENCORE.borderSubtle,
    paddingTop: 16,
    gap: 12,
  },
  link: {
    color: ENCORE.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  linkWhite: {
    color: ENCORE.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  reportBtn: {
    marginTop: 8,
    backgroundColor: ENCORE.accentPrimary,
    borderRadius: 9999,
    paddingVertical: 12,
    alignItems: 'center',
  },
  reportBtnText: {
    color: ENCORE.accentOnPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  formBox: {
    gap: 12,
    marginTop: 8,
  },
  input: {
    backgroundColor: ENCORE.bgElevated,
    color: LAWAIH_TOKENS.textPrimary,
    borderRadius: 6,
    paddingHorizontal: 12,
    height: 42,
    fontSize: 14,
    borderWidth: 1,
    borderColor: ENCORE.borderSubtle,
  },
  textarea: {
    backgroundColor: ENCORE.bgElevated,
    color: LAWAIH_TOKENS.textPrimary,
    borderRadius: 6,
    padding: 12,
    minHeight: 92,
    textAlignVertical: 'top',
    fontSize: 14,
    borderWidth: 1,
    borderColor: ENCORE.borderSubtle,
  },
  errorText: {
    color: ENCORE.stateDanger,
    fontSize: 13,
  },
  sentBox: {
    backgroundColor: ENCORE.bgElevated,
    borderRadius: 8,
    padding: 16,
    borderWidth: 1,
    borderColor: ENCORE.borderSubtle,
  },
  sentTitle: {
    color: ENCORE.stateSuccess,
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 4,
  },
  secondaryBtn: {
    marginTop: 12,
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: ENCORE.borderHover,
  },
  secondaryBtnText: {
    color: LAWAIH_TOKENS.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
});
