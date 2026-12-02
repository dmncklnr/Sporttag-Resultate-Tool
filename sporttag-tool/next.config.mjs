/** @type {import('next').NextConfig} */
const nextConfig = {
    output: 'standalone',
    experimental: {
        turbo: {
            enabled: true
        }
    },
};

export default nextConfig;
