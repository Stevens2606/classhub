'use strict';

/* Profile (name, password) and "forgot password": request a link, then set a new password. */

const PASSWORD_HINT = 'Minimal 8 karakter.';

async function viewProfile() {
  if (!requireAuth('#/profile')) return;
  setView(`<div class="mx-auto max-w-2xl space-y-6" aria-busy="true">${bone('h-9 w-40')}<div class="${CARD} space-y-4 p-6">${bone('h-11 w-full')}${bone('h-11 w-full')}</div></div>`, { title: 'Profil' });
  const { user } = await api('/auth/me');
  session.user = user;

  setView(`
    <div class="mx-auto max-w-2xl">
      <h1 class="text-3xl font-extrabold tracking-tight">Profil</h1>
      <p class="mt-2 text-muted">Atur nama yang tampil di ClassHub dan di sertifikat, serta kata sandi akunmu.</p>

      <form id="name-form" class="mt-8 ${CARD} space-y-5 p-6" novalidate aria-labelledby="name-title">
        <h2 id="name-title" class="text-lg font-bold">Data diri</h2>
        <div data-form-error class="empty:hidden"></div>
        <div>${fieldLabelHtml('profile-name', 'Nama lengkap', 'Sertifikat yang sudah terbit tetap memakai nama saat diterbitkan.')}
          <input id="profile-name" name="name" required maxlength="100" autocomplete="name" class="${INPUT}" value="${esc(user.name)}"></div>
        <div>${fieldLabelHtml('profile-email', 'Email')}
          <input id="profile-email" type="email" class="${INPUT} bg-paper text-muted" value="${esc(user.email)}" readonly aria-describedby="profile-email-note">
          <p id="profile-email-note" class="mt-1.5 text-sm text-muted">Email dipakai untuk masuk dan tidak bisa diubah.</p></div>
        <div class="flex justify-end"><button type="submit" class="${BTN_PRIMARY}">Simpan nama</button></div>
      </form>

      <form id="password-form" class="mt-6 ${CARD} space-y-5 p-6" novalidate aria-labelledby="password-title">
        <div>
          <h2 id="password-title" class="text-lg font-bold">Ganti kata sandi</h2>
          <p class="mt-1 text-sm text-muted">Perangkat lain yang sedang masuk akan dikeluarkan. Perangkat ini tetap masuk.</p>
        </div>
        <div data-form-error class="empty:hidden"></div>
        <div>${fieldLabelHtml('current-password', 'Kata sandi saat ini')}
          <input id="current-password" name="current_password" type="password" required autocomplete="current-password" class="${INPUT}"></div>
        <div class="grid gap-5 sm:grid-cols-2">
          <div class="min-w-0">${fieldLabelHtml('new-password', 'Kata sandi baru', PASSWORD_HINT)}
            <input id="new-password" name="password" type="password" required minlength="8" maxlength="100" autocomplete="new-password" class="${INPUT}"></div>
          <div class="min-w-0">${fieldLabelHtml('new-password-confirm', 'Ulangi kata sandi baru')}
            <input id="new-password-confirm" name="password_confirmation" type="password" required autocomplete="new-password" class="${INPUT}"></div>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <a href="#/forgot-password" class="${LINK} text-sm">Lupa kata sandi saat ini?</a>
          <button type="submit" class="${BTN_PRIMARY}">Ganti kata sandi</button>
        </div>
      </form>
    </div>`, { title: 'Profil' });
  focusHeading();
  wireProfileForms();
}

function wireProfileForms() {
  const nameForm = $('#name-form');
  nameForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearFormError(nameForm);
    const done = busy(event.submitter, 'Menyimpan...');
    try {
      const { user } = await api('/auth/me', { method: 'PUT', body: { name: formValues(nameForm).name } });
      session.user = user;
      renderHeader();
      $('#profile-name').value = user.name;
      toast('Nama disimpan.', 'success');
    } catch (error) {
      actionFailed(error, nameForm);
    }
    done();
  });

  const passwordForm = $('#password-form');
  passwordForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearFormError(passwordForm);
    const v = formValues(passwordForm);
    if (v.password && v.password !== v.password_confirmation) {
      showApiFormError(passwordForm, { message: 'Kedua kata sandi baru belum sama.', data: { errors: { password_confirmation: ['confirmation does not match'] } } });
      return;
    }
    const done = busy(event.submitter, 'Menyimpan...');
    try {
      await api('/auth/password', { method: 'PUT', body: v });
      passwordForm.reset();
      toast('Kata sandi diganti. Perangkat lain sudah dikeluarkan.', 'success');
    } catch (error) {
      actionFailed(error, passwordForm);
    }
    done();
  });
}

