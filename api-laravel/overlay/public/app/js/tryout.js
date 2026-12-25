'use strict';

/* Tryout pages: intro, taking the test (timer, one question per screen), result with review, leaderboard. */

const LETTERS = ['A', 'B', 'C', 'D', 'E'];
const WARN_SECONDS = 5 * 60;

/* The start call already returns the attempt; keep it so the attempt page does not fetch it again. */
let freshAttempt = null;

const pad = (n) => String(n).padStart(2, '0');
function clockText(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}

// ---------- intro ----------

async function viewTryoutIntro(courseId, tryoutId) {
  if (!requireAuth(`#/courses/${courseId}/tryouts/${tryoutId}`)) return;
  const back = backLink(`#/learn/${courseId}?tab=tryout`, 'Daftar tryout');
  setView(`${back}<div class="mx-auto mt-6 max-w-2xl ${CARD} space-y-5 p-8" aria-busy="true">${bone('h-8 w-2/3')}${bone('h-16 w-full')}${bone('h-24 w-full')}${bone('h-12 w-40')}</div>`, { title: 'Tryout' });

  let tryout;
  let standing = null; // attempts used and best score; the page still works without it
  try {
    const [list, progress] = await Promise.allSettled([api(`/courses/${courseId}/tryouts`), api(`/courses/${courseId}/progress`)]);
    if (list.status === 'rejected') throw list.reason;
    tryout = list.value.data.find((t) => String(t.id) === String(tryoutId));
    if (progress.status === 'fulfilled') standing = progress.value.data.tryouts.find((t) => String(t.id) === String(tryoutId)) || null;
  } catch (e) {
    if (e.status === 403) return renderNotEnrolled(courseId, back);
    setView(`${back}<div class="mx-auto mt-6 max-w-2xl">${errorState(e)}</div>`);
    return;
  }
  if (!tryout) {
    setView(`${back}<div class="mx-auto mt-6 max-w-2xl ${CARD}">${stateBlock({ icon: ICON.alert(28), tone: 'danger', title: 'Tryout tidak ditemukan', text: 'Tryout ini mungkin sudah dihapus dari kursus.' })}</div>`);
    return;
  }

  const fact = (icon, value, label) => `
    <div class="rounded-card border border-line px-4 py-4">
      <span class="text-brand-600">${icon}</span>
      <p class="mt-2 text-2xl font-extrabold tabular">${esc(value)}</p>
      <p class="text-sm text-muted">${label}</p>
    </div>`;

  const max = Number(tryout.max_attempts) || 0;
  const left = standing ? standing.attempts_left : null;
  const running = Boolean(standing && standing.active);
  const usedUp = left === 0 && !running; // a running attempt can always be resumed
  const attemptsText = max === 0 ? 'Tanpa batas'
    : standing ? `${standing.attempts_used} dari ${max}` : `Maks. ${max}`;
  const best = standing && standing.best_score !== null
    ? `<p class="mt-6 rounded-card bg-paper px-4 py-3 text-[15px]">Nilai terbaikmu <span class="font-bold tabular">${esc(standing.best_score)}</span>.
         ${standing.passed ? '<span class="font-semibold text-brand-700">Sudah lulus.</span>' : `Butuh ${esc(standing.pass_score)} untuk lulus.`}</p>`
    : '';

  setView(`
    ${back}
    <section class="mx-auto mt-6 max-w-2xl ${CARD} p-6 sm:p-10" aria-labelledby="tryout-title">
      <h1 id="tryout-title" class="text-3xl font-extrabold leading-tight tracking-tight">${esc(tryout.title)}</h1>
      <div class="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
        ${fact(ICON.clock(22), tryout.duration_minutes, 'menit')}
        ${fact(ICON.list(22), tryout.question_count, 'soal pilihan ganda')}
        ${fact(ICON.award(22), tryout.pass_score ?? 70, 'nilai lulus')}
        ${fact(ICON.check(22), attemptsText, max === 0 ? 'percobaan' : 'percobaan dipakai')}
      </div>
      ${best}
      <h2 class="mt-10 font-bold">Sebelum mulai</h2>
      <ul class="mt-3 space-y-2.5 text-[15px] leading-relaxed text-muted">
        <li class="flex gap-3"><span class="mt-0.5 text-brand-600">${ICON.clock(18)}</span>Waktu terus berjalan sejak kamu menekan Mulai, termasuk saat halaman ditutup.</li>
        <li class="flex gap-3"><span class="mt-0.5 text-brand-600">${ICON.check(18)}</span>Setiap jawaban langsung tersimpan. Kamu boleh mengganti jawaban sampai waktu habis.</li>
        <li class="flex gap-3"><span class="mt-0.5 text-brand-600">${ICON.alert(18)}</span>Saat waktu habis, jawabanmu dikumpulkan otomatis. Soal kosong dihitung salah.</li>
        <li class="flex gap-3"><span class="mt-0.5 text-brand-600">${ICON.book(18)}</span>Kunci jawaban dan pembahasan muncul setelah kamu mengumpulkan.</li>
      </ul>
      <div id="start-error" class="mt-6">${usedUp ? notice(standing.passed
        ? `Kamu sudah memakai semua ${max} kesempatan untuk tryout ini. Nilai terbaikmu tetap tercatat di peringkat.`
        : `Kamu sudah memakai semua ${max} kesempatan dan belum mencapai nilai lulus. Hubungi pengajar bila butuh kesempatan tambahan.`) : ''}</div>
      <div class="mt-2 flex flex-wrap items-center gap-3">
        <button type="button" id="start-btn" class="${BTN_PRIMARY} !px-8 !py-3 text-base" ${usedUp ? 'disabled' : ''}>${usedUp ? 'Kesempatan habis' : running ? 'Lanjutkan pengerjaan' : 'Mulai tryout'}</button>
        <a href="#/tryouts/${esc(tryout.id)}/leaderboard?course=${courseId}" class="${BTN_QUIET}">${ICON.trophy(18)}Lihat peringkat</a>
      </div>
    </section>`, { title: tryout.title });
  focusHeading();

  $('#start-btn').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    const done = busy(button, 'Menyiapkan soal...');
    try {
      const { data } = await api(`/tryouts/${encodeURIComponent(tryout.id)}/start`, { method: 'POST' });
      freshAttempt = data;
      if (data.questions && data.started_at && Date.now() - new Date(data.started_at).getTime() > 5000) {
        toast('Melanjutkan pengerjaan yang belum selesai.');
      }
      go(`#/attempts/${data.id}`);
    } catch (e) {
      done();
      $('#start-error').innerHTML = notice(e.message, 'danger');
      if (e.status === 409) button.disabled = true;
    }
  });
}

