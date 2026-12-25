'use strict';

/* Admin panel: materials and tryouts of a course, and the tryout question editor. */

// MATERIAL_TYPES comes from learn.js and LETTERS from tryout.js (shared script scope).

const coursePath = (course) => `/admin/courses/${encodeURIComponent(course.id)}`;

function contentError(error) {
  return `<div class="${CARD}">${stateBlock({
    icon: ICON.cloudOff(28),
    tone: 'danger',
    title: 'Materi dan tryout belum bisa dimuat',
    text: error.message,
    action: `<button type="button" data-retry="${esc(location.hash)}" class="${BTN_SECONDARY}">Coba lagi</button>`,
  })}</div>`;
}

// ---------- materials ----------

async function renderMaterialsTab(course) {
  const box = $('#course-tab');
  box.innerHTML = `<div class="${CARD} space-y-3 p-6">${bone('h-12 w-full')}${bone('h-12 w-full')}</div>`;
  let materials;
  try {
    ({ data: materials } = await api(`${coursePath(course)}/materials`));
  } catch (error) {
    if (error.status === 401) throw error;
    box.innerHTML = contentError(error);
    return;
  }

  const rows = materials
    .map((m) => `
      <li class="flex items-center gap-4 p-4" data-material="${esc(m.id)}">
        <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700">${(ICON[m.type] || ICON.article)(20)}</span>
        <div class="min-w-0 flex-1">
          <p class="truncate font-semibold">${esc(m.title)}</p>
          <p class="truncate text-sm text-muted">${esc(typeOf(m).label)}, urutan ${esc(m.position)}</p>
        </div>
        <button type="button" data-edit-material="${esc(m.id)}" class="${BTN_QUIET} !px-3" aria-label="Ubah ${esc(m.title)}">${ICON.edit(18)}<span class="hidden sm:inline">Ubah</span></button>
        <button type="button" data-delete-material="${esc(m.id)}" class="${BTN_QUIET} !px-3 !text-danger-600 hover:!bg-danger-50" aria-label="Hapus ${esc(m.title)}">${ICON.trash(18)}</button>
      </li>`)
    .join('');

  box.innerHTML = `
    <div class="grid gap-6 lg:grid-cols-[1fr_22rem]">
      <section aria-labelledby="materials-title" class="${CARD} overflow-hidden">
        <h2 id="materials-title" class="border-b border-line px-5 py-4 font-bold">Materi <span class="font-semibold text-muted tabular">(${materials.length})</span></h2>
        ${materials.length ? `<ul class="divide-y divide-line">${rows}</ul>` : stateBlock({ title: 'Belum ada materi', text: 'Tambahkan video, PDF, atau artikel lewat formulir di samping.' })}
      </section>
      <div id="material-form-box">${materialForm(null, materials.length + 1)}</div>
    </div>`;

  wireMaterialForm(course, null);
  $$('[data-edit-material]', box).forEach((btn) => btn.addEventListener('click', () => {
    const material = materials.find((m) => String(m.id) === btn.dataset.editMaterial);
    $('#material-form-box').innerHTML = materialForm(material);
    wireMaterialForm(course, material);
    $('#material-title').focus();
  }));
  $$('[data-delete-material]', box).forEach((btn) => btn.addEventListener('click', async () => {
    const material = materials.find((m) => String(m.id) === btn.dataset.deleteMaterial);
    const ok = await confirmDialog({ title: `Hapus materi "${material.title}"?`, text: 'Siswa tidak akan melihat materi ini lagi.', confirmLabel: 'Hapus materi' });
    if (!ok) return;
    try {
      await api(`${coursePath(course)}/materials/${encodeURIComponent(material.id)}`, { method: 'DELETE' });
      toast('Materi dihapus.', 'success');
      renderMaterialsTab(course);
    } catch (error) {
      actionFailed(error);
    }
  }));
}

