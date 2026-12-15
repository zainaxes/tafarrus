import React, { useEffect, useState } from 'react';
import { creatorSupabase } from '../services/creatorService';
import { LAWAIH_TOKENS } from '../theme/tokens';

interface CoursesComingSoonPageProps {
  onNavigate: (path: string) => void;
}

const SAMPLE_SYLLABUS = [
  {
    step: '1',
    title: 'Purification (Taharah)',
    summary: 'Water rulings, wudu, ghusl, tayammum, and wiping over khuffayn.',
  },
  {
    step: '2',
    title: 'Prayer (Salah)',
    summary: 'Prayer times, qibla, preconditions, obligatory acts, and prostration of forgetfulness.',
  },
  {
    step: '3',
    title: 'Fasting (Sawm)',
    summary: 'Moon sighting principles, intentions, exemptions, and what breaks or preserves the fast.',
  },
  {
    step: '4',
    title: 'Zakah & Charity',
    summary: 'Nisab thresholds, lunar year calculation, eligible recipients, and Sadaqah al-Fitr.',
  },
];

export const CoursesComingSoonPage: React.FC<CoursesComingSoonPageProps> = ({ onNavigate }) => {
  const [email, setEmail] = useState('');
  const [userId, setUserId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [alreadyRegistered, setAlreadyRegistered] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    creatorSupabase.auth
      .getSession()
      .then(({ data }) => {
        if (data.session?.user) {
          setUserId(data.session.user.id);
          if (data.session.user.email) setEmail(data.session.user.email);
        }
      })
      .catch(() => {});
  }, []);

  const handleNotify = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMessage(null);
    setAlreadyRegistered(false);
    const cleanEmail = email.trim();
    if (!userId && !cleanEmail) {
      setErrorMsg('Enter your email address to be notified when courses open.');
      return;
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await creatorSupabase.from('course_waitlist').insert({
        user_id: userId,
        email: cleanEmail || null,
      });
      if (error) {
        const msg = String(error.message || '');
        if (error.code === '23505' || /duplicate|already exists|unique/i.test(msg)) {
          setAlreadyRegistered(true);
          setStatusMessage('This email is already on the list. We will email you when courses open.');
        } else {
          setErrorMsg('Could not save your request right now. Check your connection and try again.');
        }
      } else {
        setStatusMessage('Request saved. We will email you when courses open.');
      }
    } catch {
      setErrorMsg('Network error while saving your request. Your email is still here so you can retry.');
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
          <h1
            style={{
              margin: 0,
              fontSize: 32,
              fontWeight: 700,
              color: LAWAIH_TOKENS.textHeading,
              letterSpacing: -0.6,
            }}
          >
            Courses
          </h1>
          <p
            style={{
              margin: 0,
              fontSize: 16,
              lineHeight: 1.6,
              color: LAWAIH_TOKENS.textSecondary,
              maxWidth: 640,
            }}
          >
            Structured Islamic courses are in preparation inside Taffarus, free and without ads.
          </p>
        </header>

        <section
          aria-label="Sample syllabus"
          data-testid="courses-sample-syllabus"
          style={{
            backgroundColor: LAWAIH_TOKENS.bgElevated,
            border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
            borderRadius: 16,
            padding: 20,
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600, color: LAWAIH_TOKENS.textHeading }}>
              Sample syllabus: Foundations of Hanafi Worship
            </h2>
            <p style={{ margin: 0, fontSize: 13, color: LAWAIH_TOKENS.textSecondary }}>
              Preview of how lessons will be organized once enrollment opens.
            </p>
          </div>
          <ol
            style={{
              margin: 0,
              padding: 0,
              listStyle: 'none',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
              gap: 12,
            }}
          >
            {SAMPLE_SYLLABUS.map((item) => (
              <li
                key={item.step}
                style={{
                  backgroundColor: LAWAIH_TOKENS.bgSurface,
                  border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                  borderRadius: 12,
                  padding: 14,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ fontSize: 15, fontWeight: 600, color: LAWAIH_TOKENS.textHeading }}>
                  {item.step}. {item.title}
                </div>
                <div style={{ fontSize: 13, lineHeight: 1.5, color: LAWAIH_TOKENS.textSecondary }}>
                  {item.summary}
                </div>
              </li>
            ))}
          </ol>
        </section>

        <form
          onSubmit={handleNotify}
          noValidate
          data-testid="courses-waitlist-form"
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
          <label
            htmlFor="courses-waitlist-email"
            style={{ fontSize: 16, fontWeight: 600, color: LAWAIH_TOKENS.textHeading }}
          >
            Get an email when courses open
          </label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <input
              id="courses-waitlist-email"
              type="email"
              name="email"
              inputMode="email"
              autoComplete="email"
              spellCheck={false}
              placeholder="name@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errorMsg) setErrorMsg(null);
                if (statusMessage) setStatusMessage(null);
              }}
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
              {submitting ? 'Saving…' : 'Notify me'}
            </button>
          </div>
          {statusMessage ? (
            <div
              role="status"
              data-testid="courses-waitlist-status"
              style={{
                color: alreadyRegistered ? LAWAIH_TOKENS.textPrimary : LAWAIH_TOKENS.stateSuccess,
                fontSize: 14,
                fontWeight: 600,
              }}
            >
              {statusMessage}
            </div>
          ) : null}
          {errorMsg ? (
            <div
              role="alert"
              data-testid="courses-waitlist-error"
              style={{ color: LAWAIH_TOKENS.stateDanger, fontSize: 13 }}
            >
              {errorMsg}
            </div>
          ) : null}
        </form>

        <div>
          <button
            type="button"
            onClick={() => onNavigate('/explore')}
            style={{
              height: 40,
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
