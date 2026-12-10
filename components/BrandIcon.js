/**
 * The silk bow on a night-plum tile, for the generated icons (the home-screen
 * icon and the app-manifest icons). Written for next/og, which draws a small
 * subset of HTML: every element with children needs display: flex.
 *
 * `maskable` icons are cropped to a circle or squircle by the phone, so the bow
 * is drawn smaller and the tile runs edge to edge.
 */
export function BrandIcon({ size, maskable = false }) {
  const bow = Math.round(size * (maskable ? 0.58 : 0.8));
  return (
    <div style={{ width: size, height: size, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#170a1b', borderRadius: maskable ? 0 : Math.round(size * 0.22) }}>
      <svg width={bow} height={Math.round(bow * 0.8125)} viewBox="0 0 64 52" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#F9B5CB" /><stop offset=".55" stopColor="#D8527A" /><stop offset="1" stopColor="#8E1E43" /></linearGradient>
          <linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#D8527A" /><stop offset="1" stopColor="#6E1535" /></linearGradient>
        </defs>
        <path d="M30 26C27 34 34 38 27 49L23.5 45.5 20.5 50C19 41 25 36 25 32C25 29 27 27 30 26Z" fill="url(#b)" />
        <path d="M34 26C37 34 30 38 37 49L40.5 45.5 43.5 50C45 41 39 36 39 32C39 29 37 27 34 26Z" fill="url(#b)" />
        <path d="M32 21C25 5 8-1 3 9C-1 18 8 30 22 28C27 27 30 24 32 21Z" fill="url(#a)" />
        <path d="M32 21C39 5 56-1 61 9C65 18 56 30 42 28C37 27 34 24 32 21Z" fill="url(#a)" />
        <rect x="27.5" y="15.5" width="9" height="12" rx="4" fill="url(#b)" />
      </svg>
    </div>
  );
}
