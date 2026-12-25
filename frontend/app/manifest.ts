import { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'RentPilot — Chicago student rental checks',
    short_name: 'RentPilot',
    description:
      'Review lease terms, check rental listings for warning signs, and revisit saved results.',
    start_url: '/',
    display: 'standalone',
    background_color: '#0F1B2D',
    theme_color: '#0F1B2D',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
