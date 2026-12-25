'use strict';

/* Log in, sign up and email verification (six-box OTP input). */

const OTP_LENGTH = 6;
const RESEND_SECONDS = 30;

function authShell(title, subtitle, body, footer = '') {
  return `
    <div class="mx-auto flex max-w-md flex-col py-4 sm:py-8">
      <div class="${CARD} p-6 sm:p-8">
        <span class="flex h-11 w-11 items-center justify-center rounded-full border-2 border-brand-600" aria-hidden="true"><span class="h-5 w-5 rounded-full bg-brand-600"></span></span>
        <h1 class="mt-6 text-2xl font-extrabold tracking-tight">${title}</h1>
        <p class="mt-2 text-[15px] leading-relaxed text-muted">${subtitle}</p>
        <div class="mt-8">${body}</div>
      </div>
      ${footer ? `<p class="mt-6 text-center text-[15px] text-muted">${footer}</p>` : ''}
    </div>`;
}

const field = (id, label, type, extra = '', hint = '') => `
  <div>
    <label for="${id}" class="text-sm font-bold">${label}</label>
    <input id="${id}" name="${id}" type="${type}" required class="${INPUT} mt-2" ${hint ? `aria-describedby="${id}-hint"` : ''} ${extra}>
    ${hint ? `<p id="${id}-hint" class="mt-1.5 text-sm text-muted">${hint}</p>` : ''}
  </div>`;

function showFormError(message) {
  $('#form-error').innerHTML = message ? notice(message, 'danger') : '';
}

function afterLogin(user, message) {
  toast(message.replace('{name}', user.name), 'success');
  const next = session.after || '#/courses';
  session.after = null;
  go(next);
}

function viewLogin() {
  setView(authShell(
    'Masuk ke ClassHub',
    'Lanjutkan materi dan tryout yang sedang kamu kerjakan.',
    `<form id="login-form" class="space-y-5" novalidate>
      ${field('email', 'Email', 'email', 'autocomplete="email" inputmode="email"')}
      ${field('password', 'Kata sandi', 'password', 'autocomplete="current-password"')}
      <p class="-mt-2 text-right text-sm"><a href="#/forgot-password" class="${LINK}">Lupa kata sandi?</a></p>
      <div id="form-error"></div>
      <button class="${BTN_PRIMARY} w-full !py-3" type="submit">Masuk</button>
    </form>`,
    `Belum punya akun? <a href="#/register" class="${LINK}">Daftar gratis</a>`
  ), { title: 'Masuk' });
  focusHeading();

  $('#login-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const email = $('#email').value.trim();
    const password = $('#password').value;
    if (!email || !password) return showFormError('Isi email dan kata sandi kamu.');
    const done = busy(event.submitter, 'Memproses...');
    try {
      const data = await api('/auth/login', { method: 'POST', auth: false, body: { email, password } });
      saveSession(data.token, data.user);
      afterLogin(data.user, 'Selamat datang kembali, {name}.');
    } catch (e) {
      done();
      if (e.status === 403) {
        toast('Verifikasi email kamu terlebih dahulu.');
        go(`#/verify?email=${encodeURIComponent(email)}`);
      } else {
        showFormError(e.message);
      }
    }
  });
}

function viewRegister() {
  setView(authShell(
    'Buat akun gratis',
    'Kami akan mengirim kode 6 digit ke email kamu untuk verifikasi.',
    `<form id="register-form" class="space-y-5" novalidate>
      ${field('name', 'Nama lengkap', 'text', 'autocomplete="name" maxlength="100"')}
      ${field('email', 'Email', 'email', 'autocomplete="email" inputmode="email"')}
      ${field('password', 'Kata sandi', 'password', 'autocomplete="new-password" minlength="8"', 'Minimal 8 karakter.')}
      <div id="form-error"></div>
      <button class="${BTN_PRIMARY} w-full !py-3" type="submit">Daftar</button>
    </form>`,
    `Sudah punya akun? <a href="#/login" class="${LINK}">Masuk</a>`
  ), { title: 'Daftar' });
  focusHeading();

  $('#register-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = $('#name').value.trim();
    const email = $('#email').value.trim();
    const password = $('#password').value;
    if (!name || !email || !password) return showFormError('Lengkapi nama, email, dan kata sandi.');
    if (password.length < 8) return showFormError('Kata sandi minimal 8 karakter.');
    const done = busy(event.submitter, 'Membuat akun...');
    try {
      await api('/auth/register', { method: 'POST', auth: false, body: { name, email, password } });
      toast('Akun dibuat. Cek email kamu untuk kode verifikasi.', 'success');
      go(`#/verify?email=${encodeURIComponent(email)}`);
    } catch (e) {
      done();
      showFormError(e.message);
    }
  });
}

// ---------- OTP ----------

function otpBoxes() {
  return Array.from({ length: OTP_LENGTH }, (_, i) => `
    <input type="text" inputmode="numeric" pattern="[0-9]*" maxlength="1" data-otp="${i}"
           aria-label="Digit ${i + 1} dari ${OTP_LENGTH}" ${i === 0 ? 'autocomplete="one-time-code"' : 'autocomplete="off"'}
           class="h-14 w-full min-w-0 rounded-card border border-line bg-white text-center text-2xl font-extrabold text-ink tabular transition-colors hover:border-brand-300 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 sm:h-16">`).join('');
}

