// Regenerate the committed social image: node scripts/generate-social-preview.mjs
// No runtime dependency or GPU rendering is required to serve this image.
import { chromium } from '@playwright/test';
import { readFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const root = new URL('../', import.meta.url);
const regular = await readFile(new URL('public/fonts/lora/normal-latin.woff2', root));
const italic = await readFile(new URL('public/fonts/lora/italic-latin.woff2', root));
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.setContent(`<!doctype html><html lang="en"><head><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700&display=swap"><style>
    @font-face{font-family:Editorial;src:url(data:font/woff2;base64,${regular.toString('base64')})}
    @font-face{font-family:Editorial;font-style:italic;src:url(data:font/woff2;base64,${italic.toString('base64')})}
    *{box-sizing:border-box}body{margin:0;background:#f7f7ef;color:#171a1b;font-family:Arial,sans-serif}
    main{position:relative;width:1200px;height:630px;overflow:hidden;padding:42px 54px;border:1px solid #171a1b}
    header{display:flex;align-items:center;gap:16px;font-size:34px;line-height:1;font-weight:700}
    .logo{position:relative;display:grid;place-items:center;width:58px;height:58px;background:#2445eb;color:#fff;font-family:Editorial;font-style:italic;font-size:64px;line-height:.8;padding:0;font-weight:400;flex:none}
    .logo .p-glyph{transform:translate(-3px,-3px);-webkit-text-stroke:2.2px #171c19;paint-order:stroke fill}
    .logo .brand-star{position:absolute;top:2px;right:2px;font:400 26px/1 Arial,sans-serif;font-style:normal;-webkit-text-stroke:1.2px #171c19;paint-order:stroke fill}
    .brand{font-family:'Space Grotesk',Arial,sans-serif;font-weight:700;line-height:1.1;letter-spacing:-.035em;font-size:38px;color:#171a1b}.college{margin-left:auto;font-size:16px;font-weight:400;letter-spacing:2px}
    h1{position:relative;z-index:2;font:104px/1.12 Editorial;margin:108px 0 0;letter-spacing:-4px}
    h1 em{color:#2845ff;font-weight:400}p{position:relative;z-index:2;font-size:23px;margin:0;line-height:1.5}
    footer{position:absolute;bottom:34px;left:54px;right:54px;border-top:1px solid #171a1b;padding-top:20px;display:flex;justify-content:space-between;font-size:16px}
    .visual{position:absolute;right:40px;top:110px;width:480px;height:410px}
    .visual>svg{position:absolute;inset:0;width:100%;height:100%}
    .node{position:absolute;background:#fffef8;border:1.5px solid #171a1b;box-shadow:5px 5px 0 #171a1b;padding:13px 18px;font-size:17.5px;font-weight:600;letter-spacing:-.2px;z-index:2;display:flex;gap:12px;align-items:center;white-space:nowrap}
    .node-ico{width:28px;height:28px;display:grid;place-items:center;background:#e8ecff;border:1px solid #2445eb;color:#2445eb;flex:none}
    .node-ico svg{width:16px;height:16px;display:block}
    .records{top:34px;left:96px;transform:rotate(-4deg)}
    .experiences{top:172px;left:166px;transform:rotate(3deg)}
    .people{top:308px;left:54px;transform:rotate(-2.5deg)}
  </style></head><body><main>
    <header><span class="logo"><span class="p-glyph">p</span><span class="brand-star">✳</span></span><span class="brand">placd.xyz</span><span class="college">KJSCE</span></header>
    <h1>Don’t prep<br><em>in the dark.</em></h1>
    <div class="visual">
      <svg viewBox="0 0 480 410" fill="none" aria-hidden="true">
        <defs>
          <pattern id="dots" width="14" height="14" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="1.25" fill="#2445eb" opacity=".28"/>
          </pattern>
          <pattern id="hatch" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="10" stroke="#2445eb" stroke-width="1" opacity=".2"/>
          </pattern>
          <clipPath id="globeClip"><circle cx="242" cy="204" r="158"/></clipPath>
        </defs>

        <!-- Offset cobalt accent halo disc -->
        <circle cx="264" cy="220" r="144" fill="#2445eb" opacity=".1"/>
        <!-- Decorative diagonal architectural hatching crescent -->
        <circle cx="212" cy="228" r="126" fill="url(#hatch)" stroke="#2445eb" stroke-opacity=".22" stroke-dasharray="3 5"/>

        <!-- Outer compass / orbital ring with tick marks -->
        <circle cx="242" cy="204" r="186" stroke="#171a1b" stroke-width="1" stroke-dasharray="2 7" opacity=".32"/>
        <circle cx="242" cy="204" r="172" stroke="#2445eb" stroke-width="1" opacity=".22"/>
        <g stroke="#171a1b" stroke-width="1.2" opacity=".45">
          <line x1="242" y1="12" x2="242" y2="26"/>
          <line x1="242" y1="382" x2="242" y2="396"/>
          <line x1="50" y1="204" x2="64" y2="204"/>
          <line x1="420" y1="204" x2="434" y2="204"/>
        </g>

        <!-- Main paper-blue globe -->
        <circle cx="242" cy="204" r="158" fill="#eef1ff"/>
        <circle cx="242" cy="204" r="158" fill="url(#dots)"/>

        <!-- Subtle inside-globe geometry: latitude curves, rising signal bars, and arc -->
        <g clip-path="url(#globeClip)">
          <ellipse cx="242" cy="204" rx="76" ry="158" stroke="#2445eb" stroke-width="1.1" opacity=".32" transform="rotate(28 242 204)"/>
          <ellipse cx="242" cy="204" rx="76" ry="158" stroke="#2445eb" stroke-width="1.1" opacity=".28" transform="rotate(-28 242 204)"/>
          <ellipse cx="242" cy="204" rx="158" ry="52" stroke="#2445eb" stroke-width="1" opacity=".24" transform="rotate(-12 242 204)"/>
          <!-- Subtle ascending bar silhouette (placement stats nod) -->
          <g fill="#2445eb" opacity=".12">
            <rect x="116" y="294" width="22" height="72"/>
            <rect x="148" y="264" width="22" height="102"/>
            <rect x="180" y="232" width="22" height="134"/>
            <rect x="212" y="248" width="22" height="118"/>
            <rect x="244" y="198" width="22" height="168"/>
            <rect x="276" y="166" width="22" height="200"/>
            <rect x="308" y="128" width="22" height="238"/>
            <rect x="340" y="102" width="22" height="264"/>
          </g>
          <!-- Sweeping cobalt light-path through the globe -->
          <path d="M90 296 C158 286, 198 158, 368 104" stroke="#2445eb" stroke-width="2" stroke-dasharray="6 5" opacity=".55"/>
        </g>

        <!-- Crisp globe border -->
        <circle cx="242" cy="204" r="158" stroke="#2445eb" stroke-width="1.6"/>

        <!-- Tilted outer orbit ring giving depth -->
        <ellipse cx="242" cy="204" rx="204" ry="74" stroke="#171a1b" stroke-width="1.25" opacity=".26" transform="rotate(-22 242 204)"/>

        <!-- Smooth constellation curve linking the three cards -->
        <path d="M196 60 C 280 96, 306 136, 294 196 C 282 256, 214 274, 152 332" stroke="#2445eb" stroke-width="2.8" stroke-linecap="round"/>

        <!-- Anchor nodes on the constellation curve -->
        <g>
          <circle cx="196" cy="60" r="8" fill="#f7f7ef" stroke="#2445eb" stroke-width="2.4"/>
          <circle cx="196" cy="60" r="3" fill="#2445eb"/>
          <circle cx="294" cy="196" r="8" fill="#f7f7ef" stroke="#2445eb" stroke-width="2.4"/>
          <circle cx="294" cy="196" r="3" fill="#2445eb"/>
          <circle cx="152" cy="332" r="8" fill="#f7f7ef" stroke="#2445eb" stroke-width="2.4"/>
          <circle cx="152" cy="332" r="3" fill="#2445eb"/>
        </g>

        <!-- Editorial floating sparkles, crosshairs, and micro-marks -->
        <path d="M416 66 Q418 82 434 84 Q418 86 416 102 Q414 86 398 84 Q414 82 416 66 Z" fill="#2445eb"/>
        <path d="M62 110 Q63 120 73 121 Q63 122 62 132 Q61 122 51 121 Q61 120 62 110 Z" fill="#171a1b"/>
        <path d="M398 318 Q399 327 408 328 Q399 329 398 338 Q397 329 388 328 Q397 327 398 318 Z" fill="#2445eb" opacity=".85"/>
        <rect x="372" y="28" width="9" height="9" transform="rotate(45 372 28)" fill="#f7f7ef" stroke="#171a1b" stroke-width="1.4"/>
        <circle cx="48" cy="276" r="5" fill="#2445eb"/>
        <circle cx="446" cy="238" r="4" fill="#f7f7ef" stroke="#171a1b" stroke-width="1.4"/>
        <!-- Corner registration crosshairs -->
        <g stroke="#171a1b" stroke-width="1.3" opacity=".55">
          <path d="M30 46H42M36 40V52"/>
          <path d="M432 362H444M438 356V368"/>
        </g>
        <!-- Small solid cobalt dot-badge top right -->
        <circle cx="436" cy="142" r="2.5" fill="#2445eb"/>
        <circle cx="446" cy="142" r="2.5" fill="#2445eb" opacity=".5"/>
        <circle cx="456" cy="142" r="2.5" fill="#2445eb" opacity=".25"/>
      </svg>

      <div class="node records">
        <span class="node-ico"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M3 13V9M8 13V5M13 13V3"/></svg></span>
        Source-backed stats
      </div>
      <div class="node experiences">
        <span class="node-ico"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="8" cy="8" r="5.5"/><circle cx="8" cy="8" r="2"/></svg></span>
        Firsthand experiences
      </div>
      <div class="node people">
        <span class="node-ico"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M8 2v12M2 8h12M3.8 3.8l8.4 8.4M12.2 3.8l-8.4 8.4"/></svg></span>
        Alumni perspectives
      </div>
    </div>
    <footer><span>Placement intelligence. Your unfair advantage.</span><span>placd.xyz ↗</span></footer>
  </main></body></html>`);
  await page.evaluate(() => document.fonts.ready);
  await mkdir(new URL('public/social/', root), { recursive: true });
  await page.screenshot({ path: fileURLToPath(new URL('public/social/placd-preview.png', root)) });
  await page.addStyleTag({ content: '.logo .p-glyph { -webkit-text-stroke-width: 1.8px; }' });
  await page.locator('header .logo').screenshot({
    path: fileURLToPath(new URL('public/social/placd-readme-logo.png', root)),
  });
} finally {
  await browser.close();
}
