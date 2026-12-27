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

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewStepRef = useRef(0);

  const activePetSpecies: CompanionPetSpecies = avatar.pet?.species ?? 'none';
  const activePetMeta = COMPANION_PET_META[activePetSpecies];
  const activePetDisplayName =
    activePetSpecies !== 'none'
      ? avatar.pet?.name?.trim() || activePetMeta.defaultName
      : '';

  useEffect(() => {
    const set = getAvatarSpriteSet(avatar);
    const petSet =
      activePetSpecies !== 'none'
        ? getCompanionPetSpriteSet(activePetSpecies)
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
            };
      return { ...prev, pet: nextPet };
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const cleanPet: CompanionPetConfig =
        activePetSpecies === 'none'
          ? { species: 'none' }
          : (() => {
              const trimmed = avatar.pet?.name?.trim().slice(0, 16) ?? '';
              return trimmed
                ? { species: activePetSpecies, name: trimmed }
                : { species: activePetSpecies };
            })();

      await onSave({
        displayName: displayName.trim() || profile.displayName,
        roleTitle: roleTitle.trim() || 'Team Member',
        avatar: { ...avatar, pet: cleanPet },
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const hasHeroSkin = Boolean(avatar.skin && avatar.skin !== 'none');

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="w-full max-w-3xl bg-[#161b26] border-2 border-slate-700 rounded-lg shadow-2xl overflow-hidden max-h-[calc(100vh-2rem)] flex flex-col">
        <div className="shrink-0 px-5 py-3 bg-[#1d2434] border-b border-slate-700 flex items-center justify-between">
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

        <form id="avatar-editor-form" onSubmit={handleSave} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5">
            <div className="grid grid-cols-1 md:grid-cols-[192px_minmax(0,1fr)] gap-4">
              {/* Sticky Live Preview Column */}
              <div className="bg-[#11151f] border border-slate-800 rounded p-3 flex flex-col items-center justify-between md:sticky md:top-0 md:self-start">
                <div
                  className="text-xs font-bold px-2.5 py-0.5 rounded bg-[#0f172a] border mb-2 truncate max-w-full"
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
                    className="mt-1 mb-1 px-2 py-0.5 rounded text-[10px] font-pixel max-w-full truncate border border-slate-800"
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

              {/* Right Column: Identity, Skins, Colors, Class, Outfit, Accessory & Companion Pet */}
              <div className="space-y-4 min-w-0">
                <div className="grid grid-cols-2 gap-3 min-w-0">
                  <div className="min-w-0">
                    <label className="block text-[10px] font-pixel text-slate-400 mb-1">
                      NAME
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={24}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full box-border min-w-0 bg-[#10141d] border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-[10px] font-pixel text-slate-400 mb-1">
                      ROLE LABEL
                    </label>
                    <input
                      type="text"
                      maxLength={32}
                      value={roleTitle}
                      onChange={(e) => setRoleTitle(e.target.value)}
                      className="w-full box-border min-w-0 bg-[#10141d] border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>
                </div>

                {isOwnerRole(profile.role) && (
                  <div className="bg-[#11151f] border border-amber-500/35 rounded p-2.5 space-y-2">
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
                            onClick={() => setAvatar((a) => ({ ...a, skin: sid }))}
                            title={AVATAR_SKIN_META[sid].label}
                            className={`flex flex-col items-center gap-0.5 px-0.5 py-1 rounded border cursor-pointer transition min-w-0 ${
                              active
                                ? 'bg-amber-500/20 border-amber-400 text-amber-200 ring-1 ring-amber-400/50'
                                : 'bg-[#1a2030] border-slate-700 text-slate-300 hover:border-amber-400/60'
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

                <div className="bg-[#11151f] border border-slate-800 rounded p-3 space-y-2">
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
                          onClick={() => setAvatar((a) => ({ ...a, characterClass: cid }))}
                          className={`flex items-center gap-2 p-1.5 rounded border cursor-pointer transition text-left min-w-0 ${
                            active
                              ? 'bg-sky-500/20 border-sky-400 text-sky-100 ring-1 ring-sky-400/50'
                              : 'bg-[#1a2030] border-slate-700 text-slate-300 hover:border-sky-400/60'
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
                <div className="bg-[#11151f] border border-emerald-500/30 rounded p-3 space-y-2.5">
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
                          onClick={() => handleSelectPet(sid)}
                          title={meta.description}
                          className={`flex flex-col items-center gap-1 p-1.5 rounded border cursor-pointer transition min-w-0 ${
                            active
                              ? 'bg-emerald-500/20 border-emerald-400 text-emerald-100 ring-1 ring-emerald-400/50'
                              : 'bg-[#1a2030] border-slate-700 text-slate-300 hover:border-emerald-400/60'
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
                            <div className="w-10 h-10 rounded border border-dashed border-slate-600 flex items-center justify-center text-xs font-pixel text-slate-500">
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
                    <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,220px)_minmax(0,1fr)] gap-2 items-end pt-1 border-t border-slate-800/80">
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
                              },
                            }))
                          }
                          className="w-full box-border min-w-0 bg-[#10141d] border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500"
                        />
                      </div>
                      <p className="text-[11px] text-slate-400 leading-snug pb-1">
                        {activePetMeta.description}
                      </p>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-800">
                  <div className="min-w-0">
                    <span className="block text-[10px] font-pixel text-slate-400 mb-1">
                      OUTFIT STYLE & COLOR
                    </span>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {OUTFIT_STYLES.map((o) => (
                        <button
                          key={o.id}
                          type="button"
                          onClick={() => setAvatar((a) => ({ ...a, outfitStyle: o.id }))}
                          className={`px-2 py-1 rounded text-xs cursor-pointer border ${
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

                  <div className="space-y-3 min-w-0">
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

                    <div className="flex flex-wrap items-start justify-between gap-4">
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
              </div>
            </div>
          </div>

          <div className="shrink-0 px-5 py-3 bg-[#1d2434] border-t border-slate-700 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded bg-slate-800 hover:bg-slate-700 text-xs font-pixel text-slate-200 cursor-pointer"
            >
              CANCEL
            </button>
            <button
              type="submit"
              form="avatar-editor-form"
              disabled={saving}
              className="px-5 py-2 rounded bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-pixel font-bold cursor-pointer"
            >
              {saving ? 'SAVING...' : 'SAVE AVATAR'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
