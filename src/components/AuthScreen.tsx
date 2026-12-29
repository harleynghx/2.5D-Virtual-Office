import React, { useEffect, useRef, useState } from 'react';
import { getAvatarSpriteSet } from '../engine/avatarSprites';
import {
  DEFAULT_AVATAR_CONFIG,
  HAIR_COLORS,
  OUTFIT_COLORS,
  SKIN_PALETTE,
  type AvatarConfig,
} from '../types/avatar';
import { RgbColorWheel } from './RgbColorWheel';

interface AuthScreenProps {
  supabaseConfigured: boolean;
  onJoinDemo: (displayName: string, roleTitle: string, avatar: AvatarConfig) => Promise<void>;
  onSignInSupabase: (email: string, password: string) => Promise<void>;
  onSignUpSupabase: (args: {
    email: string;
    password: string;
    displayName: string;
    roleTitle: string;
    inviteCode: string;
    avatar: AvatarConfig;
  }) => Promise<void>;
  onSignInGitHub: () => Promise<void>;
  onSignInGoogle: () => Promise<void>;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  supabaseConfigured,
  onJoinDemo,
  onSignInSupabase,
  onSignUpSupabase,
  onSignInGitHub,
  onSignInGoogle,
}) => {
  const [tab, setTab] = useState<'demo' | 'signin' | 'signup'>(
    supabaseConfigured ? 'signin' : 'demo'
  );
  const [displayName, setDisplayName] = useState('Alex');
  const [roleTitle, setRoleTitle] = useState('Product Engineer');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [avatar, setAvatar] = useState<AvatarConfig>(DEFAULT_AVATAR_CONFIG);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const previewRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const set = getAvatarSpriteSet(avatar);
    ctx.drawImage(set.frames.down_idle as CanvasImageSource, 0, 0, 72, 96);
  }, [avatar]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (tab === 'demo') {
        await onJoinDemo(displayName, roleTitle, avatar);
      } else if (tab === 'signin') {
        await onSignInSupabase(email, password);
      } else {
        await onSignUpSupabase({
          email,
          password,
          displayName,
          roleTitle,
          inviteCode,
          avatar,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to enter office');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="min-h-screen w-full bg-[#070b13] flex items-center justify-center p-4"
      style={{
        backgroundImage:
          'radial-gradient(circle at 18% 20%, rgba(56, 189, 248, 0.14), transparent 42%), radial-gradient(circle at 82% 78%, rgba(245, 200, 76, 0.13), transparent 44%)',
      }}
    >
      <div className="w-full max-w-xl hud-glass-strong rounded-3xl overflow-hidden text-slate-100">
        {/* Header */}
        <div className="px-6 py-5 bg-white/[0.03] border-b border-white/10 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-pixel text-lg font-bold text-[var(--hud-accent)] tracking-wider">
              2.5D VIRTUAL OFFICE
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Cozy pixel-art multiplayer HQ for your team
            </p>
          </div>
          <span
            className={`text-[10px] font-pixel px-2.5 py-1 rounded-full border shrink-0 whitespace-nowrap ${
              supabaseConfigured
                ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                : 'bg-sky-500/15 border-sky-400/40 text-sky-300'
            }`}
          >
            {supabaseConfigured ? 'SUPABASE READY' : 'DEMO MODE'}
          </span>
        </div>

        {/* Segmented Pill Mode Tabs */}
        <div className="px-6 pt-5">
          <div className="bg-black/30 border border-white/10 rounded-full p-1 flex items-center gap-1">
            {supabaseConfigured && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setTab('signin');
                    setError(null);
                  }}
                  className={`flex-1 py-2 rounded-full text-[11px] font-pixel uppercase cursor-pointer transition ${
                    tab === 'signin'
                      ? 'bg-[var(--hud-accent)] text-[var(--hud-accent-ink)] font-bold shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab('signup');
                    setError(null);
                  }}
                  className={`flex-1 py-2 rounded-full text-[11px] font-pixel uppercase cursor-pointer transition ${
                    tab === 'signup'
                      ? 'bg-[var(--hud-accent)] text-[var(--hud-accent-ink)] font-bold shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Sign Up
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                setTab('demo');
                setError(null);
              }}
              className={`flex-1 py-2 rounded-full text-[11px] font-pixel uppercase cursor-pointer transition ${
                tab === 'demo'
                  ? 'bg-sky-400 text-slate-950 font-bold shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {supabaseConfigured ? 'Local Demo' : 'Guest Entry'}
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {error && (
            <div className="bg-rose-500/15 border border-rose-400/40 text-rose-200 text-xs px-4 py-2.5 rounded-2xl">
              {error}
            </div>
          )}

          {(tab === 'demo' || tab === 'signup') && (
            <div className="grid grid-cols-1 sm:grid-cols-[124px_1fr] gap-5 items-center rounded-2xl bg-white/[0.04] border border-white/10 p-4">
              <div className="flex flex-col items-center">
                <div className="w-[96px] h-[114px] rounded-2xl bg-black/30 border border-white/12 flex items-center justify-center">
                  <canvas
                    ref={previewRef}
                    width={72}
                    height={96}
                    className="pixelated"
                  />
                </div>
                <span className="text-[10px] text-slate-400 mt-1.5 text-center">
                  Customize more inside!
                </span>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-[10px] font-pixel text-slate-400 mb-1">
                    DISPLAY NAME
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={24}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full bg-black/30 border border-white/15 rounded-xl px-3.5 py-2 text-[13px] text-white placeholder-slate-400 focus:outline-none focus:border-[var(--hud-accent)]"
                    placeholder="Your name"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-pixel text-slate-400 mb-1">
                    ROLE / TITLE
                  </label>
                  <input
                    type="text"
                    maxLength={32}
                    value={roleTitle}
                    onChange={(e) => setRoleTitle(e.target.value)}
                    className="w-full bg-black/30 border border-white/15 rounded-xl px-3.5 py-2 text-[13px] text-white placeholder-slate-400 focus:outline-none focus:border-[var(--hud-accent)]"
                    placeholder="Designer, Engineer..."
                  />
                </div>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <div>
                    <span className="block text-[10px] text-slate-400 mb-1">Skin</span>
                    <div className="flex items-center gap-1">
                      {SKIN_PALETTE.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setAvatar((a) => ({ ...a, skinColor: c }))}
                          className={`w-4.5 h-4.5 rounded-full border-2 cursor-pointer transition ${
                            avatar.skinColor === c
                              ? 'border-white scale-110'
                              : 'border-white/20 hover:scale-105'
                          }`}
                          style={{ backgroundColor: c }}
                          aria-label={`Skin ${c}`}
                        />
                      ))}
                      <RgbColorWheel
                        size="xs"
                        label="Skin"
                        value={avatar.skinColor}
                        isCustomActive={!SKIN_PALETTE.includes(avatar.skinColor)}
                        onChange={(c) => setAvatar((a) => ({ ...a, skinColor: c }))}
                      />
                    </div>
                  </div>
                  <div>
                    <span className="block text-[10px] text-slate-400 mb-1">Hair</span>
                    <div className="flex items-center gap-1">
                      {HAIR_COLORS.slice(0, 5).map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setAvatar((a) => ({ ...a, hairColor: c }))}
                          className={`w-4.5 h-4.5 rounded-full border-2 cursor-pointer transition ${
                            avatar.hairColor === c
                              ? 'border-white scale-110'
                              : 'border-white/20 hover:scale-105'
                          }`}
                          style={{ backgroundColor: c }}
                          aria-label={`Hair ${c}`}
                        />
                      ))}
                      <RgbColorWheel
                        size="xs"
                        label="Hair"
                        value={avatar.hairColor}
                        isCustomActive={!HAIR_COLORS.slice(0, 5).includes(avatar.hairColor)}
                        onChange={(c) => setAvatar((a) => ({ ...a, hairColor: c }))}
                      />
                    </div>
                  </div>
                  <div>
                    <span className="block text-[10px] text-slate-400 mb-1">Outfit</span>
                    <div className="flex items-center gap-1">
                      {OUTFIT_COLORS.slice(0, 5).map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setAvatar((a) => ({ ...a, outfitColor: c }))}
                          className={`w-4.5 h-4.5 rounded-full border-2 cursor-pointer transition ${
                            avatar.outfitColor === c
                              ? 'border-white scale-110'
                              : 'border-white/20 hover:scale-105'
                          }`}
                          style={{ backgroundColor: c }}
                          aria-label={`Outfit ${c}`}
                        />
                      ))}
                      <RgbColorWheel
                        size="xs"
                        label="Outfit"
                        value={avatar.outfitColor}
                        isCustomActive={!OUTFIT_COLORS.slice(0, 5).includes(avatar.outfitColor)}
                        onChange={(c) => setAvatar((a) => ({ ...a, outfitColor: c }))}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {(tab === 'signin' || tab === 'signup') && (
            <div className="space-y-3.5">
              <div>
                <label className="block text-[10px] font-pixel text-slate-400 mb-1.5">
                  EMAIL
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-black/30 border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-[var(--hud-accent)]"
                  placeholder="you@company.com"
                />
              </div>
              <div>
                <label className="block text-[10px] font-pixel text-slate-400 mb-1.5">
                  PASSWORD
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-black/30 border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-[var(--hud-accent)]"
                  placeholder="••••••••"
                />
              </div>
              {tab === 'signup' && (
                <div>
                  <label className="block text-[10px] font-pixel text-slate-400 mb-1.5">
                    WORKSPACE INVITE CODE (IF REQUIRED)
                  </label>
                  <input
                    type="text"
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value)}
                    className="w-full bg-black/30 border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-[var(--hud-accent)]"
                    placeholder="Optional unless workspace requires one"
                  />
                </div>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="hud-focus-ring w-full font-pixel font-bold text-xs py-3 rounded-full shadow-lg transition cursor-pointer disabled:opacity-50"
            style={{
              backgroundColor: 'var(--hud-accent)',
              color: 'var(--hud-accent-ink)',
            }}
          >
            {loading
              ? 'ENTERING OFFICE...'
              : tab === 'demo'
              ? 'ENTER LOCAL DEMO OFFICE'
              : tab === 'signin'
              ? 'SIGN IN TO OFFICE'
              : 'CREATE ACCOUNT & ENTER'}
          </button>

          {supabaseConfigured && tab !== 'demo' && (
            <>
              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-white/10" />
                <span className="text-[10px] font-pixel text-slate-400 uppercase">or</span>
                <div className="h-px flex-1 bg-white/10" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={loading}
                  onClick={async () => {
                    setError(null);
                    setLoading(true);
                    try {
                      await onSignInGoogle();
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Google sign-in failed');
                      setLoading(false);
                    }
                  }}
                  className="hud-focus-ring w-full bg-white hover:bg-slate-100 border border-white/20 disabled:opacity-50 text-slate-900 font-pixel font-bold text-[10px] py-2.5 px-4 rounded-full shadow transition cursor-pointer flex items-center justify-center gap-2"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    />
                  </svg>
                  <span>GOOGLE</span>
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={async () => {
                    setError(null);
                    setLoading(true);
                    try {
                      await onSignInGitHub();
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'GitHub sign-in failed');
                      setLoading(false);
                    }
                  }}
                  className="hud-focus-ring w-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 disabled:opacity-50 text-white font-pixel font-bold text-[10px] py-2.5 px-4 rounded-full shadow transition cursor-pointer flex items-center justify-center gap-2"
                >
                  <svg className="w-4 h-4 fill-current shrink-0" viewBox="0 0 16 16" aria-hidden="true">
                    <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
                  </svg>
                  <span>GITHUB</span>
                </button>
              </div>
            </>
          )}

          {tab === 'demo' && (
            <p className="text-[11px] text-slate-400 text-center">
              Tip: Open a second browser tab to test live multi-tab multiplayer via BroadcastChannel.
            </p>
          )}
        </form>
      </div>
    </div>
  );
};
