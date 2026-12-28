import React, { useId } from 'react';

interface KrustyKashIconProps {
  className?: string;
  'aria-hidden'?: boolean;
}

/**
 * Crisp inline vector icon replicating the Brawl Stars × SpongeBob "Krusty Kash"
 * banknote stack: tilted waving green dollar bill with stacked edges, ornate
 * mint border, corner K / $ markings, and Mr. Krabs' grinning medallion portrait.
 */
export const KrustyKashIcon: React.FC<KrustyKashIconProps> = ({
  className = 'w-7 h-5',
  'aria-hidden': ariaHidden = true,
}) => {
  const uid = useId().replace(/:/g, '');
  const bodyGradId = `kk-body-${uid}`;
  const sheenGradId = `kk-sheen-${uid}`;
  const medalGradId = `kk-medal-${uid}`;
  const clipBillId = `kk-clip-${uid}`;

  return (
    <svg
      viewBox="0 0 64 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden={ariaHidden}
    >
      <defs>
        <linearGradient id={bodyGradId} x1="8" y1="6" x2="56" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#9cf96d" />
          <stop offset="48%" stopColor="#49cf47" />
          <stop offset="100%" stopColor="#239132" />
        </linearGradient>
        <linearGradient id={sheenGradId} x1="12" y1="4" x2="46" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.45" />
          <stop offset="45%" stopColor="#ffffff" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={medalGradId} cx="50%" cy="40%" r="60%">
          <stop offset="0%" stopColor="#f3ffe5" />
          <stop offset="100%" stopColor="#c9f2b3" />
        </radialGradient>
        <clipPath id={clipBillId}>
          <path d="M6 12C18 8 44 6 58 10C60 19 59 27 56 36C42 32 16 34 4 38C2 29 3 21 6 12Z" />
        </clipPath>
      </defs>

      <g transform="rotate(-9 32 24)">
        {/* Subtle cartoon drop shadow */}
        <path
          d="M8 19C20 15 46 13 60 17C62 26 61 34 58 43C44 39 18 41 6 45C4 36 5 28 8 19Z"
          fill="#06120c"
          opacity="0.32"
        />

        {/* Bottom stacked bill edge */}
        <path
          d="M6 18C18 14 44 12 58 16C60 25 59 33 56 42C42 38 16 40 4 44C2 35 3 27 6 18Z"
          fill="#165723"
          stroke="#0b1210"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />

        {/* Middle stacked bill edge */}
        <path
          d="M6 15C18 11 44 9 58 13C60 22 59 30 56 39C42 35 16 37 4 41C2 32 3 24 6 15Z"
          fill="#238232"
          stroke="#0b1210"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />

        {/* Main top waving banknote */}
        <path
          d="M6 12C18 8 44 6 58 10C60 19 59 27 56 36C42 32 16 34 4 38C2 29 3 21 6 12Z"
          fill={`url(#${bodyGradId})`}
          stroke="#0b1210"
          strokeWidth="3"
          strokeLinejoin="round"
        />

        {/* Glossy diagonal sheen & top specular highlight */}
        <g clipPath={`url(#${clipBillId})`}>
          <path
            d="M4 11C18 7 44 5 59 9L58 15C43 11 19 13 3 17Z"
            fill="#d9ffba"
            opacity="0.52"
          />
          <polygon points="10,6 26,5 12,38 0,38" fill={`url(#${sheenGradId})`} />
        </g>

        {/* Ornate pale-mint inner currency frame */}
        <path
          d="M10.5 15C21 11.5 41.5 10 53.5 13C55 20 54.5 25.5 52 32C40 29 19.5 30.5 9 33.5C7.5 26.5 8 21 10.5 15Z"
          stroke="#e2ffd0"
          strokeWidth="1.9"
          strokeLinejoin="round"
          fill="none"
          opacity="0.95"
        />

        {/* Notched corner rosettes */}
        <circle cx="11.5" cy="16" r="1.8" fill="#175c24" />
        <circle cx="52.5" cy="14" r="1.8" fill="#175c24" />
        <circle cx="10" cy="32" r="1.8" fill="#175c24" />
        <circle cx="51" cy="30.5" r="1.8" fill="#175c24" />

        {/* Corner banknote markings ("K" and "$") */}
        <text
          x="14.5"
          y="22.8"
          fill="#155220"
          fontSize="7.4"
          fontWeight="900"
          fontFamily="Arial Black, system-ui, sans-serif"
          textAnchor="middle"
        >
          K
        </text>
        <text
          x="48"
          y="27.2"
          fill="#155220"
          fontSize="7.8"
          fontWeight="900"
          fontFamily="Arial Black, system-ui, sans-serif"
          textAnchor="middle"
        >
          $
        </text>

        {/* Center vintage oval medallion */}
        <ellipse
          cx="31.5"
          cy="22"
          rx="11.2"
          ry="9.4"
          fill={`url(#${medalGradId})`}
          stroke="#196628"
          strokeWidth="2.1"
        />

        {/* Mr. Krabs cartoon portrait inside medallion */}
        <g transform="translate(31.5 22.3)">
          {/* Subtle crab shell crest & shoulders */}
          <path
            d="M-6.4 5.8C-5.6 1.8 -3.2 0.2 0 0.2C3.2 0.2 5.6 1.8 6.4 5.8C4.4 6.9 2.2 7.4 0 7.4C-2.2 7.4 -4.4 6.9 -6.4 5.8Z"
            fill="#d93829"
            stroke="#134b1d"
            strokeWidth="1.25"
            strokeLinejoin="round"
          />
          {/* Eyestalks */}
          <rect
            x="-4.5"
            y="-7.6"
            width="3.2"
            height="8.6"
            rx="1.6"
            fill="#d93829"
            stroke="#134b1d"
            strokeWidth="1.15"
          />
          <rect
            x="1.3"
            y="-7.6"
            width="3.2"
            height="8.6"
            rx="1.6"
            fill="#d93829"
            stroke="#134b1d"
            strokeWidth="1.15"
          />
          {/* Expressive eyes */}
          <ellipse cx="-2.9" cy="-4.6" rx="1.1" ry="1.9" fill="#f7fff0" />
          <ellipse cx="2.9" cy="-4.6" rx="1.1" ry="1.9" fill="#f7fff0" />
          <circle cx="-2.6" cy="-4.5" r="0.7" fill="#0b1210" />
          <circle cx="2.6" cy="-4.5" r="0.7" fill="#0b1210" />
          {/* Zig-zag greedy eyebrows */}
          <path
            d="M-5.2 -6.8L-3.6 -8.1L-1.8 -6.6M1.8 -6.6L3.6 -8.1L5.2 -6.8"
            stroke="#0b1210"
            strokeWidth="1.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Pointy upturned nose */}
          <path
            d="M-1.2 0.2L0 -3.2L1.5 0.4"
            fill="#d93829"
            stroke="#134b1d"
            strokeWidth="1.05"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Wide toothy smug grin */}
          <path
            d="M-4.8 2.4C-2.5 5.4 2.5 5.4 4.8 2.4C2.4 2.9 -2.4 2.9 -4.8 2.4Z"
            fill="#ffffff"
            stroke="#134b1d"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          <path
            d="M-1.6 2.8V4.6M1.6 2.8V4.6"
            stroke="#134b1d"
            strokeWidth="0.75"
          />
        </g>

        {/* Crisp side shine dots */}
        <circle cx="19" cy="14.5" r="0.9" fill="#ffffff" opacity="0.85" />
      </g>
    </svg>
  );
};