function materialForm(material, nextPosition = 1) {
  const m = material || { title: '', type: 'video', url: '', position: nextPosition };
  return `
    <form id="material-form" class="${CARD} space-y-4 p-5" novalidate>
      <h2 class="font-bold">${material ? 'Ubah materi' : 'Tambah materi'}</h2>
      <div data-form-error class="empty:hidden"></div>
      <div>${fieldLabelHtml('material-title', 'Judul')}<input id="material-title" name="title" required maxlength="200" class="${INPUT}" value="${esc(m.title)}"></div>
      <div class="grid grid-cols-[1fr_6rem] gap-3">
        <div>${fieldLabelHtml('material-type', 'Jenis')}
          <select id="material-type" name="type" class="${INPUT}">
            ${Object.entries(MATERIAL_TYPES).map(([value, { label }]) => `<option value="${value}" ${m.type === value ? 'selected' : ''}>${label}</option>`).join('')}
          </select></div>
        <div>${fieldLabelHtml('material-position', 'Urutan')}<input id="material-position" name="position" type="number" min="0" class="${INPUT} tabular" value="${esc(m.position)}"></div>
      </div>
      <div>${fieldLabelHtml('material-url', 'Tautan', 'Alamat video, file PDF, atau artikel.')}<input id="material-url" name="url" type="url" required placeholder="https://" class="${INPUT}" value="${esc(m.url)}"></div>
      <div class="flex justify-end gap-2 pt-1">
        ${material ? `<button type="button" data-cancel class="${BTN_SECONDARY}">Batal</button>` : ''}
        <button type="submit" class="${BTN_PRIMARY}">${material ? 'Simpan' : 'Tambah materi'}</button>
      </div>
    </form>`;
}

function wireMaterialForm(course, material) {
  const form = $('#material-form');
  const cancel = $('[data-cancel]', form);
  if (cancel) cancel.addEventListener('click', () => renderMaterialsTab(course));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearFormError(form);
    const v = formValues(form);
    const body = { title: v.title, type: v.type, url: v.url, position: v.position === null ? 0 : Number(v.position) };
    const done = busy($('button[type="submit"]', form), 'Menyimpan...');
    try {
      const base = `${coursePath(course)}/materials`;
      if (material) await api(`${base}/${encodeURIComponent(material.id)}`, { method: 'PUT', body });
      else await api(base, { method: 'POST', body });
      toast(material ? 'Materi diperbarui.' : 'Materi ditambahkan.', 'success');
      renderMaterialsTab(course);
    } catch (error) {
      done();
      actionFailed(error, form);
    }
  });
}

// ---------- tryouts ----------

