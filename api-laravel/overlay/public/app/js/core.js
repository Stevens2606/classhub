'use strict';

/* ClassHub web app: shared helpers, API client and UI building blocks. Plain JavaScript, no build step. */

const API = '/api';

// ---------- small helpers ----------

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

/** Escapes any value for safe use inside HTML text and attribute values. Use it on all API data. */
const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const safeUrl = (url) => (/^https?:\/\//i.test(url || '') ? url : null);

const idr = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const money = (n) => idr.format(Number(n) || 0);

const dateTime = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
const formatDate = (iso) => (iso ? dateTime.format(new Date(iso)) : '');

const initials = (name) =>
  String(name || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');

// ---------- design tokens as class strings ----------

const BTN = 'inline-flex items-center justify-center gap-2 rounded-card px-5 py-2.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60';
const BTN_PRIMARY = `${BTN} bg-brand-600 text-white hover:bg-brand-700 active:bg-brand-800`;
const BTN_SECONDARY = `${BTN} border border-line bg-white text-ink hover:border-brand-300 hover:bg-brand-50`;
const BTN_QUIET = `${BTN} text-brand-700 hover:bg-brand-50`;
const BTN_DANGER = `${BTN} bg-danger-600 text-white hover:bg-danger-700`;
const INPUT = 'w-full rounded-card border border-line bg-white px-4 py-3 text-[15px] text-ink placeholder:text-muted/70 transition-colors hover:border-brand-300 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 aria-[invalid=true]:border-danger-600';
const CARD = 'rounded-card border border-line bg-white shadow-card';
const LINK = 'font-semibold text-brand-700 underline-offset-4 hover:underline';

// ---------- icons (inline SVG, decorative unless labelled) ----------

const svg = (path, size = 20, extra = '') =>
  `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${extra}>${path}</svg>`;

const ICON = {
  menu: (s) => svg('<path d="M4 7h16M4 12h16M4 17h16"/>', s),
  close: (s) => svg('<path d="M6 6l12 12M18 6L6 18"/>', s),
  chevronDown: (s) => svg('<path d="M6 9l6 6 6-6"/>', s),
  back: (s) => svg('<path d="M15 18l-6-6 6-6"/>', s),
  next: (s) => svg('<path d="M9 6l6 6-6 6"/>', s),
  check: (s) => svg('<path d="M5 12.5l4.5 4.5L19 7"/>', s),
  award: (s) => svg('<circle cx="12" cy="9" r="5.5"/><path d="M8.5 13.5L7 21l5-2.5 5 2.5-1.5-7.5"/>', s),
  user: (s) => svg('<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5"/>', s),
  print: (s) => svg('<path d="M7 9V3.5h10V9M7 17.5H4.5v-7A1.5 1.5 0 016 9h12a1.5 1.5 0 011.5 1.5v7H17"/><path d="M7 14h10v6.5H7z"/>', s),
  circle: (s) => svg('<circle cx="12" cy="12" r="8"/>', s),
  cross: (s) => svg('<path d="M7 7l10 10M17 7L7 17"/>', s),
  clock: (s) => svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>', s),
  list: (s) => svg('<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>', s),
  pdf: (s) => svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>', s),
  video: (s) => svg('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9.5v5l4.5-2.5z"/>', s),
  article: (s) => svg('<path d="M5 4h14v16H5z"/><path d="M8 8h8M8 12h8M8 16h5"/>', s),
  trophy: (s) => svg('<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7"/>', s),
  alert: (s) => svg('<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17h.01"/>', s),
  cloudOff: (s) => svg('<path d="M3 3l18 18"/><path d="M17.5 17.5H7a4 4 0 0 1-1-7.9M9.3 6.1A6 6 0 0 1 18 10a3.5 3.5 0 0 1 2.2 6.3"/>', s),
  book: (s) => svg('<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5M8 7h7"/>', s),
  tag: (s) => svg('<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/>', s),
  external: (s) => svg('<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>', s),
  logout: (s) => svg('<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>', s),
  plus: (s) => svg('<path d="M12 5v14M5 12h14"/>', s),
  edit: (s) => svg('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>', s),
  trash: (s) => svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>', s),
  chart: (s) => svg('<path d="M4 20V4M4 20h16"/><path d="M8 16v-4M12 16V8M16 16v-6"/>', s),
  users: (s) => svg('<circle cx="9" cy="8" r="3.5"/><path d="M3 20a6 6 0 0 1 12 0M16 4.5a3.5 3.5 0 0 1 0 7M18 20a6 6 0 0 0-2.5-4.9"/>', s),
  panel: (s) => svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>', s),
  receipt: (s) => svg('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>', s),
};

// ---------- session ----------

const session = { token: null, user: null, after: null };

try {
  session.token = localStorage.getItem('classhub_token');
} catch (e) {
  session.token = null;
}

function saveSession(token, user) {
  session.token = token;
  session.user = user;
  try {
    localStorage.setItem('classhub_token', token);
  } catch (e) { /* storage unavailable: the session lasts until reload */ }
  renderHeader();
}

function clearSession() {
  session.token = null;
  session.user = null;
  try {
    localStorage.removeItem('classhub_token');
  } catch (e) { /* storage unavailable */ }
  renderHeader();
}

// ---------- API client ----------

class ApiError extends Error {
  constructor(status, message, data) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

/* The API answers in English. Known messages are shown in Indonesian; unknown ones fall back by status. */
const MESSAGES_ID = {
  'Invalid email or password.': 'Email atau kata sandi salah.',
  'Please verify your email with the OTP code first.': 'Verifikasi email kamu dengan kode OTP terlebih dahulu.',
  'The code is invalid or has expired.': 'Kode salah atau sudah kedaluwarsa. Minta kode baru bila perlu.',
  'You are already enrolled in this course.': 'Kamu sudah memiliki kursus ini.',
  'no attempts left for this tryout': 'Kesempatan mengerjakan tryout ini sudah habis.',
  'Finish every material and pass every tryout of this course first.': 'Selesaikan semua materi dan lulus semua tryout di kursus ini dulu.',
  'Certificate not found.': 'Sertifikat dengan kode ini tidak ditemukan.',
  'The current password is incorrect.': 'Kata sandi saat ini salah.',
  'This reset link is invalid or has expired.': 'Tautan ini tidak valid, sudah dipakai, atau sudah kedaluwarsa. Minta tautan baru.',
  'You already have an order for this course that is waiting for payment.': 'Kamu masih punya pesanan untuk kursus ini yang menunggu pembayaran. Selesaikan atau batalkan dulu pesanan itu.',
  'Only an order that is waiting for payment can be cancelled.': 'Pesanan ini sudah tidak menunggu pembayaran, jadi tidak bisa dibatalkan.',
  'The payment service is unavailable. Please try again.': 'Layanan pembayaran sedang tidak tersedia. Coba lagi sebentar lagi.',
  'This promo code is invalid or no longer available.': 'Kode promo tidak valid atau sudah tidak berlaku.',
  'Enroll in this course to access its content.': 'Beli kursus ini untuk membuka materi dan tryout.',
  'Course content is temporarily unavailable. Please try again later.': 'Materi sedang tidak dapat dimuat. Bagian lain ClassHub tetap bisa dipakai.',
  'Tryouts are temporarily unavailable. Please try again later.': 'Tryout sedang tidak dapat dimuat. Coba lagi beberapa saat lagi.',
  'Attempt not found.': 'Pengerjaan tryout tidak ditemukan.',
  'Order not found.': 'Pesanan tidak ditemukan.',
  'time is up for this attempt': 'Waktu pengerjaan sudah habis.',
  'attempt is already submitted': 'Tryout ini sudah dikumpulkan.',
  'tryout has no questions yet': 'Tryout ini belum memiliki soal.',
  'You do not have access to this page.': 'Kamu tidak punya akses ke halaman ini.',
  'This course already has orders. Set it to draft to hide it instead.': 'Kursus ini sudah pernah dipesan, jadi tidak bisa dihapus. Ubah statusnya ke draf untuk menyembunyikannya.',
  'Course content could not be removed right now. Please try again later.': 'Materi kursus belum bisa dihapus sekarang. Coba lagi beberapa saat lagi.',
  'tryout already has attempts; only the question text and explanation can be changed': 'Tryout ini sudah dikerjakan siswa. Hanya teks soal dan pembahasan yang bisa diubah.',
  'tryout already has attempts; its questions can no longer be changed': 'Tryout ini sudah dikerjakan siswa, jadi soal dan kuncinya dikunci agar nilai tetap adil.',
  'tryout already has attempts and cannot be deleted': 'Tryout ini sudah dikerjakan siswa, jadi tidak bisa dihapus.',
  'This promo has been used. Deactivate it instead.': 'Promo ini sudah dipakai, jadi tidak bisa dihapus. Nonaktifkan saja.',
  'This refund case is already resolved.': 'Kasus ini sudah ditandai selesai.',
  'You cannot change your own role.': 'Kamu tidak bisa mengubah peranmu sendiri.',
  'The correct option must be one of the given options.': 'Kunci jawaban harus salah satu pilihan yang ada.',
  'The usage limit cannot be lower than the number of times it was already used.': 'Batas pemakaian tidak boleh lebih kecil dari jumlah yang sudah terpakai.',
};

const FIELD_ID = {
  name: 'Nama', email: 'Email', password: 'Kata sandi', otp: 'Kode OTP', promo_code: 'Kode promo',
  title: 'Judul', description: 'Deskripsi', price: 'Harga', thumbnail_url: 'URL gambar', status: 'Status',
  instructor_id: 'Pengajar', type: 'Jenis', url: 'Tautan', duration_minutes: 'Durasi', body: 'Pertanyaan',
  options: 'Pilihan jawaban', correct_option: 'Kunci jawaban', explanation: 'Pembahasan', code: 'Kode promo',
  value: 'Nilai potongan', max_uses: 'Batas pemakaian', expires_at: 'Tanggal berakhir', from: 'Tanggal mulai',
  to: 'Tanggal akhir', role: 'Peran', current_password: 'Kata sandi saat ini',
  password_confirmation: 'Ulangi kata sandi', max_attempts: 'Batas percobaan', pass_score: 'Nilai lulus',
};
const fieldLabel = (field) => FIELD_ID[field] || FIELD_ID[String(field).split('.')[0]] || 'Isian';

/** Turns Laravel validation messages into short Indonesian sentences. */
function translateValidation(field, message) {
  if (MESSAGES_ID[message]) return MESSAGES_ID[message];
  const label = fieldLabel(field);
  if (/already been taken/i.test(message)) return field === 'email' ? `${label} sudah terdaftar. Silakan masuk.` : `${label} sudah dipakai.`;
  if (/valid email/i.test(message)) return 'Format email belum benar.';
  if (/valid URL/i.test(message)) return `${label} harus diawali http:// atau https://.`;
  if (/must be at least (\d+) items/i.test(message)) return `${label} minimal ${message.match(/at least (\d+)/i)[1]}.`;
  if (/must not have more than (\d+) items/i.test(message)) return `${label} maksimal ${message.match(/more than (\d+)/i)[1]}.`;
  if (/field must be at least (\d+)\.?$/i.test(message)) return `${label} minimal ${message.match(/at least (\d+)/i)[1]}.`;
  if (/must not be greater than (\d+)\.?$/i.test(message)) return `${label} maksimal ${message.match(/greater than (\d+)/i)[1]}.`;
  if (/at least (\d+)/i.test(message)) return `${label} minimal ${message.match(/at least (\d+)/i)[1]} karakter.`;
  if (/required/i.test(message)) return `${label} wajib diisi.`;
  if (/after or equal/i.test(message)) return `${label} tidak boleh sebelum tanggal mulai.`;
  if (/confirmation does not match/i.test(message)) return 'Kedua kata sandi baru belum sama.';
  if (/must be different/i.test(message)) return 'Kata sandi baru harus berbeda dari yang sekarang.';
  if (/must be an integer/i.test(message)) return `${label} harus berupa angka bulat.`;
  return `${label} belum benar.`;
}

const STATUS_ID = {
  0: 'Tidak dapat terhubung ke server. Periksa koneksi internet kamu.',
  401: 'Sesi kamu sudah berakhir. Silakan masuk lagi.',
  403: 'Kamu tidak punya akses ke halaman ini.',
  404: 'Data yang kamu cari tidak ditemukan.',
  429: 'Terlalu banyak percobaan. Tunggu satu menit lalu coba lagi.',
  503: 'Layanan sedang tidak tersedia. Coba lagi beberapa saat lagi.',
};

function messageFor(status, data) {
  if (data && data.errors) {
    const field = Object.keys(data.errors)[0];
    if (field && data.errors[field] && data.errors[field][0]) return translateValidation(field, data.errors[field][0]);
  }
  if (data && MESSAGES_ID[data.message]) return MESSAGES_ID[data.message];
  return STATUS_ID[status] || 'Terjadi kesalahan. Coba lagi.';
}

async function api(path, { method = 'GET', body, auth = true } = {}) {
  const headers = { Accept: 'application/json' };
  if (body) headers['Content-Type'] = 'application/json';
  if (auth && session.token) headers.Authorization = `Bearer ${session.token}`;

  let res;
  try {
    res = await fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch (e) {
    throw new ApiError(0, STATUS_ID[0]);
  }

  let data = null;
  try {
    data = await res.json();
  } catch (e) { /* empty or non-JSON body */ }

  if (!res.ok) {
    if (res.status === 401 && auth) clearSession();
    throw new ApiError(res.status, messageFor(res.status, data), data);
  }
  return data;
}

// ---------- page lifecycle ----------

/* Views register cleanup (timers, listeners) here; the router runs it before the next view. */
let leaveHandlers = [];
const onLeave = (fn) => leaveHandlers.push(fn);
function runLeaveHandlers() {
  leaveHandlers.forEach((fn) => fn());
  leaveHandlers = [];
}

function setView(html, { title } = {}) {
  $('#view').innerHTML = html;
  document.title = title ? `${title} | ClassHub` : 'ClassHub | Kursus dan tryout online';
  window.scrollTo({ top: 0 });
}

/** Moves focus to the new page heading so keyboard and screen reader users land on the content. */
function focusHeading() {
  const heading = $('#view h1');
  if (heading) {
    heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: true });
  }
}

function go(hash) {
  if (location.hash === hash) route();
  else location.hash = hash;
}

function requireAuth(next) {
  if (session.token) return true;
  session.after = next;
  toast('Masuk dulu untuk melanjutkan.');
  go('#/login');
  return false;
}

// ---------- UI primitives ----------

function toast(message, kind = 'info') {
  const styles = {
    info: 'bg-ink text-white',
    success: 'bg-brand-700 text-white',
    error: 'bg-danger-600 text-white',
  };
  const el = document.createElement('div');
  el.className = `pointer-events-auto w-full max-w-sm rounded-card px-4 py-3 text-sm font-medium shadow-card ${styles[kind] || styles.info}`;
  el.textContent = message;
  $('#toast').appendChild(el);
  setTimeout(() => el.remove(), 4500);
}

function busy(button, label) {
  const original = button.innerHTML;
  button.disabled = true;
  button.textContent = label;
  return () => {
    button.disabled = false;
    button.innerHTML = original;
  };
}

const backLink = (href, label) =>
  `<a href="${href}" class="inline-flex items-center gap-1 rounded-card py-1 text-sm font-semibold text-muted hover:text-brand-700">${ICON.back(18)}${label}</a>`;

/** A friendly full-width state for empty lists and errors. Text arguments are escaped. */
function stateBlock({ icon = ICON.book(28), title, text = '', action = '', tone = 'neutral' }) {
  const tones = { neutral: 'bg-brand-50 text-brand-700', danger: 'bg-danger-50 text-danger-600' };
  return `
    <div class="flex flex-col items-center px-6 py-14 text-center">
      <span class="flex h-14 w-14 items-center justify-center rounded-full ${tones[tone]}">${icon}</span>
      <h2 class="mt-4 text-lg font-bold text-ink">${esc(title)}</h2>
      ${text ? `<p class="mt-1 max-w-md text-[15px] leading-relaxed text-muted">${esc(text)}</p>` : ''}
      ${action ? `<div class="mt-6">${action}</div>` : ''}
    </div>`;
}

function errorState(error, retryHash = location.hash) {
  const offline = error && (error.status === 0 || error.status === 503);
  return `<div class="${CARD}">${stateBlock({
    icon: offline ? ICON.cloudOff(28) : ICON.alert(28),
    tone: 'danger',
    title: offline ? 'Layanan sedang tidak tersedia' : 'Halaman ini belum bisa dimuat',
    text: (error && error.message) || 'Terjadi kesalahan. Coba lagi.',
    action: `<button type="button" data-retry="${esc(retryHash)}" class="${BTN_SECONDARY}">Coba lagi</button>`,
  })}</div>`;
}

function notice(message, tone = 'warning') {
  const tones = {
    warning: 'border-amber-200 bg-amber-50 text-amber-900',
    danger: 'border-danger-200 bg-danger-50 text-danger-700',
    success: 'border-brand-200 bg-brand-50 text-brand-800',
  };
  return `<div class="flex items-start gap-3 rounded-card border px-4 py-3 text-sm ${tones[tone]}" role="${tone === 'danger' ? 'alert' : 'status'}">
    <span class="mt-0.5 shrink-0">${tone === 'success' ? ICON.check(18) : ICON.alert(18)}</span><p>${esc(message)}</p></div>`;
}

const bone = (classes) => `<div class="skeleton ${classes}"></div>`;

function statusBadge(status) {
  const map = {
    paid: ['Lunas', 'bg-brand-50 text-brand-700 ring-brand-200'],
    pending: ['Menunggu pembayaran', 'bg-amber-50 text-amber-800 ring-amber-200'],
    failed: ['Gagal', 'bg-danger-50 text-danger-700 ring-danger-200'],
    expired: ['Kedaluwarsa', 'bg-paper text-muted ring-line'],
    cancelled: ['Dibatalkan', 'bg-paper text-muted ring-line'],
    refunded: ['Dana dikembalikan', 'bg-paper text-ink ring-line'],
  };
  const [label, style] = map[status] || [status, 'bg-paper text-muted ring-line'];
  return `<span class="inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${style}">${esc(label)}</span>`;
}

/* Course thumbnails: shades of the primary colour on graph paper, picked by id. */
const THUMBS = [
  'from-brand-600 to-brand-900',
  'from-brand-500 to-brand-800',
  'from-brand-700 to-ink',
  'from-brand-800 to-brand-500',
];
const thumbFor = (id) => THUMBS[(Number(id) - 1 + THUMBS.length) % THUMBS.length];

function courseThumb(course, size = 'h-36') {
  const image = safeUrl(course.thumbnail_url);
  if (image) {
    return `<div class="${size} overflow-hidden bg-brand-50" aria-hidden="true">
      <img src="${esc(image)}" alt="" loading="lazy" class="h-full w-full object-cover"></div>`;
  }
  return `<div class="graph relative flex ${size} items-end overflow-hidden bg-gradient-to-br ${thumbFor(course.id)} p-5" aria-hidden="true">
    <span class="absolute -right-2 -top-6 text-[120px] font-extrabold leading-none text-white/10">${esc(course.title.charAt(0))}</span>
    <span class="flex h-11 w-11 items-center justify-center rounded-full border-2 border-white/70 text-lg font-bold text-white">${esc(course.title.charAt(0))}</span>
  </div>`;
}

/** Ids of the courses the logged-in student has paid for (empty when logged out or on error). */
async function ownedCourseIds() {
  if (!session.token) return new Set();
  try {
    const { data } = await api('/orders');
    return new Set(data.filter((o) => o.status === 'paid' && o.course).map((o) => o.course.id));
  } catch (e) {
    return new Set();
  }
}

// ---------- roles and admin helpers ----------

const ROLE_ID = { student: 'Siswa', instructor: 'Pengajar', admin: 'Admin' };
const userRole = () => (session.user && session.user.role) || 'student';
const isStaff = () => ['admin', 'instructor'].includes(userRole());
const isAdmin = () => userRole() === 'admin';

/** Asks for confirmation in a modal dialog. Resolves true when the user confirms. */
function confirmDialog({ title, text, confirmLabel = 'Hapus', danger = true }) {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-labelledby', 'confirm-dialog-title');
    dialog.className = 'w-[calc(100%-2rem)] max-w-md rounded-card border border-line bg-white p-0 text-ink shadow-card';
    dialog.innerHTML = `
      <form method="dialog" class="p-6">
        <span class="flex h-11 w-11 items-center justify-center rounded-full ${danger ? 'bg-danger-50 text-danger-600' : 'bg-amber-50 text-amber-700'}">${ICON.alert(22)}</span>
        <h2 id="confirm-dialog-title" class="mt-4 text-lg font-bold">${esc(title)}</h2>
        <p class="mt-1 text-[15px] leading-relaxed text-muted">${esc(text)}</p>
        <div class="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button value="cancel" class="${BTN_SECONDARY}">Batal</button>
          <button value="ok" class="${danger ? BTN_DANGER : BTN_PRIMARY}">${esc(confirmLabel)}</button>
        </div>
      </form>`;
    document.body.appendChild(dialog);
    dialog.addEventListener('close', () => {
      resolve(dialog.returnValue === 'ok');
      dialog.remove();
    });
    dialog.showModal();
    $('button[value="cancel"]', dialog).focus();
  });
}

