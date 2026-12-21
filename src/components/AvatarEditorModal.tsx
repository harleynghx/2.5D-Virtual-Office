import React, { useEffect, useRef, useState } from 'react';
import { getAvatarPreviewUrl, getAvatarSpriteSet } from '../engine/avatarSprites';
import {
  AVATAR_SKIN_META,
  HAIR_COLORS,
  NAMEPLATE_COLORS,
  OUTFIT_COLORS,
  PANTS_COLORS,
  SKIN_PALETTE,
  type Accessory,
  type AvatarConfig,
  type AvatarSkin,
  type Direction,
  type HairStyle,
  type OutfitStyle,
} from '../types/avatar';
import { isOwnerRole, type UserProfile } from '../types/backend';
import { RgbColorWheel } from './RgbColorWheel';

interface AvatarEditorModalProps {
  profile: UserProfile;
  onSave: (patch: {
    displayName: string;
    roleTitle: string;
    avatar: AvatarConfig;
  }) => Promise<void>;
  onClose: () => void;
}

const HAIR_STYLES: { id: HairStyle; label: string }[] = [
  { id: 'short', label: 'Short' },
  { id: 'spiky', label: 'Spiky' },
  { id: 'bob', label: 'Bob' },
  { id: 'long', label: 'Long' },
  { id: 'curly', label: 'Curly' },
  { id: 'bun', label: 'Bun' },
];

const OUTFIT_STYLES: { id: OutfitStyle; label: string }[] = [
  { id: 'hoodie', label: 'Hoodie' },
  { id: 'tshirt', label: 'T-Shirt' },
  { id: 'blazer', label: 'Blazer' },
  { id: 'overalls', label: 'Overalls' },
];

const ACCESSORIES: { id: Accessory; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'glasses', label: 'Glasses' },
  { id: 'headphones', label: 'Headphones' },
  { id: 'beanie', label: 'Beanie' },
  { id: 'cap', label: 'Cap' },
  { id: 'beard', label: 'Beard' },
];

