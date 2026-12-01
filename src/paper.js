// Rice paper: the visible texture, plus noise maps the ink uses to soak into the fibers.

const PAPER_COLOR = "#eee4cd";

// Draws a warm rice-paper texture at device-pixel size.
export function createPaperCanvas(width, height, random = Math.random) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = PAPER_COLOR;
  ctx.fillRect(0, 0, width, height);

  // Soft mottling, as if the sheet absorbed moisture unevenly.
  for (let i = 0; i < (width * height) / 40000; i++) {
    const x = random() * width;
    const y = random() * height;
    const r = 60 + random() * 220;
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, r);
    const tint = random() < 0.5 ? "255, 250, 238" : "196, 178, 140";
    gradient.addColorStop(0, `rgba(${tint}, 0.07)`);
    gradient.addColorStop(1, `rgba(${tint}, 0)`);
    ctx.fillStyle = gradient;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Long, thin fibers.
  ctx.lineCap = "round";
  for (let i = 0; i < (width * height) / 1800; i++) {
    const x = random() * width;
    const y = random() * height;
    const angle = random() * Math.PI * 2;
    const length = 6 + random() * 40;
    const bend = (random() - 0.5) * length * 0.6;
    ctx.strokeStyle =
      random() < 0.6
        ? `rgba(255, 252, 244, ${0.25 + random() * 0.35})`
        : `rgba(150, 128, 92, ${0.06 + random() * 0.1})`;
    ctx.lineWidth = 0.4 + random() * 1.1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + (Math.cos(angle) * length) / 2 - Math.sin(angle) * bend,
      y + (Math.sin(angle) * length) / 2 + Math.cos(angle) * bend,
      x + Math.cos(angle) * length,
      y + Math.sin(angle) * length,
    );
    ctx.stroke();
  }

  // Fine grain.
  const image = ctx.getImageData(0, 0, width, height);
  for (let i = 0; i < image.data.length; i += 4) {
    const grain = (random() - 0.5) * 10;
    image.data[i] += grain;
    image.data[i + 1] += grain;
    image.data[i + 2] += grain;
  }
  ctx.putImageData(image, 0, 0);

  // Slightly darker edges, like an old sheet.
  const vignette = ctx.createRadialGradient(
    width / 2,
    height / 2,
    Math.min(width, height) * 0.35,
    width / 2,
    height / 2,
    Math.max(width, height) * 0.75,
  );
  vignette.addColorStop(0, "rgba(120, 95, 55, 0)");
  vignette.addColorStop(1, "rgba(120, 95, 55, 0.14)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);
  return canvas;
}

// Noise maps in ink-field pixels. They are fixed to the paper, so a blot's edge
// looks the same every time ink lands on the same spot.
//  wobble: smooth -1..1, moves blot edges in and out
//  fiber:  0..1 streaks, where ink feathers out and stains collect
//  grain:  -1..1 per pixel, uneven density inside a blot
export function createFieldNoise(width, height, random = Math.random) {
  const wobble = new Float32Array(width * height);
  const coarse = valueNoise(width, height, 7, random);
  const fine = valueNoise(width, height, 2.5, random);
  for (let i = 0; i < wobble.length; i++) wobble[i] = coarse[i] * 0.7 + fine[i] * 0.3;

  const grain = new Float32Array(width * height);
  for (let i = 0; i < grain.length; i++) grain[i] = random() * 2 - 1;

  const fiber = new Float32Array(width * height);
  for (let n = 0; n < (width * height) / 25; n++) {
    let x = random() * width;
    let y = random() * height;
    const angle = random() * Math.PI * 2;
    const length = 5 + random() * 14;
    const strength = 0.3 + random() * 0.7;
    for (let t = 0; t < length; t += 0.5) {
      x += Math.cos(angle) * 0.5;
      y += Math.sin(angle) * 0.5;
      const i = (((Math.floor(y) % height) + height) % height) * width;
      const j = i + (((Math.floor(x) % width) + width) % width);
      fiber[j] = Math.min(1, fiber[j] + strength * 0.5);
    }
  }
  return { wobble, fiber, grain };
}

// Smoothly interpolated random values between -1 and 1, one lattice point every `spacing` pixels.
function valueNoise(width, height, spacing, random) {
  const gridWidth = Math.ceil(width / spacing) + 2;
  const gridHeight = Math.ceil(height / spacing) + 2;
  const grid = Float32Array.from({ length: gridWidth * gridHeight }, () => random() * 2 - 1);
  const result = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const gy = y / spacing;
    const y0 = Math.floor(gy);
    const ty = smooth(gy - y0);
    for (let x = 0; x < width; x++) {
      const gx = x / spacing;
      const x0 = Math.floor(gx);
      const tx = smooth(gx - x0);
      const top = lerp(grid[y0 * gridWidth + x0], grid[y0 * gridWidth + x0 + 1], tx);
      const bottom = lerp(grid[(y0 + 1) * gridWidth + x0], grid[(y0 + 1) * gridWidth + x0 + 1], tx);
      result[y * width + x] = lerp(top, bottom, ty);
    }
  }
  return result;
}

const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
