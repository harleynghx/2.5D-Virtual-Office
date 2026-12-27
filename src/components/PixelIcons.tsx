import React from 'react';

interface IconProps {
  className?: string;
}

export const IconUsers: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" className={className} shapeRendering="crispEdges">
    <rect x="4" y="2" width="4" height="4" />
    <rect x="2" y="7" width="8" height="6" />
    <rect x="10" y="4" width="3" height="3" />
    <rect x="10" y="8" width="4" height="5" />
  </svg>
);

export const IconChat: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" className={className} shapeRendering="crispEdges">
    <rect x="2" y="2" width="12" height="9" />
    <rect x="4" y="11" width="3" height="3" />
    <rect x="4" y="5" width="8" height="1" fill="#0f172a" />
    <rect x="4" y="7" width="5" height="1" fill="#0f172a" />
  </svg>
);

export const IconSun: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" className={className} shapeRendering="crispEdges">
    <rect x="5" y="5" width="6" height="6" />
    <rect x="7" y="1" width="2" height="3" />
    <rect x="7" y="12" width="2" height="3" />
    <rect x="1" y="7" width="3" height="2" />
    <rect x="12" y="7" width="3" height="2" />
    <rect x="3" y="3" width="2" height="2" />
    <rect x="11" y="3" width="2" height="2" />
    <rect x="3" y="11" width="2" height="2" />
    <rect x="11" y="11" width="2" height="2" />
  </svg>
);

export const IconMoon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" className={className} shapeRendering="crispEdges">
    <rect x="5" y="2" width="6" height="2" />
    <rect x="3" y="4" width="4" height="8" />
    <rect x="5" y="12" width="7" height="2" />
    <rect x="10" y="10" width="3" height="2" />
  </svg>
);

export const IconSunset: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" className={className} shapeRendering="crispEdges">
    <rect x="5" y="4" width="6" height="5" />
    <rect x="2" y="10" width="12" height="2" />
    <rect x="4" y="13" width="8" height="1" />
    <rect x="7" y="1" width="2" height="2" />
  </svg>
);

export const IconSoundOn: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" className={className} shapeRendering="crispEdges">
    <rect x="2" y="6" width="3" height="4" />
    <rect x="5" y="4" width="3" height="8" />
    <rect x="8" y="2" width="2" height="12" />
    <rect x="12" y="5" width="1" height="6" />
    <rect x="14" y="3" width="1" height="10" />
  </svg>
);

export const IconSoundOff: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" className={className} shapeRendering="crispEdges">
    <rect x="2" y="6" width="3" height="4" />
    <rect x="5" y="4" width="3" height="8" />
    <rect x="8" y="2" width="2" height="12" />
    <rect x="11" y="5" width="2" height="2" fill="#ef4444" />
    <rect x="13" y="7" width="2" height="2" fill="#ef4444" />
    <rect x="11" y="9" width="2" height="2" fill="#ef4444" />
    <rect x="13" y="5" width="2" height="2" fill="#ef4444" />
    <rect x="13" y="9" width="2" height="2" fill="#ef4444" />
  </svg>
);

export const IconDesk: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" className={className} shapeRendering="crispEdges">
    <rect x="5" y="2" width="6" height="4" />
    <rect x="7" y="6" width="2" height="2" />
    <rect x="2" y="8" width="12" height="3" />
    <rect x="3" y="11" width="2" height="4" />
    <rect x="11" y="11" width="2" height="4" />
  </svg>
);

export const IconEdit: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" className={className} shapeRendering="crispEdges">
    <rect x="11" y="2" width="3" height="3" />
    <rect x="9" y="4" width="3" height="3" />
    <rect x="7" y="6" width="3" height="3" />
    <rect x="5" y="8" width="3" height="3" />
    <rect x="3" y="10" width="3" height="3" />
    <rect x="2" y="12" width="2" height="2" />
  </svg>
);

export const IconMusic: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" className={className} shapeRendering="crispEdges">
    <rect x="6" y="2" width="7" height="2" />
    <rect x="6" y="4" width="2" height="8" />
    <rect x="11" y="4" width="2" height="7" />
    <rect x="3" y="10" width="4" height="4" />
    <rect x="9" y="9" width="4" height="4" />
  </svg>
);