async function renderTryoutsTab(course) {
  const box = $('#course-tab');
  box.innerHTML = `<div class="${CARD} space-y-3 p-6">${bone('h-16 w-full')}${bone('h-16 w-full')}</div>`;
  let tryouts;
  try {
    ({ data: tryouts } = await api(`${coursePath(course)}/tryouts`));
  } catch (error) {
    if (error.status === 401) throw error;
    box.innerHTML = contentError(error);
    return;
  }

  const cards = tryouts
    .map((t) => `
      <li class="flex flex-col gap-3 p-5 sm:flex-row sm:items-center">
        <div class="min-w-0 flex-1">
          <p class="font-semibold">${esc(t.title)}</p>
          <p class="mt-0.5 flex flex-wrap gap-x-4 text-sm text-muted">
            <span class="inline-flex items-center gap-1">${ICON.clock(15)}${esc(t.duration_minutes)} menit</span>
            <span class="inline-flex items-center gap-1">${ICON.list(15)}${esc(t.question_count)} soal</span>
            <span class="inline-flex items-center gap-1">${ICON.award(15)}Lulus ${esc(t.pass_score ?? 70)}</span>
            <span>${Number(t.max_attempts) > 0 ? `Maks. ${esc(t.max_attempts)}x percobaan` : 'Tanpa batas percobaan'}</span>
          </p>
        </div>
        <div class="flex gap-1">
          <a href="#/admin/courses/${esc(course.id)}/tryouts/${esc(t.id)}" class="${BTN_SECONDARY} !px-3.5 !py-2">${ICON.edit(16)}Kelola soal</a>
          <button type="button" data-edit-tryout="${esc(t.id)}" class="${BTN_QUIET} !px-3" aria-label="Ubah pengaturan ${esc(t.title)}">${ICON.edit(18)}<span class="hidden sm:inline">Ubah</span></button>
          <button type="button" data-delete-tryout="${esc(t.id)}" class="${BTN_QUIET} !px-3 !text-danger-600 hover:!bg-danger-50" aria-label="Hapus ${esc(t.title)}">${ICON.trash(18)}</button>
        </div>
      </li>`)
    .join('');

  box.innerHTML = `
    <div class="grid gap-6 lg:grid-cols-[1fr_22rem]">
      <section aria-labelledby="tryouts-title" class="${CARD} overflow-hidden">
        <h2 id="tryouts-title" class="border-b border-line px-5 py-4 font-bold">Tryout <span class="font-semibold text-muted tabular">(${tryouts.length})</span></h2>
        ${tryouts.length ? `<ul class="divide-y divide-line">${cards}</ul>` : stateBlock({ icon: ICON.trophy(28), title: 'Belum ada tryout', text: 'Buat tryout, lalu isi soalnya di editor soal.' })}
      </section>
      <div id="tryout-form-box">${tryoutForm(null)}</div>
    </div>`;

  wireTryoutForm(course, null);
  $$('[data-edit-tryout]', box).forEach((btn) => btn.addEventListener('click', () => {
    const tryout = tryouts.find((t) => String(t.id) === btn.dataset.editTryout);
    $('#tryout-form-box').innerHTML = tryoutForm(tryout);
    wireTryoutForm(course, tryout);
    $('#tryout-title').focus();
  }));
  $$('[data-delete-tryout]', box).forEach((btn) => btn.addEventListener('click', async () => {
    const tryout = tryouts.find((t) => String(t.id) === btn.dataset.deleteTryout);
    const ok = await confirmDialog({ title: `Hapus tryout "${tryout.title}"?`, text: 'Semua soalnya ikut terhapus. Tryout yang sudah dikerjakan siswa tidak bisa dihapus.', confirmLabel: 'Hapus tryout' });
    if (!ok) return;
    try {
      await api(`${coursePath(course)}/tryouts/${encodeURIComponent(tryout.id)}`, { method: 'DELETE' });
      toast('Tryout dihapus.', 'success');
      renderTryoutsTab(course);
    } catch (error) {
      actionFailed(error);
    }
  }));
}

function tryoutForm(tryout) {
  const t = tryout || { title: '', duration_minutes: 30, max_attempts: 0, pass_score: 70 };
  return `
    <form id="tryout-form" class="${CARD} space-y-4 p-5" novalidate>
      <h2 class="font-bold">${tryout ? 'Ubah tryout' : 'Buat tryout'}</h2>
      <div data-form-error class="empty:hidden"></div>
      <div>${fieldLabelHtml('tryout-title', 'Judul')}<input id="tryout-title" name="title" required maxlength="200" class="${INPUT}" value="${esc(t.title)}"></div>
      <div>${fieldLabelHtml('tryout-duration', 'Durasi (menit)', 'Antara 1 dan 300 menit.')}<input id="tryout-duration" name="duration_minutes" type="number" min="1" max="300" required class="${INPUT} tabular" value="${esc(t.duration_minutes)}"></div>
      <div class="grid gap-4 sm:grid-cols-2">
        <div class="min-w-0">${fieldLabelHtml('tryout-attempts', 'Batas percobaan per siswa', 'Isi 0 untuk tanpa batas (maks. 20).')}<input id="tryout-attempts" name="max_attempts" type="number" min="0" max="20" required class="${INPUT} tabular" value="${esc(t.max_attempts ?? 0)}"></div>
        <div class="min-w-0">${fieldLabelHtml('tryout-pass', 'Nilai lulus', 'Nilai terbaik minimal ini (0 sampai 100) untuk sertifikat.')}<input id="tryout-pass" name="pass_score" type="number" min="0" max="100" required class="${INPUT} tabular" value="${esc(t.pass_score ?? 70)}"></div>
      </div>
      <div class="flex justify-end gap-2 pt-1">
        ${tryout ? `<button type="button" data-cancel class="${BTN_SECONDARY}">Batal</button>` : ''}
        <button type="submit" class="${BTN_PRIMARY}">${tryout ? 'Simpan' : 'Buat tryout'}</button>
      </div>
    </form>`;
}

