'use client';

import React, { useId } from 'react';
import { motion } from 'motion/react';

const ANSARI_SHAPES = [
  {
    name: 'diamond',
    d: 'M144 36L108 72L72 36L108 0L144 36Z',
  },
  {
    name: 'band',
    d: 'M125.998 90.0107C145.88 70.1289 178.108 70.129 197.99 90.0107L143.972 144.005L143.996 144.03L125.998 162.028C116.057 171.967 99.9424 171.969 90.002 162.028L18.0098 90.0361C37.8921 70.1541 70.1197 70.154 90.002 90.0361L108 108.009L125.998 90.0107Z',
  },
  {
    name: 'wave',
    d: 'M216 201.092C202.957 201.092 189.949 206.049 180 215.998C161.736 234.261 138.269 244.123 114.381 245.617C110.145 245.881 105.855 245.881 101.619 245.617C87.7501 244.756 74.0214 241.082 61.3828 234.561C52.2422 229.85 43.6641 223.662 36 215.998C30.8144 210.813 24.7852 206.963 18.334 204.484C12.4453 202.217 6.22266 201.092 0 201.092V150.186C2.1445 150.186 4.25394 150.256 6.38086 150.379C30.2696 151.873 53.7363 161.734 72 179.998C91.8808 199.879 124.119 199.879 144 179.998C155.707 168.291 169.559 160.029 184.289 155.213C192.533 152.523 201.041 150.906 209.619 150.379L212.889 150.238L216 150.186V201.092Z',
  },
] as const;

const ASPECT = 216 / 246;

/**
 * The Ansari mark struck as satin embossed brass (matching apps/frontend/components/AnsariMarkBrass.tsx).
 */
export function AnsariMarkBrass({
  height = 32,
  className = '',
}: {
  height?: number;
  className?: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const gradId = `ansariBrassGrad_${uid}`;
  const shadowId = `ansariBrassShadow_${uid}`;
  const width = Math.round(height * ASPECT);

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 216 246"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id={gradId} x1="20" y1="0" x2="196" y2="246" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F4E3C4" />
          <stop offset="22%" stopColor="#EBD2A6" />
          <stop offset="52%" stopColor="#C49A63" />
          <stop offset="80%" stopColor="#A87F4E" />
          <stop offset="100%" stopColor="#75512C" />
        </linearGradient>
        <filter id={shadowId} x="-10%" y="-10%" width="120%" height="125%">
          <feDropShadow dx="0" dy="4" stdDeviation="4" floodColor="#3F2C18" floodOpacity="0.24" />
        </filter>
      </defs>
      <g filter={`url(#${shadowId})`}>
        {ANSARI_SHAPES.map((s) => (
          <path key={s.name} d={s.d} fill={`url(#${gradId})`} />
        ))}
      </g>
    </svg>
  );
}

/**
 * The waiting mark that lights piece by piece (diamond -> band -> wave) while searching or generating.
 */
export function AnsariMarkPulse({
  height = 18,
  className = '',
}: {
  height?: number;
  className?: string;
}) {
  const width = Math.round(height * ASPECT);

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 216 246"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {ANSARI_SHAPES.map((s, idx) => (
        <motion.path
          key={s.name}
          d={s.d}
          fill="var(--ansari-accent)"
          initial={{ opacity: 0.28 }}
          animate={{ opacity: [0.28, 1, 0.28] }}
          transition={{
            duration: 1.5,
            repeat: Infinity,
            ease: 'easeInOut',
            delay: idx * 0.24,
          }}
        />
      ))}
    </svg>
  );
}