export const IconAvatar: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" className={className} shapeRendering="crispEdges">
    <rect x="5" y="2" width="6" height="6" />
    <rect x="3" y="9" width="10" height="5" />
  </svg>
);

export const IconTurnLeft: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" className={className} shapeRendering="crispEdges">
    <rect x="2" y="4" width="4" height="2" />
    <rect x="2" y="2" width="2" height="4" />
    <rect x="4" y="3" width="6" height="2" />
    <rect x="10" y="5" width="2" height="6" />
    <rect x="4" y="11" width="6" height="2" />
  </svg>
);

export const IconTurnRight: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" className={className} shapeRendering="crispEdges">
    <rect x="10" y="4" width="4" height="2" />
    <rect x="12" y="2" width="2" height="4" />
    <rect x="6" y="3" width="6" height="2" />
    <rect x="4" y="5" width="2" height="6" />
    <rect x="6" y="11" width="6" height="2" />
  </svg>
);

export const IconCube: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" className={className} shapeRendering="crispEdges">
    <rect x="5" y="2" width="6" height="2" />
    <rect x="3" y="4" width="2" height="2" />
    <rect x="11" y="4" width="2" height="2" />
    <rect x="2" y="6" width="2" height="6" />
    <rect x="12" y="6" width="2" height="6" />
    <rect x="4" y="6" width="8" height="2" opacity="0.65" />
    <rect x="7" y="8" width="2" height="6" opacity="0.65" />
    <rect x="4" y="12" width="8" height="2" />
  </svg>
);

export const IconFit: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" className={className} shapeRendering="crispEdges">
    <rect x="2" y="2" width="4" height="2" />
    <rect x="2" y="2" width="2" height="4" />
    <rect x="10" y="2" width="4" height="2" />
    <rect x="12" y="2" width="2" height="4" />
    <rect x="2" y="12" width="4" height="2" />
    <rect x="2" y="10" width="2" height="4" />
    <rect x="10" y="12" width="4" height="2" />
    <rect x="12" y="10" width="2" height="4" />
    <rect x="6" y="6" width="4" height="4" />
  </svg>
);

export const IconTarget: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" className={className} shapeRendering="crispEdges">
    <rect x="7" y="1" width="2" height="3" />
    <rect x="7" y="12" width="2" height="3" />
    <rect x="1" y="7" width="3" height="2" />
    <rect x="12" y="7" width="3" height="2" />
    <rect x="6" y="6" width="4" height="4" />
  </svg>
);

export const IconSearch: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" className={className} shapeRendering="crispEdges">
    <rect x="4" y="2" width="5" height="2" />
    <rect x="2" y="4" width="2" height="5" />
    <rect x="9" y="4" width="2" height="5" />
    <rect x="4" y="9" width="5" height="2" />
    <rect x="10" y="10" width="2" height="2" />
    <rect x="12" y="12" width="2" height="2" />
  </svg>
);

export const IconShield: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" className={className} shapeRendering="crispEdges">
    <rect x="3" y="2" width="10" height="2" />
    <rect x="2" y="4" width="12" height="5" />
    <rect x="3" y="9" width="10" height="2" />
    <rect x="5" y="11" width="6" height="2" />
    <rect x="7" y="13" width="2" height="2" />
  </svg>
);

export const IconHistory: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" className={className} shapeRendering="crispEdges">
    <rect x="5" y="1" width="6" height="2" />
    <rect x="3" y="3" width="2" height="2" />
    <rect x="11" y="3" width="2" height="2" />
    <rect x="2" y="5" width="2" height="6" />
    <rect x="12" y="5" width="2" height="6" />
    <rect x="3" y="11" width="2" height="2" />
    <rect x="11" y="11" width="2" height="2" />
    <rect x="5" y="13" width="6" height="2" />
    <rect x="7" y="4" width="2" height="5" />
    <rect x="9" y="8" width="2" height="2" />
  </svg>
);

export const IconRespawn: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" className={className} shapeRendering="crispEdges">
    <rect x="4" y="2" width="8" height="2" />
    <rect x="2" y="4" width="2" height="6" />
    <rect x="12" y="4" width="2" height="8" />
    <rect x="4" y="12" width="8" height="2" />
    <rect x="10" y="1" width="2" height="2" />
    <rect x="10" y="5" width="2" height="2" />
    <rect x="12" y="3" width="2" height="2" />
    <rect x="7" y="6" width="2" height="4" />
    <rect x="6" y="7" width="4" height="2" />
  </svg>
);

