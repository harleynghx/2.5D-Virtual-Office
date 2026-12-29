import React, { useMemo } from 'react';
import { getAvatarPreviewUrl } from '../../engine/avatarSprites';
import { STATUS_META, type AvatarConfig, type UserStatus } from '../../types/avatar';

interface AvatarPortraitProps {
  avatar: AvatarConfig;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  status?: UserStatus;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarPortraitProps['size']>, string> = {
  xs: 'w-7 h-7',
  sm: 'w-8 h-8',
  md: 'w-10 h-10',
  lg: 'w-12 h-12',
};

const DOT_CLASSES: Record<NonNullable<AvatarPortraitProps['size']>, string> = {
  xs: 'w-2 h-2',
  sm: 'w-2.5 h-2.5',
  md: 'w-3 h-3',
  lg: 'w-3.5 h-3.5',
};

export const AvatarPortrait: React.FC<AvatarPortraitProps> = ({
  avatar,
  name,
  size = 'md',
  status,
  className = '',
}) => {
  const src = useMemo(() => getAvatarPreviewUrl(avatar, 'down'), [
    avatar.skinColor,
    avatar.hairStyle,
    avatar.hairColor,
    avatar.outfitStyle,
    avatar.outfitColor,
    avatar.pantsColor,
    avatar.accessory,
    avatar.skin,
  ]);

  const statusMeta = status ? STATUS_META[status] : null;
  const ringColor = avatar.nameplateColor || 'rgba(255,255,255,0.22)';

  return (
    <div className={`relative shrink-0 ${SIZE_CLASSES[size]} ${className}`}>
      <div
        className="w-full h-full rounded-lg overflow-hidden flex items-center justify-center bg-slate-900/80 border"
        style={{ borderColor: ringColor }}
      >
        <img
          src={src}
          alt={name}
          draggable={false}
          className="pixelated w-[115%] h-[115%] object-cover object-top translate-y-[4%]"
        />
      </div>
      {statusMeta && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 rounded-full border-2 border-[#0b101b] ${DOT_CLASSES[size]}`}
          style={{ backgroundColor: statusMeta.dotColor }}
          aria-hidden="true"
        />
      )}
    </div>
  );
};
