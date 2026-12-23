import express from 'express';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;
const HOST = '0.0.0.0';
const BASE_URL = (process.env.APP_URL || 'https://vibe-naz.ai.studio').replace(/\/+$/, '');
const LAST_MODIFIED = new Date().toISOString().split('T')[0];

app.disable('x-powered-by');

// Canonical route SEO metadata
const ROUTE_SEO = {
  '/': {
    gameId: null,
    theme: 'menu',
    title: 'VIBE — Party Games & Icebreaker Frequencies',
    description: 'Select your frequency on VIBE. Play BYPASS, Do or Drink, Never Have I Ever, and Would You Rather in a sleek, zero-repeat party card hub.',
    name: 'VIBE',
    category: 'Party Game Hub',
    changefreq: 'weekly',
    priority: '1.0'
  },
  '/bypass': {
    gameId: 'bypass',
    theme: 'bypass',
    title: 'BYPASS — Deep & Chaotic Truths | VIBE',
    description: 'Skip the small talk with BYPASS on VIBE. Draw 100 deep, revealing, and chaotic truth prompts with zero repeats until the deck finishes.',
    name: 'BYPASS',
    category: 'Truth Party Game',
    sampleText: 'Skip the small talk. Deep, revealing, and chaotic truths.',
    changefreq: 'monthly',
    priority: '0.9'
  },
  '/do-or-drink': {
    gameId: 'dare',
    theme: 'dare',
    title: 'Do or Drink — Party Dares & Forfeits | VIBE',
    description: 'Play Do or Drink on VIBE with brutal party dares, chaotic forfeits, and custom group rules. Powered by a zero-repeat Fisher-Yates deck.',
    name: 'Do or Drink',
    category: 'Dare & Forfeit Party Game',
    sampleText: 'Brutal dares and chaotic actions. Drink responsibly.',
    changefreq: 'monthly',
    priority: '0.9'
  },
  '/never-have-i-ever': {
    gameId: 'never',
    theme: 'never',
    title: 'Never Have I Ever — Party Confession Game | VIBE',
    description: 'Expose your past in Never Have I Ever on VIBE. Reveal wild stories and shared confessions from a curated, non-repeating party deck.',
    name: 'Never Have I Ever',
    category: 'Confession Party Game',
    sampleText: 'Expose your past. The ultimate confession game.',
    changefreq: 'monthly',
    priority: '0.9'
  },
  '/would-you-rather': {
    gameId: 'rather',
    theme: 'rather',
    title: 'Would You Rather — Impossible Choices | VIBE',
    description: 'Spark heated debates with Would You Rather on VIBE. Face impossible dilemmas and mind-bending choices designed for unforgettable nights.',
    name: 'Would You Rather',
    category: 'Dilemma Party Game',
    sampleText: 'Impossible dilemmas and mind-bending choices.',
    changefreq: 'monthly',
    priority: '0.9'
  }
};

// Legacy / short alias 301 redirects
const REDIRECTS = {
  '/index.html': '/',
  '/home': '/',
  '/dare': '/do-or-drink',
  '/never': '/never-have-i-ever',
  '/rather': '/would-you-rather'
};

