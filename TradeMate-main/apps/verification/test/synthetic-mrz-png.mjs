import { spawnSync } from 'node:child_process';

const lines = [
  'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<<<<<<<<',
  '9876543210ZYXWVUTSRQPONMLKJHGFEDCBA<<<<<<<<<',
];

/**
 * Renders a non-personal MRZ fixture with a standard DejaVu monospaced font.
 * ImageMagick and DejaVu fonts are installed explicitly by the qualification
 * workflows; using a real font avoids qualifying OCR against hand-drawn glyphs.
 */
export function createSyntheticMrzPng() {
  const result = spawnSync('convert', [
    '-size', '1200x320', 'xc:white',
    '-font', 'DejaVu-Sans-Mono-Bold',
    '-pointsize', '32',
    '-fill', 'black',
    '-annotate', '+50+230', lines[0],
    '-annotate', '+50+272', lines[1],
    '-depth', '8',
    '-type', 'Grayscale',
    'png:-',
  ], { encoding: null, maxBuffer: 2 * 1024 * 1024 });

  if (result.error || result.status !== 0 || !Buffer.isBuffer(result.stdout) || result.stdout.length === 0) {
    throw new Error('Could not render the synthetic MRZ fixture with the qualification font.');
  }
  return result.stdout;
}