function renderNotEnrolled(courseId, back) {
  setView(`${back}<div class="mx-auto mt-6 max-w-xl ${CARD}">${stateBlock({
    icon: ICON.book(28),
    title: 'Tryout khusus pemilik kursus',
    text: 'Beli kursus ini untuk mengerjakan tryout dan melihat pembahasannya.',
    action: `<a href="#/checkout/${courseId}" class="${BTN_PRIMARY}">Beli kursus</a>`,
  })}</div>`, { title: 'Tryout' });
}

// ---------- attempt router: take or show result ----------

async function viewAttempt(attemptId) {
  if (!requireAuth(`#/attempts/${attemptId}`)) return;

  let attempt = freshAttempt && String(freshAttempt.id) === String(attemptId) ? freshAttempt : null;
  freshAttempt = null;
  if (!attempt) {
    setView(attemptSkeleton(), { title: 'Tryout' });
    try {
      ({ data: attempt } = await api(`/attempts/${encodeURIComponent(attemptId)}`));
    } catch (e) {
      setView(`<div class="mx-auto max-w-2xl">${errorState(e)}</div>`);
      return;
    }
  }

  if (attempt.status === 'submitted') return renderResult(attempt);
  if (attempt.status === 'expired') return submitAndShow(attempt.id, 'Waktu sudah habis. Jawabanmu dikumpulkan otomatis.');
  renderTaking(attempt);
}

