const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const OUT_DIR = path.join(__dirname, '..', 'src', 'public', 'img');
if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR, { recursive: true });

const PALETTES = [
  { bg: '#1e1b4b', shapes: '#6366f1' },
  { bg: '#1e1338', shapes: '#8b5cf6' },
  { bg: '#1a1028', shapes: '#ec4899' },
  { bg: '#1c1508', shapes: '#f59e0b' },
  { bg: '#0a1f0f', shapes: '#22c55e' },
  { bg: '#0a1a1e', shapes: '#06b6d4' },
  { bg: '#1f0a0a', shapes: '#ef4444' },
  { bg: '#0a1428', shapes: '#3b82f6' },
  { bg: '#0a1918', shapes: '#14b8a6' },
  { bg: '#1c0f05', shapes: '#f97316' },
  { bg: '#1a0f28', shapes: '#a855f7' },
  { bg: '#141c05', shapes: '#84cc16' },
  { bg: '#1f050f', shapes: '#e11d48' },
  { bg: '#051520', shapes: '#0ea5e9' },
  { bg: '#1c0828', shapes: '#d946ef' },
];

function seededRandom(seed) {
  let s = seed;
  return function() {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
}

function hexToRgba(hex, alpha) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

async function generateImage(index) {
  const { bg, shapes } = PALETTES[index];
  const rand = seededRandom(index * 7919 + 42);
  const W = 280, H = 200;

  let svgShapes = '';

  for (let j = 0; j < 8; j++) {
    const opacity = (0.15 + rand() * 0.3).toFixed(2);
    const shape = Math.floor(rand() * 3);
    const x = Math.floor(rand() * W);
    const y = Math.floor(rand() * H);
    const size = Math.floor(20 + rand() * 80);

    if (shape === 0) {
      svgShapes += `<circle cx="${x}" cy="${y}" r="${size / 2}" fill="${hexToRgba(shapes, opacity)}"/>`;
    } else if (shape === 1) {
      svgShapes += `<rect x="${x - size / 2}" y="${y - size / 3}" width="${size}" height="${size * 0.6}" rx="4" fill="${hexToRgba(shapes, opacity)}"/>`;
    } else {
      const x1 = x, y1 = y - size / 2;
      const x2 = x + size / 2, y2 = y + size / 2;
      const x3 = x - size / 2, y3 = y + size / 2;
      svgShapes += `<polygon points="${x1},${y1} ${x2},${y2} ${x3},${y3}" fill="${hexToRgba(shapes, opacity)}"/>`;
    }
  }

  for (let j = 0; j < 3; j++) {
    const x1 = Math.floor(rand() * W);
    const y1 = Math.floor(rand() * H);
    const x2 = Math.floor(rand() * W);
    const y2 = Math.floor(rand() * H);
    svgShapes += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${hexToRgba(shapes, 0.3)}" stroke-width="2"/>`;
  }

  const svg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
    <rect width="${W}" height="${H}" fill="${bg}"/>
    ${svgShapes}
  </svg>`;

  const outPath = path.join(OUT_DIR, `result-${index}.png`);
  await sharp(Buffer.from(svg)).png().toFile(outPath);
  const stats = fs.statSync(outPath);
  console.log(`Generated result-${index}.png (${stats.size} bytes)`);
}

async function main() {
  for (let i = 0; i < 15; i++) {
    await generateImage(i);
  }

  console.log('Done!');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
