import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const alt = 'BookVerse: every book you read is a star';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const bold = await readFile(join(process.cwd(), 'assets/fonts/CormorantGaramond-Bold.ttf'));
const italic = await readFile(join(process.cwd(), 'assets/fonts/CormorantGaramond-SemiBoldItalic.ttf'));

// A fixed little sky, so the image is the same every build.
const DUST = [[70, 60, 2], [190, 150, 3], [320, 70, 2], [460, 130, 2], [560, 40, 3], [700, 95, 2], [840, 50, 2], [60, 330, 2], [150, 450, 3], [260, 560, 2], [90, 570, 2], [1150, 210, 2], [1120, 520, 3], [980, 585, 2], [905, 330, 2]];
const STARS = [[868, 446, 10], [980, 378, 14], [1062, 478, 11], [1100, 352, 8], [958, 532, 12]];
const LINKS = [[0, 1], [1, 2], [1, 3], [2, 4], [0, 4]];

/** The share image: a pink moon, a few stars joined by threads, and the name. */
export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', position: 'relative', background: 'linear-gradient(160deg, #0a040c 0%, #170b1b 48%, #34132e 100%)', color: '#ffe9f0' }}>
        {DUST.map(([x, y, r]) => (
          <div key={`${x}-${y}`} style={{ position: 'absolute', left: x, top: y, width: r * 2, height: r * 2, borderRadius: 999, background: '#ffe9f0', opacity: 0.75 }} />
        ))}

        <div style={{ position: 'absolute', right: 96, top: 56, width: 250, height: 250, borderRadius: 999, background: 'radial-gradient(circle at 38% 34%, #fff1f5, #f9b5cb 48%, #e0709a)', boxShadow: '0 0 120px 40px rgba(247, 168, 192, 0.28)' }} />

        <svg width="1200" height="630" viewBox="0 0 1200 630" style={{ position: 'absolute', left: 0, top: 0 }}>
          {LINKS.map(([a, b]) => (
            <line key={`${a}-${b}`} x1={STARS[a][0]} y1={STARS[a][1]} x2={STARS[b][0]} y2={STARS[b][1]} stroke="#f5c2d2" strokeOpacity="0.55" strokeWidth="2" />
          ))}
          {STARS.map(([x, y, r]) => (
            <g key={`${x}-${y}`}>
              <circle cx={x} cy={y} r={r * 2.6} fill="#f7a8c0" fillOpacity="0.18" />
              <circle cx={x} cy={y} r={r} fill="#fff1f5" />
            </g>
          ))}
        </svg>

        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '0 84px', gap: 14 }}>
          <div style={{ fontFamily: 'Cormorant', fontWeight: 700, fontSize: 30, letterSpacing: 8, textTransform: 'uppercase', color: '#f7a8c0' }}>A reading universe</div>
          <div style={{ fontFamily: 'Cormorant', fontWeight: 700, fontSize: 148, lineHeight: 1, letterSpacing: -2, color: '#fff3f6' }}>BookVerse</div>
          <div style={{ display: 'flex', fontFamily: 'Cormorant', fontWeight: 700, fontSize: 54, color: '#ffe9f0' }}>
            <span>Every book you read is a</span>
            <span style={{ marginLeft: 14, fontStyle: 'italic', fontWeight: 600, color: '#f7a8c0' }}>star.</span>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: 'Cormorant', data: bold, weight: 700, style: 'normal' },
        { name: 'Cormorant', data: italic, weight: 600, style: 'italic' },
      ],
    }
  );
}