function attemptSkeleton() {
  return `<div aria-busy="true">
    <div class="${CARD} flex items-center justify-between p-4">${bone('h-6 w-48')}${bone('h-9 w-28 !rounded-full')}</div>
    <div class="mt-6 grid gap-6 lg:grid-cols-[1fr_19rem]">
      <div class="${CARD} space-y-4 p-8">${bone('h-4 w-24')}${bone('h-6 w-full')}${bone('h-6 w-2/3')}${bone('h-14 w-full').repeat(4)}</div>
      <div class="${CARD} p-6">${bone('h-40 w-full')}</div>
    </div></div>`;
}

async function submitAndShow(attemptId, message) {
  setView(`<div class="mx-auto max-w-xl ${CARD}">${stateBlock({ icon: ICON.clock(28), title: 'Mengumpulkan jawaban...', text: message || 'Sebentar, skor sedang dihitung.' })}</div>`, { title: 'Mengumpulkan' });
  try {
    const { data } = await api(`/attempts/${encodeURIComponent(attemptId)}/submit`, { method: 'POST' });
    if (message) toast(message);
    renderResult(data);
  } catch (e) {
    setView(`<div class="mx-auto max-w-2xl">${errorState(e)}</div>`);
  }
}

// ---------- taking the tryout ----------

function renderTaking(attempt) {
  const state = {
    attempt,
    index: Math.max(0, attempt.questions.findIndex((q) => !q.chosen_option)),
    answers: Object.fromEntries(attempt.questions.map((q) => [q.id, q.chosen_option])),
    endAt: Date.now() + attempt.remaining_seconds * 1000,
    saveQueue: Promise.resolve(),
    pending: 0,
    finished: false,
  };
  const total = attempt.questions.length;

  setView(`
    <div class="sticky top-[4.5rem] z-30 rounded-card border border-line bg-white/95 px-4 py-3 shadow-card backdrop-blur sm:px-5">
      <div class="flex items-center justify-between gap-4">
        <div class="min-w-0">
          <h1 class="truncate text-base font-extrabold sm:text-lg">${esc(attempt.title)}</h1>
          <p class="text-sm text-muted"><span id="answered-count" class="font-semibold text-ink tabular">0</span> dari ${total} soal terjawab
            <span id="save-state" class="ml-2 hidden text-xs sm:inline" aria-live="polite"></span></p>
        </div>
        <div id="timer" role="timer" aria-label="Sisa waktu"
             class="flex shrink-0 items-center gap-2 rounded-full border border-brand-200 bg-white px-4 py-2 text-lg font-extrabold text-brand-800 tabular">
          ${ICON.clock(18)}<span id="timer-text">--:--</span>
        </div>
      </div>
      <div class="mt-3 h-1 overflow-hidden rounded-full bg-line" aria-hidden="true"><div id="progress" class="h-full bg-brand-600 transition-[width]" style="width:0%"></div></div>
      <p id="timer-announce" class="sr-only" aria-live="assertive"></p>
    </div>

    <div class="mt-6 grid gap-6 lg:grid-cols-[1fr_19rem] lg:items-start">
      <section id="question" class="${CARD} p-5 sm:p-8" aria-live="polite"></section>
      <aside class="${CARD} p-5 lg:sticky lg:top-48" aria-labelledby="sheet-title">
        <h2 id="sheet-title" class="font-bold">Lembar jawaban</h2>
        <p class="mt-1 text-sm text-muted">Pilih nomor untuk pindah soal.</p>
        <ol id="sheet" class="mt-4 grid grid-cols-5 gap-2"></ol>
        <div class="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
          <span class="inline-flex items-center gap-1.5"><span class="h-3 w-3 rounded-full bg-brand-600"></span>Terjawab</span>
          <span class="inline-flex items-center gap-1.5"><span class="h-3 w-3 rounded-full border-[1.5px] border-line bg-white"></span>Kosong</span>
        </div>
        <button type="button" id="submit-btn" class="${BTN_PRIMARY} mt-6 w-full !py-3">Kumpulkan jawaban</button>
      </aside>
    </div>

    <dialog id="confirm" aria-labelledby="confirm-title" aria-describedby="confirm-text"
            class="w-[calc(100%-2rem)] max-w-md rounded-card border border-line bg-white p-0 text-ink shadow-card">
      <div class="p-6">
        <span class="flex h-11 w-11 items-center justify-center rounded-full bg-amber-50 text-amber-700">${ICON.alert(22)}</span>
        <h2 id="confirm-title" class="mt-4 text-lg font-extrabold">Kumpulkan sekarang?</h2>
        <p id="confirm-text" class="mt-2 text-[15px] leading-relaxed text-muted"></p>
      </div>
      <div class="flex flex-col-reverse gap-2 border-t border-line p-4 sm:flex-row sm:justify-end">
        <button type="button" value="cancel" class="${BTN_SECONDARY}" data-close>Kembali mengerjakan</button>
        <button type="button" id="confirm-submit" class="${BTN_PRIMARY}">Kumpulkan</button>
      </div>
    </dialog>`, { title: attempt.title });

  renderQuestion(state);
  renderSheet(state);
  updateProgress(state);
  startTimer(state);
  wireTaking(state);
  focusHeading();
}

