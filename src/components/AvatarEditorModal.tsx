import React, { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { getAvatarPreviewUrl, getAvatarSpriteSet } from '../engine/avatarSprites';
import { getCompanionPetPreviewUrl } from '../engine/companionPetSprites';
import {
  AVATAR_SKIN_META,
  COMPANION_PET_META,
  HAIR_COLORS,
  NAMEPLATE_COLORS,
  OUTFIT_COLORS,
  PANTS_COLORS,
  PET_TINT_SWATCHES,
  SKIN_PALETTE,
  type Accessory,
  type AvatarConfig,
  type AvatarSkin,
  type CompanionPetSpecies,
  type Direction,
  type HairStyle,
  type OutfitStyle,
} from '../types/avatar';
import { isOwnerRole, type UserProfile } from '../types/backend';
import { IconAvatar, IconClose } from './PixelIcons';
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

const COMPANION_PET_SPECIES: CompanionPetSpecies[] = [
  'none',
  'volt_mouse',
  'ember_lizard',
  'aqua_turtle',
  'sprout_frog',
  'fluff_fox',
  'ghost_imp',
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
    <Dialog.Root open onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[3px]" />
        <Dialog.Content
          data-hud-modal="true"
          className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-[min(48rem,calc(100vw-2rem))] max-h-[90vh] hud-glass-strong rounded-3xl overflow-hidden flex flex-col focus:outline-none text-slate-100"
        >
          {/* Header */}
          <div className="px-6 py-4 bg-white/[0.03] border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-2xl bg-[var(--hud-accent-soft)] border border-[var(--hud-border-strong)] flex items-center justify-center text-[var(--hud-accent)] shrink-0">
                <IconAvatar className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <Dialog.Title className="font-pixel text-sm font-bold text-[var(--hud-accent)] tracking-wide truncate">
                  PIXEL AVATAR STUDIO
                </Dialog.Title>
                <Dialog.Description className="text-xs text-slate-400 mt-0.5 truncate">
                  Customize your live sprite, nameplate color, and outfit
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close avatar studio"
                className="hud-focus-ring w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer transition shrink-0"
              >
                <IconClose className="w-4 h-4" />
              </button>
            </Dialog.Close>
          </div>

          <form onSubmit={handleSave} className="p-6 overflow-y-auto space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-[200px_1fr] gap-5">
              {/* Preview Stage */}
              <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 flex flex-col items-center justify-between">
                <div
                  className="text-xs font-bold px-3 py-1 rounded-full bg-black/45 border mb-2 truncate max-w-full shadow"
                  style={{ borderColor: avatar.nameplateColor }}
                >
                  {displayName || 'Teammate'}
                </div>
                <canvas
                  ref={canvasRef}
                  width={96}
                  height={128}
                  className="pixelated my-2"
                />
                <div className="w-full p-1 rounded-full bg-black/30 border border-white/10 grid grid-cols-4 gap-0.5 mt-2">
                  {(['down', 'left', 'right', 'up'] as Direction[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDir(d)}
                      className={`py-1 rounded-full text-[9px] font-pixel uppercase cursor-pointer transition ${
                        dir === d
                          ? 'bg-[var(--hud-accent)] text-[var(--hud-accent-ink)] font-bold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {d === 'down' ? 'S' : d === 'up' ? 'N' : d === 'left' ? 'W' : 'E'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Identity & Colors */}
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-pixel text-slate-400 mb-1.5">
                      NAME
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={24}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full bg-black/30 border border-white/15 rounded-xl px-3 py-2 text-[13px] text-white placeholder-slate-400 focus:outline-none focus:border-[var(--hud-accent)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-pixel text-slate-400 mb-1.5">
                      ROLE LABEL
                    </label>
                    <input
                      type="text"
                      maxLength={32}
                      value={roleTitle}
                      onChange={(e) => setRoleTitle(e.target.value)}
                      className="w-full bg-black/30 border border-white/15 rounded-xl px-3 py-2 text-[13px] text-white placeholder-slate-400 focus:outline-none focus:border-[var(--hud-accent)]"
                    />
                  </div>
                </div>

                {isOwnerRole(profile.role) && (
                  <div className="rounded-2xl bg-white/[0.04] border border-[var(--hud-border-strong)] p-3 space-y-2">
                    <span className="block text-[10px] font-pixel text-[var(--hud-accent)]">
                      HERO SKINS (OWNER ONLY)
                    </span>
                    <div className="grid grid-cols-4 sm:grid-cols-5 gap-1.5">
                      {(Object.keys(AVATAR_SKIN_META) as AvatarSkin[]).map((sid) => {
                        const active = (avatar.skin ?? 'none') === sid;
                        const previewSrc = getAvatarPreviewUrl({ ...avatar, skin: sid });
                        return (
                          <button
                            key={sid}
                            type="button"
                            onClick={() => setAvatar((a) => ({ ...a, skin: sid }))}
                            title={AVATAR_SKIN_META[sid].label}
                            className={`hud-focus-ring flex flex-col items-center gap-1 p-1.5 rounded-xl border cursor-pointer transition ${
                              active
                                ? 'bg-[var(--hud-accent-soft)] border-[var(--hud-accent)] text-[var(--hud-accent)] shadow-[0_0_12px_var(--hud-glow)]'
                                : 'bg-white/[0.03] border-white/10 text-slate-300 hover:border-[var(--hud-border-strong)] hover:bg-white/[0.08]'
                            }`}
                          >
                            <img
                              src={previewSrc}
                              alt={AVATAR_SKIN_META[sid].label}
                              draggable={false}
                              className="w-9 h-12 object-contain pointer-events-none pixelated"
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
                  <span className="block text-[10px] font-pixel text-slate-400 mb-1.5">
                    SKIN TONE
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {SKIN_PALETTE.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setAvatar((a) => ({ ...a, skinColor: c }))}
                        className={`w-6 h-6 rounded-full border-2 cursor-pointer transition ${
                          avatar.skinColor === c
                            ? 'border-white scale-110 shadow'
                            : 'border-white/20 hover:scale-105'
                        }`}
                        style={{ backgroundColor: c }}
                        aria-label={`Skin tone ${c}`}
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
                  <span className="block text-[10px] font-pixel text-slate-400 mb-1.5">
                    HAIR STYLE
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {HAIR_STYLES.map((h) => (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => setAvatar((a) => ({ ...a, hairStyle: h.id }))}
                        className={`px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer border transition ${
                          avatar.hairStyle === h.id
                            ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                            : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.09]'
                        }`}
                      >
                        {h.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-[10px] font-pixel text-slate-400 mb-1.5">
                    HAIR COLOR
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {HAIR_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setAvatar((a) => ({ ...a, hairColor: c }))}
                        className={`w-6 h-6 rounded-full border-2 cursor-pointer transition ${
                          avatar.hairColor === c
                            ? 'border-white scale-110 shadow'
                            : 'border-white/20 hover:scale-105'
                        }`}
                        style={{ backgroundColor: c }}
                        aria-label={`Hair color ${c}`}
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

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-4 border-t border-white/10">
              <div>
                <span className="block text-[10px] font-pixel text-slate-400 mb-1.5">
                  OUTFIT STYLE &amp; COLOR
                </span>
                <div className="flex flex-wrap gap-1.5 mb-2.5">
                  {OUTFIT_STYLES.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => setAvatar((a) => ({ ...a, outfitStyle: o.id }))}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer border transition ${
                        avatar.outfitStyle === o.id
                          ? 'bg-[var(--hud-accent-soft)] border-[var(--hud-accent)] text-[var(--hud-accent)]'
                          : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.09]'
                      }`}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {OUTFIT_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setAvatar((a) => ({ ...a, outfitColor: c }))}
                      className={`w-6 h-6 rounded-full border-2 cursor-pointer transition ${
                        avatar.outfitColor === c
                          ? 'border-white scale-110 shadow'
                          : 'border-white/20 hover:scale-105'
                      }`}
                      style={{ backgroundColor: c }}
                      aria-label={`Outfit color ${c}`}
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

              <div className="space-y-3.5">
                <div>
                  <span className="block text-[10px] font-pixel text-slate-400 mb-1.5">
                    ACCESSORY
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {ACCESSORIES.map((acc) => (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => setAvatar((a) => ({ ...a, accessory: acc.id }))}
                        className={`px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer border transition ${
                          avatar.accessory === acc.id
                            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                            : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.09]'
                        }`}
                      >
                        {acc.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <span className="block text-[10px] font-pixel text-slate-400 mb-1.5">
                      PANTS
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {PANTS_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setAvatar((a) => ({ ...a, pantsColor: c }))}
                          className={`w-6 h-6 rounded-full border-2 cursor-pointer transition ${
                            avatar.pantsColor === c
                              ? 'border-white scale-110 shadow'
                              : 'border-white/20 hover:scale-105'
                          }`}
                          style={{ backgroundColor: c }}
                          aria-label={`Pants color ${c}`}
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
                    <span className="block text-[10px] font-pixel text-slate-400 mb-1.5">
                      NAMEPLATE
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {NAMEPLATE_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setAvatar((a) => ({ ...a, nameplateColor: c }))}
                          className={`w-6 h-6 rounded-full border-2 cursor-pointer transition ${
                            avatar.nameplateColor === c
                              ? 'border-white scale-110 shadow'
                              : 'border-white/20 hover:scale-105'
                          }`}
                          style={{ backgroundColor: c }}
                          aria-label={`Nameplate color ${c}`}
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

            {/* Companion Pet Picker */}
            <div className="pt-4 border-t border-white/10 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="block text-[10px] font-pixel text-emerald-300">
                  COMPANION PET
                </span>
                <span className="text-[10px] text-slate-400">
                  Follows you around every floor
                </span>
              </div>
              <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                {COMPANION_PET_SPECIES.map((sid) => {
                  const currentSpecies = avatar.pet?.species ?? 'none';
                  const active = currentSpecies === sid;
                  const meta = COMPANION_PET_META[sid];
                  const previewSrc =
                    sid !== 'none'
                      ? getCompanionPetPreviewUrl(sid, 'down', 'idle', active ? avatar.pet?.tint : undefined)
                      : null;
                  return (
                    <button
                      key={sid}
                      type="button"
                      onClick={() =>
                        setAvatar((prev) => ({
                          ...prev,
                          pet:
                            sid === 'none'
                              ? { species: 'none' }
                              : {
                                  species: sid,
                                  ...(prev.pet?.name ? { name: prev.pet.name } : {}),
                                  ...(prev.pet?.tint ? { tint: prev.pet.tint } : {}),
                                },
                        }))
                      }
                      className={`rounded-lg p-1.5 border text-center cursor-pointer transition flex flex-col items-center justify-center gap-0.5 ${
                        active
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                          : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.09]'
                      }`}
                    >
                      {previewSrc ? (
                        <img
                          src={previewSrc}
                          alt={meta.label}
                          className="w-8 h-8 object-contain"
                          style={{ imageRendering: 'pixelated' }}
                        />
                      ) : (
                        <span className="w-8 h-8 flex items-center justify-center text-slate-500 text-xs">
                          ✕
                        </span>
                      )}
                      <span className="text-[9px] font-pixel leading-tight truncate max-w-full">
                        {meta.shortLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
              {(avatar.pet?.species ?? 'none') !== 'none' && (
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <input
                    type="text"
                    maxLength={16}
                    value={avatar.pet?.name ?? ''}
                    onChange={(e) =>
                      setAvatar((prev) => ({
                        ...prev,
                        pet: {
                          species: prev.pet?.species ?? 'volt_mouse',
                          ...(prev.pet?.tint ? { tint: prev.pet.tint } : {}),
                          name: e.target.value,
                        },
                      }))
                    }
                    placeholder={COMPANION_PET_META[avatar.pet?.species ?? 'volt_mouse'].defaultName || 'Pet name...'}
                    className="bg-white/[0.06] border border-white/15 rounded-lg px-2.5 py-1 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-400 w-40"
                  />
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-pressed={!avatar.pet?.tint}
                      onClick={() =>
                        setAvatar((prev) => ({
                          ...prev,
                          pet: {
                            species: prev.pet?.species ?? 'volt_mouse',
                            ...(prev.pet?.name ? { name: prev.pet.name } : {}),
                          },
                        }))
                      }
                      className={`px-2 py-0.5 rounded-full text-[9px] font-pixel border cursor-pointer ${
                        !avatar.pet?.tint
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                          : 'bg-white/[0.04] border-white/15 text-slate-300'
                      }`}
                    >
                      Default
                    </button>
                    {PET_TINT_SWATCHES.map((sw) => {
                      const activeTint = avatar.pet?.tint?.toLowerCase() === sw.hex.toLowerCase();
                      return (
                        <button
                          key={sw.hex}
                          type="button"
                          aria-label={`Pet tint ${sw.label}`}
                          aria-pressed={activeTint}
                          title={sw.label}
                          onClick={() =>
                            setAvatar((prev) => ({
                              ...prev,
                              pet: {
                                species: prev.pet?.species ?? 'volt_mouse',
                                ...(prev.pet?.name ? { name: prev.pet.name } : {}),
                                tint: sw.hex,
                              },
                            }))
                          }
                          className={`w-5 h-5 rounded-full border-2 cursor-pointer transition ${
                            activeTint ? 'border-white scale-110' : 'border-white/20 hover:scale-105'
                          }`}
                          style={{ backgroundColor: sw.hex }}
                        />
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2.5 pt-4 border-t border-white/10">
              <button
                type="button"
                onClick={onClose}
                className="hud-focus-ring rounded-full px-4 py-2 bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-[11px] font-pixel text-slate-200 cursor-pointer transition"
              >
                CANCEL
              </button>
              <button
                type="submit"
                disabled={saving}
                className="hud-focus-ring rounded-full px-5 py-2.5 text-[11px] font-pixel font-bold cursor-pointer disabled:opacity-50 transition"
                style={{
                  backgroundColor: 'var(--hud-accent)',
                  color: 'var(--hud-accent-ink)',
                }}
              >
                {saving ? 'SAVING...' : 'SAVE AVATAR'}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
