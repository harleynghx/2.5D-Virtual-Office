import React from 'react';

interface IconProps {
  className?: string;
  'aria-hidden'?: boolean;
}

const baseProps = (className: string, ariaHidden = true) => ({
  viewBox: '0 0 16 16',
  fill: 'currentColor',
  className,
  shapeRendering: 'crispEdges' as const,
  'aria-hidden': ariaHidden,
});

export const IconUsers: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
    <rect x="4" y="2" width="4" height="4" />
    <rect x="2" y="7" width="8" height="6" />
    <rect x="10" y="4" width="3" height="3" />
    <rect x="10" y="8" width="4" height="5" />
  </svg>
);

export const IconChat: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
    <rect x="2" y="2" width="12" height="9" />
    <rect x="4" y="11" width="3" height="3" />
    <rect x="4" y="5" width="8" height="1" fill="#0f172a" />
    <rect x="4" y="7" width="5" height="1" fill="#0f172a" />
  </svg>
);

export const IconSun: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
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

export const IconMoon: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
    <rect x="5" y="2" width="6" height="2" />
    <rect x="3" y="4" width="4" height="8" />
    <rect x="5" y="12" width="7" height="2" />
    <rect x="10" y="10" width="3" height="2" />
  </svg>
);

export const IconSunset: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
    <rect x="5" y="4" width="6" height="5" />
    <rect x="2" y="10" width="12" height="2" />
    <rect x="4" y="13" width="8" height="1" />
    <rect x="7" y="1" width="2" height="2" />
  </svg>
);

export const IconSoundOn: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
    <rect x="2" y="6" width="3" height="4" />
    <rect x="5" y="4" width="3" height="8" />
    <rect x="8" y="2" width="2" height="12" />
    <rect x="12" y="5" width="1" height="6" />
    <rect x="14" y="3" width="1" height="10" />
  </svg>
);

export const IconSoundOff: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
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

export const IconDesk: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
    <rect x="5" y="2" width="6" height="4" />
    <rect x="7" y="6" width="2" height="2" />
    <rect x="2" y="8" width="12" height="3" />
    <rect x="3" y="11" width="2" height="4" />
    <rect x="11" y="11" width="2" height="4" />
  </svg>
);

export const IconEdit: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
    <rect x="11" y="2" width="3" height="3" />
    <rect x="9" y="4" width="3" height="3" />
    <rect x="7" y="6" width="3" height="3" />
    <rect x="5" y="8" width="3" height="3" />
    <rect x="3" y="10" width="3" height="3" />
    <rect x="2" y="12" width="2" height="2" />
  </svg>
);

export const IconMusic: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
    <rect x="6" y="2" width="7" height="2" />
    <rect x="6" y="4" width="2" height="8" />
    <rect x="11" y="4" width="2" height="7" />
    <rect x="3" y="10" width="4" height="4" />
    <rect x="9" y="9" width="4" height="4" />
  </svg>
);

export const IconAvatar: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
    <rect x="5" y="2" width="6" height="6" />
    <rect x="3" y="9" width="10" height="5" />
  </svg>
);

export const IconTurnLeft: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
    <rect x="2" y="4" width="4" height="2" />
    <rect x="2" y="2" width="2" height="4" />
    <rect x="4" y="3" width="6" height="2" />
    <rect x="10" y="5" width="2" height="6" />
    <rect x="4" y="11" width="6" height="2" />
  </svg>
);

export const IconTurnRight: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
    <rect x="10" y="4" width="4" height="2" />
    <rect x="12" y="2" width="2" height="4" />
    <rect x="6" y="3" width="6" height="2" />
    <rect x="4" y="5" width="2" height="6" />
    <rect x="6" y="11" width="6" height="2" />
  </svg>
);

export const IconCube: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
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

export const IconFit: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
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

export const IconTarget: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
    <rect x="7" y="1" width="2" height="3" />
    <rect x="7" y="12" width="2" height="3" />
    <rect x="1" y="7" width="3" height="2" />
    <rect x="12" y="7" width="3" height="2" />
    <rect x="6" y="6" width="4" height="4" />
  </svg>
);