function renderQuestion(state) {
  const { questions } = state.attempt;
  const q = questions[state.index];
  const total = questions.length;
  const chosen = state.answers[q.id];

  const options = q.options.map((text, i) => {
    const letter = LETTERS[i];
    return `
      <label class="group flex cursor-pointer items-start gap-4 rounded-card border border-line bg-white p-4 transition-colors hover:border-brand-300 has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-600 has-[:focus-visible]:ring-offset-2">
        <input type="radio" name="option" value="${letter}" class="sr-only" ${chosen === letter ? 'checked' : ''}>
        <span class="bubble flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold
          ${chosen === letter ? 'border-brand-600 bg-brand-600 text-white' : 'border-brand-200 text-brand-700 group-hover:border-brand-500'}" aria-hidden="true">${letter}</span>
        <span class="pt-1.5 text-[15px] leading-relaxed text-ink"><span class="sr-only">Pilihan ${letter}: </span>${esc(text)}</span>
      </label>`;
  }).join('');

  $('#question').innerHTML = `
    <p class="text-sm font-bold text-brand-700">Soal ${state.index + 1} <span class="font-medium text-muted">dari ${total}</span></p>
    <p class="mt-3 whitespace-pre-line text-lg font-semibold leading-relaxed sm:text-xl" id="q-body">${esc(q.body)}</p>
    <fieldset class="mt-6">
      <legend class="sr-only">Pilih satu jawaban untuk soal ${state.index + 1}</legend>
      <div class="space-y-3" id="options">${options}</div>
    </fieldset>
    <div class="mt-8 flex items-center justify-between gap-3 border-t border-line pt-5">
      <button type="button" data-step="-1" class="${BTN_SECONDARY}" ${state.index === 0 ? 'disabled' : ''}>${ICON.back(18)}Sebelumnya</button>
      ${state.index === total - 1
        ? `<button type="button" data-submit class="${BTN_PRIMARY}">Kumpulkan</button>`
        : `<button type="button" data-step="1" class="${BTN_PRIMARY}">Berikutnya${ICON.next(18)}</button>`}
    </div>`;

  $$('#options input').forEach((input) => input.addEventListener('change', () => choose(state, q.id, input.value)));
}

