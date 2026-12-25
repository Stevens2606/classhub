'use strict';

/* "Belajar saya" (owned courses with their progress) and the certificate page. */

function dashboardCard({ course, progress: p }) {
  const href = `#/learn/${esc(course.id)}`;
  let body;
  if (!p) {
    body = '<p class="text-sm text-muted">Progres sedang tidak dapat dimuat. Materi tetap bisa kamu buka.</p>';
  } else {
    const percent = p.percent ?? 0;
    body = `
      <div class="flex items-baseline justify-between gap-3 text-sm">
        <span class="text-muted">${p.materials_total ? `<span class="tabular">${esc(p.materials_done)} dari ${esc(p.materials_total)}</span> materi` : 'Belum ada materi'}</span>
        <span class="text-lg font-extrabold text-brand-700 tabular">${p.percent === null ? '-' : `${esc(percent)}%`}</span>
      </div>
      <div class="mt-2">${progressBar(percent, `Progres ${course.title}`)}</div>
      ${p.tryouts.length ? `<p class="mt-2 text-sm text-muted"><span class="tabular">${esc(p.tryouts_passed)} dari ${esc(p.tryouts.length)}</span> tryout lulus</p>` : ''}`;
  }

  const certificate = p && p.certificate
    ? `<a href="#/certificates/${esc(p.certificate)}" class="${BTN_SECONDARY} !px-4 !py-2">${ICON.award(16)}Sertifikat</a>`
    : p && p.certificate_eligible
      ? `<a href="${href}" class="${BTN_SECONDARY} !px-4 !py-2">${ICON.award(16)}Ambil sertifikat</a>`
      : '';
  const started = p && (p.materials_done > 0 || p.tryouts.some((t) => t.attempts_used > 0));

  return `
    <li class="${CARD} flex flex-col overflow-hidden">
      <a href="${href}" class="block" tabindex="-1" aria-hidden="true">${courseThumb(course, 'h-28')}</a>
      <div class="flex flex-1 flex-col p-5">
        <h2 class="font-bold leading-snug"><a href="${href}" class="hover:text-brand-700">${esc(course.title)}</a></h2>
        <div class="mt-4 flex-1">${body}</div>
        <div class="mt-5 flex flex-wrap gap-2">
          <a href="${href}" class="${BTN_PRIMARY} !px-4 !py-2">${started ? 'Lanjutkan belajar' : 'Mulai belajar'}</a>
          ${certificate}
        </div>
      </div>
    </li>`;
}

async function viewDashboard() {
  if (!requireAuth('#/dashboard')) return;
  const heading = `<h1 class="text-3xl font-extrabold tracking-tight">Belajar saya</h1>
    <p class="mt-2 text-muted">Kursus yang sudah kamu miliki, progresnya, dan sertifikat yang sudah kamu raih.</p>`;
  setView(`${heading}<div class="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">${
    `<div class="${CARD} space-y-3 p-5">${bone('h-28 w-full')}${bone('h-5 w-2/3')}${bone('h-2.5 w-full')}${bone('h-9 w-32')}</div>`.repeat(3)}</div>`, { title: 'Belajar saya' });

  const { data } = await api('/me/courses');
  if (!data.length) {
    setView(`${heading}<div class="mt-8 ${CARD}">${stateBlock({
      icon: ICON.book(28),
      title: 'Belum ada kursus',
      text: 'Kursus yang kamu beli muncul di sini beserta progres belajarnya.',
      action: `<a href="#/courses" class="${BTN_PRIMARY}">Lihat kursus</a>`,
    })}</div>`, { title: 'Belajar saya' });
    return;
  }

  const certificates = data.filter((d) => d.progress && d.progress.certificate).length;
  setView(`${heading}
    ${certificates ? `<p class="mt-4 inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1.5 text-sm font-semibold text-brand-800">${ICON.award(16)}${esc(certificates)} sertifikat diraih</p>` : ''}
    <ul class="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">${data.map(dashboardCard).join('')}</ul>`, { title: 'Belajar saya' });
  focusHeading();
}

// ---------- certificate (public: anyone with the code can verify it) ----------

const longDate = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });

