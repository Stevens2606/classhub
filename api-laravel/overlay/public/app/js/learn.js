'use strict';

/* Learning page: progress, then tabs for materials (sidebar + content) and tryouts. */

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

/** The progress of this course, or null when it could not be loaded (the page works without it). */
let learnProgress = null;

const isDone = (m) => Boolean(learnProgress && learnProgress.completed_material_ids.includes(Number(m.id)));

function doneButton(m) {
  if (!learnProgress) return '';
  const done = isDone(m);
  return `<button type="button" data-toggle-done="${esc(m.id)}" aria-pressed="${done}"
      class="${done ? BTN_SECONDARY : BTN_QUIET} mt-3 !py-3">${done ? `${ICON.check(18)}Sudah selesai` : `${ICON.circle(18)}Tandai selesai`}</button>`;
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
      <div class="mt-8 flex flex-wrap items-center gap-x-3">
        ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" class="${BTN_PRIMARY} mt-3 !py-3">${t.action} ${ICON.external(16)}</a>` : ''}
        ${doneButton(m)}
      </div>
      ${url ? '<p class="mt-3 text-sm text-muted">Materi terbuka di tab baru. Tandai selesai setelah kamu mempelajarinya.</p>' : ''}
    </div>`;
}

function materialMarker(m, i) {
  return isDone(m)
    ? `<span data-marker class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white">${ICON.check(16)}<span class="sr-only">Selesai: </span></span>`
    : `<span data-marker class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-white text-xs font-bold text-muted tabular">${i + 1}</span>`;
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
        ${materialMarker(m, i)}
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
  const standingOf = (t) => (learnProgress ? learnProgress.tryouts.find((x) => x.id === Number(t.id)) : null);
  return `<ul class="grid gap-4 md:grid-cols-2">${items.map((t) => {
    const s = standingOf(t);
    const usedUp = Boolean(s && s.attempts_left === 0 && !s.active);
    return `
    <li class="${CARD} flex flex-col p-6">
      <div class="flex items-start justify-between gap-3">
        <h3 class="text-lg font-bold">${esc(t.title)}</h3>
        ${s && s.passed ? `<span class="inline-flex shrink-0 items-center gap-1 rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700 ring-1 ring-inset ring-brand-200">${ICON.check(14)}Lulus</span>` : ''}
      </div>
      <div class="mt-3 flex flex-wrap gap-2 text-sm text-muted">
        <span class="inline-flex items-center gap-1.5 rounded-full bg-paper px-3 py-1">${ICON.clock(16)}${esc(t.duration_minutes)} menit</span>
        <span class="inline-flex items-center gap-1.5 rounded-full bg-paper px-3 py-1">${ICON.list(16)}${esc(t.question_count)} soal</span>
        <span class="inline-flex items-center gap-1.5 rounded-full bg-paper px-3 py-1">${ICON.award(16)}Lulus ${esc(t.pass_score ?? 70)}</span>
      </div>
      ${s ? `<p class="mt-4 text-sm text-muted">
          ${s.best_score === null ? 'Belum ada nilai.' : `Nilai terbaik <span class="font-bold text-ink tabular">${esc(s.best_score)}</span>.`}
          ${s.max_attempts > 0 ? `Percobaan <span class="tabular">${esc(s.attempts_used)} dari ${esc(s.max_attempts)}</span>.` : 'Tanpa batas percobaan.'}
        </p>` : ''}
      <div class="mt-6 flex flex-wrap gap-2">
        ${usedUp
          ? `<a href="#/courses/${courseId}/tryouts/${esc(t.id)}" class="${BTN_SECONDARY}">Kesempatan habis</a>`
          : `<a href="#/courses/${courseId}/tryouts/${esc(t.id)}" class="${BTN_PRIMARY}">${s && s.active ? 'Lanjutkan' : s && s.attempts_used ? 'Kerjakan lagi' : 'Kerjakan'}</a>`}
        <a href="#/tryouts/${esc(t.id)}/leaderboard?course=${courseId}" class="${BTN_QUIET}">${ICON.trophy(18)}Peringkat</a>
      </div>
    </li>`;
  }).join('')}</ul>`;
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
  learnProgress = null;
  setView(`${backLink('#/dashboard', 'Belajar saya')}<div class="mt-6 space-y-3">${bone('h-9 w-1/2')}${bone('h-4 w-1/3')}</div>${learnSkeleton()}`, { title: 'Belajar' });

  let course;
  try {
    ({ data: course } = await api(`/courses/${id}`, { auth: false }));
  } catch (e) {
    setView(`${backLink('#/dashboard', 'Belajar saya')}<div class="mt-6">${errorState(e)}</div>`);
    return;
  }
  const [materials, tryouts, progress] = await Promise.allSettled([
    api(`/courses/${id}/materials`), api(`/courses/${id}/tryouts`), api(`/courses/${id}/progress`),
  ]);
  learnProgress = progress.status === 'fulfilled' ? progress.value.data : null;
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
    ${backLink('#/dashboard', 'Belajar saya')}
    <h1 class="mt-6 text-3xl font-extrabold tracking-tight">${esc(course.title)}</h1>
    <p class="mt-2 max-w-2xl text-muted">${esc(course.description)}</p>
    <section id="progress-card" class="mt-6 empty:hidden" aria-label="Progres belajar">${learnProgress ? progressCard(learnProgress) : ''}</section>
    ${unavailable ? `<div class="mt-6">${notice('Sebagian konten sedang tidak dapat dimuat. Bagian lain ClassHub tetap bisa dipakai, coba lagi beberapa saat lagi.')}</div>` : ''}
    <div role="tablist" aria-label="Isi kursus" class="mt-8 flex gap-8 border-b border-line">
      ${tabButton('materi', 'Materi', count(materials))}${tabButton('tryout', 'Tryout', count(tryouts))}
    </div>
    <div id="panel-materi" role="tabpanel" aria-labelledby="tab-materi" class="pt-6 ${tab === 'materi' ? '' : 'hidden'}">${materialsTab(materials, params.get('m'))}</div>
    <div id="panel-tryout" role="tabpanel" aria-labelledby="tab-tryout" class="pt-6 ${tab === 'tryout' ? '' : 'hidden'}">${tryoutsTab(tryouts, course.id)}</div>`, { title: course.title });
  focusHeading();
  wireLearnTabs(id, materials);
  wireProgress(course, materials, tryouts);
}

// ---------- progress and certificate ----------

function progressBar(percent, label) {
  return `<div class="h-2.5 overflow-hidden rounded-full bg-paper" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${esc(percent)}" aria-label="${esc(label)}">
      <span class="block h-full rounded-full bg-brand-600 transition-[width] duration-500" style="width:${Number(percent) || 0}%"></span>
    </div>`;
}

function certificateAction(p) {
  if (p.certificate) {
    return `<a href="#/certificates/${esc(p.certificate)}" class="${BTN_PRIMARY}">${ICON.award(18)}Lihat sertifikat</a>`;
  }
  if (p.certificate_eligible) {
    return `<button type="button" id="claim-certificate" class="${BTN_PRIMARY}">${ICON.award(18)}Ambil sertifikat</button>`;
  }
  const tryoutNeed = p.tryouts.length ? ' dan lulus semua tryout' : '';
  return `<p class="flex items-start gap-2 text-sm text-muted"><span class="mt-0.5 shrink-0">${ICON.award(16)}</span>Selesaikan semua materi${tryoutNeed} untuk mendapat sertifikat.</p>`;
}

function progressCard(p) {
  const percent = p.percent ?? 0;
  const materialsLine = p.materials_total
    ? `<span class="tabular">${esc(p.materials_done)} dari ${esc(p.materials_total)}</span> materi selesai`
    : 'Belum ada materi';
  const tryoutsLine = p.tryouts.length
    ? `<span class="tabular">${esc(p.tryouts_passed)} dari ${esc(p.tryouts.length)}</span> tryout lulus`
    : '';
  return `
    <div class="${CARD} grid gap-5 p-5 sm:p-6 md:grid-cols-[1fr_auto] md:items-center">
      <div class="min-w-0">
        <div class="flex items-baseline justify-between gap-3">
          <p class="font-bold">Progres belajar</p>
          <p class="text-2xl font-extrabold text-brand-700 tabular">${p.percent === null ? '-' : `${esc(percent)}%`}</p>
        </div>
        <div class="mt-2">${progressBar(percent, 'Materi selesai')}</div>
        <p class="mt-2 flex flex-wrap gap-x-4 text-sm text-muted"><span>${materialsLine}</span>${tryoutsLine ? `<span>${tryoutsLine}</span>` : ''}</p>
      </div>
      <div class="md:max-w-[16rem]" data-certificate>${certificateAction(p)}</div>
    </div>`;
}

function refreshProgressView(course, materials, tryouts) {
  $('#progress-card').innerHTML = learnProgress ? progressCard(learnProgress) : '';
  if (materials.status === 'fulfilled') {
    materials.value.data.forEach((m, i) => {
      const item = $(`[data-material="${CSS.escape(String(m.id))}"]`);
      if (item) $('[data-marker]', item).outerHTML = materialMarker(m, i);
    });
  }
  $('#panel-tryout').innerHTML = tryoutsTab(tryouts, course.id);
  wireClaim(course);
}

function wireProgress(course, materials, tryouts) {
  if (!learnProgress) return;
  wireClaim(course);
  const panel = $('#material-panel');
  if (!panel) return;

  // Delegated: the panel's content is replaced when another material is chosen.
  panel.addEventListener('click', async (event) => {
    const btn = event.target.closest('[data-toggle-done]');
    if (!btn) return;
    const done = btn.getAttribute('aria-pressed') === 'true';
    const restore = busy(btn, 'Menyimpan...');
    try {
      const { data } = await api(`/courses/${encodeURIComponent(course.id)}/materials/${encodeURIComponent(btn.dataset.toggleDone)}/complete`, { method: done ? 'DELETE' : 'POST' });
      learnProgress = data;
      const m = materials.value.data.find((x) => String(x.id) === btn.dataset.toggleDone);
      btn.outerHTML = doneButton(m);
      refreshProgressView(course, materials, tryouts);
      if (!done && data.percent === 100) toast('Semua materi selesai. Mantap!', 'success');
    } catch (e) {
      restore();
      if (e.status === 401) return requireAuth(location.hash);
      toast(e.message, 'error');
    }
  });
}

function wireClaim(course) {
  const btn = $('#claim-certificate');
  if (!btn) return;
  btn.addEventListener('click', async () => {
    const restore = busy(btn, 'Menyiapkan sertifikat...');
    try {
      const { data } = await api(`/courses/${encodeURIComponent(course.id)}/certificate`, { method: 'POST' });
      toast('Selamat! Sertifikatmu sudah terbit.', 'success');
      go(`#/certificates/${data.code}`);
    } catch (e) {
      restore();
      toast(e.message, 'error');
    }
  });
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