function renderSheet(state) {
  $('#sheet').innerHTML = state.attempt.questions.map((q, i) => {
    const answered = Boolean(state.answers[q.id]);
    const current = i === state.index;
    return `<li><button type="button" data-goto="${i}" ${current ? 'aria-current="step"' : ''}
        aria-label="Soal ${i + 1}, ${answered ? `terjawab ${esc(state.answers[q.id])}` : 'belum dijawab'}"
        class="bubble flex h-10 w-full items-center justify-center rounded-full border-[1.5px] text-sm font-bold tabular
        ${answered ? 'border-brand-600 bg-brand-600 text-white' : 'border-line bg-white text-muted hover:border-brand-300'}
        ${current ? 'ring-2 ring-brand-600 ring-offset-2' : ''}">${i + 1}</button></li>`;
  }).join('');
}

function updateProgress(state) {
  const total = state.attempt.questions.length;
  const answered = Object.values(state.answers).filter(Boolean).length;
  $('#answered-count').textContent = answered;
  $('#progress').style.width = `${(answered / total) * 100}%`;
}

function setSaveState(state) {
  const el = $('#save-state');
  el.classList.remove('hidden');
  el.textContent = state.pending ? 'Menyimpan...' : 'Tersimpan';
}

function choose(state, questionId, letter) {
  if (state.finished) return;
  const previous = state.answers[questionId];
  state.answers[questionId] = letter;
  renderQuestion(state);
  renderSheet(state);
  updateProgress(state);
  const focused = $(`#options input[value="${letter}"]`);
  if (focused) focused.focus();

  state.pending += 1;
  setSaveState(state);
  // Saves run one after another so an older answer can never overwrite a newer one.
  state.saveQueue = state.saveQueue.then(async () => {
    try {
      await api(`/attempts/${state.attempt.id}/answers`, { method: 'PUT', body: { question_id: questionId, chosen_option: letter } });
    } catch (e) {
      if (e.status === 409) {
        finish(state, 'Waktu sudah habis. Jawabanmu dikumpulkan otomatis.');
        return;
      }
      if (state.answers[questionId] === letter) {
        state.answers[questionId] = previous;
        if (state.attempt.questions[state.index].id === questionId) renderQuestion(state);
        renderSheet(state);
        updateProgress(state);
      }
      toast(`Jawaban belum tersimpan. ${e.message}`, 'error');
    } finally {
      state.pending -= 1;
      if (!state.finished) setSaveState(state);
    }
  });
}

