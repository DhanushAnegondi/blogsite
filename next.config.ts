import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // The proxy buffers request bodies and cuts them at 10 MB; 4 images of 5 MB plus the note is about 20 MB.
  experimental: { proxyClientMaxBodySize: '21mb' },
};

export default nextConfig;