export const IconSwords: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" className={className} shapeRendering="crispEdges">
    {/* Blade 1 (top-left to bottom-right) */}
    <rect x="1" y="1" width="2" height="2" />
    <rect x="2" y="2" width="2" height="2" />
    <rect x="3" y="3" width="2" height="2" />
    <rect x="4" y="4" width="2" height="2" />
    <rect x="5" y="5" width="2" height="2" />
    <rect x="6" y="6" width="2" height="2" />
    <rect x="7" y="7" width="2" height="2" />
    <rect x="8" y="8" width="2" height="2" />
    {/* Guard 1 */}
    <rect x="12" y="7" width="1" height="2" />
    <rect x="11" y="8" width="1" height="2" />
    <rect x="10" y="9" width="1" height="2" />
    <rect x="9" y="10" width="1" height="2" />
    <rect x="8" y="11" width="1" height="2" />
    <rect x="7" y="12" width="2" height="1" />
    {/* Handle & pommel 1 */}
    <rect x="11" y="11" width="2" height="2" />
    <rect x="12" y="12" width="2" height="2" />
    <rect x="13" y="13" width="2" height="2" />
    {/* Blade 2 (top-right to bottom-left) */}
    <rect x="13" y="1" width="2" height="2" />
    <rect x="12" y="2" width="2" height="2" />
    <rect x="11" y="3" width="2" height="2" />
    <rect x="10" y="4" width="2" height="2" />
    <rect x="9" y="5" width="2" height="2" />
    <rect x="8" y="6" width="2" height="2" />
    <rect x="7" y="7" width="2" height="2" />
    <rect x="6" y="8" width="2" height="2" />
    {/* Guard 2 */}
    <rect x="3" y="7" width="1" height="2" />
    <rect x="4" y="8" width="1" height="2" />
    <rect x="5" y="9" width="1" height="2" />
    <rect x="6" y="10" width="1" height="2" />
    <rect x="7" y="11" width="1" height="2" />
    <rect x="7" y="12" width="2" height="1" />
    {/* Handle & pommel 2 */}
    <rect x="3" y="11" width="2" height="2" />
    <rect x="2" y="12" width="2" height="2" />
    <rect x="1" y="13" width="2" height="2" />
  </svg>
);

export const IconTimer: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" className={className} shapeRendering="crispEdges">
    <rect x="6" y="1" width="4" height="2" />
    <rect x="7" y="3" width="2" height="1" />
    <rect x="12" y="3" width="2" height="2" />
    <rect x="5" y="4" width="6" height="1" />
    <rect x="3" y="5" width="2" height="1" />
    <rect x="11" y="5" width="2" height="1" />
    <rect x="2" y="6" width="1" height="6" />
    <rect x="13" y="6" width="1" height="6" />
    <rect x="3" y="12" width="2" height="1" />
    <rect x="11" y="12" width="2" height="1" />
    <rect x="5" y="13" width="6" height="1" />
    <rect x="7" y="6" width="2" height="4" />
    <rect x="9" y="8" width="2" height="2" />
  </svg>
);

export const IconRain: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" className={className} shapeRendering="crispEdges">
    <rect x="5" y="2" width="5" height="2" />
    <rect x="3" y="4" width="9" height="2" />
    <rect x="2" y="6" width="12" height="3" />
    <rect x="4" y="10" width="1" height="2" />
    <rect x="3" y="12" width="1" height="2" />
    <rect x="8" y="10" width="1" height="2" />
    <rect x="7" y="12" width="1" height="2" />
    <rect x="12" y="10" width="1" height="2" />
    <rect x="11" y="12" width="1" height="2" />
  </svg>
);

export const IconMap: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" className={className} shapeRendering="crispEdges">
    <rect x="1" y="3" width="4" height="10" />
    <rect x="6" y="4" width="4" height="10" />
    <rect x="11" y="3" width="4" height="10" />
    <rect x="2" y="5" width="2" height="1" fill="#0f172a" />
    <rect x="3" y="8" width="1" height="2" fill="#0f172a" />
    <rect x="7" y="7" width="2" height="2" fill="#0f172a" />
    <rect x="12" y="6" width="2" height="2" fill="#0f172a" />
    <rect x="12" y="10" width="1" height="1" fill="#0f172a" />
  </svg>
);