// Safe allowlist of static files served from root
const STATIC_ASSETS = {
  '/favicon.ico': { file: 'favicon.ico', type: 'image/x-icon', cache: 'public, max-age=31536000, immutable' },
  '/favicon-16x16.png': { file: 'favicon-16x16.png', type: 'image/png', cache: 'public, max-age=31536000, immutable' },
  '/favicon-32x32.png': { file: 'favicon-32x32.png', type: 'image/png', cache: 'public, max-age=31536000, immutable' },
  '/apple-touch-icon.png': { file: 'apple-touch-icon.png', type: 'image/png', cache: 'public, max-age=31536000, immutable' },
  '/android-chrome-192x192.png': { file: 'android-chrome-192x192.png', type: 'image/png', cache: 'public, max-age=31536000, immutable' },
  '/android-chrome-512x512.png': { file: 'android-chrome-512x512.png', type: 'image/png', cache: 'public, max-age=31536000, immutable' },
  '/og-image.jpg': { file: 'og-image.jpg', type: 'image/jpeg', cache: 'public, max-age=604800' },
  '/site.webmanifest': { file: 'site.webmanifest', type: 'application/manifest+json; charset=utf-8', cache: 'public, max-age=86400' }
};

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function sendCompressed(req, res, content, contentType, statusCode = 200, cacheControl = 'public, max-age=0, must-revalidate') {
  const buffer = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
  const acceptEncoding = String(req.headers['accept-encoding'] || '');

  res.status(statusCode);
  res.setHeader('Content-Type', contentType);
  res.setHeader('Cache-Control', cacheControl);
  res.setHeader('Vary', 'Accept-Encoding');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

  if (buffer.length > 512 && acceptEncoding.includes('br')) {
    zlib.brotliCompress(buffer, (err, compressed) => {
      if (err) return res.send(buffer);
      res.setHeader('Content-Encoding', 'br');
      res.send(compressed);
    });
    return;
  }

  if (buffer.length > 512 && acceptEncoding.includes('gzip')) {
    zlib.gzip(buffer, (err, compressed) => {
      if (err) return res.send(buffer);
      res.setHeader('Content-Encoding', 'gzip');
      res.send(compressed);
    });
    return;
  }

  res.send(buffer);
}

function buildStructuredData(routePath, meta) {
  const canonicalUrl = `${BASE_URL}${routePath === '/' ? '/' : routePath}`;
  const ogImageUrl = `${BASE_URL}/og-image.jpg`;

  if (routePath === '/') {
    const graph = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebSite',
          '@id': `${BASE_URL}/#website`,
          'url': `${BASE_URL}/`,
          'name': 'VIBE',
          'description': meta.description,
          'inLanguage': 'en'
        },
        {
          '@type': 'WebApplication',
          '@id': `${BASE_URL}/#webapp`,
          'name': 'VIBE',
          'url': `${BASE_URL}/`,
          'description': meta.description,
          'applicationCategory': 'GameApplication',
          'operatingSystem': 'Any',
          'browserRequirements': 'Requires JavaScript. Compatible with desktop, mobile, and smart TV browsers.',
          'image': ogImageUrl,
          'isAccessibleForFree': true,
          'offers': {
            '@type': 'Offer',
            'price': '0',
            'priceCurrency': 'USD'
          },
          'inLanguage': 'en'
        },
        {
          '@type': 'ItemList',
          'name': 'VIBE Game Frequencies',
          'itemListElement': [
            { '@type': 'ListItem', 'position': 1, 'name': 'BYPASS', 'url': `${BASE_URL}/bypass` },
            { '@type': 'ListItem', 'position': 2, 'name': 'Do or Drink', 'url': `${BASE_URL}/do-or-drink` },
            { '@type': 'ListItem', 'position': 3, 'name': 'Never Have I Ever', 'url': `${BASE_URL}/never-have-i-ever` },
            { '@type': 'ListItem', 'position': 4, 'name': 'Would You Rather', 'url': `${BASE_URL}/would-you-rather` }
          ]
        }
      ]
    };
    return JSON.stringify(graph).replace(/<\//g, '<\\/');
  }

  const graph = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebApplication',
        '@id': `${canonicalUrl}#game`,
        'name': `${meta.name} — VIBE`,
        'url': canonicalUrl,
        'description': meta.description,
        'applicationCategory': 'GameApplication',
        'genre': meta.category,
        'operatingSystem': 'Any',
        'image': ogImageUrl,
        'isAccessibleForFree': true,
        'isPartOf': { '@id': `${BASE_URL}/#website` },
        'offers': {
          '@type': 'Offer',
          'price': '0',
          'priceCurrency': 'USD'
        },
        'inLanguage': 'en'
      },
      {
        '@type': 'BreadcrumbList',
        'itemListElement': [
          { '@type': 'ListItem', 'position': 1, 'name': 'VIBE', 'item': `${BASE_URL}/` },
          { '@type': 'ListItem', 'position': 2, 'name': meta.name, 'item': canonicalUrl }
        ]
      }
    ]
  };
  return JSON.stringify(graph).replace(/<\//g, '<\\/');
}

