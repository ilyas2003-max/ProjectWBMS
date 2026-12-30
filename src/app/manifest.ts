import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'DWMS', short_name: 'DWMS', description: 'Daily Work Management System',
    start_url: '/', display: 'standalone', background_color: '#ffffff', theme_color: '#171717',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
  };
}
