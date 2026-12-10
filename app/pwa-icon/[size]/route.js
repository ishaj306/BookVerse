import { ImageResponse } from 'next/og';
import { BrandIcon } from '@/components/BrandIcon';

/** /pwa-icon/192, /pwa-icon/512 and /pwa-icon/maskable, drawn once at build time. */
export function generateStaticParams() {
  return [{ size: '192' }, { size: '512' }, { size: 'maskable' }];
}

export async function GET(_request, { params }) {
  const { size } = await params;
  const maskable = size === 'maskable';
  const px = size === '192' ? 192 : 512;
  return new ImageResponse(<BrandIcon size={px} maskable={maskable} />, { width: px, height: px });
}
