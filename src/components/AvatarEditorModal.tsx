import React, { useEffect, useRef, useState } from 'react';
import { soundEngine } from '../audio/soundEngine';
import { getAvatarPreviewUrl, getAvatarSpriteSet } from '../engine/avatarSprites';
import {
  getCompanionPetPreviewUrl,
  getCompanionPetSpriteSet,
  type CompanionPetPose,
} from '../engine/companionPetSprites';
import {
  AVATAR_SKIN_META,
  CHARACTER_CLASS_META,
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
  type CharacterClass,
  type CompanionPetConfig,
  type CompanionPetSpecies,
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

const CHARACTER_CLASSES = Object.keys(CHARACTER_CLASS_META) as CharacterClass[];

const COMPANION_PET_SPECIES: CompanionPetSpecies[] = [
  'none',
  'volt_mouse',
  'ember_lizard',
  'aqua_turtle',
  'sprout_frog',
  'fluff_fox',
  'ghost_imp',
];

const PET_PREVIEW_POSES: CompanionPetPose[] = [
  'idle',
  'walk1',
  'walk2',
  'hop',
  'walk3',
  'walk4',
];

const HAIR_STYLES: { id: HairStyle; label: string }[] = [
  { id: 'short', label: 'Short' },
  { id: 'spiky', label: 'Spiky' },
  { id: 'bob', label: 'Bob' },
  { id: 'long', label: 'Long' },
  { id: 'curly', label: 'Curly' },
  { id: 'bun', label: 'Bun' },
  { id: 'ponytail', label: 'Ponytail' },
  { id: 'mohawk', label: 'Mohawk' },
  { id: 'twin_tails', label: 'Twin Tails' },
  { id: 'fade', label: 'Fade' },
];

const OUTFIT_STYLES: { id: OutfitStyle; label: string }[] = [
  { id: 'hoodie', label: 'Hoodie' },
  { id: 'tshirt', label: 'T-Shirt' },
  { id: 'blazer', label: 'Blazer' },
  { id: 'overalls', label: 'Overalls' },
  { id: 'kimono', label: 'Kimono' },
  { id: 'armor', label: 'Armor' },
  { id: 'labcoat', label: 'Lab Coat' },
  { id: 'jersey', label: 'Jersey' },
  { id: 'cloak', label: 'Cloak' },
  { id: 'streetwear', label: 'Streetwear' },
];

const ACCESSORIES: { id: Accessory; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'glasses', label: 'Glasses' },
  { id: 'headphones', label: 'Headphones' },
  { id: 'beanie', label: 'Beanie' },
  { id: 'cap', label: 'Cap' },
  { id: 'beard', label: 'Beard' },
  { id: 'visor', label: 'Visor' },
  { id: 'wizard_hat', label: 'Wizard Hat' },
  { id: 'crown', label: 'Crown' },
  { id: 'cat_ears', label: 'Cat Ears' },
  { id: 'scarf', label: 'Scarf' },
  { id: 'halo', label: 'Halo' },
];

