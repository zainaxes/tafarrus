import React, { useEffect, useState } from 'react';
import { creatorSupabase } from '../services/creatorService';
import { LAWAIH_TOKENS } from '../theme/tokens';

interface CoursesComingSoonPageProps {
  onNavigate: (path: string) => void;
}

const COURSE_PREVIEWS = [
  {
    title: 'Structured Sunni courses',
    desc: 'Guided curricula across Tafsir, Hanafi Fiqh, Seerah, Hadith, and Aqeedah by verified scholars.',
  },
  {
    title: 'Daily study reminders',
    desc: 'Set a daily study window for reminders.',
  },
  {
    title: 'Progress tracking',
    desc: 'Resume lessons across Android, Desktop, and Web with automatic bookmarking.',
  },
  {
    title: 'Live synced classrooms',
    desc: 'Join real-time scholar Q&A sessions and group listening circles.',
  },
];

export const CoursesComingSoonPage: React.FC<CoursesComingSoonPageProps> = ({ onNavigate }) => {
  const [email, setEmail] = useState('');
  const [userId, setUserId] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    creatorSupabase.auth.getSession().then(({ data }) => {
      if (data.session?.user) {
        setUserId(data.session.user.id);
        if (data.session.user.email) setEmail(data.session.user.email);
      }
    });
  }, []);

  const handleNotify = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const cleanEmail = email.trim() || null;
      if (!userId && !cleanEmail) {
        setErrorMsg('Enter your email to be notified when Courses launch.');
        return;
      }
      const { error } = await creatorSupabase.from('course_waitlist').insert({
        user_id: userId,
        email: cleanEmail,
      });
      if (error) setErrorMsg(error.message);
      else setSubmitted(true);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100%',
        backgroundColor: LAWAIH_TOKENS.bgVoid,
        color: LAWAIH_TOKENS.textPrimary,
        padding: '32px 20px 120px',
      }}
    >
      <div style={{ maxWidth: 820, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 24 }}>
        <header style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <h1 style={{ margin: 0, fontSize: 32, fontWeight: 700, color: LAWAIH_TOKENS.textHeading, letterSpacing: -0.6 }}>
            Courses &amp; Classrooms
          </h1>
          <p style={{ margin: 0, fontSize: 16, lineHeight: 1.6, color: LAWAIH_TOKENS.textSecondary, maxWidth: 640 }}>
            Launching in v1.1, free and ad-free inside Taffarus.
          </p>
        </header>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: 16,
          }}
        >
          {COURSE_PREVIEWS.map((item) => (
            <div
              key={item.title}
              style={{
                backgroundColor: LAWAIH_TOKENS.bgElevated,
                border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                borderRadius: 12,
                padding: 16,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ fontSize: 16, fontWeight: 600, color: LAWAIH_TOKENS.textHeading }}>{item.title}</div>
              <div style={{ fontSize: 13, lineHeight: 1.55, color: LAWAIH_TOKENS.textSecondary }}>{item.desc}</div>
            </div>
          ))}
        </div>

        <form
          onSubmit={handleNotify}
          style={{
            backgroundColor: LAWAIH_TOKENS.bgElevated,
            border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
            borderRadius: 16,
            padding: 24,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <div style={{ fontSize: 16, fontWeight: 600, color: LAWAIH_TOKENS.textHeading }}>
            Get notified on launch
          </div>
          {submitted ? (
            <div style={{ color: LAWAIH_TOKENS.stateSuccess, fontSize: 14, fontWeight: 600 }}>
              You are on the Courses waitlist. We will notify you when v1.1 launches.
            </div>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <input
                type="email"
                name="email"
                aria-label="Email address"
                inputMode="email"
                autoComplete="email"
                spellCheck={false}
                placeholder="Enter your email…"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required={!userId}
                style={{
                  flex: 1,
                  minWidth: 220,
                  height: 44,
                  borderRadius: 9999,
                  border: `1px solid ${LAWAIH_TOKENS.borderHover}`,
                  backgroundColor: LAWAIH_TOKENS.bgSurface,
                  color: LAWAIH_TOKENS.textPrimary,
                  padding: '0 16px',
                  fontSize: 14,
                }}
              />
              <button
                type="submit"
                disabled={submitting}
                style={{
                  height: 44,
                  padding: '0 24px',
                  borderRadius: 9999,
                  border: 'none',
                  backgroundColor: LAWAIH_TOKENS.accentPrimary,
                  color: LAWAIH_TOKENS.accentOnPrimary,
                  fontSize: 14,
                  fontWeight: 600,
                  opacity: submitting ? 0.5 : 1,
                  cursor: submitting ? 'not-allowed' : 'pointer',
                }}
              >
                {submitting ? 'Saving…' : 'Notify me on launch'}
              </button>
            </div>
          )}
          {errorMsg ? <div role="alert" style={{ color: LAWAIH_TOKENS.stateDanger, fontSize: 13 }}>{errorMsg}</div> : null}
        </form>

        <div>
          <button
            type="button"
            onClick={() => onNavigate('/explore')}
            style={{
              height: 38,
              padding: '0 16px',
              borderRadius: 9999,
              border: `1px solid ${LAWAIH_TOKENS.borderHover}`,
              backgroundColor: LAWAIH_TOKENS.bgElevated,
              color: LAWAIH_TOKENS.textPrimary,
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Back to Explore
          </button>
        </div>
      </div>
    </div>
  );
};