function wireTryoutForm(course, tryout) {
  const form = $('#tryout-form');
  const cancel = $('[data-cancel]', form);
  if (cancel) cancel.addEventListener('click', () => renderTryoutsTab(course));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearFormError(form);
    const v = formValues(form);
    const num = (value) => (value === null ? null : Number(value));
    const body = {
      title: v.title,
      duration_minutes: num(v.duration_minutes),
      max_attempts: num(v.max_attempts),
      pass_score: num(v.pass_score),
    };
    const done = busy($('button[type="submit"]', form), 'Menyimpan...');
    try {
      const base = `${coursePath(course)}/tryouts`;
      if (tryout) {
        await api(`${base}/${encodeURIComponent(tryout.id)}`, { method: 'PUT', body });
        toast('Tryout diperbarui.', 'success');
        renderTryoutsTab(course);
      } else {
        const { data } = await api(base, { method: 'POST', body });
        toast('Tryout dibuat. Sekarang tambahkan soalnya.', 'success');
        go(`#/admin/courses/${course.id}/tryouts/${data.id}`);
      }
    } catch (error) {
      done();
      actionFailed(error, form);
    }
  });
}

// ---------- question editor ----------

async function viewAdminQuestions(courseId, tryoutId) {
  if (!staffOnly()) return;
  setView(adminPage('courses', `<div class="${CARD} space-y-4 p-6">${bone('h-7 w-1/2')}${bone('h-24 w-full')}${bone('h-24 w-full')}</div>`), { title: 'Editor soal' });

  const base = `/admin/courses/${encodeURIComponent(courseId)}/tryouts/${encodeURIComponent(tryoutId)}/questions`;
  const response = await loadManaged(() => api(base));
  if (!response) return;
  const { data } = response;
  const state = { base, courseId, tryout: data.tryout, questions: data.questions, locked: Boolean(data.locked) };
  renderQuestionEditor(state);
  focusHeading();
}