function goTo(state, index) {
  state.index = Math.min(Math.max(index, 0), state.attempt.questions.length - 1);
  renderQuestion(state);
  renderSheet(state);
  $('#q-body').setAttribute('tabindex', '-1');
  $('#q-body').focus({ preventScroll: true });
  if ($('#question').getBoundingClientRect().top < 120) $('#question').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function startTimer(state) {
  let warned5 = false;
  let warned1 = false;
  const tick = () => {
    const left = (state.endAt - Date.now()) / 1000;
    $('#timer-text').textContent = clockText(left);
    const urgent = left < WARN_SECONDS;
    const timer = $('#timer');
    timer.classList.toggle('border-danger-200', urgent);
    timer.classList.toggle('bg-danger-50', urgent);
    timer.classList.toggle('text-danger-600', urgent);
    timer.classList.toggle('border-brand-200', !urgent);
    timer.classList.toggle('text-brand-800', !urgent);
    if (urgent && !warned5 && left > 60) {
      warned5 = true;
      $('#timer-announce').textContent = 'Sisa waktu kurang dari 5 menit.';
    }
    if (left <= 60 && !warned1) {
      warned1 = true;
      $('#timer-announce').textContent = 'Sisa waktu 1 menit.';
    }
    if (left <= 0) finish(state, 'Waktu habis. Jawabanmu dikumpulkan otomatis.');
  };
  tick();
  const handle = setInterval(tick, 250);
  state.stopTimer = () => clearInterval(handle);
  onLeave(state.stopTimer);
}

async function finish(state, message) {
  if (state.finished) return;
  state.finished = true;
  state.stopTimer();
  const dialog = $('#confirm');
  if (dialog && dialog.open) dialog.close();
  await state.saveQueue.catch(() => {});
  submitAndShow(state.attempt.id, message);
}

function wireTaking(state) {
  const view = $('#view');
  const handler = (event) => {
    const step = event.target.closest('[data-step]');
    if (step) return goTo(state, state.index + Number(step.dataset.step));
    const jump = event.target.closest('[data-goto]');
    if (jump) return goTo(state, Number(jump.dataset.goto));
    if (event.target.closest('[data-submit], #submit-btn')) return askToSubmit(state);
    if (event.target.closest('[data-close]')) $('#confirm').close();
  };
  view.addEventListener('click', handler);
  onLeave(() => view.removeEventListener('click', handler));

  $('#confirm-submit').addEventListener('click', () => finish(state));

  // Warn before closing the tab while a save is still on its way.
  const beforeUnload = (event) => {
    if (state.pending && !state.finished) event.preventDefault();
  };
  window.addEventListener('beforeunload', beforeUnload);
  onLeave(() => window.removeEventListener('beforeunload', beforeUnload));
}

function askToSubmit(state) {
  const empty = state.attempt.questions.filter((q) => !state.answers[q.id]).length;
  if (!empty) return finish(state);
  $('#confirm-text').textContent = `Masih ada ${empty} soal yang belum dijawab. Soal kosong dihitung salah, dan jawaban tidak bisa diubah setelah dikumpulkan.`;
  $('#confirm').showModal();
  $('#confirm [data-close]').focus();
}

// ---------- result ----------

function verdict(score) {
  if (score >= 85) return 'Hasil yang sangat baik. Pertahankan dengan mengulas soal yang masih salah.';
  if (score >= 70) return 'Hasil yang baik. Pelajari pembahasan soal yang salah untuk menutup celahnya.';
  if (score >= 50) return 'Kamu sudah di jalur yang benar. Ulangi materi lalu coba tryout ini lagi.';
  return 'Mulai dari pembahasan di bawah, lalu ulangi materinya sebelum mencoba lagi.';
}

function renderResult(attempt) {
  const qs = attempt.questions;
  const correct = qs.filter((q) => q.is_correct).length;
  const empty = qs.filter((q) => !q.chosen_option).length;
  const wrong = qs.length - correct - empty;
  const score = Number(attempt.score) || 0;

  const stat = (value, label, tone) => `
    <div class="rounded-card border border-line bg-white px-4 py-4">
      <p class="text-3xl font-extrabold tabular ${tone}">${value}</p><p class="text-sm text-muted">${label}</p>
    </div>`;

  setView(`
    ${backLink(`#/learn/${esc(attempt.course_id)}?tab=tryout`, 'Daftar tryout')}
    <section class="mt-6 ${CARD} overflow-hidden" aria-labelledby="result-title">
      <div class="grid gap-8 p-6 sm:p-10 md:grid-cols-[auto_1fr] md:items-center">
        <div class="flex items-baseline gap-2">
          <p class="text-[5.5rem] font-extrabold leading-none tracking-tighter text-brand-700 tabular sm:text-[7rem]" aria-describedby="score-label">${esc(score)}</p>
          <p id="score-label" class="text-xl font-bold text-muted">/100</p>
        </div>
        <div>
          <h1 id="result-title" class="text-2xl font-extrabold tracking-tight">${esc(attempt.title)}</h1>
          <p class="mt-2 text-[15px] leading-relaxed text-muted">${verdict(score)}</p>
          <p class="mt-2 text-sm text-muted">Dikumpulkan ${esc(formatDate(attempt.submitted_at))}</p>
        </div>
      </div>
      <div class="grid grid-cols-3 gap-3 border-t border-line bg-paper p-4 sm:p-6">
        ${stat(correct, 'Benar', 'text-brand-700')}${stat(wrong, 'Salah', 'text-danger-600')}${stat(empty, 'Kosong', 'text-muted')}
      </div>
      <div class="flex flex-wrap gap-3 border-t border-line p-4 sm:px-6">
        <a href="#/tryouts/${esc(attempt.tryout_id)}/leaderboard?course=${esc(attempt.course_id)}" class="${BTN_PRIMARY}">${ICON.trophy(18)}Lihat peringkat</a>
        <a href="#/courses/${esc(attempt.course_id)}/tryouts/${esc(attempt.tryout_id)}" class="${BTN_SECONDARY}">Kerjakan lagi</a>
      </div>
    </section>

    <section class="mt-10" aria-labelledby="review-title">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <h2 id="review-title" class="text-2xl font-extrabold tracking-tight">Pembahasan</h2>
        <div role="group" aria-label="Saring pembahasan" class="flex rounded-card border border-line bg-white p-1 text-sm font-semibold">
          ${[['all', `Semua (${qs.length})`], ['wrong', `Salah dan kosong (${wrong + empty})`]].map(([key, label], i) =>
            `<button type="button" data-filter="${key}" aria-pressed="${i === 0}" class="rounded-lg px-3 py-1.5 text-muted aria-pressed:bg-brand-50 aria-pressed:text-brand-800">${label}</button>`).join('')}
        </div>
      </div>
      <ol id="review" class="mt-6 space-y-4">${qs.map(reviewItem).join('')}</ol>
    </section>`, { title: `Hasil ${attempt.title}` });
  focusHeading();

  $$('[data-filter]').forEach((btn) => btn.addEventListener('click', () => {
    $$('[data-filter]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    $$('#review > li').forEach((li) => li.classList.toggle('hidden', btn.dataset.filter === 'wrong' && li.dataset.correct === 'true'));
  }));
}

function reviewItem(q, i) {
  const status = q.is_correct ? ['Benar', 'bg-brand-50 text-brand-700 ring-brand-200', ICON.check(14)]
    : q.chosen_option ? ['Salah', 'bg-danger-50 text-danger-700 ring-danger-200', ICON.cross(14)]
      : ['Kosong', 'bg-paper text-muted ring-line', ''];

  const options = q.options.map((text, idx) => {
    const letter = LETTERS[idx];
    const isKey = letter === q.correct_option;
    const isMine = letter === q.chosen_option;
    let style = 'border-line text-ink';
    let bubble = 'border-line text-muted';
    let tag = '';
    if (isKey) {
      style = 'border-brand-600 bg-brand-50 text-ink';
      bubble = 'border-brand-600 bg-brand-600 text-white';
      tag = `<span class="ml-auto shrink-0 text-xs font-bold text-brand-700">${isMine ? 'Jawabanmu, kunci' : 'Kunci'}</span>`;
    } else if (isMine) {
      style = 'border-danger-200 bg-danger-50 text-ink';
      bubble = 'border-danger-600 bg-danger-600 text-white';
      tag = '<span class="ml-auto shrink-0 text-xs font-bold text-danger-700">Jawabanmu</span>';
    }
    return `<li class="flex items-start gap-3 rounded-card border px-3 py-2.5 text-[15px] ${style}">
      <span class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold ${bubble}" aria-hidden="true">${letter}</span>
      <span class="pt-0.5"><span class="sr-only">Pilihan ${letter}: </span>${esc(text)}</span>${tag}</li>`;
  }).join('');

  return `
    <li class="${CARD} p-5 sm:p-6" data-correct="${Boolean(q.is_correct)}">
      <div class="flex items-center justify-between gap-3">
        <p class="text-sm font-bold text-muted">Soal ${i + 1}</p>
        <span class="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ring-1 ring-inset ${status[1]}">${status[2]}${status[0]}</span>
      </div>
      <p class="mt-2 whitespace-pre-line font-semibold leading-relaxed">${esc(q.body)}</p>
      <ul class="mt-4 space-y-2">${options}</ul>
      ${q.explanation ? `<div class="mt-4 rounded-card bg-paper p-4"><p class="text-sm font-bold">Pembahasan</p><p class="mt-1 text-[15px] leading-relaxed text-muted">${esc(q.explanation)}</p></div>` : ''}
    </li>`;
}

// ---------- leaderboard ----------

/* The API uses an English placeholder for accounts it cannot find. */
const studentName = (row) => (!row.name || row.name === 'Unknown student' ? 'Siswa ClassHub' : row.name);

async function viewLeaderboard(tryoutId, params) {
  if (!requireAuth(location.hash)) return;
  const courseId = /^\d+$/.test(params.get('course') || '') ? params.get('course') : null;
  const back = courseId ? backLink(`#/learn/${courseId}?tab=tryout`, 'Daftar tryout') : backLink('#/orders', 'Kursus saya');
  const heading = `<h1 class="mt-6 text-3xl font-extrabold tracking-tight">Peringkat tryout</h1>
    <p class="mt-2 text-muted">Sepuluh skor tertinggi. Setiap siswa dihitung dengan skor terbaiknya.</p>`;
  setView(`${back}${heading}<div class="mt-8 ${CARD} divide-y divide-line" aria-busy="true">${
    `<div class="flex items-center gap-4 p-4">${bone('h-9 w-9 !rounded-full')}${bone('h-4 flex-1')}${bone('h-6 w-12')}</div>`.repeat(5)}</div>`, { title: 'Peringkat' });

  let rows;
  try {
    ({ data: rows } = await api(`/tryouts/${encodeURIComponent(tryoutId)}/leaderboard`));
  } catch (e) {
    if (e.status === 403 && courseId) return renderNotEnrolled(courseId, back);
    setView(`${back}${heading}<div class="mt-8">${errorState(e)}</div>`);
    return;
  }

  if (!rows.length) {
    setView(`${back}${heading}<div class="mt-8 ${CARD}">${stateBlock({
      icon: ICON.trophy(28),
      title: 'Belum ada yang mengumpulkan',
      text: 'Jadilah yang pertama mengerjakan tryout ini.',
      action: courseId ? `<a href="#/courses/${courseId}/tryouts/${esc(tryoutId)}" class="${BTN_PRIMARY}">Kerjakan tryout</a>` : '',
    })}</div>`, { title: 'Peringkat' });
    focusHeading();
    return;
  }

  const list = rows.map((r) => `
    <li class="flex items-center gap-4 px-4 py-3.5 sm:px-6 ${r.is_me ? 'bg-brand-50' : ''}" ${r.is_me ? 'aria-label="Peringkatmu"' : ''}>
      <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-extrabold tabular
        ${r.rank <= 3 ? 'bg-brand-600 text-white' : 'border-[1.5px] border-line bg-white text-muted'}">${esc(r.rank)}</span>
      <span class="hidden h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-bold text-brand-800 sm:flex" aria-hidden="true">${esc(initials(studentName(r)))}</span>
      <div class="min-w-0 flex-1">
        <p class="truncate font-bold">${esc(studentName(r))}${r.is_me ? ' <span class="ml-1 rounded-md bg-brand-600 px-1.5 py-0.5 text-xs font-bold text-white">Kamu</span>' : ''}</p>
        <p class="text-sm text-muted">${esc(r.correct_count)} soal benar <span class="hidden sm:inline">pada ${esc(formatDate(r.submitted_at))}</span></p>
      </div>
      <p class="text-2xl font-extrabold tabular ${r.is_me ? 'text-brand-800' : 'text-ink'}">${esc(r.score)}</p>
    </li>`).join('');

  const mine = rows.some((r) => r.is_me);
  setView(`${back}${heading}
    <ol class="mt-8 ${CARD} divide-y divide-line overflow-hidden">${list}</ol>
    ${mine ? '' : `<p class="mt-4 text-sm text-muted">Kamu belum masuk 10 besar.${courseId ? ` <a href="#/courses/${courseId}/tryouts/${esc(tryoutId)}" class="${LINK}">Kerjakan tryout ini</a>` : ''}</p>`}`, { title: 'Peringkat' });
  focusHeading();
}
