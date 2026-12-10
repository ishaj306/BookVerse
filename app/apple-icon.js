import { ImageResponse } from 'next/og';
import { BrandIcon } from '@/components/BrandIcon';

export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

/** The icon iOS uses when the site is added to the home screen. */
export default function AppleIcon() {
  return new ImageResponse(<BrandIcon size={180} />, { ...size });
}
