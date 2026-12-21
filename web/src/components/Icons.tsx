import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Svg({ size = 18, children, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  );
}

export const IconSearch = (p: IconProps) => (
  <Svg {...p}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></Svg>
);
export const IconPlus = (p: IconProps) => (
  <Svg {...p}><path d="M12 5v14M5 12h14" /></Svg>
);
export const IconCheck = (p: IconProps) => (
  <Svg {...p}><path d="m5 12 4.5 4.5L19 7" /></Svg>
);
export const IconPlay = (p: IconProps) => (
  <Svg {...p}><polygon points="6 4 20 12 6 20 6 4" fill="currentColor" stroke="none" /></Svg>
);
export const IconPause = (p: IconProps) => (
  <Svg {...p}><rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none" /><rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none" /></Svg>
);
export const IconSkip = (p: IconProps) => (
  <Svg {...p}><polygon points="5 5 15 12 5 19 5 5" fill="currentColor" stroke="none" /><path d="M19 5v14" /></Svg>
);
export const IconRestart = (p: IconProps) => (
  <Svg {...p}><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></Svg>
);
export const IconClose = (p: IconProps) => (
  <Svg {...p}><path d="M18 6 6 18M6 6l12 12" /></Svg>
);
export const IconTv = (p: IconProps) => (
  <Svg {...p}><rect x="2" y="6" width="20" height="13" rx="2" /><path d="M8 21h8M12 19v2" /></Svg>
);
export const IconPhone = (p: IconProps) => (
  <Svg {...p}><rect x="6" y="2" width="12" height="20" rx="2.5" /><path d="M11 18h2" /></Svg>
);
export const IconMic = (p: IconProps) => (
  <Svg {...p}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 10a7 7 0 0 0 14 0M12 17v4M9 21h6" /></Svg>
);
export const IconTrash = (p: IconProps) => (
  <Svg {...p}><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" /></Svg>
);
export const IconUp = (p: IconProps) => (
  <Svg {...p}><path d="m6 15 6-6 6 6" /></Svg>
);
export const IconDown = (p: IconProps) => (
  <Svg {...p}><path d="m6 9 6 6 6-6" /></Svg>
);
export const IconClap = (p: IconProps) => (
  <Svg {...p}><path d="M7 11V6a1.5 1.5 0 0 1 3 0v5M10 10V4.5a1.5 1.5 0 0 1 3 0V10M13 10V6a1.5 1.5 0 0 1 3 0v6c0 4-2.5 7-6 7s-5-2.5-5-6v-2a1.5 1.5 0 0 1 2 0" /></Svg>
);
export const IconHeart = (p: IconProps) => (
  <Svg {...p}><path d="M12 20s-7-4.4-9-8.5C1.5 8 3.5 4.5 7 4.5c2 0 3.7 1.1 5 2.7 1.3-1.6 3-2.7 5-2.7 3.5 0 5.5 3.5 4 7-2 4.1-9 8.5-9 8.5z" /></Svg>
);
export const IconHeartFilled = (p: IconProps) => (
  <Svg {...p}><path d="M12 20s-7-4.4-9-8.5C1.5 8 3.5 4.5 7 4.5c2 0 3.7 1.1 5 2.7 1.3-1.6 3-2.7 5-2.7 3.5 0 5.5 3.5 4 7-2 4.1-9 8.5-9 8.5z" fill="currentColor" stroke="none" /></Svg>
);
export const IconRefresh = (p: IconProps) => (
  <Svg {...p}><path d="M21 12a9 9 0 0 1-15.4 6.4L3 16M3 12a9 9 0 0 1 15.4-6.4L21 8" /><path d="M3 21v-5h5M21 3v5h-5" /></Svg>
);
export const IconSliders = (p: IconProps) => (
  <Svg {...p}><path d="M4 7h10M18 7h2M4 17h4M12 17h8M4 12h16" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></Svg>
);
export const IconFlame = (p: IconProps) => (
  <Svg {...p}><path d="M12 3s4.5 4.2 4.5 8.5a4.5 4.5 0 1 1-9 0c0-1.9.9-3.6 2-5 .3 1.4 1.2 2 1.2 2s.3-3.2 1.3-5.5z" /></Svg>
);
export const IconMusic = (p: IconProps) => (
  <Svg {...p}><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></Svg>
);
export const IconAward = (p: IconProps) => (
  <Svg {...p}><circle cx="12" cy="9" r="5.5" /><path d="M9 14.5 7.5 21l4.5-2.5L16.5 21 15 14.5" /></Svg>
);
export const IconExternal = (p: IconProps) => (
  <Svg {...p}><path d="M14 4h6v6M20 4 10 14M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></Svg>
);
export const IconQr = (p: IconProps) => (
  <Svg {...p}><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3h-3zM20 14v3M14 20h6M20 20h1" /></Svg>
);
export const IconUsers = (p: IconProps) => (
  <Svg {...p}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 19a6.5 6.5 0 0 1 13 0M16 11a3 3 0 1 0 0-6M18 19a5 5 0 0 0-2.5-4.3" /></Svg>
);
export const IconMonitor = (p: IconProps) => (
  <Svg {...p}><rect x="2" y="4" width="20" height="13" rx="2" /><path d="M8 20h8M12 17v3" /></Svg>
);
export const IconCoffee = (p: IconProps) => (
  <Svg {...p}><path d="M17 8h1.5a2.5 2.5 0 0 1 0 5H17" /><path d="M4 8h13v6a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8Z" /><path d="M8 4v1.5M12 4v1.5" /></Svg>
);
export const IconStar = (p: IconProps) => (
  <Svg {...p}><polygon points="12 3.5 14.8 9.1 21 10 16.5 14.4 17.6 20.6 12 17.7 6.4 20.6 7.5 14.4 3 10 9.2 9.1 12 3.5" /></Svg>
);
export const IconVolume = (p: IconProps) => (
  <Svg {...p}><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" /><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a9.5 9.5 0 0 1 0 14" /></Svg>
);
export const IconVolumeMute = (p: IconProps) => (
  <Svg {...p}><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" /><path d="m22 9-6 6M16 9l6 6" /></Svg>
);
export const IconMaximize = (p: IconProps) => (
  <Svg {...p}><path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3" /></Svg>
);
export const IconMinimize = (p: IconProps) => (
  <Svg {...p}><path d="M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3" /></Svg>
);
export const IconRewind10 = (p: IconProps) => (
  <Svg {...p}><path d="M11 6 5 12l6 6" /><path d="M19 6l-6 6 6 6" /></Svg>
);
export const IconForward10 = (p: IconProps) => (
  <Svg {...p}><path d="m5 6 6 6-6 6" /><path d="m13 6 6 6-6 6" /></Svg>
);
export const IconPin = (p: IconProps) => (
  <Svg {...p}><path d="M12 17v5M9 10.8V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v5.8l2 3.2v1H7v-1l2-3.2Z" /></Svg>
);
export const IconPinFilled = (p: IconProps) => (
  <Svg {...p}><path d="M12 17v5" /><path d="M9 10.8V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v5.8l2 3.2v1H7v-1l2-3.2Z" fill="currentColor" stroke="none" /></Svg>
);
