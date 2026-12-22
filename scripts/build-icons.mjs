// Uygulama simgelerini tek çizimden üretir: node scripts/build-icons.mjs
// Çıktılar public/ içinde saklanır; derleme sırasında çalışması gerekmez.
import { writeFileSync } from 'node:fs';
import sharp from 'sharp';

const land = '#0f4332';
const depth = '#1b5d48';
const route = 'M118 392 206 236l96 68 92-176';
/** @param {{radius?: number, scale?: number}} options */
const icon = ({ radius = 0, scale = 1 } = {}) => {
  const shift = (512 - 512 * scale) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <clipPath id="k"><rect width="512" height="512" rx="${radius}"/></clipPath>
  <g clip-path="url(#k)">
    <rect width="512" height="512" fill="${land}"/>
    <g fill="none" stroke="${depth}" stroke-width="9">
      <path d="M250-20c20 110 130 90 170 190s60 120 120 130"/>
      <path d="M330-20c16 70 90 66 124 140s40 78 80 86"/>
      <path d="M160-20c24 160 150 140 200 260s110 170 200 170"/>
      <path d="M-20 300c90 10 110 60 130 120s40 90 90 110"/>
    </g>
    <g transform="translate(${shift} ${shift}) scale(${scale})">
      <path d="${route}" fill="none" stroke="#fff" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"/>
      <g fill="${land}" stroke="#fff" stroke-width="20">
        <circle cx="118" cy="392" r="31"/>
        <circle cx="206" cy="236" r="31"/>
        <circle cx="302" cy="304" r="31"/>
      </g>
      <circle cx="394" cy="128" r="50" fill="#ff8a3c" stroke="#fff" stroke-width="20"/>
    </g>
  </g>
</svg>`;
};
const badge = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="60 74 392 384">
  <path d="${route}" fill="none" stroke="#fff" stroke-width="40" stroke-linecap="round" stroke-linejoin="round"/>
  <g fill="#fff"><circle cx="118" cy="392" r="44"/><circle cx="206" cy="236" r="44"/><circle cx="302" cy="304" r="44"/><circle cx="394" cy="128" r="54"/></g>
</svg>`;
const og = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#0f4332"/>
  <g fill="none" stroke="#1b5d48" stroke-width="3">
    <path d="M640-20c60 160 260 150 330 300s130 190 260 170"/>
    <path d="M760-20c50 120 200 110 260 230s100 150 200 130"/>
    <path d="M880-20c36 76 140 84 184 172s74 104 156 86"/>
    <path d="M500-20c70 220 330 210 430 400s150 220 300 240"/>
  </g>
  <g transform="translate(700 90) scale(.92)">
    <path d="${route}" fill="none" stroke="#ff8a3c" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>
    <g fill="#0f4332" stroke="#ff8a3c" stroke-width="13"><circle cx="118" cy="392" r="27"/><circle cx="206" cy="236" r="27"/><circle cx="302" cy="304" r="27"/></g>
    <circle cx="394" cy="128" r="40" fill="#ff8a3c"/>
  </g>
  <g font-family="Segoe UI, Helvetica, Arial, sans-serif" fill="#ffffff">
    <text x="84" y="300" font-size="150" font-weight="700">Rota</text>
    <text x="90" y="376" font-size="42">Paran, planların ve evin tek yerde</text>
  </g>
</svg>`;

writeFileSync(
  'public/favicon.svg',
  icon({ radius: 112 }).replace(/\n\s*/g, ''),
);
const png = (svg, size, file) =>
  sharp(Buffer.from(svg), { density: 300 })
    .resize(size, size)
    .png({ compressionLevel: 9, palette: true })
    .toFile(`public/icons/${file}`);
await Promise.all([
  png(icon({ radius: 112 }), 192, 'icon-192.png'),
  png(icon({ radius: 112 }), 512, 'icon-512.png'),
  png(icon({ scale: 0.78 }), 192, 'maskable-192.png'),
  png(icon({ scale: 0.78 }), 512, 'maskable-512.png'),
  png(icon({ scale: 0.9 }), 180, 'apple-touch-icon.png'),
  png(badge, 96, 'badge.png'),
  sharp(Buffer.from(og))
    .resize(1200, 630)
    .png({ compressionLevel: 9, palette: true })
    .toFile('public/icons/og.png'),
]);