export const AvatarEditorModal: React.FC<AvatarEditorModalProps> = ({
  profile,
  onSave,
  onClose,
}) => {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [roleTitle, setRoleTitle] = useState(profile.roleTitle);
  const [avatar, setAvatar] = useState<AvatarConfig>(() => ({
    ...profile.avatar,
    pet: profile.avatar.pet ?? { species: 'none' },
  }));
  const [dir, setDir] = useState<Direction>('down');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewStepRef = useRef(0);
  const backdropPointerDownRef = useRef(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.stopPropagation();
        if (saving) return;
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, saving]);

  const activePetSpecies: CompanionPetSpecies = avatar.pet?.species ?? 'none';
  const activePetTint = avatar.pet?.tint;
  const activePetMeta = COMPANION_PET_META[activePetSpecies];
  const activePetDisplayName =
    activePetSpecies !== 'none'
      ? avatar.pet?.name?.trim() || activePetMeta.defaultName
      : '';

  useEffect(() => {
    const set = getAvatarSpriteSet(avatar);
    const petSet =
      activePetSpecies !== 'none'
        ? getCompanionPetSpriteSet(activePetSpecies, activePetTint)
        : null;

    const draw = () => {
      const c = canvasRef.current;
      if (!c) return;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, c.width, c.height);

      const step = previewStepRef.current;
      const pose = step % 2 === 0 ? 'walk1' : 'walk2';
      const avatarX = petSet ? 0 : Math.round((c.width - 96) / 2);
      ctx.drawImage(set.frames[`${dir}_${pose}`] as CanvasImageSource, avatarX, 0, 96, 128);

      if (petSet) {
        const petPose = PET_PREVIEW_POSES[step % PET_PREVIEW_POSES.length];
        const petW = 60;
        const petH = 60;
        const petX = 100;
        const hopOffset = petPose === 'hop' ? -5 : 0;
        const ghostBob =
          activePetSpecies === 'ghost_imp'
            ? Math.round(Math.sin(step * 0.9) * 3 - 2)
            : 0;
        const petY = 62 + hopOffset + ghostBob;

        ctx.save();
        ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
        ctx.beginPath();
        ctx.ellipse(
          petX + petW / 2,
          121,
          petPose === 'hop' || ghostBob < -1 ? 17 : 21,
          5,
          0,
          0,
          Math.PI * 2
        );
        ctx.fill();
        ctx.restore();

        ctx.drawImage(
          petSet.frames[`${dir}_${petPose}`] as CanvasImageSource,
          petX,
          petY,
          petW,
          petH
        );
      }
    };

    draw();
    const timer = window.setInterval(() => {
      previewStepRef.current += 1;
      draw();
    }, 350);
    return () => window.clearInterval(timer);
  }, [
    avatar.skinColor,
    avatar.hairStyle,
    avatar.hairColor,
    avatar.outfitStyle,
    avatar.outfitColor,
    avatar.pantsColor,
    avatar.accessory,
    avatar.skin,
    avatar.characterClass,
    activePetSpecies,
    activePetTint,
    dir,
  ]);

  const handleSelectPet = (species: CompanionPetSpecies) => {
    if (species !== 'none') {
      soundEngine.playSfx('petChirp', species);
    }
    setAvatar((prev) => {
      const nextPet: CompanionPetConfig =
        species === 'none'
          ? { species: 'none' }
          : {
              species,
              ...(prev.pet?.name?.trim() ? { name: prev.pet.name } : {}),
              ...(prev.pet?.tint ? { tint: prev.pet.tint } : {}),
            };
      return { ...prev, pet: nextPet };
    });
  };

  const handleSelectPetTint = (tint?: string) => {
    setAvatar((prev) => {
      const currentSpecies = prev.pet?.species ?? 'none';
      if (currentSpecies === 'none') return prev;
      const nextPet: CompanionPetConfig = {
        species: currentSpecies,
        ...(prev.pet?.name ? { name: prev.pet.name } : {}),
        ...(tint ? { tint: tint.toLowerCase() } : {}),
      };
      return { ...prev, pet: nextPet };
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErr(null);
    try {
      const cleanPet: CompanionPetConfig =
        activePetSpecies === 'none'
          ? { species: 'none' }
          : (() => {
              const trimmed = avatar.pet?.name?.trim().slice(0, 16) ?? '';
              const rawTint = avatar.pet?.tint?.trim().toLowerCase() ?? '';
              const validTint = /^#[0-9a-f]{6}$/.test(rawTint) ? rawTint : undefined;
              return {
                species: activePetSpecies,
                ...(trimmed ? { name: trimmed } : {}),
                ...(validTint ? { tint: validTint } : {}),
              };
            })();

      await onSave({
        displayName: displayName.trim() || profile.displayName,
        roleTitle: roleTitle.trim() || 'Team Member',
        avatar: { ...avatar, pet: cleanPet },
      });
      onClose();
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Failed to save avatar');
    } finally {
      setSaving(false);
    }
  };

  const hasHeroSkin = Boolean(avatar.skin && avatar.skin !== 'none');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="avatar-editor-title"
      onPointerDown={(e) => {
        backdropPointerDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropPointerDownRef.current && e.target === e.currentTarget) {
          if (!saving) onClose();
        }
        backdropPointerDownRef.current = false;
      }}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div className="w-full max-w-3xl bg-[#0b1220]/95 backdrop-blur-md border border-white/15 rounded-xl shadow-2xl overflow-hidden max-h-[calc(100vh-2rem)] flex flex-col">
        <div className="shrink-0 px-5 py-3 bg-white/[0.04] border-b border-white/10 flex items-center justify-between">
          <h2 id="avatar-editor-title" className="font-pixel text-sm font-bold text-amber-300">
            PIXEL AVATAR STUDIO
          </h2>
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              if (saving) return;
              onClose();
            }}
            aria-label="Close Pixel Avatar Studio"
            className="text-xs font-pixel text-slate-400 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer rounded px-1.5 py-0.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
          >
            [ESC] CLOSE
          </button>
        </div>

        <form id="avatar-editor-form" onSubmit={handleSave} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5">
            <div className="grid grid-cols-1 md:grid-cols-[192px_minmax(0,1fr)] gap-4">
              {/* Sticky Live Preview Column */}
              <div className="bg-[#070b13]/60 border border-white/10 rounded-lg p-3 flex flex-col items-center justify-between md:sticky md:top-0 md:self-start">
                <div
                  className="text-xs font-bold px-2.5 py-0.5 rounded-md bg-[#0b1220]/90 border mb-2 truncate max-w-full"
                  style={{ borderColor: avatar.nameplateColor }}
                >
                  {displayName || 'Teammate'}
                </div>
                <canvas
                  ref={canvasRef}
                  width={164}
                  height={128}
                  className="pixelated my-1"
                />
                {activePetSpecies !== 'none' && (
                  <div
                    className="mt-1 mb-1 px-2 py-0.5 rounded text-[10px] font-pixel max-w-full truncate border border-white/10"
                    style={{
                      backgroundColor: activePetMeta.badgeBg,
                      color: activePetMeta.textColor,
                    }}
                  >
                    {activePetDisplayName} · {activePetMeta.element}
                  </div>
                )}
                <div className="flex gap-1 mt-2">
                  {(['down', 'left', 'right', 'up'] as Direction[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      aria-label={`Preview facing ${d}`}
                      aria-pressed={dir === d}
                      onClick={() => setDir(d)}
                      className={`px-2 py-0.5 rounded text-[10px] font-pixel uppercase cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                        dir === d
                          ? 'bg-sky-500 text-slate-950 font-bold'
                          : 'bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 border border-white/10'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              {/* Right Column: Identity, Skins, Colors, Class, Outfit, Accessory & Companion Pet */}
              <div className="space-y-4 min-w-0">
                <div className="grid grid-cols-2 gap-3 min-w-0">
                  <div className="min-w-0">
                    <label
                      htmlFor="avatar-display-name"
                      className="block text-[10px] font-pixel text-slate-400 mb-1"
                    >
                      NAME
                    </label>
                    <input
                      id="avatar-display-name"
                      type="text"
                      required
                      maxLength={24}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full box-border min-w-0 bg-[#070b13]/80 border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-sky-400/60 focus-visible:ring-2 focus-visible:ring-sky-400/40"
                    />
                  </div>
                  <div className="min-w-0">
                    <label
                      htmlFor="avatar-role-title"
                      className="block text-[10px] font-pixel text-slate-400 mb-1"
                    >
                      ROLE LABEL
                    </label>
                    <input
                      id="avatar-role-title"
                      type="text"
                      maxLength={32}
                      value={roleTitle}
                      onChange={(e) => setRoleTitle(e.target.value)}
                      className="w-full box-border min-w-0 bg-[#070b13]/80 border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-sky-400/60 focus-visible:ring-2 focus-visible:ring-sky-400/40"
                    />
                  </div>
                </div>

                {isOwnerRole(profile.role) && (
                  <div className="bg-[#070b13]/60 border border-amber-500/30 rounded-lg p-2.5 space-y-2">
                    <span className="block text-[10px] font-pixel text-amber-300">
                      HERO SKINS (OWNER ONLY)
                    </span>
                    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-1">
                      {(Object.keys(AVATAR_SKIN_META) as AvatarSkin[]).map((sid) => {
                        const active = (avatar.skin ?? 'none') === sid;
                        const previewSrc = getAvatarPreviewUrl({ ...avatar, skin: sid });
                        return (
                          <button
                            key={sid}
                            type="button"
                            aria-label={
                              sid === 'none'
                                ? 'Default avatar skin'
                                : `Hero skin ${AVATAR_SKIN_META[sid].label}`
                            }
                            aria-pressed={active}
                            onClick={() => setAvatar((a) => ({ ...a, skin: sid }))}
                            title={AVATAR_SKIN_META[sid].label}
                            className={`flex flex-col items-center gap-0.5 px-0.5 py-1 rounded-md border cursor-pointer transition min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 ${
                              active
                                ? 'bg-amber-500/20 border-amber-400 text-amber-200 ring-1 ring-amber-400/50'
                                : 'bg-[#070b13]/80 border-white/10 text-slate-300 hover:border-amber-400/60'
                            }`}
                          >
                            <img
                              src={previewSrc}
                              alt={AVATAR_SKIN_META[sid].label}
                              draggable={false}
                              className="w-9 h-12 object-contain pointer-events-none"
                              style={{ imageRendering: 'pixelated' }}
                            />
                            <span className="text-[9px] font-pixel leading-tight whitespace-normal tracking-tight w-full text-center">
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
                    {SKIN_PALETTE.map((c) => {
                      const active = avatar.skinColor === c;
                      return (
                        <button
                          key={c}
                          type="button"
                          aria-label={`Skin tone ${c}`}
                          aria-pressed={active}
                          title={c}
                          onClick={() => setAvatar((a) => ({ ...a, skinColor: c }))}
                          className={`w-6 h-6 rounded border-2 cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-1 focus-visible:ring-offset-[#0b1220] ${
                            active ? 'border-white scale-110' : 'border-white/20 hover:border-white/50'
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      );
                    })}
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
                    {HAIR_STYLES.map((h) => {
                      const active = avatar.hairStyle === h.id;
                      return (
                        <button
                          key={h.id}
                          type="button"
                          aria-label={`Hair style ${h.label}`}
                          aria-pressed={active}
                          onClick={() => setAvatar((a) => ({ ...a, hairStyle: h.id }))}
                          className={`px-2.5 py-1 rounded-md text-xs cursor-pointer border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                            active
                              ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                              : 'bg-[#070b13]/80 border-white/10 text-slate-300 hover:border-white/30'
                          }`}
                        >
                          {h.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <span className="block text-[10px] font-pixel text-slate-400 mb-1">
                    HAIR COLOR
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {HAIR_COLORS.map((c) => {
                      const active = avatar.hairColor === c;
                      return (
                        <button
                          key={c}
                          type="button"
                          aria-label={`Hair color ${c}`}
                          aria-pressed={active}
                          title={c}
                          onClick={() => setAvatar((a) => ({ ...a, hairColor: c }))}
                          className={`w-5 h-5 rounded border-2 cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-1 focus-visible:ring-offset-[#0b1220] ${
                            active ? 'border-white scale-110' : 'border-white/20 hover:border-white/50'
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      );
                    })}
                    <RgbColorWheel
                      size="sm"
                      label="Hair Color"
                      value={avatar.hairColor}
                      isCustomActive={!HAIR_COLORS.includes(avatar.hairColor)}
                      onChange={(c) => setAvatar((a) => ({ ...a, hairColor: c }))}
                    />
                  </div>
                </div>

                <div className="bg-[#070b13]/60 border border-white/10 rounded-lg p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="block text-[10px] font-pixel text-sky-300">
                      CHARACTER CLASS & ARENA WEAPON
                    </span>
                    {hasHeroSkin && (
                      <span className="text-[10px] text-amber-300/90">
                        Hero skin overrides class visuals & weapon in combat
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {CHARACTER_CLASSES.map((cid) => {
                      const meta = CHARACTER_CLASS_META[cid];
                      const active = (avatar.characterClass ?? 'office') === cid;
                      const previewSrc = getAvatarPreviewUrl({
                        ...avatar,
                        skin: 'none',
                        characterClass: cid,
                      });
                      return (
                        <button
                          key={cid}
                          type="button"
                          aria-label={`${meta.label} class, weapon ${meta.weaponLabel}`}
                          aria-pressed={active}
                          onClick={() => setAvatar((a) => ({ ...a, characterClass: cid }))}
                          className={`flex items-center gap-2 p-1.5 rounded-md border cursor-pointer transition text-left min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                            active
                              ? 'bg-sky-500/20 border-sky-400 text-sky-100 ring-1 ring-sky-400/50'
                              : 'bg-[#070b13]/80 border-white/10 text-slate-300 hover:border-sky-400/60'
                          }`}
                        >
                          <img
                            src={previewSrc}
                            alt={meta.label}
                            draggable={false}
                            className="w-8 h-10 object-contain shrink-0 pointer-events-none"
                            style={{ imageRendering: 'pixelated' }}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-[10px] font-pixel leading-tight truncate">
                              {meta.label}
                            </div>
                            <span
                              className="inline-block mt-1 px-1.5 py-0.5 rounded text-[9px] font-pixel leading-none truncate max-w-full"
                              style={{ backgroundColor: meta.badgeBg, color: meta.textColor }}
                            >
                              {meta.weaponLabel}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Companion Pet Picker */}
                <div className="bg-[#070b13]/60 border border-emerald-500/30 rounded-lg p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="block text-[10px] font-pixel text-emerald-300">
                      COMPANION PET
                    </span>
                    <span className="text-[10px] text-slate-400">
                      Follows you in the office & cheers at duels
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {COMPANION_PET_SPECIES.map((sid) => {
                      const meta = COMPANION_PET_META[sid];
                      const active = activePetSpecies === sid;
                      const previewSrc =
                        sid !== 'none'
                          ? getCompanionPetPreviewUrl(sid, 'down', 'idle')
                          : null;
                      return (
                        <button
                          key={sid}
                          type="button"
                          aria-label={
                            sid === 'none'
                              ? 'No companion pet'
                              : `${meta.label} (${meta.element}) companion pet`
                          }
                          aria-pressed={active}
                          onClick={() => handleSelectPet(sid)}
                          title={meta.description}
                          className={`flex flex-col items-center gap-1 p-1.5 rounded-md border cursor-pointer transition min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 ${
                            active
                              ? 'bg-emerald-500/20 border-emerald-400 text-emerald-100 ring-1 ring-emerald-400/50'
                              : 'bg-[#070b13]/80 border-white/10 text-slate-300 hover:border-emerald-400/60'
                          }`}
                        >
                          {previewSrc ? (
                            <img
                              src={previewSrc}
                              alt={meta.label}
                              draggable={false}
                              className="w-10 h-10 object-contain pointer-events-none"
                              style={{ imageRendering: 'pixelated' }}
                            />
                          ) : (
                            <div className="w-10 h-10 rounded border border-dashed border-white/20 flex items-center justify-center text-xs font-pixel text-slate-500">
                              —
                            </div>
                          )}
                          <span className="text-[9px] font-pixel leading-tight whitespace-normal text-center">
                            {sid === 'none' ? 'None' : meta.label}
                          </span>
                          <span
                            className="px-1.5 py-0.5 rounded text-[8px] font-pixel leading-none"
                            style={{ backgroundColor: meta.badgeBg, color: meta.textColor }}
                          >
                            {meta.element}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {activePetSpecies !== 'none' && (
                    <div className="space-y-2.5 pt-2 border-t border-white/10">
                      <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,220px)_minmax(0,1fr)] gap-2 items-end">
                        <div className="min-w-0">
                          <label
                            htmlFor="pet-nickname-input"
                            className="block text-[10px] font-pixel text-slate-400 mb-1"
                          >
                            PET NICKNAME (OPTIONAL)
                          </label>
                          <input
                            id="pet-nickname-input"
                            type="text"
                            maxLength={16}
                            placeholder={activePetMeta.defaultName}
                            value={avatar.pet?.name ?? ''}
                            onChange={(e) =>
                              setAvatar((prev) => ({
                                ...prev,
                                pet: {
                                  species: activePetSpecies,
                                  ...(e.target.value ? { name: e.target.value } : {}),
                                  ...(prev.pet?.tint ? { tint: prev.pet.tint } : {}),
                                },
                              }))
                            }
                            className="w-full box-border min-w-0 bg-[#070b13]/80 border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60 focus-visible:ring-2 focus-visible:ring-sky-400/40"
                          />
                        </div>
                        <p className="text-[11px] text-slate-400 leading-snug pb-1">
                          {activePetMeta.description}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-pixel text-slate-400 mr-1">
                          TINT
                        </span>
                        <button
                          type="button"
                          aria-label="Reset pet tint to default"
                          aria-pressed={!activePetTint}
                          onClick={() => handleSelectPetTint(undefined)}
                          className={`px-2 py-0.5 rounded text-[10px] font-pixel border cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 ${
                            !activePetTint
                              ? 'bg-emerald-500/20 border-emerald-400 text-emerald-100'
                              : 'bg-[#070b13]/80 border-white/10 text-slate-300 hover:border-white/30'
                          }`}
                        >
                          Default
                        </button>
                        {PET_TINT_SWATCHES.map((swatch) => {
                          const active = activePetTint?.toLowerCase() === swatch.hex;
                          return (
                            <button
                              key={swatch.hex}
                              type="button"
                              aria-label={`Pet tint ${swatch.label}`}
                              aria-pressed={active}
                              title={`${swatch.label} (${swatch.hex})`}
                              onClick={() => handleSelectPetTint(swatch.hex)}
                              className={`w-5 h-5 rounded border-2 cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-1 focus-visible:ring-offset-[#0b1220] ${
                                active
                                  ? 'border-white scale-110'
                                  : 'border-white/20 hover:border-white/50'
                              }`}
                              style={{ backgroundColor: swatch.hex }}
                            />
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-white/10">
                  <div className="min-w-0">
                    <span className="block text-[10px] font-pixel text-slate-400 mb-1">
                      OUTFIT STYLE & COLOR
                    </span>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {OUTFIT_STYLES.map((o) => {
                        const active = avatar.outfitStyle === o.id;
                        return (
                          <button
                            key={o.id}
                            type="button"
                            aria-label={`Outfit style ${o.label}`}
                            aria-pressed={active}
                            onClick={() => setAvatar((a) => ({ ...a, outfitStyle: o.id }))}
                            className={`px-2 py-1 rounded-md text-xs cursor-pointer border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 ${
                              active
                                ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                                : 'bg-[#070b13]/80 border-white/10 text-slate-300 hover:border-white/30'
                            }`}
                          >
                            {o.label}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {OUTFIT_COLORS.map((c) => {
                        const active = avatar.outfitColor === c;
                        return (
                          <button
                            key={c}
                            type="button"
                            aria-label={`Outfit color ${c}`}
                            aria-pressed={active}
                            title={c}
                            onClick={() => setAvatar((a) => ({ ...a, outfitColor: c }))}
                            className={`w-5 h-5 rounded border-2 cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-1 focus-visible:ring-offset-[#0b1220] ${
                              active ? 'border-white scale-110' : 'border-white/20 hover:border-white/50'
                            }`}
                            style={{ backgroundColor: c }}
                          />
                        );
                      })}
                      <RgbColorWheel
                        size="sm"
                        label="Outfit Color"
                        value={avatar.outfitColor}
                        isCustomActive={!OUTFIT_COLORS.includes(avatar.outfitColor)}
                        onChange={(c) => setAvatar((a) => ({ ...a, outfitColor: c }))}
                      />
                    </div>
                  </div>

                  <div className="space-y-3 min-w-0">
                    <div>
                      <span className="block text-[10px] font-pixel text-slate-400 mb-1">
                        ACCESSORY
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {ACCESSORIES.map((acc) => {
                          const active = avatar.accessory === acc.id;
                          return (
                            <button
                              key={acc.id}
                              type="button"
                              aria-label={`Accessory ${acc.label}`}
                              aria-pressed={active}
                              onClick={() => setAvatar((a) => ({ ...a, accessory: acc.id }))}
                              className={`px-2 py-1 rounded-md text-xs cursor-pointer border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 ${
                                active
                                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                                  : 'bg-[#070b13]/80 border-white/10 text-slate-300 hover:border-white/30'
                              }`}
                            >
                              {acc.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <span className="block text-[10px] font-pixel text-slate-400 mb-1">
                          PANTS
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {PANTS_COLORS.map((c) => {
                            const active = avatar.pantsColor === c;
                            return (
                              <button
                                key={c}
                                type="button"
                                aria-label={`Pants color ${c}`}
                                aria-pressed={active}
                                title={c}
                                onClick={() => setAvatar((a) => ({ ...a, pantsColor: c }))}
                                className={`w-5 h-5 rounded border-2 cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-1 focus-visible:ring-offset-[#0b1220] ${
                                  active ? 'border-white scale-110' : 'border-white/20 hover:border-white/50'
                                }`}
                                style={{ backgroundColor: c }}
                              />
                            );
                          })}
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
                          {NAMEPLATE_COLORS.map((c) => {
                            const active = avatar.nameplateColor === c;
                            return (
                              <button
                                key={c}
                                type="button"
                                aria-label={`Nameplate color ${c}`}
                                aria-pressed={active}
                                title={c}
                                onClick={() => setAvatar((a) => ({ ...a, nameplateColor: c }))}
                                className={`w-5 h-5 rounded border-2 cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-1 focus-visible:ring-offset-[#0b1220] ${
                                  active ? 'border-white scale-110' : 'border-white/20 hover:border-white/50'
                                }`}
                                style={{ backgroundColor: c }}
                              />
                            );
                          })}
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
              </div>
            </div>
          </div>

          {err && (
            <div
              role="alert"
              className="shrink-0 mx-5 mt-2 px-3 py-2 rounded-lg bg-red-500/15 border border-red-500/40 text-red-200 text-xs flex items-center justify-between gap-2"
            >
              <span>{err}</span>
              <button
                type="button"
                aria-label="Dismiss error"
                onClick={() => setErr(null)}
                className="text-red-300 hover:text-white text-xs cursor-pointer rounded px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 shrink-0"
              >
                ×
              </button>
            </div>
          )}

          <div className="shrink-0 px-5 py-3 bg-white/[0.04] border-t border-white/10 flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                if (saving) return;
                onClose();
              }}
              className="px-4 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-40 disabled:cursor-not-allowed border border-white/10 text-xs font-pixel text-slate-200 cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
            >
              CANCEL
            </button>
            <button
              type="submit"
              form="avatar-editor-form"
              disabled={saving}
              className="px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-pixel font-bold cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b1220]"
            >
              {saving ? 'SAVING...' : 'SAVE AVATAR'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
