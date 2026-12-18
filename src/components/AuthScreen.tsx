import React, { useEffect, useRef, useState } from 'react';
import { getAvatarSpriteSet } from '../engine/avatarSprites';
import {
  DEFAULT_AVATAR_CONFIG,
  HAIR_COLORS,
  OUTFIT_COLORS,
  SKIN_PALETTE,
  type AvatarConfig,
} from '../types/avatar';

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
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  supabaseConfigured,
  onJoinDemo,
  onSignInSupabase,
  onSignUpSupabase,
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
    <div className="min-h-screen w-full bg-[#0d1017] flex items-center justify-center p-4">
      <div className="w-full max-w-xl bg-[#161b26] border-2 border-slate-700 shadow-2xl rounded-lg overflow-hidden">
        {/* Header */}
        <div className="bg-[#1e2536] px-6 py-4 border-b border-slate-700 flex items-center justify-between">
          <div>
            <h1 className="font-pixel text-lg font-bold text-amber-300 tracking-wider">
              2.5D VIRTUAL OFFICE
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Cozy pixel-art multiplayer HQ for your team
            </p>
          </div>
          <span
            className={`text-[11px] font-pixel px-2 py-1 rounded border ${
              supabaseConfigured
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-sky-500/15 border-sky-500/40 text-sky-300'
            }`}
          >
            {supabaseConfigured ? 'SUPABASE READY' : 'LOCAL DEMO MODE'}
          </span>
        </div>

        {/* Mode Tabs */}
        <div className="flex border-b border-slate-700 bg-[#121620]">
          {supabaseConfigured && (
            <>
              <button
                type="button"
                onClick={() => {
                  setTab('signin');
                  setError(null);
                }}
                className={`flex-1 py-2.5 text-xs font-pixel uppercase transition ${
                  tab === 'signin'
                    ? 'bg-[#161b26] text-amber-300 border-b-2 border-amber-400'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Team Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('signup');
                  setError(null);
                }}
                className={`flex-1 py-2.5 text-xs font-pixel uppercase transition ${
                  tab === 'signup'
                    ? 'bg-[#161b26] text-amber-300 border-b-2 border-amber-400'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Create Account
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              setTab('demo');
              setError(null);
            }}
            className={`flex-1 py-2.5 text-xs font-pixel uppercase transition ${
              tab === 'demo'
                ? 'bg-[#161b26] text-sky-300 border-b-2 border-sky-400'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {supabaseConfigured ? 'Local Demo' : 'Guest Entry (Multi-Tab)'}
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {error && (
            <div className="bg-red-500/15 border border-red-500/40 text-red-200 text-xs px-3 py-2 rounded">
              {error}
            </div>
          )}

          {(tab === 'demo' || tab === 'signup') && (
            <div className="grid grid-cols-[120px_1fr] gap-5 items-center bg-[#11151f] border border-slate-800 p-4 rounded">
              <div className="flex flex-col items-center">
                <div className="w-[88px] h-[108px] bg-[#1e2638] border border-slate-700 rounded flex items-center justify-center">
                  <canvas
                    ref={previewRef}
                    width={72}
                    height={96}
                    className="pixelated"
                  />
                </div>
                <span className="text-[10px] text-slate-400 mt-1.5">
                  Customize more inside!
                </span>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-[11px] font-pixel text-slate-400 mb-1">
                    DISPLAY NAME
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={24}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full bg-[#1a2030] border border-slate-700 rounded px-3 py-1.5 text-sm text-white focus:outline-none focus:border-sky-400"
                    placeholder="Your name"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-pixel text-slate-400 mb-1">
                    ROLE / TITLE
                  </label>
                  <input
                    type="text"
                    maxLength={32}
                    value={roleTitle}
                    onChange={(e) => setRoleTitle(e.target.value)}
                    className="w-full bg-[#1a2030] border border-slate-700 rounded px-3 py-1.5 text-sm text-white focus:outline-none focus:border-sky-400"
                    placeholder="Designer, Engineer..."
                  />
                </div>
                <div className="flex items-center gap-3 pt-1">
                  <div>
                    <span className="block text-[10px] text-slate-400 mb-1">Skin</span>
                    <div className="flex gap-1">
                      {SKIN_PALETTE.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setAvatar((a) => ({ ...a, skinColor: c }))}
                          className={`w-4 h-4 rounded-sm border ${
                            avatar.skinColor === c ? 'border-white scale-110' : 'border-slate-700'
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </div>
                  <div>
                    <span className="block text-[10px] text-slate-400 mb-1">Hair</span>
                    <div className="flex gap-1">
                      {HAIR_COLORS.slice(0, 5).map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setAvatar((a) => ({ ...a, hairColor: c }))}
                          className={`w-4 h-4 rounded-sm border ${
                            avatar.hairColor === c ? 'border-white scale-110' : 'border-slate-700'
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </div>
                  <div>
                    <span className="block text-[10px] text-slate-400 mb-1">Outfit</span>
                    <div className="flex gap-1">
                      {OUTFIT_COLORS.slice(0, 5).map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setAvatar((a) => ({ ...a, outfitColor: c }))}
                          className={`w-4 h-4 rounded-sm border ${
                            avatar.outfitColor === c ? 'border-white scale-110' : 'border-slate-700'
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {(tab === 'signin' || tab === 'signup') && (
            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-pixel text-slate-400 mb-1">
                  EMAIL
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-[#1a2030] border border-slate-700 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-400"
                  placeholder="you@company.com"
                />
              </div>
              <div>
                <label className="block text-[11px] font-pixel text-slate-400 mb-1">
                  PASSWORD
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-[#1a2030] border border-slate-700 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-400"
                  placeholder="••••••••"
                />
              </div>
              {tab === 'signup' && (
                <div>
                  <label className="block text-[11px] font-pixel text-slate-400 mb-1">
                    WORKSPACE INVITE CODE (IF REQUIRED)
                  </label>
                  <input
                    type="text"
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value)}
                    className="w-full bg-[#1a2030] border border-slate-700 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-400"
                    placeholder="Optional unless workspace requires one"
                  />
                </div>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-pixel font-bold text-sm py-2.5 rounded shadow transition cursor-pointer"
          >
            {loading
              ? 'ENTERING OFFICE...'
              : tab === 'demo'
              ? 'ENTER LOCAL DEMO OFFICE'
              : tab === 'signin'
              ? 'SIGN IN TO OFFICE'
              : 'CREATE ACCOUNT & ENTER'}
          </button>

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
