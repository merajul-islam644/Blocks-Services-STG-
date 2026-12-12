// The app logo: identical to the favicon (self-contained fixed colors), so it
// renders exactly the same in the sidebar, login page, and browser tab — in
// every theme. The host supplies only size and centering.
export function BlocksLogo({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect width="32" height="32" rx="7" fill="#0e7c6b" />
      <rect x="6" y="6" width="9" height="9" rx="2" fill="#f2faf8" />
      <rect x="17.5" y="6" width="9" height="9" rx="2" fill="#f2faf8" opacity="0.45" />
      <rect x="6" y="17.5" width="9" height="9" rx="2" fill="#f2faf8" opacity="0.45" />
      <rect x="17.5" y="17.5" width="9" height="9" rx="2" fill="#f5c563" />
    </svg>
  );
}
