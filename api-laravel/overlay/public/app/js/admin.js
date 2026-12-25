'use strict';

/* Admin and instructor panel: shell, course table and course form.
   Materials, tryouts and questions live in admin-content.js; report, promos and users in admin-reports.js. */

const COURSE_STATUS = {
  published: ['Terbit', 'bg-brand-50 text-brand-700 ring-brand-200'],
  draft: ['Draf', 'bg-paper text-muted ring-line'],
};

function courseStatusBadge(status) {
  const [label, style] = COURSE_STATUS[status] || [status, 'bg-paper text-muted ring-line'];
  return `<span class="inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${style}">${esc(label)}</span>`;
}

/** Stops the view unless the user is logged in with a panel role. Returns false when it stopped. */
function staffOnly({ adminOnly = false } = {}) {
  if (!requireAuth(location.hash)) return false;
  const allowed = adminOnly ? isAdmin() : isStaff();
  if (allowed) return true;
  setView(`<div class="mx-auto max-w-2xl"><div class="${CARD}">${stateBlock({
    icon: ICON.alert(28),
    tone: 'danger',
    title: 'Halaman ini khusus pengelola',
    text: adminOnly ? 'Hanya admin yang dapat membuka halaman ini.' : 'Halaman ini hanya untuk pengajar dan admin.',
    action: `<a href="#/courses" class="${BTN_SECONDARY}">Kembali ke kursus</a>`,
  })}</div></div>`, { title: 'Akses ditolak' });
  return false;
}

/** Loads a course-scoped resource; a course that is missing or someone else's gets a clear page. */
async function loadManaged(request) {
  try {
    return await request();
  } catch (error) {
    if (!(error instanceof ApiError) || ![403, 404].includes(error.status)) throw error;
    setView(adminPage('courses', `<div class="${CARD}">${stateBlock({
      icon: ICON.alert(28),
      tone: 'danger',
      title: 'Kursus tidak ditemukan',
      text: 'Kursus ini tidak ada atau bukan milikmu. Pengajar hanya bisa mengelola kursus yang diajarnya.',
      action: `<a href="#/admin/courses" class="${BTN_SECONDARY}">Kembali ke daftar kursus</a>`,
    })}</div>`), { title: 'Kursus tidak ditemukan' });
    return null;
  }
}

/** 401 sends the user to login; anything else is shown on the form (or as a toast). */
function actionFailed(error, form) {
  if (error instanceof ApiError && error.status === 401) {
    requireAuth(location.hash);
    return;
  }
  if (form) showApiFormError(form, error);
  else toast(error.message || 'Terjadi kesalahan. Coba lagi.', 'error');
}

function adminNav(active) {
  const items = [['courses', '#/admin/courses', 'Kursus', ICON.book(18)]];
  if (isAdmin()) {
    items.push(
      ['reports', '#/admin/reports', 'Laporan penjualan', ICON.chart(18)],
      ['promos', '#/admin/promos', 'Promo', ICON.tag(18)],
      ['users', '#/admin/users', 'Pengguna', ICON.users(18)],
      ['refunds', '#/admin/refunds', 'Refund', ICON.receipt(18)],
    );
  }
  const links = items
    .map(([key, href, label, icon]) => `<a href="${href}" ${key === active ? 'aria-current="page"' : ''}
        class="inline-flex shrink-0 items-center gap-2 border-b-2 border-transparent px-1 pb-3 pt-1 text-sm font-semibold text-muted hover:text-ink
               aria-[current=page]:border-brand-600 aria-[current=page]:text-brand-700">${icon}${label}${key === 'refunds' ? refundBadge() : ''}</a>`)
    .join('');
  return `
    <div class="mb-8 border-b border-line">
      <p class="mb-3 text-sm font-semibold text-muted">${isAdmin() ? 'Panel admin' : 'Panel pengajar'}</p>
      <nav aria-label="Menu panel" class="-mb-px flex gap-6 overflow-x-auto">${links}</nav>
    </div>`;
}

