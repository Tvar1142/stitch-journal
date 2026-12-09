const symbols = 'ABCDEFGHJKLMNPQR';

export async function readPhoto(file, width, maxHeight, upscale = false) {
  const url = URL.createObjectURL(file);
  const image = new Image();
  try {
    image.src = url;
    await image.decode();
    const ratio = Math.min(width / image.width, maxHeight / image.height, upscale ? Infinity : 1);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * ratio));
    canvas.height = Math.max(1, Math.round(image.height * ratio));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function paletteFor(pixels, count) {
  let groups = [pixels];
  while (groups.length < count) {
    let selected = -1, channel = 0, best = 0;
    groups.forEach((group, index) => {
      for (let c = 0; c < 3; c++) {
        let low = 255, high = 0;
        for (const pixel of group) {
          low = Math.min(low, pixel[c]);
          high = Math.max(high, pixel[c]);
        }
        const score = (high - low) * Math.sqrt(group.length);
        if (score > best) {
          selected = index;
          channel = c;
          best = score;
        }
      }
    });
    if (selected < 0) break;
    const group = groups[selected].sort((a, b) => a[channel] - b[channel]);
    const middle = Math.floor(group.length / 2);
    groups.splice(selected, 1, group.slice(0, middle), group.slice(middle));
  }
  const colors = groups.map(group => {
    const sums = [0, 0, 0];
    for (const pixel of group) pixel.forEach((value, c) => sums[c] += value);
    return sums.map(sum => Math.round(sum / group.length)).join(',');
  });
  return [...new Set(colors)].map(color => color.split(',').map(Number));
}

function nearest(pixel, palette) {
  let index = 0, best = Infinity;
  palette.forEach((color, i) => {
    const score = 0.30 * (pixel[0] - color[0]) ** 2
      + 0.59 * (pixel[1] - color[1]) ** 2 + 0.11 * (pixel[2] - color[2]) ** 2;
    if (score < best) {
      index = i;
      best = score;
    }
  });
  return index;
}

const hex = color => '#' + color.map(value => value.toString(16).padStart(2, '0')).join('');
const luminance = ([r, g, b]) => .299 * r + .587 * g + .114 * b;

function refinePalette(pixels, initial) {
  let palette = initial;
  for (let step = 0; step < 5; step++) {
    const totals = palette.map(() => [0, 0, 0, 0]);
    for (const pixel of pixels) {
      const total = totals[nearest(pixel, palette)];
      pixel.forEach((value, c) => total[c] += value);
      total[3]++;
    }
    palette = totals.map(([r, g, b, n], i) =>
      n ? [r, g, b].map(value => Math.round(value / n)) : palette[i]);
  }
  return palette;
}

function rgbPixels(canvas) {
  const { width, height } = canvas;
  const { data } = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, width, height);
  return Array.from({ length: width * height }, (_, i) => [data[4*i], data[4*i+1], data[4*i+2]]);
}

function sampleImage(image, width, height, crop = [0, 0, image.width, image.height]) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d', { willReadFrequently: true }).drawImage(image, ...crop, 0, 0, width, height);
  return canvas;
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function focusCrop(image, focus) {
  const { width, height } = image;
  const aspect = clamp(width / height, .72, 1.38);
  let cropWidth = Math.min(width, height * aspect) * .72;
  let cropHeight = cropWidth / aspect;
  if (focus === 'full') return [0, 0, width, height];

  if (!focus) {
    const thumbnail = sampleImage(image, 32, 32);
    const pixels = rgbPixels(thumbnail);
    const mean = [0, 0, 0];
    for (const pixel of pixels) pixel.forEach((value, c) => mean[c] += value / pixels.length);

    // Compare detail and contrast to the surrounding image, with a modest center preference.
    const scores = Array.from({ length: 32 * 32 }, (_, i) => {
      const x = i % 32, y = Math.floor(i / 32);
      const pixel = pixels[i];
      const edge = Math.abs(luminance(pixel) - luminance(pixels[y * 32 + Math.min(31, x + 1)]))
        + Math.abs(luminance(pixel) - luminance(pixels[Math.min(31, y + 1) * 32 + x]));
      const contrast = Math.hypot(...pixel.map((value, c) => value - mean[c]));
      return Math.min(edge, 64) * .55 + Math.min(contrast, 140) * .22;
    });
    let best = -Infinity;
    for (let y = 8; y <= 24; y += 2) {
      for (let x = 8; x <= 24; x += 2) {
        let score = 0;
        for (let j = y - 6; j <= y + 6; j++) {
          for (let i = x - 6; i <= x + 6; i++) score += scores[j * 32 + i];
        }
        score = score / 169 - .065 * ((x - 16) ** 2 + (y - 16) ** 2);
        if (score > best) {
          best = score;
          focus = { x: x / 32, y: y / 32 };
        }
      }
    }
    if (best < 8) return [0, 0, width, height];
  } else {
    cropWidth *= .84;
    cropHeight *= .84;
  }
  return [
    clamp(focus.x * width - cropWidth / 2, 0, width - cropWidth),
    clamp(focus.y * height - cropHeight / 2, 0, height - cropHeight),
    cropWidth, cropHeight,
  ];
}

