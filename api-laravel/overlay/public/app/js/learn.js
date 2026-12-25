'use strict';

/* Learning page: tabs for materials (sidebar + content) and tryouts. */

const MATERIAL_TYPES = {
  pdf: { label: 'PDF', icon: ICON.pdf, action: 'Buka PDF', hint: 'Ringkasan materi yang bisa kamu unduh dan baca ulang.' },
  video: { label: 'Video', icon: ICON.video, action: 'Tonton video', hint: 'Penjelasan langkah demi langkah dari pengajar.' },
  article: { label: 'Artikel', icon: ICON.article, action: 'Baca artikel', hint: 'Bacaan singkat untuk memperdalam konsep.' },
};
const typeOf = (m) => MATERIAL_TYPES[m.type] || { label: 'Dokumen', icon: ICON.article, action: 'Buka materi', hint: '' };

function learnSkeleton() {
  return `<div class="mt-8 grid gap-6 lg:grid-cols-[18rem_1fr]" aria-busy="true">
    <div class="${CARD} space-y-3 p-4">${bone('h-12 w-full').repeat(3)}</div>
    <div class="${CARD} space-y-4 p-8">${bone('h-12 w-12 !rounded-full')}${bone('h-7 w-1/2')}${bone('h-4 w-3/4')}${bone('h-11 w-40')}</div>
  </div>`;
}