function adminPage(active, body) {
  // Runs after the caller has put this markup on the page.
  setTimeout(refreshRefundBadge, 0);
  return `<div class="mx-auto max-w-page">${adminNav(active)}${body}</div>`;
}

// ---------- open refund cases badge (admin only) ----------

const REFUND_COUNT_TTL_MS = 30000;
const refundCount = { open: 0, fetchedAt: 0 };

function refundBadge() {
  const n = refundCount.open;
  return `<span data-refund-badge class="relative ${n ? 'inline-flex' : 'hidden'} items-center"><span class="sr-only">, </span>
    <span class="inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-danger-600 px-1.5 py-0.5 text-[11px] font-bold leading-none text-white tabular">${esc(n)}</span>
    <span class="sr-only"> kasus terbuka</span></span>`;
}

function setRefundCount(open) {
  refundCount.open = Number(open) || 0;
  refundCount.fetchedAt = Date.now();
  $$('[data-refund-badge]').forEach((badge) => {
    badge.outerHTML = refundBadge();
  });
}

async function refreshRefundBadge() {
  if (!isAdmin() || Date.now() - refundCount.fetchedAt < REFUND_COUNT_TTL_MS) return;
  try {
    const { data } = await api('/admin/refund-cases/count');
    setRefundCount(data.open);
  } catch (e) { /* the badge is a hint; the page itself reports errors */ }
}

const pageHeading = (title, text, action = '') => `
  <div class="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
    <div>
      <h1 class="text-2xl font-extrabold tracking-tight sm:text-3xl">${esc(title)}</h1>
      ${text ? `<p class="mt-1 text-[15px] text-muted">${esc(text)}</p>` : ''}
    </div>
    ${action}
  </div>`;

const fieldLabelHtml = (id, label, hint = '') => `
  <label for="${id}" class="mb-1.5 block text-sm font-semibold text-ink">${esc(label)}</label>
  ${hint ? `<p id="${id}-hint" class="-mt-1 mb-1.5 text-xs text-muted">${esc(hint)}</p>` : ''}`;

// ---------- course table ----------

async function viewAdminCourses(params) {
  if (!staffOnly()) return;
  const loading = `<div class="${CARD} space-y-4 p-6">${bone('h-5 w-1/3')}${bone('h-12 w-full')}${bone('h-12 w-full')}${bone('h-12 w-full')}</div>`;
  setView(adminPage('courses', pageHeading('Kursus', '') + loading), { title: 'Kelola kursus' });

  const { data } = await api('/admin/courses');
  const filter = params.get('status') || 'all';
  const shown = data.filter((c) => filter === 'all' || c.status === filter);

  const addButton = `<a href="#/admin/courses/new" class="${BTN_PRIMARY}">${ICON.plus(18)}Tambah kursus</a>`;
  const intro = isAdmin() ? 'Semua kursus di ClassHub.' : 'Kursus yang kamu ajar. Draf tidak terlihat oleh siswa.';
  const filters = [['all', 'Semua'], ['published', 'Terbit'], ['draft', 'Draf']]
    .map(([key, label]) => {
      const count = key === 'all' ? data.length : data.filter((c) => c.status === key).length;
      return `<a href="#/admin/courses${key === 'all' ? '' : `?status=${key}`}" ${key === filter ? 'aria-current="true"' : ''}
          class="rounded-full border border-line bg-white px-3.5 py-1.5 text-sm font-semibold text-muted hover:border-brand-300
                 aria-[current=true]:border-brand-600 aria-[current=true]:bg-brand-50 aria-[current=true]:text-brand-700">${label} <span class="tabular">${count}</span></a>`;
    })
    .join('');

  const empty = `<div class="${CARD}">${stateBlock({
    title: data.length ? 'Tidak ada kursus dengan status ini' : 'Belum ada kursus',
    text: data.length ? 'Pilih filter lain untuk melihat kursus.' : 'Buat kursus pertama, lalu tambahkan materi dan tryout.',
    action: data.length ? '' : addButton,
  })}</div>`;

  setView(adminPage('courses', `
    ${pageHeading('Kursus', intro, addButton)}
    <div class="mb-4 flex flex-wrap gap-2" aria-label="Saring status">${filters}</div>
    ${shown.length ? courseTable(shown) + courseCards(shown) : empty}`), { title: 'Kelola kursus' });
  focusHeading();
}

