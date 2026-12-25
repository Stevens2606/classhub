'use strict';

/* Admin only: students who paid twice for one course, waiting for a manual refund. */

const REFUND_FILTERS = [['open', 'Perlu di-refund'], ['resolved', 'Sudah di-refund']];

async function viewAdminRefunds(params) {
  if (!staffOnly({ adminOnly: true })) return;
  const status = REFUND_FILTERS.some(([key]) => key === params.get('status')) ? params.get('status') : 'open';
  const intro = 'Siswa yang membayar dua kali untuk kursus yang sama. Kembalikan satu pembayaran lewat dashboard Midtrans atau transfer, lalu tandai di sini.';
  setView(adminPage('refunds', pageHeading('Refund', intro) + `<div class="${CARD} space-y-3 p-6">${bone('h-16 w-full')}${bone('h-16 w-full')}</div>`), { title: 'Refund' });

  const { data: cases, open_count: openCount } = await api(`/admin/refund-cases?status=${status}`);
  setRefundCount(openCount);

  const filters = REFUND_FILTERS
    .map(([key, label]) => `<a href="#/admin/refunds${key === 'open' ? '' : `?status=${key}`}" ${key === status ? 'aria-current="true"' : ''}
        class="rounded-full border border-line bg-white px-3.5 py-1.5 text-sm font-semibold text-muted hover:border-brand-300
               aria-[current=true]:border-brand-600 aria-[current=true]:bg-brand-50 aria-[current=true]:text-brand-700">${label}${key === 'open' ? ` <span class="tabular">${esc(openCount)}</span>` : ''}</a>`)
    .join('');

  const empty = `<div class="${CARD}">${stateBlock({
    icon: ICON.check(28),
    title: status === 'open' ? 'Tidak ada pembayaran ganda' : 'Belum ada refund yang selesai',
    text: status === 'open' ? 'Kasus baru muncul di sini bila pembayaran telat masuk untuk kursus yang sudah dibayar.' : '',
  })}</div>`;

  setView(adminPage('refunds', `
    ${pageHeading('Refund', intro)}
    <div class="mb-4 flex flex-wrap gap-2" aria-label="Saring status">${filters}</div>
    ${cases.length ? `<ul class="${CARD} divide-y divide-line">${cases.map(refundCaseRow).join('')}</ul>` : empty}`), { title: 'Refund' });
  focusHeading();

  $$('[data-resolve]').forEach((btn) => btn.addEventListener('click', () => {
    resolveRefundCase(cases.find((c) => String(c.id) === btn.dataset.resolve));
  }));
}

function refundCaseRow(c) {
  const student = c.student || { name: 'Siswa', email: '' };
  return `
    <li class="p-5">
      <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div class="min-w-0">
          <p class="font-bold">${esc(c.course ? c.course.title : 'Kursus')}</p>
          <p class="mt-0.5 text-sm"><span class="font-semibold">${esc(student.name)}</span> <span class="text-muted">${esc(student.email)}</span></p>
          <dl class="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
            <dt class="text-muted">Dikembalikan</dt><dd class="font-semibold">${esc(c.order_code)}${c.paid_at ? ` <span class="font-normal text-muted">(dibayar ${esc(formatDate(c.paid_at))})</span>` : ''}</dd>
            <dt class="text-muted">Tetap berlaku</dt><dd>${esc(c.duplicate_of_order_code || '-')}</dd>
            ${c.status === 'resolved' ? `<dt class="text-muted">Ditandai</dt><dd>${esc(c.resolved_by || 'Admin')}, ${esc(formatDate(c.resolved_at))}</dd>` : ''}
            ${c.note ? `<dt class="text-muted">Catatan</dt><dd>${esc(c.note)}</dd>` : ''}
          </dl>
        </div>
        <div class="flex items-center gap-3 sm:flex-col sm:items-end sm:gap-2">
          <p class="text-lg font-extrabold tabular">${money(c.amount)}</p>
          ${c.status === 'open'
            ? `<button type="button" data-resolve="${esc(c.id)}" class="${BTN_PRIMARY} !px-4 !py-2">Tandai sudah di-refund</button>`
            : '<span class="inline-flex rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700 ring-1 ring-inset ring-brand-200">Sudah di-refund</span>'}
        </div>
      </div>
    </li>`;
}

/** Confirmation dialog with an optional note, then the API call. */
function resolveRefundCase(c) {
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-labelledby', 'refund-dialog-title');
  dialog.className = 'w-[calc(100%-2rem)] max-w-md rounded-card border border-line bg-white p-0 text-ink shadow-card';
  dialog.innerHTML = `
    <form method="dialog" class="space-y-4 p-6">
      <h2 id="refund-dialog-title" class="text-lg font-bold">Tandai ${esc(money(c.amount))} sudah di-refund?</h2>
      <p class="text-[15px] leading-relaxed text-muted">Pesanan ${esc(c.order_code)} akan berstatus "Dana dikembalikan". Siswa tetap memiliki kursus lewat pesanan ${esc(c.duplicate_of_order_code || 'yang lain')}.</p>
      <div>${fieldLabelHtml('refund-note', 'Catatan', 'Opsional, misalnya cara pengembalian dana.')}
        <textarea id="refund-note" name="note" rows="2" maxlength="500" class="${INPUT}"></textarea></div>
      <div data-form-error class="empty:hidden"></div>
      <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button value="cancel" formnovalidate class="${BTN_SECONDARY}">Batal</button>
        <button value="ok" class="${BTN_PRIMARY}">Tandai sudah di-refund</button>
      </div>
    </form>`;
  document.body.appendChild(dialog);
  const form = $('form', dialog);

  form.addEventListener('submit', async (event) => {
    if (event.submitter && event.submitter.value === 'cancel') return; // closes the dialog
    event.preventDefault();
    clearFormError(form);
    const done = busy(event.submitter, 'Menyimpan...');
    try {
      const note = form.elements.note.value.trim();
      const { open_count: openCount } = await api(`/admin/refund-cases/${encodeURIComponent(c.id)}/resolve`, { method: 'POST', body: { note: note || null } });
      setRefundCount(openCount);
      dialog.close();
      toast('Kasus ditandai sudah di-refund.', 'success');
      route();
    } catch (error) {
      done();
      if (error.status === 409) {
        dialog.close();
        toast(error.message);
        route();
        return;
      }
      actionFailed(error, form);
    }
  });
  dialog.addEventListener('close', () => dialog.remove());
  dialog.showModal();
  form.elements.note.focus();
}
