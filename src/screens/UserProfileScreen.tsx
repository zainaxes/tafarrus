import React, { useEffect, useState } from 'react';
import { Platform, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LAWAIH_TOKENS } from '../theme/tokens';
import { useLawaih } from '../context/LawaihContext';
import { SmartArtwork } from '../components/SmartArtwork';
import {
  fetchMyProfile,
  fetchPublicProfileByHandle,
  ListenerProfile,
  toggleProfileFollow,
} from '../services/collectionService';

interface UserProfileScreenProps {
  handle: string;
  onNavigate: (path: string) => void;
}

export const UserProfileScreen: React.FC<UserProfileScreenProps> = ({
  handle,
  onNavigate,
}) => {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;
  const { showToast } = useLawaih();

  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [unavailable, setUnavailable] = useState(false);
  const [profile, setProfile] = useState<ListenerProfile | null>(null);
  const [myProfile, setMyProfile] = useState<ListenerProfile | null>(null);
  const [playlists, setPlaylists] = useState<
    Array<{
      id: string;
      title: string;
      description?: string;
      cover_url?: string | null;
      created_at?: string;
    }>
  >([]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([fetchPublicProfileByHandle(handle), fetchMyProfile()])
      .then(([res, me]) => {
        if (!active) return;
        setUnavailable(Boolean(res.unavailable));
        setProfile(res.profile);
        setPlaylists(res.playlists);
        setMyProfile(me);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [handle, retry]);

  const handleToggleFollow = async () => {
    if (!profile) return;
    const res = await toggleProfileFollow('user_profile', profile.actor_id);
    setProfile((prev) =>
      prev
        ? {
            ...prev,
            is_following: res.following,
            follower_count: Math.max(
              0,
              (prev.follower_count || 0) + (res.following ? 1 : -1)
            ),
          }
        : prev
    );
    showToast(res.following ? `Following @${profile.handle}` : `Unfollowed @${profile.handle}`);
  };

  if (Platform.OS !== 'web') {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: LAWAIH_TOKENS.bgCanvas,
          padding: 20,
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        <Text style={{ color: LAWAIH_TOKENS.textHeading, fontSize: 20, fontWeight: '600' }}>
          {loading ? 'Loading profile…' : profile ? '@' + profile.handle : 'Profile unavailable'}
        </Text>
        <TouchableOpacity onPress={() => onNavigate('/collection/profiles')} style={{ marginTop: 12 }}>
          <Text style={{ color: LAWAIH_TOKENS.accentPrimaryHover, fontSize: 14 }}>
            Open profiles
          </Text>
        </TouchableOpacity>
      </View>
    );
  }

  const isOwn =
    Boolean(profile && myProfile) && profile?.actor_id === myProfile?.actor_id;

  return (
    <div
      style={{
        minHeight: '100%',
        backgroundColor: LAWAIH_TOKENS.bgCanvas,
        padding: isDesktop ? '32px 32px 64px' : '20px 16px 48px',
        display: 'flex',
        flexDirection: 'column',
        gap: 32,
        boxSizing: 'border-box',
      }}
    >
      {loading ? (
        <div style={{ color: LAWAIH_TOKENS.textSubdued, fontSize: 14 }}>
          Loading listener profile…
        </div>
      ) : !profile ? (
        <div
          style={{
            padding: 32,
            borderRadius: 12,
            backgroundColor: LAWAIH_TOKENS.bgSurface,
            border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-start',
            gap: 12,
            maxWidth: 460,
          }}
        >
          <h1 style={{ margin: 0, color: LAWAIH_TOKENS.textHeading, fontSize: 24, fontWeight: 700 }}>
            Profile unavailable
          </h1>
          <p style={{ margin: 0, color: LAWAIH_TOKENS.textSubdued, fontSize: 14 }}>
            {unavailable ? 'Check your connection and try again.' : 'This profile can’t be viewed with this link.'}
          </p>
          <button
            type="button"
            onClick={() => unavailable ? setRetry(n => n + 1) : onNavigate('/collection/profiles')}
            style={{
              height: 44,
              padding: '0 16px',
              borderRadius: 9999,
              border: 'none',
              backgroundColor: LAWAIH_TOKENS.accentPrimary,
              color: LAWAIH_TOKENS.accentOnPrimary,
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {unavailable ? 'Try again' : 'Open profiles'}
          </button>
        </div>
      ) : (
        <>
          <div
            style={{
              display: 'flex',
              alignItems: isDesktop ? 'center' : 'flex-start',
              justifyContent: 'space-between',
              flexDirection: isDesktop ? 'row' : 'column',
              gap: 20,
              paddingBottom: 24,
              borderBottom: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
              <div
                style={{
                  width: 84,
                  height: 84,
                  borderRadius: '50%',
                  backgroundColor: LAWAIH_TOKENS.bgSurfaceHover,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: LAWAIH_TOKENS.accentPrimaryHover,
                  fontSize: 32,
                  fontWeight: 700,
                  overflow: 'hidden',
                  flexShrink: 0,
                }}
              >
                {profile.avatar_url ? (
                  <img
                    src={profile.avatar_url}
                    alt={profile.display_name}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  profile.display_name?.[0]?.toUpperCase() || '@'
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ color: LAWAIH_TOKENS.textSubdued, fontSize: 13, fontWeight: 600 }}>
                  @{profile.handle}
                </div>
                <h1
                  dir="auto"
                  style={{
                    margin: 0,
                    color: LAWAIH_TOKENS.textHeading,
                    fontSize: isDesktop ? 32 : 24,
                    fontWeight: 600,
                    unicodeBidi: 'plaintext',
                  }}
                >
                  {profile.display_name}
                </h1>
                {profile.bio ? (
                  <p
                    dir="auto"
                    style={{
                      margin: '4px 0 0',
                      color: LAWAIH_TOKENS.textSecondary,
                      fontSize: 14,
                      unicodeBidi: 'plaintext',
                      maxWidth: 560,
                    }}
                  >
                    {profile.bio}
                  </p>
                ) : null}
                <div
                  style={{
                    marginTop: 8,
                    color: LAWAIH_TOKENS.textSubdued,
                    fontSize: 13,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {profile.follower_count || 0}{' '}
                  {(profile.follower_count || 0) === 1 ? 'follower' : 'followers'} ·{' '}
                  {playlists.length} {playlists.length === 1 ? 'public playlist' : 'public playlists'}
                </div>
              </div>
            </div>

            {isOwn ? (
              <button
                type="button"
                onClick={() => onNavigate('/collection/profiles')}
                style={{
                  height: 38,
                  padding: '0 16px',
                  borderRadius: 9999,
                  border: `1px solid ${LAWAIH_TOKENS.borderSubtle}`,
                  backgroundColor: LAWAIH_TOKENS.bgSurface,
                  color: LAWAIH_TOKENS.textPrimary,
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Edit profile
              </button>
            ) : (
              <button
                type="button"
                onClick={handleToggleFollow}
                style={{
                  height: 38,
                  padding: '0 20px',
                  borderRadius: 9999,
                  border: profile.is_following ? `1px solid ${LAWAIH_TOKENS.borderSubtle}` : 'none',
                  backgroundColor: profile.is_following
                    ? 'transparent'
                    : LAWAIH_TOKENS.accentPrimary,
                  color: profile.is_following ? LAWAIH_TOKENS.textPrimary : LAWAIH_TOKENS.accentOnPrimary,
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <Ionicons
                  name={profile.is_following ? 'checkmark' : 'person-add-outline'}
                  size={15}
                  color={profile.is_following ? LAWAIH_TOKENS.textPrimary : LAWAIH_TOKENS.accentOnPrimary}
                  aria-hidden={true}
                />
                <span>{profile.is_following ? 'Following' : 'Follow'}</span>
              </button>
            )}
          </div>

          <section style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <h2
              style={{
                margin: 0,
                color: LAWAIH_TOKENS.textHeading,
                fontSize: 20,
                fontWeight: 600,
              }}
            >
              Public playlists
            </h2>
            {playlists.length === 0 ? (
              <div
                style={{
                  padding: 24,
                  borderRadius: 12,
                  backgroundColor: LAWAIH_TOKENS.bgSurface,
                  color: LAWAIH_TOKENS.textSubdued,
                  fontSize: 14,
                }}
              >
                No public playlists shared yet.
              </div>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: isDesktop
                    ? 'repeat(auto-fill, minmax(176px, 1fr))'
                    : 'repeat(2, minmax(0, 1fr))',
                  gap: 20,
                }}
              >
                {playlists.map((pl) => (
                  <div
                    key={pl.id}
                    role="button"
                    tabIndex={0}
                    className="lawaih-borderless-card"
                    style={{ display: 'flex', flexDirection: 'column', gap: 8, cursor: 'pointer' }}
                    onClick={() => onNavigate(`/playlist/${encodeURIComponent(pl.id)}`)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onNavigate(`/playlist/${encodeURIComponent(pl.id)}`);
                      }
                    }}
                  >
                    <SmartArtwork
                      uri={pl.cover_url}
                      title={pl.title}
                      subtitle={pl.description || `@${profile.handle}`}
                      seedId={pl.id}
                      size={176}
                      borderRadius={8}
                    />
                    <div
                      dir="auto"
                      style={{
                        color: LAWAIH_TOKENS.textHeading,
                        fontSize: 14,
                        fontWeight: 600,
                        unicodeBidi: 'plaintext',
                      }}
                    >
                      {pl.title}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};
