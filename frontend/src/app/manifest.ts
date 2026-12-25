import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Coram', short_name: 'Coram', start_url: '/dashboard', display: 'standalone',
    background_color: '#eef2ee', theme_color: '#10493a',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
  };
}