function buildSeoHead(routePath, meta) {
  const canonicalUrl = `${BASE_URL}${routePath === '/' ? '/' : routePath}`;
  const ogImageUrl = `${BASE_URL}/og-image.jpg`;
  const titleEsc = escapeHtml(meta.title);
  const descEsc = escapeHtml(meta.description);
  const verificationMeta = process.env.GOOGLE_SITE_VERIFICATION
    ? `\n    <meta name="google-site-verification" content="${escapeHtml(process.env.GOOGLE_SITE_VERIFICATION)}">`
    : '';

  return `<title>${titleEsc}</title>
    <meta name="description" content="${descEsc}">
    <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1">${verificationMeta}
    <link rel="canonical" href="${canonicalUrl}">
    <meta property="og:type" content="website">
    <meta property="og:site_name" content="VIBE">
    <meta property="og:locale" content="en_US">
    <meta property="og:url" content="${canonicalUrl}">
    <meta property="og:title" content="${titleEsc}">
    <meta property="og:description" content="${descEsc}">
    <meta property="og:image" content="${ogImageUrl}">
    <meta property="og:image:secure_url" content="${ogImageUrl}">
    <meta property="og:image:type" content="image/jpeg">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta property="og:image:alt" content="VIBE — Select your frequency minimalist party game hub">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${titleEsc}">
    <meta name="twitter:description" content="${descEsc}">
    <meta name="twitter:image" content="${ogImageUrl}">
    <meta name="twitter:image:alt" content="VIBE — Select your frequency minimalist party game hub">
    <script type="application/ld+json">${buildStructuredData(routePath, meta)}</script>`;
}

let cachedTemplate = null;
let cachedMtimeMs = 0;

function getTemplate() {
  const indexPath = path.join(__dirname, 'index.html');
  const stats = fs.statSync(indexPath);
  if (!cachedTemplate || stats.mtimeMs !== cachedMtimeMs) {
    cachedTemplate = fs.readFileSync(indexPath, 'utf8');
    cachedMtimeMs = stats.mtimeMs;
  }
  return cachedTemplate;
}

function renderRouteHtml(routePath) {
  const meta = ROUTE_SEO[routePath];
  let html = getTemplate();

  const seoHead = buildSeoHead(routePath, meta);
  html = html.replace('<!-- SEO_HEAD_PLACEHOLDER -->', seoHead);

  if (meta.gameId) {
    html = html
      .replace('<body class="theme-menu">', `<body class="theme-${meta.theme}" data-initial-game="${meta.gameId}">`)
      .replace('id="btn-home" aria-label="Home" style="display: none;"', 'id="btn-home" aria-label="Home" style="display: flex;"')
      .replace('<section id="view-menu" class="view active"', '<section id="view-menu" class="view" style="display: none;"')
      .replace('<section id="view-game" class="view"', '<section id="view-game" class="view active" style="display: flex;"')
      .replace('id="game-title-display">Game Title<', `id="game-title-display">${escapeHtml(meta.name)}<`)
      .replace('id="question-display">Loading...<', `id="question-display">${escapeHtml(meta.sampleText)}<`);

    if (meta.gameId === 'dare') {
      html = html.replace('class="safety-disclaimer" id="safety-text"', 'class="safety-disclaimer visible" id="safety-text"');
    }
  }

  return html;
}

