'use strict';

/* Checkout: promo code, a clear price breakdown, placing the order and paying. */

function priceSummary(course, applied) {
  const original = applied ? applied.original : course.price;
  const discount = applied ? applied.discount : 0;
  const total = applied ? applied.total : course.price;
  return `
    <dl class="space-y-3 text-[15px]">
      <div class="flex justify-between gap-4"><dt class="text-muted">Harga kursus</dt><dd class="font-semibold tabular">${money(original)}</dd></div>
      <div class="flex justify-between gap-4">
        <dt class="text-muted">Diskon promo${applied ? ` <span class="ml-1 rounded-md bg-brand-50 px-1.5 py-0.5 text-xs font-bold text-brand-700">${esc(applied.code)}</span>` : ''}</dt>
        <dd class="font-semibold tabular ${discount ? 'text-brand-700' : 'text-muted'}">${discount ? `&minus; ${money(discount)}` : money(0)}</dd>
      </div>
      <div class="flex items-baseline justify-between gap-4 border-t border-dashed border-line pt-4">
        <dt class="font-bold">Total bayar</dt><dd class="text-2xl font-extrabold tracking-tight tabular">${money(total)}</dd>
      </div>
    </dl>`;
}

function promoStatus(state, message = '') {
  const el = $('#promo-status');
  const styles = { ok: 'text-brand-700', bad: 'text-danger-600', idle: 'text-muted' };
  const icon = state === 'ok' ? ICON.check(16) : state === 'bad' ? ICON.cross(16) : '';
  el.className = `mt-2 flex min-h-[1.5rem] items-center gap-1.5 text-sm font-medium ${styles[state]}`;
  el.innerHTML = message ? `${icon}<span>${esc(message)}</span>` : '';
  $('#promo').setAttribute('aria-invalid', String(state === 'bad'));
}

