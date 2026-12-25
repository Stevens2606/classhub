'use strict';

/* "Pesanan saya": order history, time left to pay, pay again and cancel. */

const COUNTDOWN_TICK_MS = 30000;

/** "23 jam 12 menit" style text for the time left until iso, or null when it has passed. */
function timeLeft(iso, now = Date.now()) {
  const ms = new Date(iso).getTime() - now;
  if (!iso || !(ms > 0)) return null;
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return 'kurang dari 1 menit';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} menit`;
  return rest ? `${hours} jam ${rest} menit` : `${hours} jam`;
}

/** The payment-time line of a pending order. Re-rendered by the countdown. */
function deadlineHtml(order) {
  const left = timeLeft(order.expires_at);
  if (!left) {
    return `<p class="flex items-center gap-1.5 text-sm font-semibold text-danger-600">${ICON.clock(16)}Waktu pembayaran sudah habis</p>`;
  }
  const urgent = new Date(order.expires_at).getTime() - Date.now() < 60 * 60000;
  return `<p class="flex flex-wrap items-center gap-x-1.5 text-sm ${urgent ? 'font-semibold text-danger-600' : 'text-amber-800'}">
      ${ICON.clock(16)}<span>Sisa waktu bayar <span class="tabular">${esc(left)}</span></span>
      <span class="w-full pl-[22px] text-xs font-normal text-muted sm:w-auto sm:pl-0">(sampai ${esc(formatDate(order.expires_at))})</span>
    </p>`;
}

function orderActions(order) {
  const courseId = order.course ? esc(order.course.id) : '';
  switch (order.status) {
    case 'paid':
      return `<a href="#/learn/${courseId}" class="${BTN_PRIMARY} !px-4 !py-2">Buka kursus</a>`;
    case 'pending': {
      if (!timeLeft(order.expires_at)) {
        return courseId ? `<a href="#/courses/${courseId}" class="${BTN_SECONDARY} !px-4 !py-2">Pesan lagi</a>` : '';
      }
      const payUrl = safeUrl(order.redirect_url);
      const pay = payUrl
        ? `<a href="${esc(payUrl)}" target="_blank" rel="noopener noreferrer" class="${BTN_PRIMARY} !px-4 !py-2">Bayar sekarang ${ICON.external(15)}</a>`
        : `<button type="button" data-simulate="${esc(order.order_code)}" class="${BTN_PRIMARY} !px-4 !py-2">Simulasikan pembayaran</button>`;
      return `${pay}
        <button type="button" data-check="${esc(order.order_code)}" class="${BTN_SECONDARY} !px-4 !py-2">Cek status</button>
        <button type="button" data-cancel-order="${esc(order.order_code)}" class="${BTN_QUIET} !px-3 !py-2 !text-danger-600 hover:!bg-danger-50">Batalkan</button>`;
    }
    case 'expired':
    case 'cancelled':
    case 'failed':
      return courseId ? `<a href="#/courses/${courseId}" class="${BTN_SECONDARY} !px-4 !py-2">Pesan lagi</a>` : '';
    default:
      return '';
  }
}

const PROMO_RETURNED = ' Kode promo yang dipakai sudah dikembalikan.';
const ORDER_NOTES = {
  expired: 'Pesanan tidak dibayar dalam 24 jam.',
  cancelled: 'Pesanan dibatalkan.',
  failed: 'Pembayaran ditolak atau gagal diproses.',
  refunded: 'Dana sudah dikembalikan, jadi akses ke kursus ini ditutup.',
};

function orderCard(order) {
  const usedPromo = Number(order.discount_amount) > 0 && ['expired', 'cancelled', 'failed'].includes(order.status);
  const note = ORDER_NOTES[order.status] && ORDER_NOTES[order.status] + (usedPromo ? PROMO_RETURNED : '');
  return `
    <li class="p-5" data-order="${esc(order.order_code)}">
      <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div class="min-w-0">
          <p class="font-bold">${esc(order.course ? order.course.title : 'Kursus')}</p>
          <p class="mt-0.5 text-sm text-muted">Kode pesanan <span class="font-semibold text-ink">${esc(order.order_code)}</span></p>
          ${order.created_at ? `<p class="text-sm text-muted">Dipesan ${esc(formatDate(order.created_at))}</p>` : ''}
        </div>
        <div class="flex items-center gap-3 sm:flex-col sm:items-end sm:gap-1.5">
          <p class="text-lg font-extrabold tabular">${money(order.gross_amount)}</p>
          ${statusBadge(order.status)}
        </div>
      </div>
      ${order.status === 'pending' ? `<div class="mt-3" data-deadline>${deadlineHtml(order)}</div>` : ''}
      ${note ? `<p class="mt-3 text-sm text-muted">${esc(note)}</p>` : ''}
      <div class="mt-4 flex flex-wrap items-center gap-2 empty:hidden">${orderActions(order)}</div>
    </li>`;
}

async function viewOrders() {
  if (!requireAuth('#/orders')) return;
  const heading = '<h1 class="text-3xl font-extrabold tracking-tight">Pesanan saya</h1><p class="mt-2 text-muted">Riwayat pembelian kursus dan status pembayarannya.</p>';
  setView(`${heading}<div class="mt-8 ${CARD} divide-y divide-line" aria-busy="true">${
    `<div class="flex items-center gap-4 p-5">${bone('h-10 w-10 !rounded-full')}<div class="flex-1 space-y-2">${bone('h-4 w-1/3')}${bone('h-3 w-1/4')}</div>${bone('h-6 w-20')}</div>`.repeat(3)}</div>`, { title: 'Pesanan saya' });

  let orders;
  try {
    ({ data: orders } = await api('/orders'));
  } catch (e) {
    if (e.status === 401) return requireAuth('#/orders');
    setView(`${heading}<div class="mt-8">${errorState(e)}</div>`);
    return;
  }

  if (!orders.length) {
    setView(`${heading}<div class="mt-8 ${CARD}">${stateBlock({
      icon: ICON.receipt(28),
      title: 'Belum ada pesanan',
      text: 'Kursus yang kamu beli akan muncul di sini.',
      action: `<a href="#/courses" class="${BTN_PRIMARY}">Lihat kursus</a>`,
    })}</div>`, { title: 'Pesanan saya' });
    return;
  }

  const waiting = orders.filter((o) => o.status === 'pending' && timeLeft(o.expires_at)).length;
  setView(`${heading}
    ${waiting ? `<div class="mt-6">${notice(`${waiting} pesanan menunggu pembayaran. Selesaikan sebelum waktunya habis, atau batalkan bila tidak jadi.`)}</div>` : ''}
    <ul class="mt-6 ${CARD} divide-y divide-line">${orders.map(orderCard).join('')}</ul>`, { title: 'Pesanan saya' });
  focusHeading();
  startCountdown(orders);
  wireOrderButtons(orders);
}

/** Refreshes the "time left" lines; when one runs out, the row switches to its expired actions. */
function startCountdown(orders) {
  const pending = orders.filter((o) => o.status === 'pending');
  if (!pending.length) return;
  const overdue = new Set();
  const timer = setInterval(() => {
    pending.forEach((order) => {
      const row = $(`[data-order="${CSS.escape(order.order_code)}"]`);
      if (!row) return;
      const line = $('[data-deadline]', row);
      if (line) line.innerHTML = deadlineHtml(order);
      if (!timeLeft(order.expires_at) && !overdue.has(order.order_code)) {
        overdue.add(order.order_code);
        row.outerHTML = orderCard(order);
        wireOrderButtons(orders);
      }
    });
  }, COUNTDOWN_TICK_MS);
  onLeave(() => clearInterval(timer));
}

function wireOrderButtons(orders) {
  const find = (code) => orders.find((o) => o.order_code === code);

  $$('[data-simulate]:not([data-wired])').forEach((btn) => {
    btn.dataset.wired = '1';
    btn.addEventListener('click', async () => {
      const done = busy(btn, 'Memproses...');
      try {
        await api(`/dev/orders/${encodeURIComponent(btn.dataset.simulate)}/simulate-paid`, { method: 'POST' });
        toast('Pembayaran berhasil dikonfirmasi.', 'success');
        viewOrders();
      } catch (e) {
        done();
        toast(e.status === 404 ? 'Simulasi pembayaran hanya tersedia di mode lokal.' : e.message, 'error');
      }
    });
  });

  $$('[data-check]:not([data-wired])').forEach((btn) => {
    btn.dataset.wired = '1';
    btn.addEventListener('click', async () => {
      const done = busy(btn, 'Mengecek...');
      try {
        const { data } = await api(`/orders/${encodeURIComponent(btn.dataset.check)}`);
        if (data.status === 'pending') {
          toast('Pembayaran belum kami terima. Cek lagi beberapa saat setelah kamu membayar.');
          done();
          return;
        }
        toast(data.status === 'paid' ? 'Pembayaran berhasil dikonfirmasi.' : 'Status pesanan berubah.', data.status === 'paid' ? 'success' : 'info');
        viewOrders();
      } catch (e) {
        done();
        toast(e.message, 'error');
      }
    });
  });

  $$('[data-cancel-order]:not([data-wired])').forEach((btn) => {
    btn.dataset.wired = '1';
    btn.addEventListener('click', async () => {
      const order = find(btn.dataset.cancelOrder);
      const ok = await confirmDialog({
        title: 'Batalkan pesanan ini?',
        text: `Pesanan ${order.order_code} untuk ${order.course ? order.course.title : 'kursus ini'} akan dibatalkan dan tidak bisa dibayar lagi. Kamu tetap bisa memesan ulang nanti.`,
        confirmLabel: 'Batalkan pesanan',
      });
      if (!ok) return;
      try {
        await api(`/orders/${encodeURIComponent(order.order_code)}/cancel`, { method: 'POST' });
        toast('Pesanan dibatalkan.', 'success');
        viewOrders();
      } catch (e) {
        if (e.status === 401) return requireAuth('#/orders');
        toast(e.message, 'error');
        viewOrders();
      }
    });
  });
}