async function viewCertificate(code) {
  setView(`<div class="mx-auto max-w-4xl ${CARD} space-y-5 p-10" aria-busy="true">${bone('h-6 w-1/3')}${bone('h-12 w-2/3')}${bone('h-6 w-1/2')}</div>`, { title: 'Sertifikat' });

  let c;
  try {
    ({ data: c } = await api(`/certificates/${encodeURIComponent(code)}`, { auth: false }));
  } catch (e) {
    setView(`<div class="mx-auto max-w-xl ${CARD}">${stateBlock({
      icon: ICON.alert(28),
      tone: 'danger',
      title: e.status === 404 ? 'Sertifikat tidak ditemukan' : 'Sertifikat tidak dapat dimuat',
      text: e.status === 404 ? 'Periksa lagi kode sertifikatnya. Kode berbentuk CERT-XXXX-XXXX.' : e.message,
    })}</div>`, { title: 'Sertifikat' });
    return;
  }

  const own = session.user && session.token; // the owner arrives from their learn page
  setView(`
    <div class="mx-auto max-w-4xl">
      <div class="mb-6 flex flex-wrap items-center justify-between gap-3" data-no-print>
        ${own ? backLink('#/dashboard', 'Belajar saya') : '<span></span>'}
        <div class="flex flex-wrap gap-2">
          <button type="button" id="copy-link" class="${BTN_SECONDARY}">Salin tautan verifikasi</button>
          <button type="button" id="print-certificate" class="${BTN_PRIMARY}">${ICON.print(18)}Cetak atau simpan PDF</button>
        </div>
      </div>
      ${c.valid ? '' : `<div class="mb-6" data-no-print>${notice('Sertifikat ini tidak berlaku lagi karena pembelian kursusnya sudah dibatalkan atau dananya dikembalikan.', 'danger')}</div>`}

      <article class="certificate relative overflow-hidden rounded-card border border-line bg-white p-3 shadow-card sm:p-4" aria-labelledby="certificate-name">
        <div class="relative rounded-[8px] border-2 border-brand-700 px-6 py-10 text-center sm:px-14 sm:py-14">
          <div class="pointer-events-none absolute inset-2 rounded-[4px] border border-brand-200" aria-hidden="true"></div>
          <span class="mx-auto flex h-14 w-14 items-center justify-center rounded-full border-2 border-brand-600" aria-hidden="true"><span class="h-7 w-7 rounded-full bg-brand-600"></span></span>
          <p class="mt-5 text-sm font-semibold text-brand-700">Sertifikat penyelesaian ClassHub</p>
          <p class="mt-8 text-[15px] text-muted">Diberikan kepada</p>
          <h1 id="certificate-name" class="mt-2 break-words text-4xl font-extrabold tracking-tight text-ink sm:text-5xl">${esc(c.student_name)}</h1>
          <p class="mx-auto mt-6 max-w-lg text-[15px] leading-relaxed text-muted">karena telah menyelesaikan seluruh materi${c.score !== null ? ' dan lulus tryout' : ''} pada kursus</p>
          <p class="mx-auto mt-2 max-w-2xl break-words text-2xl font-bold leading-snug text-brand-800">${esc(c.course_title)}</p>
          <dl class="mx-auto mt-10 grid max-w-xl grid-cols-1 gap-4 border-t border-line pt-6 text-sm sm:grid-cols-${c.score !== null ? 3 : 2}">
            <div><dt class="text-muted">Tanggal terbit</dt><dd class="mt-1 font-semibold">${esc(longDate.format(new Date(c.issued_at)))}</dd></div>
            ${c.score !== null ? `<div><dt class="text-muted">Rata-rata nilai tryout</dt><dd class="mt-1 font-semibold tabular">${esc(c.score)}</dd></div>` : ''}
            <div><dt class="text-muted">Kode sertifikat</dt><dd class="mt-1 font-semibold tabular">${esc(c.code)}</dd></div>
          </dl>
          ${c.valid ? '' : '<p class="mt-6 text-sm font-bold text-danger-600">Tidak berlaku</p>'}
        </div>
      </article>
      <p class="mt-4 text-center text-sm text-muted">Keaslian sertifikat bisa dicek siapa saja lewat tautan halaman ini.</p>
    </div>`, { title: `Sertifikat ${c.student_name}` });
  focusHeading();

  $('#print-certificate').addEventListener('click', () => window.print());
  $('#copy-link').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      toast('Tautan verifikasi disalin.', 'success');
    } catch (e) {
      toast(`Salin tautan ini: ${location.href}`);
    }
  });
}