function viewForgotPassword() {
  setView(authShell(
    'Lupa kata sandi',
    'Masukkan email akunmu. Kami kirim tautan untuk membuat kata sandi baru.',
    `<form id="forgot-form" class="space-y-5" novalidate>
      ${field('email', 'Email', 'email', `autocomplete="email" inputmode="email" value="${esc(session.user ? session.user.email : '')}"`)}
      <div id="form-error"></div>
      <button class="${BTN_PRIMARY} w-full !py-3" type="submit">Kirim tautan</button>
    </form>`,
    `Ingat kata sandimu? <a href="#/login" class="${LINK}">Masuk</a>`
  ), { title: 'Lupa kata sandi' });
  focusHeading();

  $('#forgot-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const email = $('#email').value.trim();
    if (!email) return showFormError('Isi email akunmu.');
    const done = busy(event.submitter, 'Mengirim...');
    try {
      await api('/auth/forgot-password', { method: 'POST', auth: false, body: { email } });
      // The API answers the same for every email, so the page does too.
      $('#forgot-form').outerHTML = `${notice(`Kalau ${email} terdaftar dan sudah diverifikasi, tautannya sudah dikirim. Cek kotak masuk dan folder spam. Tautan berlaku 60 menit.`, 'success')}
        <a href="#/login" class="${BTN_SECONDARY} mt-5 w-full">Kembali ke halaman masuk</a>`;
    } catch (e) {
      done();
      showFormError(e.message);
    }
  });
}

function viewResetPassword(params) {
  const token = params.get('token');
  const email = params.get('email');
  if (!token || !email) {
    setView(authShell('Tautan tidak lengkap', 'Buka tautan dari email persis seperti yang dikirim, atau minta tautan baru.',
      `<a href="#/forgot-password" class="${BTN_PRIMARY} w-full">Minta tautan baru</a>`), { title: 'Atur ulang kata sandi' });
    return;
  }

  setView(authShell(
    'Buat kata sandi baru',
    `Untuk akun <span class="font-semibold text-ink">${esc(email)}</span>. Setelah disimpan, semua perangkat akan dikeluarkan.`,
    `<form id="reset-form" class="space-y-5" novalidate>
      ${field('password', 'Kata sandi baru', 'password', 'autocomplete="new-password" minlength="8" maxlength="100"', PASSWORD_HINT)}
      ${field('password_confirmation', 'Ulangi kata sandi baru', 'password', 'autocomplete="new-password"')}
      <div id="form-error"></div>
      <button class="${BTN_PRIMARY} w-full !py-3" type="submit">Simpan kata sandi</button>
    </form>`
  ), { title: 'Atur ulang kata sandi' });
  focusHeading();

  $('#reset-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const password = $('#password').value;
    const confirmation = $('#password_confirmation').value;
    if (password.length < 8) return showFormError('Kata sandi minimal 8 karakter.');
    if (password !== confirmation) return showFormError('Kedua kata sandi baru belum sama.');
    const done = busy(event.submitter, 'Menyimpan...');
    try {
      await api('/auth/reset-password', {
        method: 'POST', auth: false, body: { token, email, password, password_confirmation: confirmation },
      });
      if (session.token) clearSession();
      toast('Kata sandi baru disimpan. Silakan masuk.', 'success');
      go('#/login');
    } catch (e) {
      done();
      showFormError(e.message);
      if (e.status === 422 && !(e.data && e.data.errors)) {
        $('#form-error').insertAdjacentHTML('beforeend', `<a href="#/forgot-password" class="${BTN_SECONDARY} mt-3 w-full">Minta tautan baru</a>`);
      }
    }
  });
}
