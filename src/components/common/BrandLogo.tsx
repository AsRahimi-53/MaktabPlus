import React, { useId } from 'react';

interface BrandLogoProps {
  /** Desired height in pixels; width automatically maintains SVG aspect ratio. */
  size?: number;
  /** 'full' renders crest + MaktabPlus wordmark; 'mark' renders crest only for compact icon slots. */
  variant?: 'full' | 'mark';
  className?: string;
  title?: string;
}

/**
 * Official MaktabPlus (مکتب پلس) Royal Navy & Gold crest + wordmark SVG.
 * Uses React.useId() for linearGradient IDs so multiple rendered instances
 * across screen and hidden print portals never collide.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 48,
  variant = 'full',
  className = '',
  title = 'MaktabPlus',
}) => {
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const navyId = `maktabplus-navy-${reactId}`;
  const goldId = `maktabplus-gold-${reactId}`;

  // Tightly framed viewBoxes preserve exact user proportions with minimal whitespace
  const viewBox = variant === 'mark' ? '110 28 380 310' : '90 22 420 406';
  const aspectWidth = variant === 'mark' ? Math.round((size * 380) / 310) : Math.round((size * 420) / 406);

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={viewBox}
      width={aspectWidth}
      height={size}
      role="img"
      aria-label={title}
      data-testid="brand-logo"
      className={`shrink-0 select-none ${className}`}
    >
      <defs>
        <linearGradient id={navyId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#0B3B66" />
          <stop offset="100%" stopColor="#082B4C" />
        </linearGradient>

        <linearGradient id={goldId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#DFB13E" />
          <stop offset="50%" stopColor="#C89526" />
          <stop offset="100%" stopColor="#A87A18" />
        </linearGradient>
      </defs>

      <g transform="translate(4, 6)">
        {/* Left & Right Gold Outer Arcs */}
        <path
          d="M 176 116 C 142 150, 130 194, 133 236 C 139 198, 155 166, 176 143 Z"
          fill={`url(#${goldId})`}
        />
        <path
          d="M 416 116 C 450 150, 462 194, 459 236 C 453 198, 437 166, 416 143 Z"
          fill={`url(#${goldId})`}
        />

        {/* Graduation Cap Top Diamond */}
        <polygon points="296,36 163,92 296,148 429,92" fill={`url(#${navyId})`} />

        {/* Graduation Cap Tassel (Left) */}
        <rect x="190" y="96" width="5" height="22" fill={`url(#${navyId})`} />
        <circle cx="192.5" cy="118" r="4" fill={`url(#${navyId})`} />
        <path d="M 188 121 L 197 121 L 200 144 L 185 144 Z" fill={`url(#${navyId})`} />

        {/* Graduation Cap Base & Integrated Checkmark */}
        <path
          d="M 218 117 L 218 164 C 218 182, 260 198, 296 212 C 332 198, 374 182, 374 164 L 374 117 L 296 150 Z"
          fill={`url(#${navyId})`}
        />

        {/* Bold Checkmark Cutout */}
        <path d="M 255 151 L 273 135 L 296 159 L 423 48 L 430 55 L 296 184 Z" fill="#FFFFFF" />

        {/* Checkmark Tip Extending Above Cap */}
        <polygon points="366,104 423,48 430,55 374,115" fill={`url(#${navyId})`} />

        {/* Open Book: Left & Right Gold Inner Pages */}
        <path
          d="M 192 158 C 232 160, 266 175, 286 198 C 261 181, 227 171, 198 171 L 183 236 C 223 238, 261 251, 288 273 C 258 258, 218 248, 163 248 Z"
          fill={`url(#${goldId})`}
        />
        <path
          d="M 400 158 C 360 160, 326 175, 306 198 C 331 181, 365 171, 394 171 L 409 236 C 369 238, 331 251, 304 273 C 334 258, 374 248, 429 248 Z"
          fill={`url(#${goldId})`}
        />

        {/* Open Book: Navy Outer Cover & Center Spine */}
        <path
          d="M 173 177 L 154 182 L 122 287 C 196 280, 253 292, 285 316 C 292 321, 300 321, 307 316 C 339 292, 396 280, 470 287 L 438 182 L 419 177 L 446 266 C 388 261, 336 273, 303 298 L 303 198 L 289 198 L 289 298 C 256 273, 204 261, 146 266 Z"
          fill={`url(#${navyId})`}
        />
      </g>

      {variant === 'full' && (
        <text
          x="300"
          y="405"
          textAnchor="middle"
          fontFamily="'Segoe UI', 'Liberation Sans', 'Helvetica Neue', Arial, sans-serif"
          fontSize="66"
          fontWeight="800"
          letterSpacing="-0.5"
        >
          <tspan fill={`url(#${navyId})`}>Maktab</tspan>
          <tspan fill={`url(#${goldId})`}>Plus</tspan>
        </text>
      )}
    </svg>
  );
};