function renderQuestionEditor(state) {
  const { tryout, questions } = state;
  const list = questions
    .map((q, i) => `
      <li class="${CARD} p-5">
        <div class="flex items-start gap-4">
          <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-paper text-sm font-bold tabular">${i + 1}</span>
          <div class="min-w-0 flex-1">
            <p class="whitespace-pre-line font-semibold leading-relaxed">${esc(q.body)}</p>
            <ul class="mt-3 space-y-1.5">
              ${q.options.map((opt, k) => `
                <li class="flex items-start gap-2.5 text-[15px] ${LETTERS[k] === q.correct_option ? 'font-semibold text-brand-800' : 'text-muted'}">
                  <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-[1.5px] text-[11px] font-bold
                    ${LETTERS[k] === q.correct_option ? 'border-brand-600 bg-brand-600 text-white' : 'border-line'}">${LETTERS[k]}</span>
                  <span class="pt-0.5">${esc(opt)}${LETTERS[k] === q.correct_option ? '<span class="sr-only"> (kunci jawaban)</span>' : ''}</span>
                </li>`).join('')}
            </ul>
            ${q.explanation ? `<p class="mt-3 rounded-card bg-paper px-3 py-2 text-sm text-muted"><span class="font-semibold text-ink">Pembahasan:</span> ${esc(q.explanation)}</p>` : ''}
          </div>
          <div class="flex shrink-0 flex-col gap-1 sm:flex-row">
            <button type="button" data-edit-question="${esc(q.id)}" class="${BTN_QUIET} !px-3" aria-label="Ubah soal ${i + 1}">${ICON.edit(18)}</button>
            ${state.locked ? '' : `<button type="button" data-delete-question="${esc(q.id)}" class="${BTN_QUIET} !px-3 !text-danger-600 hover:!bg-danger-50" aria-label="Hapus soal ${i + 1}">${ICON.trash(18)}</button>`}
          </div>
        </div>
      </li>`)
    .join('');

  setView(adminPage('courses', `
    <div class="mb-6">
      ${backLink(`#/admin/courses/${esc(state.courseId)}?tab=tryouts`, 'Daftar tryout')}
      <h1 class="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">${esc(tryout.title)}</h1>
      <p class="mt-1 text-[15px] text-muted">${esc(tryout.duration_minutes)} menit, ${questions.length} soal. Kunci jawaban hanya terlihat di sini dan setelah siswa mengumpulkan.</p>
      ${state.locked ? `<div class="mt-4">${notice('Tryout ini sudah dikerjakan siswa. Kamu masih bisa membetulkan teks soal dan pembahasan, tetapi pilihan dan kunci jawaban dikunci agar nilai tetap adil.')}</div>` : ''}
    </div>
    <div class="grid items-start gap-6 lg:grid-cols-[1fr_26rem]">
      <section aria-label="Daftar soal">
        ${questions.length ? `<ol class="space-y-4">${list}</ol>` : `<div class="${CARD}">${stateBlock({ icon: ICON.list(28), title: 'Belum ada soal', text: 'Tulis soal pertama lewat formulir di samping. Siswa baru bisa mengerjakan setelah ada soal.' })}</div>`}
      </section>
      <div id="question-form-box" class="lg:sticky lg:top-6"></div>
    </div>`), { title: `Soal ${tryout.title}` });

  showQuestionForm(state, null);
  $$('[data-edit-question]').forEach((btn) => btn.addEventListener('click', () => {
    showQuestionForm(state, questions.find((q) => String(q.id) === btn.dataset.editQuestion));
    $('#question-body').focus();
  }));
  $$('[data-delete-question]').forEach((btn) => btn.addEventListener('click', () => deleteQuestion(state, btn.dataset.deleteQuestion)));
}

function optionRow(index, text, isKey) {
  const letter = LETTERS[index];
  return `
    <div class="flex items-center gap-2.5" data-option-row>
      <label class="relative flex shrink-0 cursor-pointer" title="Jadikan kunci jawaban">
        <input type="radio" name="correct_option" value="${letter}" ${isKey ? 'checked' : ''} class="peer sr-only">
        <span class="flex h-9 w-9 items-center justify-center rounded-full border-2 border-line text-sm font-bold text-muted
                     peer-checked:border-brand-600 peer-checked:bg-brand-600 peer-checked:text-white peer-focus-visible:ring-4 peer-focus-visible:ring-brand-100">${letter}</span>
        <span class="sr-only">Pilihan ${letter} sebagai kunci jawaban</span>
      </label>
      <input name="options.${index}" aria-label="Teks pilihan ${letter}" required maxlength="1000" class="${INPUT} !py-2.5" value="${esc(text)}">
    </div>`;
}

function showQuestionForm(state, question) {
  if (state.locked && !question) {
    $('#question-form-box').innerHTML = `<div class="${CARD} p-5">
      <h2 class="font-bold">Membetulkan soal</h2>
      <p class="mt-1 text-sm text-muted">Pilih tombol ubah pada soal untuk membetulkan teks pertanyaan atau pembahasannya. Soal baru tidak bisa ditambahkan ke tryout yang sudah dikerjakan.</p>
    </div>`;
    return;
  }
  const q = question || { body: '', options: ['', '', '', ''], correct_option: 'A', explanation: '' };
  const box = $('#question-form-box');
  box.innerHTML = `
    <form id="question-form" class="${CARD} space-y-4 p-5" novalidate>
      <h2 class="font-bold">${question ? 'Ubah soal' : 'Tambah soal'}</h2>
      <div data-form-error class="empty:hidden"></div>
      <div>${fieldLabelHtml('question-body', 'Pertanyaan')}<textarea id="question-body" name="body" rows="3" required maxlength="5000" class="${INPUT}">${esc(q.body)}</textarea></div>
      <fieldset>
        <legend class="mb-1 text-sm font-semibold">Pilihan jawaban</legend>
        <p class="mb-2.5 text-xs text-muted">${state.locked ? 'Pilihan dan kunci jawaban dikunci karena tryout sudah dikerjakan.' : 'Pilih huruf untuk menandai kunci jawaban. 4 sampai 5 pilihan.'}</p>
        <div id="option-rows" class="space-y-2.5">${q.options.map((text, i) => optionRow(i, text, LETTERS[i] === q.correct_option)).join('')}</div>
        <div class="mt-2.5 flex gap-2">
          <button type="button" id="add-option" class="${BTN_QUIET} !px-3 !py-2">${ICON.plus(16)}Tambah pilihan E</button>
          <button type="button" id="remove-option" class="${BTN_QUIET} !px-3 !py-2 !text-danger-600">Hapus pilihan E</button>
        </div>
      </fieldset>
      <div>${fieldLabelHtml('question-explanation', 'Pembahasan', 'Opsional. Ditampilkan setelah siswa mengumpulkan.')}
        <textarea id="question-explanation" name="explanation" rows="2" maxlength="5000" class="${INPUT}">${esc(q.explanation || '')}</textarea></div>
      <div class="flex justify-end gap-2 border-t border-line pt-4">
        ${question ? `<button type="button" data-cancel class="${BTN_SECONDARY}">Batal</button>` : ''}
        <button type="submit" class="${BTN_PRIMARY}">${question ? 'Simpan soal' : 'Tambah soal'}</button>
      </div>
    </form>`;

  const form = $('#question-form');
  const rows = $('#option-rows');
  if (state.locked) lockOptionInputs(rows);
  const syncOptionButtons = () => {
    const count = $$('[data-option-row]', rows).length;
    if (state.locked) {
      $('#add-option').classList.add('!hidden');
      $('#remove-option').classList.add('!hidden');
      return;
    }
    // A class, not the hidden attribute: the button's inline-flex class would win over [hidden].
    $('#add-option').classList.toggle('!hidden', count >= LETTERS.length);
    $('#remove-option').classList.toggle('!hidden', count <= 4);
  };
  syncOptionButtons();
  $('#add-option').addEventListener('click', () => {
    rows.insertAdjacentHTML('beforeend', optionRow($$('[data-option-row]', rows).length, '', false));
    syncOptionButtons();
    $('[data-option-row]:last-child input[name^="options."]', rows).focus();
  });
  $('#remove-option').addEventListener('click', () => {
    const last = $('[data-option-row]:last-child', rows);
    const wasKey = $('input[type="radio"]', last).checked;
    last.remove();
    if (wasKey) $('input[type="radio"]', rows).checked = true;
    syncOptionButtons();
  });
  const cancel = $('[data-cancel]', form);
  if (cancel) cancel.addEventListener('click', () => showQuestionForm(state, null));
  form.addEventListener('submit', (event) => saveQuestion(event, state, question));
}

/** A taken tryout: options and key are shown but cannot be changed (the server refuses too). */
function lockOptionInputs(rows) {
  $$('input[name^="options."]', rows).forEach((input) => {
    input.readOnly = true;
    input.classList.add('bg-paper', 'text-muted');
  });
  $$('input[type="radio"]', rows).forEach((radio) => {
    radio.disabled = true;
  });
  $$('label', rows).forEach((label) => label.classList.replace('cursor-pointer', 'cursor-not-allowed'));
}

async function saveQuestion(event, state, question) {
  event.preventDefault();
  const form = event.target;
  clearFormError(form);
  const options = $$('input[name^="options."]', form).map((input) => input.value.trim());
  const key = $('input[name="correct_option"]:checked', form);
  const body = {
    body: form.elements.body.value.trim(),
    options,
    correct_option: key ? key.value : null,
    explanation: form.elements.explanation.value.trim(),
    position: question ? question.position : state.questions.length + 1,
  };

  const done = busy($('button[type="submit"]', form), 'Menyimpan...');
  try {
    if (question) {
      const { data } = await api(`${state.base}/${encodeURIComponent(question.id)}`, { method: 'PUT', body });
      state.questions = state.questions.map((q) => (q.id === question.id ? data : q));
      toast('Soal diperbarui.', 'success');
    } else {
      const { data } = await api(state.base, { method: 'POST', body });
      state.questions = [...state.questions, data];
      toast('Soal ditambahkan.', 'success');
    }
    renderQuestionEditor(state);
  } catch (error) {
    done();
    actionFailed(error, form);
  }
}

async function deleteQuestion(state, id) {
  const index = state.questions.findIndex((q) => String(q.id) === id);
  const ok = await confirmDialog({ title: `Hapus soal ${index + 1}?`, text: 'Soal ini akan dihapus dari tryout.', confirmLabel: 'Hapus soal' });
  if (!ok) return;
  try {
    await api(`${state.base}/${encodeURIComponent(id)}`, { method: 'DELETE' });
    state.questions = state.questions.filter((q) => String(q.id) !== id);
    toast('Soal dihapus.', 'success');
    renderQuestionEditor(state);
  } catch (error) {
    actionFailed(error);
  }
}