function build404Html() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
    <title>404 — Frequency Not Found | VIBE</title>
    <meta name="description" content="This frequency could not be found on VIBE. Return to the main hub to select your party game.">
    <meta name="robots" content="noindex, follow">
    <meta name="theme-color" content="#fcfcfd" media="(prefers-color-scheme: light)">
    <meta name="theme-color" content="#050505" media="(prefers-color-scheme: dark)">
    <link rel="icon" type="image/x-icon" href="/favicon.ico">
    <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">
    <link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap">
    <style>
        :root {
            --bg-base: #fcfcfd;
            --text-primary: #09090b;
            --text-secondary: #71717a;
            --glass-bg: rgba(255, 255, 255, 0.7);
            --glass-border: rgba(0, 0, 0, 0.04);
            --glass-shadow: 0 32px 64px -12px rgba(0, 0, 0, 0.08);
            --btn-primary-bg: #09090b;
            --btn-primary-text: #ffffff;
            --blob-1: rgba(255, 100, 150, 0.4);
            --blob-2: rgba(100, 50, 255, 0.3);
            --blob-3: rgba(0, 200, 255, 0.4);
        }
        @media (prefers-color-scheme: dark) {
            :root {
                --bg-base: #050505;
                --text-primary: #fafafa;
                --text-secondary: #a1a1aa;
                --glass-bg: rgba(20, 20, 20, 0.5);
                --glass-border: rgba(255, 255, 255, 0.06);
                --glass-shadow: 0 32px 64px -12px rgba(0, 0, 0, 0.5);
                --btn-primary-bg: #fafafa;
                --btn-primary-text: #050505;
                --blob-1: rgba(120, 30, 200, 0.25);
                --blob-2: rgba(30, 60, 200, 0.25);
                --blob-3: rgba(20, 150, 180, 0.2);
            }
        }
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body {
            font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
            background-color: var(--bg-base);
            color: var(--text-primary);
            min-height: 100vh;
            display: flex;
            flex-direction: column;
            overflow-x: hidden;
        }
        .background-container {
            position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; z-index: -1; overflow: hidden; background: var(--bg-base);
        }
        .blob { position: absolute; border-radius: 50%; filter: blur(100px); opacity: 0.7; }
        .blob-1 { top: -10%; left: -10%; width: 50vw; height: 50vw; background: var(--blob-1); }
        .blob-2 { bottom: -20%; right: -10%; width: 60vw; height: 60vw; background: var(--blob-2); }
        .blob-3 { top: 40%; left: 40%; width: 40vw; height: 40vw; background: var(--blob-3); }
        header { display: flex; justify-content: space-between; align-items: center; padding: 2rem 2.5rem; position: relative; z-index: 10; }
        .brand {
            font-size: 1.25rem; font-weight: 800; letter-spacing: 0.25em; text-transform: uppercase;
            background: linear-gradient(135deg, var(--text-primary), var(--text-secondary));
            -webkit-background-clip: text; -webkit-text-fill-color: transparent; text-decoration: none;
        }
        main { flex: 1; display: flex; align-items: center; justify-content: center; padding: 1.5rem; position: relative; z-index: 10; }
        .play-card {
            background: linear-gradient(145deg, var(--glass-bg), transparent);
            backdrop-filter: blur(32px); -webkit-backdrop-filter: blur(32px);
            border: 1px solid var(--glass-border); border-radius: 32px; box-shadow: var(--glass-shadow);
            width: 100%; max-width: 640px; padding: 4rem 3rem; text-align: center;
        }
        h1 { font-size: 3.5rem; font-weight: 800; letter-spacing: -0.04em; margin-bottom: 0.75rem; line-height: 1.1; }
        .subtitle { font-size: 1.125rem; color: var(--text-secondary); margin-bottom: 2.5rem; font-weight: 500; }
        .btn {
            appearance: none; border: none; background: var(--btn-primary-bg); color: var(--btn-primary-text);
            font-family: inherit; font-size: 1.125rem; font-weight: 600; padding: 1.25rem 2.5rem;
            border-radius: 100px; text-decoration: none; display: inline-block; transition: transform 0.3s ease;
        }
        .btn:hover { transform: translateY(-3px) scale(1.02); }
        @media (max-width: 768px) {
            h1 { font-size: 2.75rem; }
            .play-card { padding: 3rem 1.5rem; border-radius: 24px; }
            header { padding: 1.5rem; }
        }
    </style>
</head>
<body>
    <div class="background-container" aria-hidden="true">
        <div class="blob blob-1"></div>
        <div class="blob blob-2"></div>
        <div class="blob blob-3"></div>
    </div>
    <header>
        <a href="/" class="brand" aria-label="VIBE Home">VIBE</a>
    </header>
    <main>
        <section class="play-card" aria-label="Page not found">
            <h1>404</h1>
            <p class="subtitle">This frequency does not exist.</p>
            <a href="/" class="btn">Back to Menu</a>
        </section>
    </main>
</body>
</html>`;
}

// Robots.txt
app.get('/robots.txt', (req, res) => {
  const robots = `User-agent: *
Allow: /

