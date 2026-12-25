'use strict';

/* Course list and course detail. The order history lives in orders.js. */

// ---------- course list ----------

/** A small answer sheet: the hero's illustration, echoing the tryout screen. */
function answerSheetArt() {
  const filled = ['B', 'D', 'A', 'C', 'B'];
  const rows = filled
    .map((pick, i) => `
      <div class="flex items-center gap-3">
        <span class="w-5 text-right text-xs font-bold text-muted tabular">${i + 1}</span>
        ${['A', 'B', 'C', 'D', 'E']
          .map((letter) => `<span class="flex h-7 w-7 items-center justify-center rounded-full border-[1.5px] text-[11px] font-bold
            ${letter === pick ? 'border-brand-600 bg-brand-600 text-white' : 'border-brand-200 text-brand-300'}">${letter}</span>`)
          .join('')}
      </div>`)
    .join('');
  return `
    <div class="relative hidden lg:block" aria-hidden="true">
      <div class="absolute -right-3 top-6 h-full w-full rounded-card border border-line bg-brand-50"></div>
      <div class="relative ${CARD} w-[19rem] p-6">
        <div class="mb-5 flex items-center justify-between">
          <p class="text-sm font-bold">Lembar jawaban</p>
          <p class="flex items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-1 text-xs font-bold text-brand-700 tabular">${ICON.clock(14)}14:32</p>
        </div>
        <div class="space-y-3">${rows}</div>
        <div class="mt-6 flex items-center justify-between border-t border-line pt-4">
          <p class="text-xs text-muted">Skor tryout</p>
          <p class="text-2xl font-extrabold text-brand-700 tabular">80</p>
        </div>
      </div>
    </div>`;
}

function courseCard(course, owned) {
  return `
    <a href="${owned ? `#/learn/${esc(course.id)}` : `#/courses/${esc(course.id)}`}"
       class="group flex flex-col overflow-hidden ${CARD} transition-colors hover:border-brand-300">
      ${courseThumb(course)}
      <div class="flex flex-1 flex-col p-5">
        <div class="flex items-start justify-between gap-3">
          <h3 class="text-lg font-bold leading-snug text-ink group-hover:text-brand-700">${esc(course.title)}</h3>
          ${owned ? `<span class="inline-flex shrink-0 items-center gap-1 rounded-full bg-brand-50 px-2.5 py-1 text-xs font-bold text-brand-700 ring-1 ring-inset ring-brand-200">${ICON.check(14)}Sudah dimiliki</span>` : ''}
        </div>
        <p class="mt-2 line-clamp-2 text-[15px] leading-relaxed text-muted">${esc(course.description)}</p>
        <div class="mt-auto flex items-center justify-between pt-5">
          <span class="text-lg font-extrabold tabular ${owned ? 'text-muted' : 'text-ink'}">${owned ? 'Terbayar' : money(course.price)}</span>
          <span class="text-sm font-bold text-brand-700">${owned ? 'Lanjut belajar' : 'Lihat detail'}</span>
        </div>
      </div>
    </a>`;
}

const courseCardSkeleton = () => `
  <div class="overflow-hidden ${CARD}">
    <div class="skeleton h-36 !rounded-none"></div>
    <div class="space-y-3 p-5">${bone('h-5 w-2/3')}${bone('h-4 w-full')}${bone('h-4 w-4/5')}<div class="flex justify-between pt-3">${bone('h-5 w-24')}${bone('h-5 w-20')}</div></div>
  </div>`;

function coursesLayout(grid) {
  return `
    <section class="grid items-center gap-10 pb-12 pt-2 lg:grid-cols-[1fr_auto] lg:pb-16 lg:pt-6" aria-labelledby="hero-title">
      <div class="max-w-2xl">
        <h1 id="hero-title" class="text-[2rem] font-extrabold leading-[1.1] tracking-tight text-ink sm:text-5xl">
          Pelajari materinya, lalu uji dirimu seperti ujian sungguhan.
        </h1>
        <p class="mt-5 max-w-xl text-[17px] leading-relaxed text-muted">
          Setiap kursus berisi materi ringkas dan tryout berwaktu. Selesai mengerjakan, kamu langsung dapat skor,
          pembahasan tiap soal, dan posisimu di papan peringkat.
        </p>
        <div class="mt-8 flex flex-wrap gap-3">
          <button type="button" data-scroll="#course-list" class="${BTN_PRIMARY} !px-6 !py-3">Pilih kursus</button>
          ${session.token ? `<a href="#/orders" class="${BTN_SECONDARY} !px-6 !py-3">Kursus saya</a>` : `<a href="#/register" class="${BTN_SECONDARY} !px-6 !py-3">Buat akun gratis</a>`}
        </div>
      </div>
      ${answerSheetArt()}
    </section>
    <section id="course-list" aria-labelledby="list-title" class="scroll-mt-24">
      <div class="mb-6 flex items-end justify-between gap-4 border-t border-line pt-10">
        <h2 id="list-title" class="text-2xl font-extrabold tracking-tight">Kursus tersedia</h2>
      </div>
      ${grid}
    </section>`;
}

async function viewCourses() {
  setView(coursesLayout(`<div class="grid gap-6 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">${courseCardSkeleton().repeat(3)}</div>`), { title: 'Kursus' });

  let courses;
  let owned;
  try {
    [{ data: courses }, owned] = await Promise.all([api('/courses', { auth: false }), ownedCourseIds()]);
  } catch (e) {
    $('#course-list').lastElementChild.outerHTML = errorState(e);
    return;
  }

  const grid = courses.length
    ? `<div class="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">${courses.map((c) => courseCard(c, owned.has(c.id))).join('')}</div>`
    : `<div class="${CARD}">${stateBlock({ title: 'Belum ada kursus', text: 'Kursus baru sedang disiapkan. Cek lagi dalam beberapa hari.' })}</div>`;
  $('#course-list').lastElementChild.outerHTML = grid;
}

document.addEventListener('click', (event) => {
  const trigger = event.target.closest('[data-scroll]');
  if (!trigger) return;
  const target = $(trigger.dataset.scroll);
  if (target) {
    target.scrollIntoView({ behavior: 'smooth' });
    const heading = $('h2', target);
    if (heading) {
      heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
    }
  }
});

// ---------- course detail ----------

const STEPS = [
  ['Beli kursus', 'Bayar sekali, pakai kode promo bila ada.'],
  ['Pelajari materi', 'Baca ringkasan PDF, tonton video, dan artikel.'],
  ['Kerjakan tryout', 'Soal pilihan ganda dengan batas waktu.'],
  ['Baca pembahasan', 'Lihat kunci dan penjelasan tiap soal.'],
];

function detailSkeleton() {
  return `
    <div class="grid gap-10 lg:grid-cols-[1fr_22rem]" aria-busy="true">
      <div class="space-y-5">${bone('h-56 w-full !rounded-card')}${bone('h-9 w-2/3')}${bone('h-4 w-full')}${bone('h-4 w-5/6')}</div>
      <div class="${CARD} space-y-4 p-6">${bone('h-4 w-16')}${bone('h-9 w-40')}${bone('h-11 w-full')}</div>
    </div>`;
}

async function viewCourse(id) {
  setView(`${backLink('#/courses', 'Semua kursus')}<div class="mt-6">${detailSkeleton()}</div>`, { title: 'Detail kursus' });

  let course;
  let owned;
  try {
    [{ data: course }, owned] = await Promise.all([api(`/courses/${id}`, { auth: false }), ownedCourseIds()]);
  } catch (e) {
    setView(`${backLink('#/courses', 'Semua kursus')}<div class="mt-6">${errorState(e)}</div>`);
    return;
  }
  const isOwned = owned.has(course.id);

  setView(`
    ${backLink('#/courses', 'Semua kursus')}
    <div class="mt-6 grid gap-10 lg:grid-cols-[1fr_22rem] lg:items-start">
      <article>
        <div class="overflow-hidden rounded-card">${courseThumb(course, 'h-48 sm:h-64')}</div>
        <h1 class="mt-8 text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">${esc(course.title)}</h1>
        <p class="mt-4 max-w-2xl text-[17px] leading-relaxed text-muted">${esc(course.description)}</p>

        <h2 class="mt-12 text-xl font-extrabold">Yang kamu dapatkan</h2>
        <ul class="mt-4 grid gap-3 sm:grid-cols-2">
          ${[
            [ICON.pdf(20), 'Materi PDF, video, dan artikel'],
            [ICON.clock(20), 'Tryout berwaktu seperti ujian'],
            [ICON.check(20), 'Pembahasan untuk setiap soal'],
            [ICON.trophy(20), 'Papan peringkat 10 besar'],
          ].map(([icon, text]) => `<li class="flex items-center gap-3 rounded-card border border-line bg-white px-4 py-3.5 text-[15px] font-medium"><span class="text-brand-600">${icon}</span>${text}</li>`).join('')}
        </ul>

        <h2 class="mt-12 text-xl font-extrabold">Cara belajar di ClassHub</h2>
        <ol class="mt-5 space-y-5">
          ${STEPS.map(([title, text], i) => `
            <li class="flex gap-4">
              <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-brand-600 text-sm font-bold text-brand-700">${i + 1}</span>
              <div><p class="font-bold">${title}</p><p class="text-[15px] text-muted">${text}</p></div>
            </li>`).join('')}
        </ol>
      </article>

      <aside class="${CARD} p-6 lg:sticky lg:top-24" aria-label="Harga kursus">
        ${isOwned
          ? `<p class="flex items-center gap-2 text-sm font-bold text-brand-700">${ICON.check(18)}Kursus ini sudah kamu miliki</p>
             <p class="mt-2 text-[15px] text-muted">Lanjutkan materi dan tryout kapan saja.</p>
             <a href="#/learn/${esc(course.id)}" class="${BTN_PRIMARY} mt-6 w-full !py-3">Lanjut belajar</a>`
          : `<p class="text-sm font-semibold text-muted">Harga kursus</p>
             <p class="mt-1 text-4xl font-extrabold tracking-tight tabular">${money(course.price)}</p>
             <p class="mt-2 text-sm text-muted">Sekali bayar, akses tanpa batas waktu.</p>
             <a href="#/checkout/${esc(course.id)}" class="${BTN_PRIMARY} mt-6 w-full !py-3">Beli kursus</a>
             <p class="mt-4 flex items-center gap-2 text-sm text-muted">${ICON.tag(16)}Punya kode promo? Masukkan saat pembayaran.</p>`}
      </aside>
    </div>`, { title: course.title });
  focusHeading();
}
