import type { ReactNode } from "react";

/** Line pictograms on a 24px grid. They take the text colour and scale with `size`. */
const PATHS = {
  mountain: <path d="M2.5 20 9 7.5l3.8 6.5 2.2-3 6.5 9Z M7.2 11l1.8 1.6 1.7-1.9" />,
  flag: <path d="M5 21V4h12l-3 4 3 4H5" />,
  length: <path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4" />,
  slope: <path d="M3 20h18M3 20 20 7M11 20a8 8 0 0 0-1.8-5" />,
  ticket: (
    <path d="M3 8a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v2a2 2 0 0 0 0 4v2a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-2a2 2 0 0 0 0-4ZM14.5 7v2m0 2.5v1m0 2.5v2" />
  ),
  gondola: (
    <>
      <path d="M3 5.5 21 3M12 4.2V9M6 14h12" />
      <rect x="6" y="9" width="12" height="11" rx="3.5" />
    </>
  ),
  ropeway: (
    <>
      <path d="M2 6 22 3M8.5 5.1V9m7-4.9V9M4.5 14h15M12 9v5" />
      <rect x="4.5" y="9" width="15" height="11" rx="2" />
    </>
  ),
  chair: <path d="M3 4.5 21 2.5M12 3.5V10M7 10v7h10v-7M7 13.5h10M8 17v3m8-3v3" />,
  car: (
    <path d="m5 11 1.6-4.6A2 2 0 0 1 8.5 5h7a2 2 0 0 1 1.9 1.4L19 11M3 17v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4ZM6 17v2m12-2v2M7 14h.01M17 14h.01" />
  ),
  train: (
    <>
      <rect x="6" y="3" width="12" height="14" rx="3" />
      <path d="M6 11h12M9 14h.01M15 14h.01M8 21l2-4m6 4-2-4" />
    </>
  ),
  bus: (
    <>
      <rect x="4" y="4" width="16" height="13" rx="2.5" />
      <path d="M4 11h16M8 17v2.5m8-2.5v2.5M7.5 14h.01m9 0h.01" />
    </>
  ),
  camera: (
    <>
      <path d="M3.5 8H7l2-3h6l2 3h3.500V19h-17Z" />
      <circle cx="12" cy="13" r="3.2" />
    </>
  ),
  bed: <path d="M3 19V7m0 8h18v4m0-4v-2a3 3 0 0 0-3-3h-7v5M7 11.500h.01" />,
  pin: (
    <>
      <path d="M12 21s-6.5-5.5-6.5-10.500a6.5 6.5 0 0 1 13 0C18.5 15.5 12 21 12 21Z" />
      <circle cx="12" cy="10.5" r="2.2" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3a14 14 0 0 1 0 18m0-18a14 14 0 0 0 0 18" />
    </>
  ),
  snow: <path d="M12 3v18M4.2 7.500l15.6 9m0-9-15.6 9M9.5 4.5 12 7l2.5-2.500m-5 15L12 17l2.5 2.5" />,
  warning: <path d="M12 4 21.5 20h-19ZM12 10v4.500M12 17.200h.01" />,
  up: <path d="m6 15 6-6 6 6" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}