export const IconSearch: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
    <rect x="4" y="2" width="5" height="2" />
    <rect x="2" y="4" width="2" height="5" />
    <rect x="9" y="4" width="2" height="5" />
    <rect x="4" y="9" width="5" height="2" />
    <rect x="10" y="10" width="2" height="2" />
    <rect x="12" y="12" width="2" height="2" />
  </svg>
);

export const IconShield: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
    <rect x="3" y="2" width="10" height="2" />
    <rect x="2" y="4" width="12" height="5" />
    <rect x="3" y="9" width="10" height="2" />
    <rect x="5" y="11" width="6" height="2" />
    <rect x="7" y="13" width="2" height="2" />
  </svg>
);

export const IconHistory: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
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

export const IconRespawn: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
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

export const IconSword: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
    <rect x="11" y="2" width="3" height="3" />
    <rect x="9" y="4" width="3" height="3" />
    <rect x="7" y="6" width="3" height="3" />
    <rect x="4" y="7" width="2" height="2" />
    <rect x="5" y="8" width="3" height="3" />
    <rect x="7" y="10" width="2" height="2" />
    <rect x="3" y="11" width="2" height="2" />
    <rect x="2" y="12" width="2" height="2" />
  </svg>
);

export const IconCommand: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
    <rect x="2" y="2" width="4" height="4" />
    <rect x="10" y="2" width="4" height="4" />
    <rect x="2" y="10" width="4" height="4" />
    <rect x="10" y="10" width="4" height="4" />
    <rect x="6" y="5" width="4" height="1" />
    <rect x="6" y="10" width="4" height="1" />
    <rect x="5" y="6" width="1" height="4" />
    <rect x="10" y="6" width="1" height="4" />
  </svg>
);

export const IconGrid: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
    <rect x="2" y="2" width="3" height="3" />
    <rect x="6.5" y="2" width="3" height="3" />
    <rect x="11" y="2" width="3" height="3" />
    <rect x="2" y="6.5" width="3" height="3" />
    <rect x="6.5" y="6.5" width="3" height="3" />
    <rect x="11" y="6.5" width="3" height="3" />
    <rect x="2" y="11" width="3" height="3" />
    <rect x="6.5" y="11" width="3" height="3" />
    <rect x="11" y="11" width="3" height="3" />
  </svg>
);

export const IconSmile: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
    <rect x="4" y="2" width="8" height="2" />
    <rect x="2" y="4" width="2" height="8" />
    <rect x="12" y="4" width="2" height="8" />
    <rect x="4" y="12" width="8" height="2" />
    <rect x="5" y="6" width="2" height="2" />
    <rect x="9" y="6" width="2" height="2" />
    <rect x="5" y="9" width="1" height="1" />
    <rect x="6" y="10" width="4" height="1" />
    <rect x="10" y="9" width="1" height="1" />
  </svg>
);

export const IconHelp: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
    <rect x="5" y="2" width="6" height="2" />
    <rect x="4" y="4" width="2" height="2" />
    <rect x="10" y="4" width="2" height="3" />
    <rect x="8" y="7" width="2" height="2" />
    <rect x="7" y="8" width="2" height="2" />
    <rect x="7" y="12" width="2" height="2" />
  </svg>
);

export const IconEye: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
    <rect x="4" y="4" width="8" height="2" />
    <rect x="2" y="6" width="2" height="4" />
    <rect x="12" y="6" width="2" height="4" />
    <rect x="4" y="10" width="8" height="2" />
    <rect x="6" y="6" width="4" height="4" />
  </svg>
);

export const IconEyeOff: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
    <rect x="4" y="4" width="8" height="2" opacity="0.5" />
    <rect x="2" y="6" width="2" height="4" opacity="0.5" />
    <rect x="12" y="6" width="2" height="4" opacity="0.5" />
    <rect x="4" y="10" width="8" height="2" opacity="0.5" />
    <rect x="2" y="2" width="2" height="2" />
    <rect x="4" y="4" width="2" height="2" />
    <rect x="6" y="6" width="2" height="2" />
    <rect x="8" y="8" width="2" height="2" />
    <rect x="10" y="10" width="2" height="2" />
    <rect x="12" y="12" width="2" height="2" />
  </svg>
);