const otpValue = () => $$('[data-otp]').map((el) => el.value).join('');

/** Moves through the boxes as the user types, deletes, uses arrow keys or pastes the whole code. */
function wireOtp(onComplete) {
  const boxes = $$('[data-otp]');
  const fill = (start, digits) => {
    digits.split('').forEach((d, k) => {
      if (boxes[start + k]) boxes[start + k].value = d;
    });
    const next = boxes[Math.min(start + digits.length, OTP_LENGTH - 1)];
    next.focus();
    next.select();
    if (otpValue().length === OTP_LENGTH) onComplete();
  };

  boxes.forEach((box, i) => {
    box.addEventListener('input', () => {
      const digits = box.value.replace(/\D/g, '');
      box.value = '';
      if (digits) fill(i, digits.slice(0, OTP_LENGTH - i));
    });
    box.addEventListener('keydown', (event) => {
      if (event.key === 'Backspace' && !box.value && i > 0) {
        event.preventDefault();
        boxes[i - 1].value = '';
        boxes[i - 1].focus();
      } else if (event.key === 'ArrowLeft' && i > 0) {
        event.preventDefault();
        boxes[i - 1].focus();
      } else if (event.key === 'ArrowRight' && i < OTP_LENGTH - 1) {
        event.preventDefault();
        boxes[i + 1].focus();
      }
    });
    box.addEventListener('focus', () => box.select());
    box.addEventListener('paste', (event) => {
      event.preventDefault();
      const digits = (event.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, OTP_LENGTH);
      if (digits) fill(digits.length === OTP_LENGTH ? 0 : i, digits);
    });
  });
}

function viewVerify(params) {
  const email = params.get('email') || '';
  setView(authShell(
    'Verifikasi email',
    email ? `Masukkan kode 6 digit yang kami kirim ke <strong class="font-semibold text-ink">${esc(email)}</strong>. Kode berlaku 10 menit.`
      : 'Masukkan email dan kode 6 digit yang kami kirim. Kode berlaku 10 menit.',
    `<form id="verify-form" class="space-y-6" novalidate>
      <div class="${email ? 'hidden' : ''}">${field('email', 'Email', 'email', `value="${esc(email)}" autocomplete="email"`)}</div>
      <fieldset>
        <legend class="text-sm font-bold">Kode verifikasi</legend>
        <div class="mt-2 grid grid-cols-6 gap-2 sm:gap-3">${otpBoxes()}</div>
      </fieldset>
      <div id="form-error"></div>
      <button class="${BTN_PRIMARY} w-full !py-3" type="submit" id="verify-btn">Verifikasi</button>
    </form>
    <div class="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-5 text-[15px]">
      <span class="text-muted">Tidak menerima kode?</span>
      <button type="button" id="resend" class="${BTN_QUIET} !px-2 !py-1">Kirim ulang kode</button>
    </div>
    <p class="mt-4 rounded-card bg-paper p-4 text-sm leading-relaxed text-muted">
      Di mode lokal, email ditangkap oleh Mailpit. Buka <a href="http://localhost:8025" target="_blank" rel="noopener noreferrer" class="${LINK}">localhost:8025</a> untuk membaca kodenya.
    </p>`,
    `<a href="#/login" class="${LINK}">Kembali ke halaman masuk</a>`
  ), { title: 'Verifikasi email' });

  const submit = async () => {
    const otp = otpValue();
    const address = $('#email').value.trim();
    if (!address) return showFormError('Isi email kamu.');
    if (otp.length !== OTP_LENGTH) return showFormError('Masukkan keenam digit kode.');
    const button = $('#verify-btn');
    if (button.disabled) return;
    const done = busy(button, 'Memverifikasi...');
    try {
      const data = await api('/auth/verify-otp', { method: 'POST', auth: false, body: { email: address, otp } });
      saveSession(data.token, data.user);
      afterLogin(data.user, 'Email terverifikasi. Selamat datang, {name}.');
    } catch (e) {
      done();
      showFormError(e.message);
      $$('[data-otp]').forEach((box) => box.setAttribute('aria-invalid', 'true'));
      $('[data-otp="0"]').focus();
    }
  };

  wireOtp(submit);
  $('#verify-form').addEventListener('submit', (event) => {
    event.preventDefault();
    submit();
  });
  (email ? $('[data-otp="0"]') : $('#email')).focus();
  wireResend();
}

function wireResend() {
  const resend = $('#resend');
  resend.addEventListener('click', async () => {
    const address = $('#email').value.trim();
    if (!address) return showFormError('Isi email kamu terlebih dahulu.');
    resend.disabled = true;
    try {
      await api('/auth/resend-otp', { method: 'POST', auth: false, body: { email: address } });
      toast('Kode baru dikirim bila akun ini belum terverifikasi.', 'success');
    } catch (e) {
      toast(e.message, 'error');
    }
    let seconds = RESEND_SECONDS;
    resend.textContent = `Kirim ulang (${seconds} dtk)`;
    const timer = setInterval(() => {
      seconds -= 1;
      if (seconds <= 0) {
        clearInterval(timer);
        resend.disabled = false;
        resend.textContent = 'Kirim ulang kode';
      } else {
        resend.textContent = `Kirim ulang (${seconds} dtk)`;
      }
    }, 1000);
    onLeave(() => clearInterval(timer));
  });
}
