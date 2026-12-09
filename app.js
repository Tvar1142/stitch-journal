import { readPhoto, drawCross, drawOutline, starterSource } from './patterns.js?v=7';
import { showGuide, showTracker } from './stitch-guide.js?v=7';

const $ = selector => document.querySelector(selector);
const samples = [
  { id: 'wildflowers', name: 'Wildflower sampler', type: 'Counted cross-stitch', progress: 65, photos: ['assets/wildflowers.jpg'], notes: 'Finish the purple flowers, then add the stems.', sample: true },
  { id: 'fern', name: 'Fern study', type: 'Embroidery outline', progress: 30, photos: ['assets/fern.jpg'], notes: 'Try a stem stitch on the long fronds.', sample: true },
  { id: 'strawberry', name: 'Strawberry patch', type: 'Counted cross-stitch', progress: 100, photos: ['assets/strawberry.jpg'], sample: true },
];

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('stitch-journal', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('projects', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

const database = openDatabase();
let projects = samples;
let filter = 'All';
let draft;
let generated;

async function loadProjects() {
  const db = await database;
  const saved = await new Promise((resolve, reject) => {
    const request = db.transaction('projects').objectStore('projects').getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const savedIds = new Set(saved.map(project => project.id));
  projects = [...saved.sort((a, b) => b.updated - a.updated), ...samples.filter(project => !savedIds.has(project.id))];
  renderGallery();
}

async function storeProject(project) {
  const db = await database;
  await new Promise((resolve, reject) => {
    const transaction = db.transaction('projects', 'readwrite');
    transaction.objectStore('projects').put(project);
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(transaction.error);
  });
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function renderGallery() {
  const cards = $('#cards');
  cards.replaceChildren();
  document.querySelectorAll('[data-filter]').forEach(button => {
    button.setAttribute('aria-pressed', button.dataset.filter === filter);
  });
  for (const project of projects) {
    const status = project.progress === 100 ? 'Finished' : 'In progress';
    if (filter !== 'All' && filter !== status) continue;
    const card = element('button', 'card');
    const image = element('div', 'card-image');
    const cover = project.photos.at(-1) || project.pattern;
    if (cover) {
      const img = element('img');
      img.src = cover;
      img.alt = '';
      image.append(img);
    } else {
      image.append(element('span', '', '✳'));
    }
    image.append(element('span', 'badge', project.sample ? `Sample · ${status}` : status));
    const body = element('div', 'card-body');
    const meter = element('div', 'meter');
    const progress = element('progress');
    progress.max = 100;
    progress.value = project.progress;
    progress.setAttribute('aria-label', 'Project progress');
    meter.append(progress, element('span', '', `${project.progress}%`));
    body.append(element('h3', '', project.name), element('p', '', project.type), meter);
    card.append(image, body);
    card.addEventListener('click', () => editProject(project));
    cards.append(card);
  }
  if (!cards.children.length) cards.append(element('p', '', 'No projects in this view yet.'));
}

function route() {
  const studio = location.hash === '#studio';
  $('#studio').hidden = !studio;
  $('#projects').hidden = studio;
  document.querySelectorAll('nav a').forEach(link => {
    if (link.hash === (studio ? '#studio' : '#projects')) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
route();
renderGallery();
loadProjects().catch(() => {
  $('#cards').prepend(element('p', 'error', 'Saved projects could not be loaded from this browser.'));
});

document.querySelectorAll('[data-filter]').forEach(button => button.addEventListener('click', () => {
  filter = button.dataset.filter;
  renderGallery();
}));

const dialog = $('#project-dialog');
const projectForm = $('#project-form');
const fields = projectForm.elements;
let draftMarks = [];
function editProject(project, isNew = false) {
  draft = project;
  projectForm.reset();
  $('#project-error').textContent = '';
  resetExport(projectForm);
  $('#dialog-title').textContent = isNew || !project ? 'New project' : 'Edit project';
  fields.namedItem('name').value = project?.name ?? '';
  fields.type.value = project?.type ?? 'Counted cross-stitch';
  fields.progress.value = project?.progress ?? 0;
  fields.notes.value = project?.notes ?? '';
  $('#project-pattern').hidden = !project?.pattern;
  const plan = project?.plan;
  const savedTrack = $('#saved-tracker-details');
  showGuide($('#saved-guide'), project?.pattern ? project.type : undefined, plan);
  savedTrack.hidden = !plan;
  savedTrack.open = false;
  const savedChart = $('#saved-chart');
  if (plan) {
    savedChart.src = project.pattern;
    savedChart.width = plan.chartWidth;
    savedChart.height = plan.chartHeight;
  } else {
    savedChart.removeAttribute('src');
  }
  draftMarks = [...(project?.markedStitches ?? [])];
  showTracker($('#saved-tracker'), savedTrack.querySelector('.stitch-marks'), plan, draftMarks, (marks, progress) => {
    draftMarks = marks;
    fields.progress.value = progress;
  });
  const photos = $('#project-photos');
  photos.replaceChildren();
  project?.photos.forEach((photo, index) => {
    const img = element('img');
    img.src = photo;
    img.alt = `Progress photo ${index + 1}`;
    photos.append(img);
  });
  dialog.showModal();
}

function resetExport(section) {
  const fallback = section.querySelector('.export-help');
  const link = fallback.querySelector('a');
  if (link.href.startsWith('blob:')) URL.revokeObjectURL(link.href);
  link.removeAttribute('href');
  fallback.querySelector('img').removeAttribute('src');
  fallback.hidden = true;
}

async function savePng(data, name, section) {
  resetExport(section);
  const bytes = Uint8Array.from(atob(data.slice(data.indexOf(',') + 1)), char => char.charCodeAt(0));
  const file = new File([bytes], `${name || 'pattern'}.png`, { type: 'image/png' });
  const url = URL.createObjectURL(file);
  const fallback = section.querySelector('.export-help');
  const link = fallback.querySelector('a');
  link.href = url;
  link.download = file.name;
  fallback.querySelector('img').src = url;
  fallback.hidden = false;
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  link.click();
}

$('#new-project').addEventListener('click', () => editProject());
$('.close').addEventListener('click', () => dialog.close());
$('#project-pattern').addEventListener('click', () => savePng(draft.pattern, draft.name, projectForm));
projectForm.addEventListener('submit', async event => {
  event.preventDefault();
  const name = fields.namedItem('name').value.trim();
  if (!name) {
    $('#project-error').textContent = 'Enter a project name.';
    return;
  }
  const submit = event.submitter;
  submit.disabled = true;
  try {
    const photos = [...(draft?.photos ?? [])];
    const file = fields.photo.files[0];
    if (file) {
      const photo = await readPhoto(file, 1000, 1000);
      photos.push(photo.toDataURL('image/jpeg', .83));
    }
    await storeProject({
      id: draft?.id ?? crypto.randomUUID(),
      name,
      type: fields.type.value,
      progress: Number(fields.progress.value),
      notes: fields.notes.value,
      pattern: draft?.pattern,
      plan: draft?.plan,
      markedStitches: draft?.plan ? draftMarks : undefined,
      photos,
      sample: draft?.sample ?? false,
      updated: Date.now(),
    });
    filter = 'All';
    await loadProjects();
    if (location.hash === '#studio') location.hash = '#projects';
    dialog.close();
  } catch {
    $('#project-error').textContent = 'Could not save the project. Check that the photo opens on this device and that browser storage is available.';
  } finally {
    submit.disabled = false;
  }
});

const form = $('#pattern-form');
const mode = $('#mode');
const chart = $('#chart');
const design = $('#design-preview');
const result = $('#result');
const sourceInput = $('#source');
const originalPreview = $('#original-preview');
const comparison = $('#comparison');
const designFigure = $('#design-figure');
const placeholder = $('#placeholder');
let sourceUrl;
let focus;
let renderId = 0;
const sizing = $('#sizing');
const cropFrame = $('#crop-frame');
const submit = form.querySelector('button[type=submit]');
const automatic = () => mode.value === 'cross' && sizing.value === 'starter';

function clearPattern() {
  renderId++;
  generated = undefined;
  resetExport(result);
  result.hidden = true;
  designFigure.hidden = true;
  cropFrame.hidden = true;
  $('#focus-tip').hidden = true;
  $('#generation-status').textContent = '';
  $('#pattern-error').textContent = '';
  submit.disabled = false;
}

function updateSettings() {
  const outline = mode.value === 'outline';
  $('#cross-settings').hidden = outline;
  $('#outline-settings').hidden = !outline;
  $('#manual-settings').hidden = outline || automatic();
  $('#width').disabled = outline || automatic();
  $('#colors').disabled = outline || automatic();
  submit.hidden = automatic();
}

sourceInput.addEventListener('change', () => {
  if (sourceUrl) URL.revokeObjectURL(sourceUrl);
  const file = sourceInput.files[0];
  sourceUrl = file ? URL.createObjectURL(file) : undefined;
  if (sourceUrl) originalPreview.src = sourceUrl;
  else originalPreview.removeAttribute('src');
  comparison.hidden = !sourceUrl;
  placeholder.hidden = Boolean(sourceUrl);
  focus = undefined;
  clearPattern();
  if (file) generatePattern();
});
mode.addEventListener('change', () => {
  clearPattern();
  updateSettings();
  if (sourceInput.files[0]) generatePattern();
});
sizing.addEventListener('change', () => {
  clearPattern();
  updateSettings();
  if (automatic() && sourceInput.files[0]) generatePattern();
});
for (const id of ['width', 'colors', 'sensitivity']) {
  $(`#${id}`).addEventListener('input', clearPattern);
}
$('#sensitivity').addEventListener('change', () => {
  if (mode.value === 'outline' && sourceInput.files[0]) generatePattern();
});
originalPreview.addEventListener('click', event => {
  if (!automatic() || !sourceInput.files[0] || !generated) return;
  const bounds = originalPreview.getBoundingClientRect();
  focus = {
    x: (event.clientX - bounds.left) / bounds.width,
    y: (event.clientY - bounds.top) / bounds.height,
  };
  generatePattern();
});
$('#full-photo').addEventListener('click', () => {
  focus = focus === 'full' ? undefined : 'full';
  generatePattern();
});
form.addEventListener('submit', event => {
  event.preventDefault();
  generatePattern();
});
updateSettings();

async function generatePattern() {
  const file = sourceInput.files[0];
  if (!file || !form.checkValidity()) return;
  clearPattern();
  const request = renderId;
  const outline = mode.value === 'outline';
  const auto = automatic();
  const width = $('#width').valueAsNumber;
  const colors = $('#colors').valueAsNumber;
  const sensitivity = $('#sensitivity').valueAsNumber;
  submit.disabled = true;
  $('#generation-status').textContent = 'Making your pattern…';
  try {
    const photo = await readPhoto(file, outline || auto ? 700 : width, outline || auto ? 850 : 150, !outline && !auto);
    if (request !== renderId) return;
    const optimized = auto ? starterSource(photo, focus) : undefined;
    const source = optimized?.source ?? photo;
    if (optimized) {
      for (const [property, value] of Object.entries(optimized.framing)) cropFrame.style[property] = `${value}%`;
      cropFrame.hidden = optimized.framing.width >= 99.9 && optimized.framing.height >= 99.9;
      $('#focus-tip').hidden = false;
      $('#full-photo').textContent = focus === 'full' ? 'Use automatic framing' : 'Use whole photo';
      $('#full-photo').hidden = cropFrame.hidden && focus !== 'full';
    } else {
      $('#full-photo').hidden = true;
    }
    let plan;
    const legend = $('#legend');
    legend.replaceChildren();
    $('#chart-details').hidden = outline;
    $('#chart-details').open = false;
    design.classList.toggle('pixelated', !outline);
    if (outline) {
      drawOutline(source, design, sensitivity);
      $('#dimensions').textContent = 'Black-and-white tracing template';
    } else {
      plan = drawCross(source, chart, colors, design, optimized?.palette);
      const palette = plan.legend;
      $('#dimensions').textContent = `${source.width} × ${source.height} stitches · ${(source.width * source.height).toLocaleString()} total · ${palette.length} thread colors`;
      palette.forEach(({ symbol, color, stitches }) => {
        const swatch = element('span', 'swatch');
        const square = element('i');
        square.style.backgroundColor = color;
        swatch.append(square, document.createTextNode(`${symbol} · ${stitches.toLocaleString()} stitches`));
        legend.append(swatch);
      });
    }
    generated = {
      name: file.name.replace(/\.[^.]+$/, '').slice(0, 80),
      type: outline ? 'Embroidery outline' : 'Counted cross-stitch',
      pattern: (outline ? design : chart).toDataURL('image/png'),
      photos: [],
      plan,
      markedStitches: [],
    };
    showGuide($('#stitch-guide'), generated.type, plan);
    showTracker($('#tracker'), $('#chart-details .stitch-marks'), plan, [], (marks, progress) => {
      generated.markedStitches = marks;
      generated.progress = progress;
    });
    $('#result').hidden = false;
    designFigure.hidden = false;
  } catch {
    if (request === renderId) $('#pattern-error').textContent = 'This photo could not be opened. Try a JPG, PNG, or WebP image.';
  } finally {
    if (request === renderId) {
      submit.disabled = false;
      $('#generation-status').textContent = '';
    }
  }
}
$('#save-pattern').addEventListener('click', () => editProject(generated, true));
$('#download').addEventListener('click', () => savePng(generated.pattern, generated.name, result));

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(error => {
    console.warn('Offline access could not be enabled.', error);
  });
}
