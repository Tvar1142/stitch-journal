function node(tag, text, className) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (className) el.className = className;
  return el;
}

function size(inches) {
  return Number(inches.toFixed(1));
}

export function showGuide(container, type, plan) {
  container.replaceChildren();
  const isCross = type === 'Counted cross-stitch';
  if (!isCross && type !== 'Embroidery outline') return;

  const finish = ['Finish the piece', 'Weave the last thread tail under a few stitches on the back and trim it. Remove the hoop or adjust the fabric for display. Follow the fabric and floss care instructions before washing or pressing.'];
  const cross = [
    ['Gather your supplies', plan
      ? `Use 14-count Aida, a size 24 blunt tapestry needle, a hoop, scissors, and embroidery floss. The stitched area is about ${size(plan.width / 14)} × ${size(plan.height / 14)} in. Leave at least 3 in of extra fabric on each side. Match floss to the chart swatches in person.`
      : 'Use Aida cloth, a blunt tapestry needle, a hoop, scissors, and embroidery floss. Match the floss to the chart swatches and leave at least 3 in of extra fabric on each side.'],
    ['Find the center', plan
      ? `Fold the fabric in half both ways and lightly pinch the meeting point. Put the fabric in the hoop. Start near that point with the blue-outlined square at row ${plan.center.row}, column ${plan.center.column}. Rows count down and columns count across from the upper left.`
      : 'Fold the fabric in half both ways and lightly pinch the meeting point. Put the fabric in the hoop and line that point up with the middle of your chart.'],
    ['Make your first cross', 'Separate two strands of floss and thread them together. Hold a short tail on the back and stitch over it as you start. Each letter means one X in its floss color. Come up at the lower left, go down at the upper right, then come up at the lower right and go down at the upper left. Keep the top diagonal the same way throughout.'],
    ['Work in small sections', 'Follow a few neighboring squares of one color, using the heavier lines every 10 stitches to check your count. If the next patch is far away, weave in the tail and restart there. Mark completed squares as you go.'],
    finish,
  ];
  const outline = [
    ['Gather your supplies', 'Use light cotton or linen, a hoop, a sharp embroidery needle, floss, scissors, and a fabric-safe transfer pen. Test the pen and its removal on a scrap first.'],
    ['Transfer the outline', 'Print the PNG at the size you want to stitch. Tape the paper to a bright window or light pad, lay the fabric over it, and trace the main lines. Put the fabric in the hoop so it is smooth and taut.'],
    ['Start with the main shape', 'Use two strands of floss and one color to start. Hold a short tail on the back and catch it under your first few stitches. Trace the largest contour first, then stitch the smaller details.'],
    ['Follow the lines with backstitch', 'Make a short stitch along the line. Bring the needle back up one stitch length ahead, then go back down into the end of the previous stitch. Repeat. Use shorter stitches around curves and skip tiny lines that crowd the design.'],
    finish,
  ];
  const guide = node('details', '', 'stitch-guide');
  guide.open = true;
  guide.append(node('summary', 'Beginner guide'));
  const list = node('ol');
  for (const [title, instructions] of isCross ? cross : outline) {
    const item = node('li');
    item.append(node('strong', title), node('p', instructions));
    list.append(item);
  }
  guide.append(list);
  container.append(guide);
}

export function showTracker(container, overlay, plan, initialMarks, onChange) {
  container.replaceChildren();
  overlay.onclick = null;
  overlay.width = plan?.chartWidth ?? 0;
  overlay.height = plan?.chartHeight ?? 0;
  if (!plan) return;

  const { width, height, cell, margin, center } = plan;
  const total = width * height;
  const marks = new Set(initialMarks.filter(i => Number.isInteger(i) && i >= 0 && i < total));
  const ctx = overlay.getContext('2d');
  const status = node('p', '', 'settings-help');
  status.setAttribute('role', 'status');
  const enabled = node('input');
  enabled.type = 'checkbox';
  const toggle = node('label', '', 'tracking-toggle');
  toggle.append(enabled, document.createTextNode(' Tap chart squares to mark stitches'));
  const jump = node('button', 'Show starting square', 'secondary');
  jump.type = 'button';
  const wrapper = overlay.closest('.canvas-wrap');
  jump.onclick = () => wrapper.scrollTo({
    left: margin + (center.column - .5) * cell - wrapper.clientWidth / 2,
    top: margin + (center.row - .5) * cell - wrapper.clientHeight / 2,
  });

  function draw() {
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    ctx.fillStyle = '#fff9';
    ctx.strokeStyle = '#164630';
    ctx.lineWidth = 2;
    marks.forEach(i => {
      const x = margin + (i % width) * cell;
      const y = margin + Math.floor(i / width) * cell;
      ctx.fillRect(x, y, cell, cell);
      ctx.beginPath();
      ctx.moveTo(x + 4, y + 9);
      ctx.lineTo(x + 8, y + 13);
      ctx.lineTo(x + 14, y + 5);
      ctx.stroke();
    });
    status.textContent = `${marks.size.toLocaleString()} of ${total.toLocaleString()} stitches marked`;
  }

  overlay.classList.remove('marking');
  enabled.onchange = () => overlay.classList.toggle('marking', enabled.checked);
  overlay.onclick = event => {
    const rect = overlay.getBoundingClientRect();
    const x = Math.floor(((event.clientX - rect.left) * overlay.width / rect.width - margin) / cell);
    const y = Math.floor(((event.clientY - rect.top) * overlay.height / rect.height - margin) / cell);
    if (!enabled.checked || x < 0 || x >= width || y < 0 || y >= height) return;
    const index = y * width + x;
    if (marks.has(index)) marks.delete(index);
    else marks.add(index);
    draw();
    onChange([...marks], Math.floor(100 * marks.size / total));
  };

  container.append(jump, toggle, status);
  draw();
}