function choosePalette(pixels) {
  let selected;
  let lastError = Infinity;
  for (let count = 3; count <= 7; count++) {
    const palette = refinePalette(pixels, paletteFor([...pixels], count));
    const error = pixels.reduce((sum, pixel) => {
      const color = palette[nearest(pixel, palette)];
      return sum + pixel.reduce((distance, value, c) => distance + (value - color[c]) ** 2, 0);
    }, 0) / (pixels.length * 3);
    if (selected && error >= lastError * .94) break;
    selected = palette;
    if (Math.sqrt(error) <= 16) break;
    lastError = error;
  }
  return selected;
}

export function starterSource(image, focus) {
  const crop = focusCrop(image, focus);
  const detailSample = rgbPixels(sampleImage(image, 24, 24, crop));
  const edges = detailSample.reduce((sum, pixel, i) => (i % 24 === 0) ? sum
    : sum + Math.min(64, Math.abs(luminance(pixel) - luminance(detailSample[i - 1]))), 0) / 552;
  const budget = edges < 9 ? 850 : edges < 17 ? 1150 : 1500;
  const aspect = crop[2] / crop[3];
  const width = Math.max(1, Math.min(46, Math.floor(Math.sqrt(budget * aspect))));
  const height = Math.max(1, Math.min(46, Math.floor(Math.min(width / aspect, budget / width))));
  const source = sampleImage(image, width, height, crop);
  const palette = choosePalette(rgbPixels(source));
  const framing = {
    left: 100 * crop[0] / image.width,
    top: 100 * crop[1] / image.height,
    width: 100 * crop[2] / image.width,
    height: 100 * crop[3] / image.height,
  };
  return { source, palette, framing };
}

export function drawCross(source, chart, count, preview, paletteOverride) {
  const { width, height } = source;
  const pixels = rgbPixels(source);
  const palette = paletteOverride ?? refinePalette(pixels, paletteFor([...pixels], count));
  const assignments = pixels.map(pixel => nearest(pixel, palette));
  preview.width = width;
  preview.height = height;
  const previewCtx = preview.getContext('2d');
  const previewImage = previewCtx.createImageData(width, height);
  assignments.forEach((index, i) => previewImage.data.set([...palette[index], 255], i * 4));
  previewCtx.putImageData(previewImage, 0, 0);
  const active = [...new Set(assignments)].sort((a, b) => a - b);
  const legend = active.map((i, index) => ({ symbol: symbols[index], color: hex(palette[i]), index: i }));
  const entries = new Map(legend.map(item => [item.index, item]));
  legend.forEach(item => { item.stitches = 0; });
  assignments.forEach(index => { entries.get(index).stitches++; });
  const cell = 18, margin = 30;
  const columns = Math.max(1, Math.floor((width * cell + margin - 8) / 102));
  chart.width = Math.max(106, width * cell + margin + 2);
  chart.height = height * cell + margin + 36 + Math.ceil(legend.length / columns) * 22;
  const ctx = chart.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, chart.width, chart.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 11px monospace';
  assignments.forEach((index, i) => {
    const x = margin + i % width * cell;
    const y = margin + Math.floor(i / width) * cell;
    const { color, symbol } = entries.get(index);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, cell, cell);
    ctx.strokeStyle = '#28282850';
    ctx.strokeRect(x + .5, y + .5, cell, cell);
    ctx.fillStyle = luminance(palette[index]) < 140 ? '#fff' : '#161616';
    ctx.fillText(symbol, x + cell / 2, y + cell / 2);
  });
  ctx.strokeStyle = '#292929';
  ctx.fillStyle = '#292929';
  ctx.fillText('1', margin + cell / 2, 17);
  ctx.fillText('1', 15, margin + cell / 2);
  for (let x = 0; x <= width; x += 10) {
    const pos = margin + x * cell + .5;
    ctx.fillRect(pos, margin, 1, height * cell);
    if (x) ctx.fillText(x, pos - cell / 2, 17);
  }
  for (let y = 0; y <= height; y += 10) {
    const pos = margin + y * cell + .5;
    ctx.fillRect(margin, pos, width * cell, 1);
    if (y) ctx.fillText(y, 15, pos - cell / 2);
  }
  const center = { column: Math.ceil(width / 2), row: Math.ceil(height / 2) };
  const centerX = margin + (center.column - 1) * cell;
  const centerY = margin + (center.row - 1) * cell;
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 3;
  ctx.strokeRect(centerX + 1.5, centerY + 1.5, cell - 3, cell - 3);
  ctx.strokeStyle = '#145d94';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(centerX + 1.5, centerY + 1.5, cell - 3, cell - 3);
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#292929';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#145d94';
  ctx.fillText(`Start at row ${center.row}, column ${center.column}`, 9, height * cell + margin + 11);
  legend.forEach(({ color, symbol }, i) => {
    const x = 9 + i % columns * 102;
    const y = height * cell + margin + 29 + Math.floor(i / columns) * 22;
    ctx.fillStyle = color;
    ctx.fillRect(x, y, 13, 13);
    ctx.strokeRect(x + .5, y + .5, 13, 13);
    ctx.fillStyle = '#292929';
    ctx.textAlign = 'left';
    ctx.fillText(`${symbol} ${color}`, x + 19, y + 7);
  });
  return {
    width, height, legend, center, cell, margin,
    chartWidth: chart.width, chartHeight: chart.height,
  };
}

