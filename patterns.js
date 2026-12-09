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

export function drawCross(source, chart, count, preview) {
  const { width, height } = source;
  const { data } = source.getContext('2d').getImageData(0, 0, width, height);
  const pixels = Array.from({ length: width * height }, (_, i) => [data[4*i], data[4*i+1], data[4*i+2]]);
  const palette = refinePalette(pixels, paletteFor([...pixels], count));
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

export function drawOutline(source, chart, sensitivity) {
  const { width, height } = source;
  chart.width = width;
  chart.height = height;
  const ctx = chart.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.filter = 'blur(1.2px)';
  ctx.drawImage(source, 0, 0);
  ctx.filter = 'none';
  const image = ctx.getImageData(0, 0, width, height);
  const gray = new Float32Array(width * height);
  for (let i = 0; i < gray.length; i++) {
    const offset = i * 4;
    gray[i] = luminance([image.data[offset], image.data[offset + 1], image.data[offset + 2]]);
  }
  const cutoff = 125 - sensitivity;
  for (let i = 0; i < gray.length; i++) {
    const x = i % width, y = Math.floor(i / width);
    let tone = 255;
    if (x > 0 && y > 0 && x < width - 1 && y < height - 1) {
      const dx = gray[i + 1] - gray[i - 1];
      const dy = gray[i + width] - gray[i - width];
      if (Math.hypot(dx, dy) > cutoff * .52) tone = 22;
    }
    image.data.fill(tone, i * 4, i * 4 + 3);
  }
  ctx.putImageData(image, 0, 0);
}