/** Reads a form into an object; empty strings become null. */
function formValues(form) {
  const out = {};
  new FormData(form).forEach((value, key) => {
    const text = typeof value === 'string' ? value.trim() : value;
    out[key] = text === '' ? null : text;
  });
  return out;
}

/** Shows an API error on a form: marks invalid fields and puts the message in [data-form-error]. */
function showApiFormError(form, error) {
  $$('[aria-invalid="true"]', form).forEach((el) => el.removeAttribute('aria-invalid'));
  const fields = (error && error.data && error.data.errors) || {};
  Object.keys(fields).forEach((name) => {
    const el = form.elements[name] || form.elements[name.split('.')[0]];
    if (el && el.setAttribute) el.setAttribute('aria-invalid', 'true');
  });
  const box = $('[data-form-error]', form);
  if (box) box.innerHTML = notice((error && error.message) || 'Terjadi kesalahan. Coba lagi.', 'danger');
  else toast((error && error.message) || 'Terjadi kesalahan. Coba lagi.', 'error');
}

const clearFormError = (form) => {
  const box = $('[data-form-error]', form);
  if (box) box.innerHTML = '';
  $$('[aria-invalid="true"]', form).forEach((el) => el.removeAttribute('aria-invalid'));
};

document.addEventListener('click', (event) => {
  const retry = event.target.closest('[data-retry]');
  if (retry) go(retry.dataset.retry || '#/courses');
});