function courseTable(courses) {
  const rows = courses
    .map((c) => `
      <tr class="border-t border-line align-middle">
        <td class="py-3 pl-5 pr-3">
          <div class="flex items-center gap-3">
            <div class="w-16 shrink-0 overflow-hidden rounded-lg">${courseThumb(c, 'h-11')}</div>
            <div class="min-w-0">
              <a href="#/admin/courses/${esc(c.id)}" class="block truncate font-semibold text-ink hover:text-brand-700">${esc(c.title)}</a>
              <p class="truncate text-xs text-muted">${c.instructor ? esc(c.instructor.name) : 'Belum ada pengajar'}</p>
            </div>
          </div>
        </td>
        <td class="px-3 py-3">${courseStatusBadge(c.status)}</td>
        <td class="px-3 py-3 text-right font-semibold tabular">${money(c.price)}</td>
        <td class="px-3 py-3 text-right tabular">${esc(c.paid_orders_count)}</td>
        <td class="px-3 py-3 text-sm text-muted">${esc(formatDate(c.updated_at))}</td>
        <td class="py-3 pl-3 pr-5 text-right"><a href="#/admin/courses/${esc(c.id)}" class="${LINK} text-sm">Kelola</a></td>
      </tr>`)
    .join('');
  return `
    <div class="${CARD} relative hidden overflow-hidden md:block">
      <table class="w-full text-left text-[15px]">
        <caption class="sr-only">Daftar kursus</caption>
        <thead class="bg-paper text-xs font-semibold text-muted">
          <tr>
            <th scope="col" class="py-3 pl-5 pr-3">Kursus</th>
            <th scope="col" class="px-3 py-3">Status</th>
            <th scope="col" class="px-3 py-3 text-right">Harga</th>
            <th scope="col" class="px-3 py-3 text-right">Terjual</th>
            <th scope="col" class="px-3 py-3">Diperbarui</th>
            <th scope="col" class="py-3 pl-3 pr-5"><span class="sr-only">Aksi</span></th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

function courseCards(courses) {
  const items = courses
    .map((c) => `
      <li>
        <a href="#/admin/courses/${esc(c.id)}" class="flex items-center gap-3 p-4 hover:bg-paper">
          <div class="w-14 shrink-0 overflow-hidden rounded-lg">${courseThumb(c, 'h-10')}</div>
          <div class="min-w-0 flex-1">
            <p class="truncate font-semibold">${esc(c.title)}</p>
            <p class="mt-0.5 text-sm text-muted tabular">${money(c.price)}, ${esc(c.paid_orders_count)} terjual</p>
          </div>
          ${courseStatusBadge(c.status)}
        </a>
      </li>`)
    .join('');
  return `<ul class="${CARD} divide-y divide-line overflow-hidden md:hidden">${items}</ul>`;
}

// ---------- course page (detail form + content tabs) ----------

const COURSE_TABS = [['detail', 'Detail kursus'], ['materials', 'Materi'], ['tryouts', 'Tryout']];

async function viewAdminCourse(id, params) {
  if (!staffOnly()) return;
  const isNew = id === 'new';
  const tab = isNew ? 'detail' : (COURSE_TABS.find(([key]) => key === params.get('tab')) || COURSE_TABS[0])[0];

  setView(adminPage('courses', `<div class="${CARD} space-y-4 p-6">${bone('h-7 w-1/2')}${bone('h-12 w-full')}${bone('h-32 w-full')}</div>`),
    { title: 'Kelola kursus' });

  const loaded = await loadManaged(() => Promise.all([
    isNew ? Promise.resolve(null) : api(`/admin/courses/${encodeURIComponent(id)}`).then((r) => r.data),
    isAdmin() ? api('/admin/users?role=instructor').then((r) => r.data).catch(() => []) : Promise.resolve([]),
  ]));
  if (!loaded) return;
  const [course, instructors] = loaded;

  const tabs = isNew ? '' : `
    <nav aria-label="Bagian kursus" class="mb-6 flex gap-2 overflow-x-auto">
      ${COURSE_TABS.map(([key, label]) => `<a href="#/admin/courses/${esc(course.id)}${key === 'detail' ? '' : `?tab=${key}`}" ${key === tab ? 'aria-current="page"' : ''}
          class="shrink-0 rounded-card px-4 py-2 text-sm font-semibold text-muted hover:bg-white hover:text-ink aria-[current=page]:bg-white aria-[current=page]:text-brand-700 aria-[current=page]:shadow-card">${label}</a>`).join('')}
    </nav>`;

  const heading = `
    <div class="mb-6">
      ${backLink('#/admin/courses', 'Semua kursus')}
      <div class="mt-3 flex flex-wrap items-center gap-3">
        <h1 class="text-2xl font-extrabold tracking-tight sm:text-3xl">${isNew ? 'Tambah kursus' : esc(course.title)}</h1>
        ${isNew ? '' : courseStatusBadge(course.status)}
      </div>
      ${!isNew && course.status === 'draft' ? '<p class="mt-1 text-sm text-muted">Draf belum terlihat oleh siswa. Terbitkan setelah materi dan tryout siap.</p>' : ''}
    </div>`;

  setView(adminPage('courses', heading + tabs + '<div id="course-tab"></div>'), { title: isNew ? 'Tambah kursus' : course.title });

  if (tab === 'materials') await renderMaterialsTab(course);
  else if (tab === 'tryouts') await renderTryoutsTab(course);
  else renderCourseForm(course, instructors);
  focusHeading();
}

function renderCourseForm(course, instructors) {
  const c = course || { title: '', description: '', price: '', thumbnail_url: '', status: 'draft', instructor: null };
  const instructorField = isAdmin() ? `
    <div>
      ${fieldLabelHtml('course-instructor', 'Pengajar', 'Pengajar hanya bisa mengelola kursus miliknya sendiri.')}
      <select id="course-instructor" name="instructor_id" class="${INPUT}">
        <option value="">Belum ada pengajar</option>
        ${instructors.map((u) => `<option value="${esc(u.id)}" ${c.instructor && c.instructor.id === u.id ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}
      </select>
    </div>` : '';

  const statusOption = (value, label, hint) => `
    <label class="flex cursor-pointer items-start gap-3 rounded-card border border-line bg-white p-4 has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50">
      <input type="radio" name="status" value="${value}" ${c.status === value ? 'checked' : ''} class="mt-1 h-4 w-4 accent-brand-600">
      <span><span class="block text-sm font-semibold">${label}</span><span class="block text-xs text-muted">${hint}</span></span>
    </label>`;

  $('#course-tab').innerHTML = `
    <div class="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <form id="course-form" class="${CARD} space-y-5 p-6" novalidate>
        <div data-form-error class="empty:hidden"></div>
        <div>${fieldLabelHtml('course-title', 'Judul kursus')}<input id="course-title" name="title" required maxlength="200" class="${INPUT}" value="${esc(c.title)}"></div>
        <div>${fieldLabelHtml('course-description', 'Deskripsi', 'Ceritakan apa yang dipelajari dan untuk siapa kursus ini.')}
          <textarea id="course-description" name="description" rows="5" maxlength="5000" class="${INPUT}">${esc(c.description || '')}</textarea></div>
        <div class="grid gap-5 sm:grid-cols-2">
          <div>${fieldLabelHtml('course-price', 'Harga (Rp)')}<input id="course-price" name="price" type="number" inputmode="numeric" min="0" step="1000" required class="${INPUT} tabular" value="${esc(c.price)}"></div>
          ${instructorField}
        </div>
        <div>${fieldLabelHtml('course-thumb', 'URL gambar sampul', 'Opsional. Kosongkan untuk memakai sampul bawaan.')}
          <input id="course-thumb" name="thumbnail_url" type="url" maxlength="500" placeholder="https://" class="${INPUT}" value="${esc(c.thumbnail_url || '')}"></div>
        <fieldset>
          <legend class="mb-1.5 text-sm font-semibold">Status</legend>
          <div class="grid gap-3 sm:grid-cols-2">
            ${statusOption('draft', 'Draf', 'Hanya terlihat di panel.')}
            ${statusOption('published', 'Terbit', 'Tampil di katalog dan bisa dibeli.')}
          </div>
        </fieldset>
        <div class="flex justify-end border-t border-line pt-5">
          <button type="submit" class="${BTN_PRIMARY}">${course ? 'Simpan perubahan' : 'Buat kursus'}</button>
        </div>
      </form>
      <aside class="space-y-4">
        <div class="${CARD} overflow-hidden">
          <div id="thumb-preview">${courseThumb({ id: c.id || 1, title: c.title || 'K', thumbnail_url: c.thumbnail_url })}</div>
          <p class="p-4 text-xs text-muted">Pratinjau sampul di katalog.</p>
        </div>
        ${course ? `
          <div class="${CARD} p-5">
            <h2 class="font-bold">Hapus kursus</h2>
            <p class="mt-1 text-sm text-muted">Materi dan tryout ikut terhapus. Kursus yang sudah pernah dipesan tidak bisa dihapus.</p>
            <button type="button" id="delete-course" class="${BTN_SECONDARY} mt-4 w-full !text-danger-600 hover:!border-danger-200 hover:!bg-danger-50">${ICON.trash(18)}Hapus kursus</button>
          </div>` : ''}
      </aside>
    </div>`;

  const form = $('#course-form');
  const preview = () => {
    $('#thumb-preview').innerHTML = courseThumb({ id: c.id || 1, title: form.elements.title.value || 'K', thumbnail_url: form.elements.thumbnail_url.value.trim() });
  };
  form.elements.thumbnail_url.addEventListener('change', preview);
  form.elements.title.addEventListener('change', preview);
  form.addEventListener('submit', (event) => saveCourse(event, course));

  const del = $('#delete-course');
  if (del) del.addEventListener('click', () => deleteCourse(course));
}

async function saveCourse(event, course) {
  event.preventDefault();
  const form = event.target;
  clearFormError(form);
  const values = formValues(form);
  const body = {
    title: values.title,
    description: values.description,
    price: values.price === null ? null : Number(values.price),
    thumbnail_url: values.thumbnail_url,
    status: values.status,
  };
  if (isAdmin()) body.instructor_id = values.instructor_id === null ? null : Number(values.instructor_id);

  const done = busy($('button[type="submit"]', form), 'Menyimpan...');
  try {
    const { data } = course
      ? await api(`/admin/courses/${encodeURIComponent(course.id)}`, { method: 'PUT', body })
      : await api('/admin/courses', { method: 'POST', body });
    toast(course ? 'Perubahan disimpan.' : 'Kursus dibuat. Sekarang tambahkan materi.', 'success');
    go(course ? `#/admin/courses/${data.id}` : `#/admin/courses/${data.id}?tab=materials`);
  } catch (error) {
    done();
    actionFailed(error, form);
  }
}

async function deleteCourse(course) {
  const ok = await confirmDialog({
    title: `Hapus "${course.title}"?`,
    text: 'Kursus beserta materi dan tryoutnya akan dihapus permanen.',
    confirmLabel: 'Hapus kursus',
  });
  if (!ok) return;
  try {
    await api(`/admin/courses/${encodeURIComponent(course.id)}`, { method: 'DELETE' });
    toast('Kursus dihapus.', 'success');
    go('#/admin/courses');
  } catch (error) {
    actionFailed(error);
  }
}