Sitemap: ${BASE_URL}/sitemap.xml
`;
  sendCompressed(req, res, robots, 'text/plain; charset=utf-8', 200, 'public, max-age=3600');
});

// Downloadable archive of site code and assets (excluded from indexing)
app.get('/vibe-site.zip', (req, res) => {
  const zipPath = '/tmp/vibe-site.zip';
  const files = [
    'index.html', 'server.js', 'package.json', 'metadata.json', '.env.example',
    'README.md', 'robots.txt', 'sitemap.xml', 'site.webmanifest', 'og-image.jpg',
    'android-chrome-192x192.png', 'android-chrome-512x512.png', 'apple-touch-icon.png',
    'favicon-16x16.png', 'favicon-32x32.png', 'favicon.ico'
  ].filter((f) => fs.existsSync(path.join(__dirname, f)));

  try {
    if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
    execFileSync('python3', ['-m', 'zipfile', '-c', zipPath, ...files], { cwd: __dirname });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="vibe-site.zip"');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    return res.sendFile(zipPath);
  } catch (err) {
    console.error('Failed to build archive:', err);
    return res.status(500).send('Unable to generate archive');
  }
});

// XML Sitemap
app.get('/sitemap.xml', (req, res) => {
  const urls = Object.entries(ROUTE_SEO).map(([routePath, meta]) => {
    const loc = `${BASE_URL}${routePath === '/' ? '/' : routePath}`;
    return `  <url>
    <loc>${loc}</loc>
    <lastmod>${LAST_MODIFIED}</lastmod>
    <changefreq>${meta.changefreq}</changefreq>
    <priority>${meta.priority}</priority>
    <image:image>
      <image:loc>${BASE_URL}/og-image.jpg</image:loc>
      <image:title>${escapeHtml(meta.title)}</image:title>
    </image:image>
  </url>`;
  }).join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urls}
</urlset>
`;
  sendCompressed(req, res, xml, 'application/xml; charset=utf-8', 200, 'public, max-age=3600');
});

// Redirect normalization & static/canonical route handling
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return next();
  }

  const rawPath = req.path;
  const queryIndex = req.originalUrl.indexOf('?');
  const queryString = queryIndex !== -1 ? req.originalUrl.slice(queryIndex) : '';

  // Serve allowlisted static assets directly
  if (STATIC_ASSETS[rawPath]) {
    const asset = STATIC_ASSETS[rawPath];
    const fullPath = path.join(__dirname, asset.file);
    if (fs.existsSync(fullPath)) {
      res.setHeader('Content-Type', asset.type);
      res.setHeader('Cache-Control', asset.cache);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (asset.type.startsWith('text/') || asset.type.includes('manifest') || asset.type.includes('json')) {
        return sendCompressed(req, res, fs.readFileSync(fullPath), asset.type, 200, asset.cache);
      }
      return res.sendFile(fullPath);
    }
  }

  // Strip trailing slashes on non-root paths via 301
  if (rawPath.length > 1 && rawPath.endsWith('/')) {
    const trimmed = rawPath.replace(/\/+$/, '') || '/';
    return res.redirect(301, `${trimmed.toLowerCase()}${queryString}`);
  }

  const lowerPath = rawPath.toLowerCase();

  // Redirect uppercase variants to lowercase canonical paths via 301
  if (rawPath !== lowerPath && (ROUTE_SEO[lowerPath] || REDIRECTS[lowerPath])) {
    const target = REDIRECTS[lowerPath] || lowerPath;
    return res.redirect(301, `${target}${queryString}`);
  }

  // Legacy / alias redirects via 301
  if (REDIRECTS[lowerPath]) {
    return res.redirect(301, `${REDIRECTS[lowerPath]}${queryString}`);
  }

  // Canonical application routes
  if (ROUTE_SEO[lowerPath]) {
    const html = renderRouteHtml(lowerPath);
    return sendCompressed(req, res, html, 'text/html; charset=utf-8', 200, 'public, max-age=0, must-revalidate');
  }

  return next();
});

// 404 Handler for all unknown routes
app.use((req, res) => {
  const html = build404Html();
  res.setHeader('X-Robots-Tag', 'noindex, follow');
  return sendCompressed(req, res, html, 'text/html; charset=utf-8', 404, 'no-store');
});

app.listen(PORT, HOST, () => {
  console.log(`VIBE server running at http://${HOST}:${PORT}`);
});