function materialPanel(m) {
  if (!m) return stateBlock({ title: 'Belum ada materi', text: 'Pengajar sedang menyiapkan materi untuk kursus ini.' });
  const t = typeOf(m);
  const url = safeUrl(m.url);
  return `
    <div class="p-6 sm:p-10">
      <span class="flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-700">${t.icon(24)}</span>
      <p class="mt-6 text-sm font-semibold text-brand-700">${t.label}</p>
      <h2 class="mt-1 text-2xl font-extrabold leading-snug tracking-tight">${esc(m.title)}</h2>
      ${t.hint ? `<p class="mt-3 max-w-xl text-[15px] leading-relaxed text-muted">${t.hint}</p>` : ''}
      ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" class="${BTN_PRIMARY} mt-8 !py-3">${t.action} ${ICON.external(16)}</a>
               <p class="mt-3 text-sm text-muted">Materi terbuka di tab baru.</p>` : ''}
    </div>`;
}

function materialsTab(result, selectedId) {
  if (result.status === 'rejected') return `<div class="${CARD}">${errorBlockFor(result.reason)}</div>`;
  const items = result.value.data;
  if (!items.length) return `<div class="${CARD}">${materialPanel(null)}</div>`;
  const selected = items.find((m) => String(m.id) === String(selectedId)) || items[0];

  const list = items.map((m, i) => `
    <li>
      <button type="button" data-material="${esc(m.id)}" ${m.id === selected.id ? 'aria-current="true"' : ''}
              class="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left hover:bg-paper aria-[current=true]:bg-brand-50">
        <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-white text-xs font-bold text-muted tabular">${i + 1}</span>
        <span class="min-w-0 flex-1">
          <span class="block truncate text-sm font-semibold ${m.id === selected.id ? 'text-brand-800' : 'text-ink'}">${esc(m.title)}</span>
          <span class="block text-xs text-muted">${typeOf(m).label}</span>
        </span>
      </button>
    </li>`).join('');

  return `
    <div class="grid gap-6 lg:grid-cols-[18rem_1fr] lg:items-start">
      <nav aria-label="Daftar materi" class="${CARD} p-2 lg:sticky lg:top-24">
        <p class="px-3 pb-2 pt-2 text-sm font-bold">${items.length} materi</p>
        <ol class="space-y-0.5">${list}</ol>
      </nav>
      <section class="${CARD}" aria-live="polite" id="material-panel">${materialPanel(selected)}</section>
    </div>`;
}

function tryoutsTab(result, courseId) {
  if (result.status === 'rejected') return `<div class="${CARD}">${errorBlockFor(result.reason)}</div>`;
  const items = result.value.data;
  if (!items.length) {
    return `<div class="${CARD}">${stateBlock({ icon: ICON.clock(28), title: 'Belum ada tryout', text: 'Tryout untuk kursus ini akan muncul di sini.' })}</div>`;
  }
  return `<ul class="grid gap-4 md:grid-cols-2">${items.map((t) => `
    <li class="${CARD} flex flex-col p-6">
      <h3 class="text-lg font-bold">${esc(t.title)}</h3>
      <div class="mt-3 flex flex-wrap gap-2 text-sm text-muted">
        <span class="inline-flex items-center gap-1.5 rounded-full bg-paper px-3 py-1">${ICON.clock(16)}${esc(t.duration_minutes)} menit</span>
        <span class="inline-flex items-center gap-1.5 rounded-full bg-paper px-3 py-1">${ICON.list(16)}${esc(t.question_count)} soal</span>
      </div>
      <div class="mt-6 flex flex-wrap gap-2">
        <a href="#/courses/${courseId}/tryouts/${esc(t.id)}" class="${BTN_PRIMARY}">Kerjakan</a>
        <a href="#/tryouts/${esc(t.id)}/leaderboard?course=${courseId}" class="${BTN_QUIET}">${ICON.trophy(18)}Peringkat</a>
      </div>
    </li>`).join('')}</ul>`;
}

function errorBlockFor(error) {
  const offline = error.status === 503 || error.status === 0;
  return stateBlock({
    icon: offline ? ICON.cloudOff(28) : ICON.alert(28),
    tone: 'danger',
    title: offline ? 'Sedang tidak dapat dimuat' : 'Terjadi kesalahan',
    text: error.message,
    action: `<button type="button" data-retry="${esc(location.hash)}" class="${BTN_SECONDARY}">Coba lagi</button>`,
  });
}

async function viewLearn(id, params) {
  if (!requireAuth(`#/learn/${id}`)) return;
  const tab = params.get('tab') === 'tryout' ? 'tryout' : 'materi';
  setView(`${backLink('#/orders', 'Kursus saya')}<div class="mt-6 space-y-3">${bone('h-9 w-1/2')}${bone('h-4 w-1/3')}</div>${learnSkeleton()}`, { title: 'Belajar' });

  let course;
  try {
    ({ data: course } = await api(`/courses/${id}`, { auth: false }));
  } catch (e) {
    setView(`${backLink('#/orders', 'Kursus saya')}<div class="mt-6">${errorState(e)}</div>`);
    return;
  }
  const [materials, tryouts] = await Promise.allSettled([api(`/courses/${id}/materials`), api(`/courses/${id}/tryouts`)]);
  const results = [materials, tryouts];

  if (results.some((r) => r.status === 'rejected' && r.reason.status === 401)) return requireAuth(`#/learn/${id}`);

  if (results.every((r) => r.status === 'rejected' && r.reason.status === 403)) {
    setView(`${backLink(`#/courses/${id}`, 'Detail kursus')}<div class="mx-auto mt-6 max-w-xl ${CARD}">${stateBlock({
      icon: ICON.book(28),
      title: `Beli "${course.title}" untuk mulai belajar`,
      text: 'Materi dan tryout terbuka setelah pembayaran berhasil.',
      action: `<a href="#/checkout/${esc(course.id)}" class="${BTN_PRIMARY}">Beli kursus</a>`,
    })}</div>`, { title: course.title });
    return;
  }

  const unavailable = results.some((r) => r.status === 'rejected' && r.reason.status === 503);
  const count = (r) => (r.status === 'fulfilled' ? r.value.data.length : null);
  const tabButton = (key, label, n) => `
    <button type="button" role="tab" id="tab-${key}" aria-controls="panel-${key}" aria-selected="${tab === key}" tabindex="${tab === key ? 0 : -1}"
            class="-mb-px flex items-center gap-2 border-b-2 border-transparent px-1 pb-3 text-[15px] font-bold text-muted hover:text-ink aria-selected:border-brand-600 aria-selected:text-brand-800">
      ${label}${n === null ? '' : `<span class="rounded-full bg-paper px-2 py-0.5 text-xs text-muted tabular">${n}</span>`}
    </button>`;

  setView(`
    ${backLink('#/orders', 'Kursus saya')}
    <h1 class="mt-6 text-3xl font-extrabold tracking-tight">${esc(course.title)}</h1>
    <p class="mt-2 max-w-2xl text-muted">${esc(course.description)}</p>
    ${unavailable ? `<div class="mt-6">${notice('Sebagian konten sedang tidak dapat dimuat. Bagian lain ClassHub tetap bisa dipakai, coba lagi beberapa saat lagi.')}</div>` : ''}
    <div role="tablist" aria-label="Isi kursus" class="mt-8 flex gap-8 border-b border-line">
      ${tabButton('materi', 'Materi', count(materials))}${tabButton('tryout', 'Tryout', count(tryouts))}
    </div>
    <div id="panel-materi" role="tabpanel" aria-labelledby="tab-materi" class="pt-6 ${tab === 'materi' ? '' : 'hidden'}">${materialsTab(materials, params.get('m'))}</div>
    <div id="panel-tryout" role="tabpanel" aria-labelledby="tab-tryout" class="pt-6 ${tab === 'tryout' ? '' : 'hidden'}">${tryoutsTab(tryouts, course.id)}</div>`, { title: course.title });
  focusHeading();
  wireLearnTabs(id, materials);
}

function wireLearnTabs(courseId, materials) {
  const tabs = $$('[role="tab"]');
  const select = (tab) => {
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      $(`#${t.getAttribute('aria-controls')}`).classList.toggle('hidden', !on);
    });
    // Keep the tab in the URL without reloading the page.
    history.replaceState(null, '', `#/learn/${courseId}${tab.id === 'tab-tryout' ? '?tab=tryout' : ''}`);
  };
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => select(tab));
    tab.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      const next = tabs[(i + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      next.focus();
      select(next);
    });
  });

  if (materials.status !== 'fulfilled') return;
  $$('[data-material]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const m = materials.value.data.find((x) => String(x.id) === btn.dataset.material);
      $$('[data-material]').forEach((b) => {
        const on = b === btn;
        b.toggleAttribute('aria-current', on);
        if (on) b.setAttribute('aria-current', 'true');
        $('span span', b).classList.toggle('text-brand-800', on);
        $('span span', b).classList.toggle('text-ink', !on);
      });
      $('#material-panel').innerHTML = materialPanel(m);
      if (window.matchMedia('(max-width: 1023px)').matches) $('#material-panel').scrollIntoView({ behavior: 'smooth' });
    })
  );
}