export const IconClose: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
    <rect x="3" y="3" width="2" height="2" />
    <rect x="5" y="5" width="2" height="2" />
    <rect x="7" y="7" width="2" height="2" />
    <rect x="9" y="9" width="2" height="2" />
    <rect x="11" y="11" width="2" height="2" />
    <rect x="11" y="3" width="2" height="2" />
    <rect x="9" y="5" width="2" height="2" />
    <rect x="5" y="9" width="2" height="2" />
    <rect x="3" y="11" width="2" height="2" />
  </svg>
);

export const IconLogout: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
    <rect x="2" y="2" width="6" height="2" />
    <rect x="2" y="4" width="2" height="8" />
    <rect x="2" y="12" width="6" height="2" />
    <rect x="7" y="7" width="6" height="2" />
    <rect x="11" y="5" width="2" height="2" />
    <rect x="13" y="7" width="2" height="2" />
    <rect x="11" y="9" width="2" height="2" />
  </svg>
);

export const IconSend: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
    <rect x="2" y="2" width="3" height="3" />
    <rect x="5" y="3" width="4" height="3" />
    <rect x="9" y="5" width="4" height="3" />
    <rect x="12" y="7" width="2" height="2" />
    <rect x="9" y="8" width="4" height="3" />
    <rect x="5" y="10" width="4" height="3" />
    <rect x="2" y="11" width="3" height="3" />
    <rect x="4" y="7" width="5" height="2" />
  </svg>
);

export const IconChevronDown: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
    <rect x="3" y="5" width="2" height="2" />
    <rect x="5" y="7" width="2" height="2" />
    <rect x="7" y="9" width="2" height="2" />
    <rect x="9" y="7" width="2" height="2" />
    <rect x="11" y="5" width="2" height="2" />
  </svg>
);

export const IconPlus: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
    <rect x="7" y="3" width="2" height="10" />
    <rect x="3" y="7" width="10" height="2" />
  </svg>
);

export const IconMinus: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
    <rect x="3" y="7" width="10" height="2" />
  </svg>
);

export const IconCheck: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
    <rect x="2" y="8" width="2" height="2" />
    <rect x="4" y="10" width="2" height="2" />
    <rect x="6" y="8" width="2" height="2" />
    <rect x="8" y="6" width="2" height="2" />
    <rect x="10" y="4" width="2" height="2" />
    <rect x="12" y="2" width="2" height="2" />
  </svg>
);

export const IconRefresh: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
    <rect x="5" y="2" width="6" height="2" />
    <rect x="11" y="4" width="2" height="2" />
    <rect x="11" y="2" width="2" height="4" />
    <rect x="13" y="4" width="1" height="2" />
    <rect x="3" y="4" width="2" height="6" />
    <rect x="5" y="12" width="6" height="2" />
    <rect x="11" y="8" width="2" height="4" />
    <rect x="3" y="10" width="2" height="2" />
  </svg>
);

export const IconWifiOff: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
    <rect x="2" y="4" width="12" height="2" opacity="0.5" />
    <rect x="4" y="7" width="8" height="2" opacity="0.5" />
    <rect x="6" y="10" width="4" height="2" opacity="0.5" />
    <rect x="7" y="13" width="2" height="1" opacity="0.5" />
    <rect x="2" y="2" width="2" height="2" fill="#f87171" />
    <rect x="4" y="4" width="2" height="2" fill="#f87171" />
    <rect x="6" y="6" width="2" height="2" fill="#f87171" />
    <rect x="8" y="8" width="2" height="2" fill="#f87171" />
    <rect x="10" y="10" width="2" height="2" fill="#f87171" />
    <rect x="12" y="12" width="2" height="2" fill="#f87171" />
  </svg>
);

export const IconGolf: React.FC<IconProps> = ({ className = 'w-4 h-4', 'aria-hidden': ah = true }) => (
  <svg {...baseProps(className, ah)}>
    <rect x="7" y="2" width="1" height="10" />
    <rect x="8" y="2" width="5" height="4" fill="#ef4444" />
    <rect x="8" y="3" width="3" height="2" fill="#f87171" />
    <rect x="13" y="3" width="1" height="2" fill="#dc2626" />
    <rect x="3" y="11" width="10" height="3" fill="#22c55e" />
    <rect x="6" y="11" width="3" height="2" fill="#0f172a" />
    <rect x="10" y="10" width="2" height="2" fill="#f8fafc" />
  </svg>
);
