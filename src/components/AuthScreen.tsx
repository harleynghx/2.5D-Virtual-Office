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
    <div className="min-h-screen w-full bg-[#070b13] bg-[radial-gradient(ellipse_at_top,_rgba(56,189,248,0.12),_transparent_55%),radial-gradient(ellipse_at_bottom_right,_rgba(245,158,11,0.08),_transparent_50%)] flex items-center justify-center p-4">
      <div className="w-full max-w-xl bg-[#0b1220]/95 backdrop-blur-md border border-white/15 shadow-2xl rounded-xl overflow-hidden">
        {/* Header */}
        <div className="bg-white/[0.04] px-6 py-4 border-b border-white/10 flex items-center justify-between gap-3">
          <div>
            <h1 className="font-pixel text-lg font-bold text-amber-300 tracking-wider">
              2.5D VIRTUAL OFFICE
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Cozy pixel-art multiplayer HQ for your team
            </p>
          </div>
          <span
            className={`text-[11px] font-pixel px-2 py-1 rounded-md border shrink-0 ${
              supabaseConfigured
                ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                : 'bg-sky-500/15 border-sky-400/40 text-sky-300'
            }`}
          >
            {supabaseConfigured ? 'SUPABASE READY' : 'LOCAL DEMO MODE'}
          </span>
        </div>

        {/* Mode Tabs */}
        <div className="flex border-b border-white/10 bg-[#070b13]/50" aria-label="Authentication mode">
          {supabaseConfigured && (
            <>
              <button
                type="button"
                aria-pressed={tab === 'signin'}
                aria-label="Team Sign In"
                onClick={() => {
                  setTab('signin');
                  setError(null);
                }}
                className={`flex-1 py-2.5 text-xs font-pixel uppercase transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400/70 ${
                  tab === 'signin'
                    ? 'bg-white/[0.05] text-amber-300 border-b-2 border-amber-400'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.02]'
                }`}
              >
                Team Sign In
              </button>
              <button
                type="button"
                aria-pressed={tab === 'signup'}
                aria-label="Create Account"
                onClick={() => {
                  setTab('signup');
                  setError(null);
                }}
                className={`flex-1 py-2.5 text-xs font-pixel uppercase transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400/70 ${
                  tab === 'signup'
                    ? 'bg-white/[0.05] text-amber-300 border-b-2 border-amber-400'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.02]'
                }`}
              >
                Create Account
              </button>
            </>
          )}
          <button
            type="button"
            aria-pressed={tab === 'demo'}
            aria-label={supabaseConfigured ? 'Local Demo' : 'Guest Entry (Multi-Tab)'}
            onClick={() => {
              setTab('demo');
              setError(null);
            }}
            className={`flex-1 py-2.5 text-xs font-pixel uppercase transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-400/70 ${
              tab === 'demo'
                ? 'bg-white/[0.05] text-sky-300 border-b-2 border-sky-400'
                : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.02]'
            }`}
          >
            {supabaseConfigured ? 'Local Demo' : 'Guest Entry (Multi-Tab)'}
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 min-w-0">
          {error && (
            <div
              role="alert"
              className="bg-red-500/15 border border-red-500/40 text-red-200 text-xs px-3 py-2 rounded-lg"
            >
              {error}
            </div>
          )}

          {(tab === 'demo' || tab === 'signup') && (
            <div className="grid grid-cols-1 sm:grid-cols-[120px_minmax(0,1fr)] gap-5 items-center bg-[#070b13]/60 border border-white/10 p-4 rounded-lg min-w-0 overflow-hidden">
              <div className="flex flex-col items-center">
                <div className="w-[88px] h-[108px] bg-[#0b1220]/80 border border-white/10 rounded-lg flex items-center justify-center shadow-inner">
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

              <div className="space-y-3 min-w-0">
                <div className="min-w-0">
                  <label
                    htmlFor="auth-display-name"
                    className="block text-[11px] font-pixel text-slate-400 mb-1"
                  >
                    DISPLAY NAME
                  </label>
                  <input
                    id="auth-display-name"
                    type="text"
                    required
                    maxLength={24}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full box-border min-w-0 bg-[#070b13]/80 border border-white/10 rounded-md px-3 py-1.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60 focus-visible:ring-2 focus-visible:ring-sky-400/40"
                    placeholder="Your name"
                  />
                </div>
                <div className="min-w-0">
                  <label
                    htmlFor="auth-role-title"
                    className="block text-[11px] font-pixel text-slate-400 mb-1"
                  >
                    ROLE / TITLE
                  </label>
                  <input
                    id="auth-role-title"
                    type="text"
                    maxLength={32}
                    value={roleTitle}
                    onChange={(e) => setRoleTitle(e.target.value)}
                    className="w-full box-border min-w-0 bg-[#070b13]/80 border border-white/10 rounded-md px-3 py-1.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60 focus-visible:ring-2 focus-visible:ring-sky-400/40"
                    placeholder="Designer, Engineer..."
                  />
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pt-1 min-w-0">
                  <div className="min-w-0">
                    <span className="block text-[10px] text-slate-400 mb-1">Skin</span>
                    <div className="flex flex-wrap items-center gap-1">
                      {SKIN_PALETTE.map((c) => {
                        const selected = avatar.skinColor === c;
                        return (
                          <button
                            key={c}
                            type="button"
                            aria-label={`Skin color ${c}`}
                            aria-pressed={selected}
                            title={c}
                            onClick={() => setAvatar((a) => ({ ...a, skinColor: c }))}
                            className={`w-4 h-4 rounded-sm border cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-1 focus-visible:ring-offset-[#0b1220] ${
                              selected ? 'border-white scale-110' : 'border-white/20 hover:border-white/50'
                            }`}
                            style={{ backgroundColor: c }}
                          />
                        );
                      })}
                      <RgbColorWheel
                        size="xs"
                        label="Skin"
                        value={avatar.skinColor}
                        isCustomActive={!SKIN_PALETTE.includes(avatar.skinColor)}
                        onChange={(c) => setAvatar((a) => ({ ...a, skinColor: c }))}
                      />
                    </div>
                  </div>
                  <div className="min-w-0">
                    <span className="block text-[10px] text-slate-400 mb-1">Hair</span>
                    <div className="flex flex-wrap items-center gap-1">
                      {HAIR_COLORS.slice(0, 5).map((c) => {
                        const selected = avatar.hairColor === c;
                        return (
                          <button
                            key={c}
                            type="button"
                            aria-label={`Hair color ${c}`}
                            aria-pressed={selected}
                            title={c}
                            onClick={() => setAvatar((a) => ({ ...a, hairColor: c }))}
                            className={`w-4 h-4 rounded-sm border cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-1 focus-visible:ring-offset-[#0b1220] ${
                              selected ? 'border-white scale-110' : 'border-white/20 hover:border-white/50'
                            }`}
                            style={{ backgroundColor: c }}
                          />
                        );
                      })}
                      <RgbColorWheel
                        size="xs"
                        label="Hair"
                        value={avatar.hairColor}
                        isCustomActive={!HAIR_COLORS.slice(0, 5).includes(avatar.hairColor)}
                        onChange={(c) => setAvatar((a) => ({ ...a, hairColor: c }))}
                      />
                    </div>
                  </div>
                  <div className="min-w-0">
                    <span className="block text-[10px] text-slate-400 mb-1">Outfit</span>
                    <div className="flex flex-wrap items-center gap-1">
                      {OUTFIT_COLORS.slice(0, 5).map((c) => {
                        const selected = avatar.outfitColor === c;
                        return (
                          <button
                            key={c}
                            type="button"
                            aria-label={`Outfit color ${c}`}
                            aria-pressed={selected}
                            title={c}
                            onClick={() => setAvatar((a) => ({ ...a, outfitColor: c }))}
                            className={`w-4 h-4 rounded-sm border cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-1 focus-visible:ring-offset-[#0b1220] ${
                              selected ? 'border-white scale-110' : 'border-white/20 hover:border-white/50'
                            }`}
                            style={{ backgroundColor: c }}
                          />
                        );
                      })}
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
            <div className="space-y-3 min-w-0">
              <div className="min-w-0">
                <label
                  htmlFor="auth-email"
                  className="block text-[11px] font-pixel text-slate-400 mb-1"
                >
                  EMAIL
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full box-border min-w-0 bg-[#070b13]/80 border border-white/10 rounded-md px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60 focus-visible:ring-2 focus-visible:ring-sky-400/40"
                  placeholder="you@company.com"
                />
              </div>
              <div className="min-w-0">
                <label
                  htmlFor="auth-password"
                  className="block text-[11px] font-pixel text-slate-400 mb-1"
                >
                  PASSWORD
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full box-border min-w-0 bg-[#070b13]/80 border border-white/10 rounded-md px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60 focus-visible:ring-2 focus-visible:ring-sky-400/40"
                  placeholder="••••••••"
                />
              </div>
              {tab === 'signup' && (
                <div className="min-w-0">
                  <label
                    htmlFor="auth-invite-code"
                    className="block text-[11px] font-pixel text-slate-400 mb-1"
                  >
                    WORKSPACE INVITE CODE (IF REQUIRED)
                  </label>
                  <input
                    id="auth-invite-code"
                    type="text"
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value)}
                    className="w-full box-border min-w-0 bg-[#070b13]/80 border border-white/10 rounded-md px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60 focus-visible:ring-2 focus-visible:ring-sky-400/40"
                    placeholder="Optional unless workspace requires one"
                  />
                </div>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-pixel font-bold text-sm py-2.5 rounded-lg shadow transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b1220]"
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
                <span className="text-[10px] font-pixel text-slate-500 uppercase">or</span>
                <div className="h-px flex-1 bg-white/10" />
              </div>
              <div className="space-y-2">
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
                  className="w-full bg-white hover:bg-slate-100 border border-slate-300 disabled:opacity-50 text-slate-900 font-pixel font-bold text-xs py-2.5 rounded-lg shadow transition cursor-pointer flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b1220]"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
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
                  CONTINUE WITH GOOGLE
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
                  className="w-full bg-[#24292f] hover:bg-[#32383f] border border-white/15 disabled:opacity-50 text-white font-pixel font-bold text-xs py-2.5 rounded-lg shadow transition cursor-pointer flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b1220]"
                >
                  <svg className="w-4 h-4 fill-current" viewBox="0 0 16 16" aria-hidden="true">
                    <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
                  </svg>
                  CONTINUE WITH GITHUB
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
