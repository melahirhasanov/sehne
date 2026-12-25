/**
 * Saytın təhlükəsizlik siyasəti: skript, şəkil və qoşulma yalnız öz ünvanımızdan.
 * Skriptdə 'unsafe-inline' qalır: nonce hər səhifəni hər dəfə yenidən yığdırardı. Xarici skript yenə işləmir.
 */
export function contentPolicy(livekit?: string): string {
  // LiveKit həm wss, həm https ilə yoxlanır.
  const video = livekit ? [livekit, livekit.replace(/^ws/, 'http')].map((url) => new URL(url).origin === 'null' ? url.replace(/\/+$/, '') : new URL(url).origin) : [];
  // LiveKit Cloud brauzeri ən yaxın regionun ayrıca ünvanına göndərir.
  if (livekit && new URL(livekit).hostname.endsWith('.livekit.cloud')) video.push('wss://*.livekit.cloud', 'https://*.livekit.cloud');
  return Object.entries({
    'default-src': ["'self'"],
    'script-src': ["'self'", "'unsafe-inline'", "'wasm-unsafe-eval'"],
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:', 'blob:'],
    'font-src': ["'self'", 'data:'],
    'media-src': ["'self'", 'blob:', 'mediastream:'],
    'connect-src': ["'self'", 'data:', 'blob:', ...video],
    'worker-src': ["'self'", 'blob:'],
    'frame-src': ['https://www.openstreetmap.org', 'https://www.youtube-nocookie.com'],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
  }).map(([name, values]) => `${name} ${values.join(' ')}`).join('; ');
}
