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
    title: 'Privacy Policy — Tafarrus',
    updated: 'Effective / Last Updated: December 11, 2026 · Maintained By: Zain Ul Abidin (ZainAxes) — Layyah, Pakistan',
    lead: 'Tafarrus (taffarus.com) is a non-profit, non-commercial Islamic educational platform. Protecting user privacy is a core principle of the project. This Privacy Policy explains what data is processed, how third-party infrastructure supports the platform, and what choices you have.',
    sections: [
      {
        heading: '1. Zero Commercial Use or Data Selling',
        body: [
          'Tafarrus never sells, rents, or trades your personal data to advertisers, data brokers, or marketers. Information is used exclusively to operate the platform, keep features working reliably, and maintain community safety.',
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
          'Camera and Barcode Scanning: Camera access is used exclusively to scan product barcodes locally on your device to run product lookups (such as via Open Food Facts). Tafarrus does not record, upload, or store camera images or video feeds.',
        ],
      },
      {
        heading: '4. Google Sign-In & Google API Services User Data Policy',
        body: [
          'If you sign in with Google OAuth, Tafarrus requests only minimal identity scopes (openid, email, profile) to authenticate your account via Supabase Auth and sync your saved library across devices. Tafarrus strictly adheres to the Google API Services User Data Policy, including the Limited Use requirements.',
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
          'While Tafarrus minimizes data collection, stored account details or technical logs may be accessed, preserved, or disclosed to security agencies or government authorities when required by applicable law, valid legal process, or when necessary to protect the safety of users and the platform.',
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
          'This Privacy Policy may be updated as Tafarrus adds or refines features. Continued use of the platform indicates acceptance of the revised policy. For privacy questions or deletion requests, contact Zain Ul Abidin (ZainAxes) at contact@taffarus.com.',
        ],
      },
    ],
  },
  terms: {
    title: 'Terms of Use — Tafarrus',
    updated: 'Effective / Last Updated: December 11, 2026 · Maintained By: Zain Ul Abidin (ZainAxes) — Layyah, Pakistan',
    lead: 'By accessing or using Tafarrus (taffarus.com), you agree to these Terms of Use. If you do not agree, please discontinue use of the platform.',
    sections: [
      {
        heading: '1. Mission and Non-Commercial Framework',
        body: [
          'Tafarrus is an independent, non-profit, non-commercial Islamic educational project maintained by Zain Ul Abidin in Layyah, Pakistan. Access is provided strictly for personal, educational, and non-commercial use. You may not commercially resell, exploit, or redistribute platform services without prior written consent.',
        ],
      },
      {
        heading: '2. Ownership and Intellectual Property',
        body: [
          'Tafarrus and ZainAxes Assets: Zain Ul Abidin / ZainAxes retains all rights, title, and interest in the Tafarrus name, logo, visual identity, interface design, and all self-built tools and proprietary software. You may not copy, alter, imitate, or misuse any brand assets without explicit permission.',
          'Third-Party Educational Content: Books, audio, video, and other third-party materials indexed, embedded, or made accessible on Tafarrus remain the intellectual property of their respective authors, publishers, or rights holders and are surfaced strictly for educational benefit. Copyright concerns or takedown requests can be submitted to contact@taffarus.com.',
        ],
      },
      {
        heading: '3. Source Code Status',
        body: [
          'Tafarrus is maintained as a closed-source project owned by Zain Ul Abidin / ZainAxes. Regardless of whether any component or repository is made publicly viewable at any point, Tafarrus reserves the unilateral right to keep code proprietary or transition any component between open-source and closed-source status at any time without prior notice.',
        ],
      },
      {
        heading: '4. Creator Uploads and Content Moderation',
        body: [
          'Users who contribute or upload content represent that their submissions comply with applicable law and Tafarrus standards. All creator uploads are subject to automated pre-publication checks and community reporting.',
          'Tafarrus reserves the sole right to reject, hide, or permanently remove any uploaded content—and to restrict, suspend, or terminate any account—at any time, with or without prior notice, to protect platform integrity and user safety.',
        ],
      },
      {
        heading: '5. Voluntary Support & Strict Islamic Charity Disclaimer (No Zakah or Sadaqah-e-Wajibah)',
        body: [
          'Tafarrus operates as an independent technical and educational initiative, not a Zakah-distributing charity.',
          'Strictly Prohibited: Tafarrus does not accept Zakah (Zakat) or any form of Sadaqah-e-Wajibah (including Kaffarah, Fidyah, Nazr, or Sadaqat al-Fitr). Do not send obligatory Islamic charity funds to this platform.',
          'Permitted Support: Any financial contribution must strictly be a voluntary general contribution (non-obligatory support / Sadaqah Nafilah or personal gift) given without Zakah intention.',
          'How Contributions Are Used: All voluntary funds are used at the sole discretion of Tafarrus / ZainAxes to sustain and grow the initiative, including covering platform expenses (servers, domains, hosting, APIs, and maintenance) as well as supporting and compensating the founder, developers, and contributors who build, moderate, and run Tafarrus.',
        ],
      },
      {
        heading: '6. "As-Is" Service and Limitation of Liability',
        body: [
          'Tafarrus, its tools, and all third-party content or product lookup data (including barcode scan results from Open Food Facts) are provided strictly on an "as-is" and "as-available" basis without warranties of any kind, express or implied.',
          'To the fullest extent permitted by law, Zain Ul Abidin and ZainAxes carry no legal liability for service interruptions, data loss, inaccuracies in third-party educational or product information, or any direct, indirect, or incidental damages arising from your use of the platform.',
        ],
      },
      {
        heading: '7. Modifications and Contact',
        body: [
          'Tafarrus may modify these Terms of Use at any time to reflect platform changes. Updated terms take effect upon posting on taffarus.com. For legal inquiries, takedown notices, or support, contact contact@taffarus.com.',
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
    lead: 'Reach Zain Ul Abidin (ZainAxes) for Tafarrus support, privacy/deletion requests, or content removal notices.',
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
          'Tafarrus — https://taffarus.com · Zain Ul Abidin (ZainAxes), Layyah, Pakistan',
        ],
      },
    ],
  },
};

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
      <div
        style={{
          minHeight: '100%',
          backgroundColor: ENCORE.bgBase,
          paddingTop: isDesktop ? 28 : 20,
          paddingLeft: isDesktop ? 36 : 16,
          paddingRight: isDesktop ? 36 : 16,
          paddingBottom: isDesktop
            ? 'calc(var(--player-bar-height, 88px) + 48px)'
            : 'calc(var(--player-bar-height, 88px) + 96px)',
          maxWidth: 820,
        }}
      >
        {/* Top Legal Nav */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 8,
            marginBottom: 24,
            paddingBottom: 16,
            borderBottom: `1px solid ${ENCORE.borderSubtle}`,
          }}
        >
          <button
            type="button"
            onClick={() => onNavigate('/')}
            style={{
              height: 32,
              padding: '0 12px',
              borderRadius: 6,
              border: `1px solid ${ENCORE.borderSubtle}`,
              backgroundColor: 'transparent',
              color: ENCORE.textSecondary,
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              marginRight: 6,
            }}
          >
            <Ionicons name="arrow-back" size={14} color={ENCORE.textSecondary} />
            Home
          </button>

          {NAV_TABS.map((tab) => {
            const active = tab.key === page;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => onNavigate(tab.path)}
                style={{
                  height: 32,
                  padding: '0 12px',
                  borderRadius: 6,
                  border: 'none',
                  backgroundColor: active ? ENCORE.accentGreen : 'transparent',
                  color: active ? '#FFFFFF' : ENCORE.textSecondary,
                  fontSize: 13,
                  fontWeight: active ? 700 : 500,
                  cursor: 'pointer',
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Heading */}
        <h1
          style={{
            margin: 0,
            color: ENCORE.textPrimary,
            fontSize: isDesktop ? 34 : 26,
            fontWeight: 800,
            letterSpacing: '-0.03em',
            lineHeight: 1.15,
          }}
        >
          {content.title}
        </h1>

        {content.updated ? (
          <div
            style={{
              color: ENCORE.textSecondary,
              fontSize: 12.5,
              marginTop: 8,
            }}
          >
            {content.updated}
          </div>
        ) : null}

        <p
          style={{
            margin: '16px 0 28px',
            color: '#E5E5E5',
            fontSize: 15,
            lineHeight: 1.65,
          }}
        >
          {content.lead}
        </p>

        {/* Sections */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          {content.sections.map((sec) => (
            <section
              key={sec.heading}
              style={{
                borderTop: `1px solid ${ENCORE.borderSubtle}`,
                paddingTop: 18,
              }}
            >
              <h2
                style={{
                  margin: '0 0 8px',
                  color: ENCORE.textPrimary,
                  fontSize: 16,
                  fontWeight: 700,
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
                    color: ENCORE.textSecondary,
                    fontSize: 14,
                    lineHeight: 1.65,
                  }}
                >
                  {para}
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
              paddingTop: 22,
              borderTop: `1px solid ${ENCORE.borderSubtle}`,
            }}
          >
            <h2
              style={{
                margin: '0 0 14px',
                color: ENCORE.textPrimary,
                fontSize: 16,
                fontWeight: 700,
              }}
            >
              Send a Message
            </h2>

            {contactSent ? (
              <div
                style={{
                  padding: '16px 18px',
                  borderRadius: 8,
                  backgroundColor: ENCORE.bgElevated,
                  border: `1px solid ${ENCORE.borderSubtle}`,
                }}
              >
                <div
                  style={{
                    color: ENCORE.accentGreen,
                    fontSize: 14,
                    fontWeight: 700,
                    marginBottom: 4,
                  }}
                >
                  Message Sent
                </div>
                <div style={{ color: ENCORE.textSecondary, fontSize: 13.5 }}>
                  Your message has been delivered to contact@taffarus.com.
                </div>
                <button
                  type="button"
                  onClick={() => setContactSent(false)}
                  style={{
                    marginTop: 12,
                    height: 32,
                    padding: '0 14px',
                    borderRadius: 6,
                    border: `1px solid ${ENCORE.borderSubtle}`,
                    backgroundColor: 'transparent',
                    color: ENCORE.textPrimary,
                    fontSize: 12.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Send Another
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
                    gridTemplateColumns: isDesktop ? '1fr 1fr' : '1fr',
                    gap: 12,
                  }}
                >
                  <input
                    type="text"
                    required
                    placeholder="Your name"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    style={{
                      height: 40,
                      padding: '0 12px',
                      borderRadius: 6,
                      border: `1px solid ${ENCORE.borderSubtle}`,
                      backgroundColor: ENCORE.bgElevated,
                      color: ENCORE.textPrimary,
                      fontSize: 13.5,
                      outline: 'none',
                    }}
                  />
                  <input
                    type="email"
                    required
                    placeholder="Your email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    style={{
                      height: 40,
                      padding: '0 12px',
                      borderRadius: 6,
                      border: `1px solid ${ENCORE.borderSubtle}`,
                      backgroundColor: ENCORE.bgElevated,
                      color: ENCORE.textPrimary,
                      fontSize: 13.5,
                      outline: 'none',
                    }}
                  />
                </div>
                <input
                  type="text"
                  placeholder="Subject (optional)"
                  value={contactSubject}
                  onChange={(e) => setContactSubject(e.target.value)}
                  style={{
                    height: 40,
                    padding: '0 12px',
                    borderRadius: 6,
                    border: `1px solid ${ENCORE.borderSubtle}`,
                    backgroundColor: ENCORE.bgElevated,
                    color: ENCORE.textPrimary,
                    fontSize: 13.5,
                    outline: 'none',
                  }}
                />
                <textarea
                  required
                  rows={4}
                  placeholder="Write your message..."
                  value={contactMessage}
                  onChange={(e) => setContactMessage(e.target.value)}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 6,
                    border: `1px solid ${ENCORE.borderSubtle}`,
                    backgroundColor: ENCORE.bgElevated,
                    color: ENCORE.textPrimary,
                    fontSize: 13.5,
                    fontFamily: 'inherit',
                    resize: 'vertical',
                    outline: 'none',
                  }}
                />
                {contactError ? (
                  <div style={{ color: '#F15E6C', fontSize: 12.5 }}>
                    {contactError}
                  </div>
                ) : null}
                <div>
                  <button
                    type="submit"
                    disabled={contactSending}
                    style={{
                      height: 38,
                      padding: '0 20px',
                      borderRadius: 9999,
                      border: 'none',
                      backgroundColor: ENCORE.accentGreen,
                      color: LAWAIH_TOKENS.bgVoid,
                      fontSize: 13.5,
                      fontWeight: 700,
                      cursor: contactSending ? 'wait' : 'pointer',
                      opacity: contactSending ? 0.7 : 1,
                    }}
                  >
                    {contactSending ? 'Sending...' : 'Send Message'}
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
          <a
            href="mailto:contact@taffarus.com"
            style={{
              color: ENCORE.accentGreen,
              fontSize: 13.5,
              fontWeight: 600,
              textDecoration: 'none',
            }}
          >
            contact@taffarus.com
          </a>
          <span style={{ color: ENCORE.textSecondary }}>·</span>
          <a
            href="mailto:report@zainaxes.com"
            style={{
              color: ENCORE.accentGreen,
              fontSize: 13.5,
              fontWeight: 600,
              textDecoration: 'none',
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
              fontSize: 13.5,
              fontWeight: 600,
              textDecoration: 'none',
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
                height: 36,
                padding: '0 16px',
                borderRadius: 9999,
                border: 'none',
                backgroundColor: ENCORE.accentGreen,
                color: LAWAIH_TOKENS.bgVoid,
                fontSize: 13,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Submit Report
            </button>
          ) : null}
        </div>
      </div>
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
          <Ionicons name="arrow-back" size={18} color="#FFFFFF" />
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
          <Text style={nativeStyles.heading}>Send a Message</Text>
          {contactSent ? (
            <View style={nativeStyles.sentBox}>
              <Text style={nativeStyles.sentTitle}>Message Sent</Text>
              <Text style={nativeStyles.body}>
                Your message has been delivered to contact@taffarus.com.
              </Text>
              <TouchableOpacity
                style={nativeStyles.secondaryBtn}
                onPress={() => setContactSent(false)}
              >
                <Text style={nativeStyles.secondaryBtnText}>Send Another</Text>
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
                placeholder="Write your message..."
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
                  <ActivityIndicator color="#000" />
                ) : (
                  <Text style={nativeStyles.reportBtnText}>Send Message</Text>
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
            <Text style={nativeStyles.reportBtnText}>Submit Report</Text>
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
    marginBottom: 14,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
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
    paddingVertical: 7,
    borderRadius: 6,
    backgroundColor: ENCORE.bgElevated,
  },
  tabBtnActive: {
    backgroundColor: ENCORE.accentGreen,
  },
  tabText: {
    color: ENCORE.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  tabTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  title: {
    color: LAWAIH_TOKENS.textPrimary,
    fontSize: 26,
    fontWeight: '800',
    marginTop: 6,
  },
  updated: {
    color: ENCORE.textSecondary,
    fontSize: 12,
    marginTop: 6,
  },
  lead: {
    color: '#E5E5E5',
    fontSize: 14.5,
    lineHeight: 22,
    marginTop: 14,
    marginBottom: 20,
  },
  section: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
    paddingTop: 16,
    marginBottom: 18,
  },
  heading: {
    color: LAWAIH_TOKENS.textPrimary,
    fontSize: 15.5,
    fontWeight: '700',
    marginBottom: 6,
  },
  body: {
    color: ENCORE.textSecondary,
    fontSize: 13.5,
    lineHeight: 21,
    marginTop: 4,
  },
  linksBox: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
    paddingTop: 18,
    gap: 10,
  },
  link: {
    color: ENCORE.accentGreen,
    fontSize: 14,
    fontWeight: '600',
  },
  linkWhite: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  reportBtn: {
    marginTop: 8,
    backgroundColor: ENCORE.accentGreen,
    borderRadius: 999,
    paddingVertical: 11,
    alignItems: 'center',
  },
  reportBtnText: {
    color: LAWAIH_TOKENS.bgVoid,
    fontSize: 14,
    fontWeight: '700',
  },
  formBox: {
    gap: 10,
    marginTop: 6,
  },
  input: {
    backgroundColor: ENCORE.bgElevated,
    color: LAWAIH_TOKENS.textPrimary,
    borderRadius: 6,
    paddingHorizontal: 12,
    height: 42,
    fontSize: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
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
    borderColor: 'rgba(255,255,255,0.08)',
  },
  errorText: {
    color: '#F15E6C',
    fontSize: 12.5,
  },
  sentBox: {
    backgroundColor: ENCORE.bgElevated,
    borderRadius: 8,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  sentTitle: {
    color: ENCORE.accentGreen,
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 4,
  },
  secondaryBtn: {
    marginTop: 10,
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  secondaryBtnText: {
    color: LAWAIH_TOKENS.textPrimary,
    fontSize: 12.5,
    fontWeight: '600',
  },
});