function smoothOutline(gray, width, height, radius) {
  const temp = new Float32Array(gray.length);
  const size = 2 * radius + 1;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sum = 0;
    for (let x = -radius; x <= radius; x++) sum += gray[row + clamp(x, 0, width - 1)];
    for (let x = 0; x < width; x++) {
      temp[row + x] = sum / size;
      sum += gray[row + Math.min(width - 1, x + radius + 1)] - gray[row + Math.max(0, x - radius)];
    }
  }
  for (let x = 0; x < width; x++) {
    let sum = 0;
    for (let y = -radius; y <= radius; y++) sum += temp[clamp(y, 0, height - 1) * width + x];
    for (let y = 0; y < height; y++) {
      gray[y * width + x] = sum / size;
      sum += temp[Math.min(height - 1, y + radius + 1) * width + x] - temp[Math.max(0, y - radius) * width + x];
    }
  }
}

function traceEdges(gray, width, height, detail) {
  const strength = new Float32Array(gray.length);
  const direction = new Int8Array(gray.length);
  const offsets = [1, width + 1, width, width - 1];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const dx = gray[i + 1] - gray[i - 1];
      const dy = gray[i + width] - gray[i - width];
      strength[i] = Math.hypot(dx, dy);
      direction[i] = (Math.round(Math.atan2(dy, dx) * 4 / Math.PI) + 4) % 4;
    }
  }
  const weak = 3.6 - 1.8 * detail;
  const strong = 13 - 6 * detail;
  const candidates = new Uint8Array(gray.length);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const offset = offsets[direction[i]];
      const value = strength[i];
      if (value >= weak && value >= strength[i - offset] && value > strength[i + offset]) {
        candidates[i] = value >= strong ? 2 : 1;
      }
    }
  }

  const edges = new Uint8Array(gray.length);
  const neighbors = [-width - 1, -width, -width + 1, -1, 1, width - 1, width, width + 1];
  const minimum = Math.max(5, Math.round(Math.max(width, height) * (.065 - .045 * detail)));
  const group = [];
  for (let i = 0; i < candidates.length; i++) {
    // Grow each contour from a strong edge through connected weaker edges.
    if (candidates[i] !== 2) continue;
    group.length = 0;
    group.push(i);
    candidates[i] = 0;
    for (let j = 0; j < group.length; j++) {
      for (const step of neighbors) {
        const next = group[j] + step;
        if (!candidates[next]) continue;
        candidates[next] = 0;
        group.push(next);
      }
    }
    if (group.length >= minimum) for (const point of group) edges[point] = 1;
  }
  return edges;
}

export function drawOutline(source, chart, detailValue) {
  const detail = clamp(detailValue, 1, 100) / 100;
  const scale = Math.min(1, 420 / Math.max(source.width, source.height));
  const width = Math.max(1, Math.round(source.width * scale));
  const height = Math.max(1, Math.round(source.height * scale));
  const working = sampleImage(source, width, height);
  const ctx = working.getContext('2d');
  const image = ctx.getImageData(0, 0, width, height);
  const gray = new Float32Array(width * height);
  for (let i = 0; i < gray.length; i++) {
    const offset = i * 4;
    gray[i] = luminance([image.data[offset], image.data[offset + 1], image.data[offset + 2]]);
  }
  const radius = Math.max(1, Math.round(Math.max(width, height) * (.009 - .006 * detail)));
  smoothOutline(gray, width, height, radius);
  smoothOutline(gray, width, height, radius);
  const edges = traceEdges(gray, width, height, detail);
  for (let i = 0; i < gray.length; i++) {
    const adjacent = edges[i - width] || edges[i + width]
      || (i % width > 0 && edges[i - 1]) || (i % width < width - 1 && edges[i + 1]);
    const tone = edges[i] ? 24 : adjacent ? 95 : 255;
    image.data.fill(tone, i * 4, i * 4 + 3);
  }
  ctx.putImageData(image, 0, 0);
  chart.width = source.width;
  chart.height = source.height;
  chart.getContext('2d').drawImage(working, 0, 0, chart.width, chart.height);
}