async function viewCheckout(id) {
  if (!requireAuth(`#/checkout/${id}`)) return;
  setView(`${backLink(`#/courses/${id}`, 'Kembali ke kursus')}<div class="mt-6 grid gap-8 lg:grid-cols-[1fr_24rem]" aria-busy="true">
      <div class="${CARD} space-y-4 p-6">${bone('h-7 w-40')}${bone('h-16 w-full')}${bone('h-11 w-full')}</div>
      <div class="${CARD} space-y-4 p-6">${bone('h-5 w-full')}${bone('h-5 w-full')}${bone('h-8 w-2/3')}${bone('h-11 w-full')}</div>
    </div>`, { title: 'Pembayaran' });

  let course;
  let owned;
  try {
    [{ data: course }, owned] = await Promise.all([api(`/courses/${id}`, { auth: false }), ownedCourseIds()]);
  } catch (e) {
    setView(`${backLink('#/courses', 'Semua kursus')}<div class="mt-6">${errorState(e)}</div>`);
    return;
  }
  if (owned.has(course.id)) {
    toast('Kamu sudah memiliki kursus ini.');
    go(`#/learn/${id}`);
    return;
  }

  let applied = null; // { code, original, discount, total }

  setView(`
    ${backLink(`#/courses/${esc(course.id)}`, 'Kembali ke kursus')}
    <h1 class="mt-6 text-3xl font-extrabold tracking-tight">Pembayaran</h1>
    <div class="mt-8 grid gap-8 lg:grid-cols-[1fr_24rem] lg:items-start">
      <section class="${CARD} p-6" aria-labelledby="item-title">
        <div class="flex items-center gap-4">
          <div class="w-20 shrink-0 overflow-hidden rounded-card">${courseThumb(course, 'h-16 !p-3')}</div>
          <div class="min-w-0">
            <h2 id="item-title" class="font-bold">${esc(course.title)}</h2>
            <p class="text-sm text-muted">Akses materi dan tryout tanpa batas waktu</p>
          </div>
        </div>
        <form id="promo-form" class="mt-8 border-t border-line pt-6" novalidate>
          <label for="promo" class="text-sm font-bold">Kode promo</label>
          <div class="mt-2 flex gap-2">
            <input id="promo" class="${INPUT} uppercase placeholder:normal-case" placeholder="Contoh: WELCOME10" autocomplete="off" aria-describedby="promo-status promo-hint">
            <button class="${BTN_SECONDARY} shrink-0" type="submit">Pakai</button>
          </div>
          <p id="promo-status" class="mt-2 min-h-[1.5rem] text-sm" aria-live="polite"></p>
          <p id="promo-hint" class="text-sm text-muted">Kode untuk mencoba: WELCOME10 (diskon 10%) dan HEMAT25K (potongan Rp25.000).</p>
        </form>
      </section>

      <aside class="${CARD} p-6 lg:sticky lg:top-24" aria-labelledby="summary-title">
        <h2 id="summary-title" class="mb-5 font-bold">Ringkasan pesanan</h2>
        <div id="summary" aria-live="polite">${priceSummary(course, applied)}</div>
        <button id="order-btn" type="button" class="${BTN_PRIMARY} mt-6 w-full !py-3">Buat pesanan</button>
        <div id="order-result" class="mt-4 space-y-3"></div>
      </aside>
    </div>`, { title: 'Pembayaran' });
  focusHeading();

  const refresh = () => ($('#summary').innerHTML = priceSummary(course, applied));

  $('#promo-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const code = $('#promo').value.trim();
    if (!code) {
      applied = null;
      promoStatus('idle');
      refresh();
      return;
    }
    const done = busy(event.submitter || $('#promo-form button'), 'Mengecek...');
    try {
      const { data } = await api('/promos/validate', { method: 'POST', body: { course_id: course.id, promo_code: code } });
      applied = { code: code.toUpperCase(), ...data };
      promoStatus('ok', `Kode berlaku. Kamu hemat ${money(data.discount)}.`);
    } catch (e) {
      applied = null;
      promoStatus('bad', e.message);
    }
    done();
    refresh();
  });

  $('#order-btn').addEventListener('click', async (event) => {
    const done = busy(event.currentTarget, 'Membuat pesanan...');
    try {
      const body = { course_id: course.id };
      if (applied) body.promo_code = applied.code;
      const { data: order } = await api('/orders', { method: 'POST', body });
      $('#order-btn').classList.add('hidden');
      $$('#promo-form input, #promo-form button').forEach((el) => (el.disabled = true));
      showOrderResult(order, course.id);
    } catch (e) {
      const pending = e.status === 409 && e.data && e.data.order_code;
      $('#order-result').innerHTML = notice(e.message, pending ? 'warning' : 'danger')
        + (pending ? `<a href="#/orders" class="${BTN_SECONDARY} w-full">Lihat pesanan saya</a>` : '');
      done();
    }
  });
}

function showOrderResult(order, courseId) {
  const box = $('#order-result');

  if (order.status === 'paid') {
    box.innerHTML = `
      ${notice(`Pembayaran pesanan ${order.order_code} berhasil. Selamat belajar!`, 'success')}
      <a href="#/learn/${courseId}" class="${BTN_PRIMARY} w-full !py-3">Mulai belajar</a>`;
    return;
  }

  const payUrl = safeUrl(order.redirect_url);
  box.innerHTML = `
    ${notice(`Pesanan ${order.order_code} dibuat. Selesaikan pembayaran ${money(order.gross_amount)}.`, 'warning')}
    ${payUrl
      ? `<a href="${esc(payUrl)}" target="_blank" rel="noopener noreferrer" class="${BTN_PRIMARY} w-full !py-3">Bayar lewat Midtrans ${ICON.external(16)}</a>`
      : `<button id="simulate" type="button" class="${BTN_PRIMARY} w-full !py-3">Simulasikan pembayaran</button>
         <p class="text-xs leading-relaxed text-muted">Kunci Midtrans sandbox belum diatur, jadi halaman pembayaran tidak tersedia. Di mode lokal kamu bisa menyimulasikan pembayaran berhasil.</p>`}
    <button id="check-status" type="button" class="${BTN_SECONDARY} w-full">Saya sudah bayar, cek status</button>`;

  const simulate = $('#simulate');
  if (simulate) {
    simulate.addEventListener('click', async () => {
      const done = busy(simulate, 'Memproses...');
      try {
        const { data } = await api(`/dev/orders/${encodeURIComponent(order.order_code)}/simulate-paid`, { method: 'POST' });
        toast('Pembayaran berhasil dikonfirmasi.', 'success');
        showOrderResult(data, courseId);
      } catch (e) {
        done();
        toast(e.status === 404 ? 'Simulasi pembayaran hanya tersedia di mode lokal.' : e.message, 'error');
      }
    });
  }

  $('#check-status').addEventListener('click', async (event) => {
    const done = busy(event.currentTarget, 'Mengecek...');
    try {
      const { data } = await api(`/orders/${encodeURIComponent(order.order_code)}`);
      if (data.status === 'paid') {
        toast('Pembayaran berhasil dikonfirmasi.', 'success');
        showOrderResult(data, courseId);
      } else {
        toast(data.status === 'pending' ? 'Pembayaran belum kami terima.' : 'Pesanan ini sudah tidak bisa dibayar. Cek detailnya di Pesanan saya.');
        done();
      }
    } catch (e) {
      done();
      toast(e.message, 'error');
    }
  });
}