export const AvatarEditorModal: React.FC<AvatarEditorModalProps> = ({
  profile,
  onSave,
  onClose,
}) => {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [roleTitle, setRoleTitle] = useState(profile.roleTitle);
  const [avatar, setAvatar] = useState<AvatarConfig>(profile.avatar);
  const [dir, setDir] = useState<Direction>('down');
  const [saving, setSaving] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let raf = 0;
    const render = (t: number) => {
      const c = canvasRef.current;
      if (c) {
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = false;
          ctx.clearRect(0, 0, c.width, c.height);
          const set = getAvatarSpriteSet(avatar);
          const pose = Math.floor(t / 350) % 2 === 0 ? 'walk1' : 'walk2';
          ctx.drawImage(set.frames[`${dir}_${pose}`] as CanvasImageSource, 0, 0, 96, 128);
        }
      }
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [avatar, dir]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        displayName: displayName.trim() || profile.displayName,
        roleTitle: roleTitle.trim() || 'Team Member',
        avatar,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-[#161b26] border-2 border-slate-700 rounded-lg shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="px-5 py-3 bg-[#1d2434] border-b border-slate-700 flex items-center justify-between">
          <h2 className="font-pixel text-sm font-bold text-amber-300">
            PIXEL AVATAR STUDIO
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-pixel text-slate-400 hover:text-white cursor-pointer"
          >
            [ESC] CLOSE
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 overflow-y-auto space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-[180px_1fr] gap-5">
            {/* Preview Box */}
            <div className="bg-[#11151f] border border-slate-800 rounded p-4 flex flex-col items-center justify-between">
              <div
                className="text-xs font-bold px-2.5 py-0.5 rounded bg-[#0f172a] border mb-2 truncate max-w-full"
                style={{ borderColor: avatar.nameplateColor }}
              >
                {displayName || 'Teammate'}
              </div>
              <canvas
                ref={canvasRef}
                width={96}
                height={128}
                className="pixelated my-1"
              />
              <div className="flex gap-1 mt-2">
                {(['down', 'left', 'right', 'up'] as Direction[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDir(d)}
                    className={`px-2 py-0.5 rounded text-[10px] font-pixel uppercase cursor-pointer ${
                      dir === d
                        ? 'bg-sky-500 text-slate-950 font-bold'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>

            {/* Identity & Colors */}
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-pixel text-slate-400 mb-1">
                    NAME
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={24}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full bg-[#10141d] border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-pixel text-slate-400 mb-1">
                    ROLE LABEL
                  </label>
                  <input
                    type="text"
                    maxLength={32}
                    value={roleTitle}
                    onChange={(e) => setRoleTitle(e.target.value)}
                    className="w-full bg-[#10141d] border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
              </div>

              {isOwnerRole(profile.role) && (
                <div className="bg-[#11151f] border border-amber-500/35 rounded p-2.5 space-y-2">
                  <span className="block text-[10px] font-pixel text-amber-300">
                    HERO SKINS (OWNER ONLY)
                  </span>
                  <div className="grid grid-cols-5 gap-1.5">
                    {(Object.keys(AVATAR_SKIN_META) as AvatarSkin[]).map((sid) => {
                      const active = (avatar.skin ?? 'none') === sid;
                      const previewSrc = getAvatarPreviewUrl({ ...avatar, skin: sid });
                      return (
                        <button
                          key={sid}
                          type="button"
                          onClick={() => setAvatar((a) => ({ ...a, skin: sid }))}
                          title={AVATAR_SKIN_META[sid].label}
                          className={`flex flex-col items-center gap-1 p-1.5 rounded border cursor-pointer transition ${
                            active
                              ? 'bg-amber-500/20 border-amber-400 text-amber-200 ring-1 ring-amber-400/50'
                              : 'bg-[#1a2030] border-slate-700 text-slate-300 hover:border-amber-400/60'
                          }`}
                        >
                          <img
                            src={previewSrc}
                            alt={AVATAR_SKIN_META[sid].label}
                            draggable={false}
                            className="w-10 h-13 object-contain pointer-events-none"
                            style={{ imageRendering: 'pixelated' }}
                          />
                          <span className="text-[9px] font-pixel leading-tight truncate w-full text-center">
                            {sid === 'none' ? 'Default' : AVATAR_SKIN_META[sid].shortLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <span className="block text-[10px] font-pixel text-slate-400 mb-1">
                  SKIN TONE
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {SKIN_PALETTE.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setAvatar((a) => ({ ...a, skinColor: c }))}
                      className={`w-6 h-6 rounded border-2 cursor-pointer ${
                        avatar.skinColor === c ? 'border-white scale-110' : 'border-slate-700'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                  <RgbColorWheel
                    size="md"
                    label="Skin Tone"
                    value={avatar.skinColor}
                    isCustomActive={!SKIN_PALETTE.includes(avatar.skinColor)}
                    onChange={(c) => setAvatar((a) => ({ ...a, skinColor: c }))}
                  />
                </div>
              </div>

              <div>
                <span className="block text-[10px] font-pixel text-slate-400 mb-1">
                  HAIR STYLE
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {HAIR_STYLES.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => setAvatar((a) => ({ ...a, hairStyle: h.id }))}
                      className={`px-2.5 py-1 rounded text-xs cursor-pointer border ${
                        avatar.hairStyle === h.id
                          ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                          : 'bg-[#10141d] border-slate-700 text-slate-300'
                      }`}
                    >
                      {h.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-[10px] font-pixel text-slate-400 mb-1">
                  HAIR COLOR
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {HAIR_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setAvatar((a) => ({ ...a, hairColor: c }))}
                      className={`w-5 h-5 rounded border-2 cursor-pointer ${
                        avatar.hairColor === c ? 'border-white scale-110' : 'border-slate-700'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                  <RgbColorWheel
                    size="sm"
                    label="Hair Color"
                    value={avatar.hairColor}
                    isCustomActive={!HAIR_COLORS.includes(avatar.hairColor)}
                    onChange={(c) => setAvatar((a) => ({ ...a, hairColor: c }))}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-800">
            <div>
              <span className="block text-[10px] font-pixel text-slate-400 mb-1">
                OUTFIT STYLE & COLOR
              </span>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {OUTFIT_STYLES.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => setAvatar((a) => ({ ...a, outfitStyle: o.id }))}
                    className={`px-2.5 py-1 rounded text-xs cursor-pointer border ${
                      avatar.outfitStyle === o.id
                        ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                        : 'bg-[#10141d] border-slate-700 text-slate-300'
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {OUTFIT_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setAvatar((a) => ({ ...a, outfitColor: c }))}
                    className={`w-5 h-5 rounded border-2 cursor-pointer ${
                      avatar.outfitColor === c ? 'border-white scale-110' : 'border-slate-700'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
                <RgbColorWheel
                  size="sm"
                  label="Outfit Color"
                  value={avatar.outfitColor}
                  isCustomActive={!OUTFIT_COLORS.includes(avatar.outfitColor)}
                  onChange={(c) => setAvatar((a) => ({ ...a, outfitColor: c }))}
                />
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <span className="block text-[10px] font-pixel text-slate-400 mb-1">
                  ACCESSORY
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {ACCESSORIES.map((acc) => (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => setAvatar((a) => ({ ...a, accessory: acc.id }))}
                      className={`px-2 py-1 rounded text-xs cursor-pointer border ${
                        avatar.accessory === acc.id
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                          : 'bg-[#10141d] border-slate-700 text-slate-300'
                      }`}
                    >
                      {acc.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-4">
                <div>
                  <span className="block text-[10px] font-pixel text-slate-400 mb-1">
                    PANTS
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {PANTS_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setAvatar((a) => ({ ...a, pantsColor: c }))}
                        className={`w-5 h-5 rounded border-2 cursor-pointer ${
                          avatar.pantsColor === c ? 'border-white scale-110' : 'border-slate-700'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                    <RgbColorWheel
                      size="sm"
                      label="Pants Color"
                      value={avatar.pantsColor}
                      isCustomActive={!PANTS_COLORS.includes(avatar.pantsColor)}
                      onChange={(c) => setAvatar((a) => ({ ...a, pantsColor: c }))}
                    />
                  </div>
                </div>
                <div>
                  <span className="block text-[10px] font-pixel text-slate-400 mb-1">
                    NAMEPLATE
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {NAMEPLATE_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setAvatar((a) => ({ ...a, nameplateColor: c }))}
                        className={`w-5 h-5 rounded border-2 cursor-pointer ${
                          avatar.nameplateColor === c
                            ? 'border-white scale-110'
                            : 'border-slate-700'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                    <RgbColorWheel
                      size="sm"
                      label="Nameplate"
                      value={avatar.nameplateColor}
                      isCustomActive={!NAMEPLATE_COLORS.includes(avatar.nameplateColor)}
                      onChange={(c) => setAvatar((a) => ({ ...a, nameplateColor: c }))}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded bg-slate-800 hover:bg-slate-700 text-xs font-pixel text-slate-200 cursor-pointer"
            >
              CANCEL
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-pixel font-bold cursor-pointer"
            >
              {saving ? 'SAVING...' : 'SAVE AVATAR'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
