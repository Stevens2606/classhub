'use strict';

/* Admin only: sales report, promo codes and user roles. */

const isoDate = (date) => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};

// ---------- sales report ----------

async function viewAdminReports(params) {
  if (!staffOnly({ adminOnly: true })) return;
  const today = new Date();
  const from = params.get('from') || isoDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29));
  const to = params.get('to') || isoDate(today);

  const filterForm = `
    <form id="report-filter" class="flex flex-wrap items-end gap-3" novalidate>
      <div>${fieldLabelHtml('report-from', 'Dari')}<input id="report-from" name="from" type="date" value="${esc(from)}" class="${INPUT} !py-2.5"></div>
      <div>${fieldLabelHtml('report-to', 'Sampai')}<input id="report-to" name="to" type="date" value="${esc(to)}" class="${INPUT} !py-2.5"></div>
      <button type="submit" class="${BTN_PRIMARY}">Terapkan</button>
    </form>`;
  const head = pageHeading('Laporan penjualan', 'Pendapatan dihitung dari pembayaran yang lunas pada rentang tanggal.', filterForm);
  setView(adminPage('reports', head + `<div class="grid gap-4 sm:grid-cols-3">${bone('h-28')}${bone('h-28')}${bone('h-28')}</div>`), { title: 'Laporan penjualan' });
  wireReportFilter();

  let report;
  try {
    ({ data: report } = await api(`/admin/reports/sales?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`));
  } catch (error) {
    if (error.status !== 422) throw error;
    setView(adminPage('reports', head + notice(error.message, 'danger')), { title: 'Laporan penjualan' });
    wireReportFilter();
    return;
  }

  const s = report.orders_by_status;
  const REPORT_STATUSES = ['paid', 'pending', 'expired', 'cancelled', 'failed', 'refunded'];
  const BAR = { paid: 'bg-brand-600', pending: 'bg-amber-400', failed: 'bg-danger-600' };
  const totalOrders = REPORT_STATUSES.reduce((sum, key) => sum + (s[key] || 0), 0);
  const tile = (label, value, hint) => `
    <div class="${CARD} p-5">
      <p class="text-sm font-semibold text-muted">${label}</p>
      <p class="mt-2 text-3xl font-extrabold tracking-tight tabular">${value}</p>
      ${hint ? `<p class="mt-1 text-sm text-muted">${hint}</p>` : ''}
    </div>`;

  const statusRow = (status, count) => {
    const share = totalOrders ? Math.round((count / totalOrders) * 100) : 0;
    return `
      <li class="flex items-center gap-3">
        <span class="w-44 shrink-0">${statusBadge(status)}</span>
        <span class="h-2.5 flex-1 overflow-hidden rounded-full bg-paper"><span class="block h-full rounded-full ${BAR[status] || 'bg-muted/50'}" style="width:${share}%"></span></span>
        <span class="w-16 text-right font-semibold tabular">${esc(count)}</span>
      </li>`;
  };

  const maxOrders = Math.max(1, ...report.top_courses.map((c) => c.orders));
  const topRows = report.top_courses
    .map((c, i) => `
      <tr class="border-t border-line">
        <td class="py-3 pl-5 pr-3 text-sm font-bold text-muted tabular">${i + 1}</td>
        <td class="px-3 py-3">
          <p class="font-semibold">${esc(c.title || 'Kursus terhapus')}</p>
          <span class="mt-1.5 block h-1.5 rounded-full bg-brand-100"><span class="block h-full rounded-full bg-brand-600" style="width:${Math.round((c.orders / maxOrders) * 100)}%"></span></span>
        </td>
        <td class="px-3 py-3 text-right tabular">${esc(c.orders)}</td>
        <td class="py-3 pl-3 pr-5 text-right font-semibold tabular">${money(c.revenue)}</td>
      </tr>`)
    .join('');

  setView(adminPage('reports', `
    ${head}
    <p class="mb-4 text-sm text-muted">Periode ${esc(formatDay(report.from))} sampai ${esc(formatDay(report.to))}</p>
    <div class="grid gap-4 sm:grid-cols-3">
      ${tile('Total pendapatan', money(report.revenue))}
      ${tile('Pesanan lunas', esc(report.paid_orders))}
      ${tile('Rata-rata per pesanan', money(report.paid_orders ? Math.round(report.revenue / report.paid_orders) : 0))}
    </div>
    <div class="mt-6 grid gap-6 lg:grid-cols-[22rem_1fr]">
      <section class="${CARD} p-5" aria-labelledby="status-title">
        <h2 id="status-title" class="font-bold">Pesanan per status</h2>
        <p class="mt-0.5 text-sm text-muted">${esc(totalOrders)} pesanan dibuat pada periode ini.</p>
        <ul class="mt-5 space-y-4">${REPORT_STATUSES.map((key) => statusRow(key, s[key] || 0)).join('')}</ul>
      </section>
      <section class="${CARD} min-w-0 overflow-hidden" aria-labelledby="top-title">
        <h2 id="top-title" class="px-5 pt-5 font-bold">Kursus terlaris</h2>
        ${report.top_courses.length ? `
          <div class="relative overflow-x-auto"><table class="mt-3 w-full min-w-[28rem] text-left text-[15px]">
            <thead class="text-xs font-semibold text-muted"><tr>
              <th scope="col" class="py-2 pl-5 pr-3"><span class="sr-only">Peringkat</span></th>
              <th scope="col" class="px-3 py-2">Kursus</th>
              <th scope="col" class="px-3 py-2 text-right">Terjual</th>
              <th scope="col" class="py-2 pl-3 pr-5 text-right">Pendapatan</th>
            </tr></thead>
            <tbody>${topRows}</tbody>
          </table></div>`
        : stateBlock({ icon: ICON.chart(28), title: 'Belum ada penjualan', text: 'Belum ada pembayaran lunas pada periode ini.' })}
      </section>
    </div>`), { title: 'Laporan penjualan' });
  wireReportFilter();
  focusHeading();
}

const dayFormat = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long' });
const formatDay = (iso) => dayFormat.format(new Date(`${iso}T00:00:00`));

function wireReportFilter() {
  const form = $('#report-filter');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const q = new URLSearchParams();
    if (form.elements.from.value) q.set('from', form.elements.from.value);
    if (form.elements.to.value) q.set('to', form.elements.to.value);
    go(`#/admin/reports?${q.toString()}`);
  });
}

// ---------- promos ----------

async function viewAdminPromos() {
  if (!staffOnly({ adminOnly: true })) return;
  setView(adminPage('promos', pageHeading('Promo', '') + `<div class="${CARD} space-y-3 p-6">${bone('h-12 w-full')}${bone('h-12 w-full')}</div>`), { title: 'Promo' });
  const { data: promos } = await api('/admin/promos');

  const discount = (p) => (p.type === 'percent' ? `${esc(p.value)}%` : money(p.value));
  const usable = (p) => p.is_active && !(p.expires_at && new Date(p.expires_at) < new Date()) && !(p.max_uses && p.used_count >= p.max_uses);
  const rows = promos
    .map((p) => `
      <tr class="border-t border-line">
        <td class="py-3 pl-5 pr-3 font-mono text-sm font-bold tracking-wide">${esc(p.code)}</td>
        <td class="px-3 py-3 font-semibold tabular">${discount(p)}</td>
        <td class="px-3 py-3 tabular">${esc(p.used_count)}${p.max_uses ? ` / ${esc(p.max_uses)}` : ''}</td>
        <td class="px-3 py-3 text-sm text-muted">${p.expires_at ? esc(formatDate(p.expires_at)) : 'Tanpa batas'}</td>
        <td class="px-3 py-3">${usable(p)
          ? '<span class="inline-flex rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700 ring-1 ring-inset ring-brand-200">Aktif</span>'
          : '<span class="inline-flex rounded-full bg-paper px-2.5 py-1 text-xs font-semibold text-muted ring-1 ring-inset ring-line">Tidak berlaku</span>'}</td>
        <td class="whitespace-nowrap py-3 pl-3 pr-5 text-right">
          <button type="button" data-edit-promo="${esc(p.id)}" class="${BTN_QUIET} !px-3" aria-label="Ubah ${esc(p.code)}">${ICON.edit(18)}</button>
          <button type="button" data-delete-promo="${esc(p.id)}" class="${BTN_QUIET} !px-3 !text-danger-600 hover:!bg-danger-50" aria-label="Hapus ${esc(p.code)}">${ICON.trash(18)}</button>
        </td>
      </tr>`)
    .join('');

  setView(adminPage('promos', `
    ${pageHeading('Promo', 'Kode potongan harga yang bisa dipakai siswa saat checkout.')}
    <div class="grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
      <section class="${CARD} min-w-0 overflow-hidden" aria-label="Daftar promo">
        ${promos.length ? `<div class="relative overflow-x-auto"><table class="w-full min-w-[36rem] text-left text-[15px]">
          <thead class="bg-paper text-xs font-semibold text-muted"><tr>
            <th scope="col" class="py-3 pl-5 pr-3">Kode</th><th scope="col" class="px-3 py-3">Potongan</th>
            <th scope="col" class="px-3 py-3">Terpakai</th><th scope="col" class="px-3 py-3">Berakhir</th>
            <th scope="col" class="px-3 py-3">Status</th><th scope="col" class="py-3 pl-3 pr-5"><span class="sr-only">Aksi</span></th>
          </tr></thead><tbody>${rows}</tbody></table></div>`
        : stateBlock({ icon: ICON.tag(28), title: 'Belum ada promo', text: 'Buat kode promo lewat formulir di samping.' })}
      </section>
      <div id="promo-form-box"></div>
    </div>`), { title: 'Promo' });

  showPromoForm(null);
  $$('[data-edit-promo]').forEach((btn) => btn.addEventListener('click', () => {
    showPromoForm(promos.find((p) => String(p.id) === btn.dataset.editPromo));
    $('#promo-code').focus();
  }));
  $$('[data-delete-promo]').forEach((btn) => btn.addEventListener('click', async () => {
    const promo = promos.find((p) => String(p.id) === btn.dataset.deletePromo);
    const ok = await confirmDialog({ title: `Hapus promo ${promo.code}?`, text: 'Promo yang sudah dipakai tidak bisa dihapus; nonaktifkan saja.', confirmLabel: 'Hapus promo' });
    if (!ok) return;
    try {
      await api(`/admin/promos/${encodeURIComponent(promo.id)}`, { method: 'DELETE' });
      toast('Promo dihapus.', 'success');
      route();
    } catch (error) {
      actionFailed(error);
    }
  }));
  focusHeading();
}

const toLocalInput = (iso) => (iso ? isoDate(new Date(iso)) : '');

function showPromoForm(promo) {
  const p = promo || { code: '', type: 'percent', value: '', max_uses: '', expires_at: null, is_active: true };
  $('#promo-form-box').innerHTML = `
    <form id="promo-form" class="${CARD} space-y-4 p-5" novalidate>
      <h2 class="font-bold">${promo ? 'Ubah promo' : 'Buat promo'}</h2>
      <div data-form-error class="empty:hidden"></div>
      <div>${fieldLabelHtml('promo-code', 'Kode', 'Huruf, angka, - atau _. Disimpan dalam huruf besar.')}<input id="promo-code" name="code" required maxlength="30" class="${INPUT} uppercase placeholder:normal-case" placeholder="Contoh: AKHIRTAHUN" value="${esc(p.code)}"></div>
      <div class="grid grid-cols-2 gap-3">
        <div>${fieldLabelHtml('promo-type', 'Jenis')}
          <select id="promo-type" name="type" class="${INPUT}">
            <option value="percent" ${p.type === 'percent' ? 'selected' : ''}>Persen</option>
            <option value="fixed" ${p.type === 'fixed' ? 'selected' : ''}>Nominal (Rp)</option>
          </select></div>
        <div>${fieldLabelHtml('promo-value', 'Nilai')}<input id="promo-value" name="value" type="number" min="1" required class="${INPUT} tabular" value="${esc(p.value)}"></div>
      </div>
      <div class="grid grid-cols-2 gap-3">
        <div>${fieldLabelHtml('promo-max', 'Batas pemakaian')}<input id="promo-max" name="max_uses" type="number" min="1" placeholder="Tanpa batas" class="${INPUT} tabular" value="${esc(p.max_uses || '')}"></div>
        <div>${fieldLabelHtml('promo-expires', 'Berakhir')}<input id="promo-expires" name="expires_at" type="date" class="${INPUT}" value="${esc(toLocalInput(p.expires_at))}"></div>
      </div>
      <label class="flex items-center gap-2.5 text-sm font-semibold"><input type="checkbox" name="is_active" ${p.is_active ? 'checked' : ''} class="h-4 w-4 accent-brand-600">Promo aktif</label>
      <div class="flex justify-end gap-2 border-t border-line pt-4">
        ${promo ? `<button type="button" data-cancel class="${BTN_SECONDARY}">Batal</button>` : ''}
        <button type="submit" class="${BTN_PRIMARY}">${promo ? 'Simpan' : 'Buat promo'}</button>
      </div>
    </form>`;

  const form = $('#promo-form');
  const cancel = $('[data-cancel]', form);
  if (cancel) cancel.addEventListener('click', () => showPromoForm(null));
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearFormError(form);
    const v = formValues(form);
    const body = {
      code: v.code,
      type: v.type,
      value: v.value === null ? null : Number(v.value),
      max_uses: v.max_uses === null ? null : Number(v.max_uses),
      // A promo ends at the end of the chosen day.
      expires_at: v.expires_at ? `${v.expires_at} 23:59:59` : null,
      is_active: form.elements.is_active.checked,
    };
    const done = busy($('button[type="submit"]', form), 'Menyimpan...');
    try {
      if (promo) await api(`/admin/promos/${encodeURIComponent(promo.id)}`, { method: 'PUT', body });
      else await api('/admin/promos', { method: 'POST', body });
      toast(promo ? 'Promo diperbarui.' : 'Promo dibuat.', 'success');
      route();
    } catch (error) {
      done();
      actionFailed(error, form);
    }
  });
}

// ---------- users ----------

async function viewAdminUsers(params) {
  if (!staffOnly({ adminOnly: true })) return;
  const search = params.get('search') || '';
  const role = params.get('role') || '';
  const q = new URLSearchParams();
  if (search) q.set('search', search);
  if (role) q.set('role', role);

  setView(adminPage('users', pageHeading('Pengguna', '') + `<div class="${CARD} space-y-3 p-6">${bone('h-12 w-full')}${bone('h-12 w-full')}</div>`), { title: 'Pengguna' });
  const { data: users } = await api(`/admin/users?${q.toString()}`);

  const roleOptions = (current) => Object.entries(ROLE_ID)
    .map(([value, label]) => `<option value="${value}" ${current === value ? 'selected' : ''}>${label}</option>`).join('');
  const rows = users
    .map((u) => {
      const self = session.user && session.user.id === u.id;
      return `
      <li class="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <span class="hidden h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-bold text-brand-800 sm:flex" aria-hidden="true">${esc(initials(u.name))}</span>
        <div class="min-w-0 flex-1">
          <p class="truncate font-semibold">${esc(u.name)}${self ? ' <span class="text-sm font-normal text-muted">(kamu)</span>' : ''}</p>
          <p class="truncate text-sm text-muted">${esc(u.email)}</p>
        </div>
        ${self ? `<span class="text-sm font-semibold text-muted">${esc(ROLE_ID[u.role] || u.role)}</span>` : `
          <label class="sr-only" for="role-${esc(u.id)}">Peran ${esc(u.name)}</label>
          <select id="role-${esc(u.id)}" data-role-user="${esc(u.id)}" class="${INPUT} !w-auto !py-2 text-sm">${roleOptions(u.role)}</select>`}
      </li>`;
    })
    .join('');

  setView(adminPage('users', `
    ${pageHeading('Pengguna', 'Jadikan pengguna sebagai pengajar agar bisa membuat dan mengelola kursus sendiri.')}
    <form id="user-filter" class="mb-4 flex flex-wrap gap-3" role="search">
      <label for="user-search" class="sr-only">Cari nama atau email</label>
      <input id="user-search" name="search" type="search" placeholder="Cari nama atau email" value="${esc(search)}" class="${INPUT} !w-72 max-w-full !py-2.5">
      <label for="user-role" class="sr-only">Peran</label>
      <select id="user-role" name="role" class="${INPUT} !w-auto !py-2.5"><option value="">Semua peran</option>${roleOptions(role)}</select>
      <button type="submit" class="${BTN_SECONDARY}">Cari</button>
    </form>
    ${users.length ? `<ul class="${CARD} divide-y divide-line overflow-hidden">${rows}</ul>` : `<div class="${CARD}">${stateBlock({ icon: ICON.users(28), title: 'Tidak ada pengguna yang cocok', text: 'Coba kata kunci atau peran lain.' })}</div>`}
    ${users.length >= 50 ? '<p class="mt-3 text-sm text-muted">Menampilkan 50 pengguna pertama. Persempit pencarian untuk hasil lain.</p>' : ''}`), { title: 'Pengguna' });

  $('#user-filter').addEventListener('submit', (event) => {
    event.preventDefault();
    const f = new URLSearchParams();
    if (event.target.elements.search.value.trim()) f.set('search', event.target.elements.search.value.trim());
    if (event.target.elements.role.value) f.set('role', event.target.elements.role.value);
    go(`#/admin/users${f.toString() ? `?${f}` : ''}`);
  });
  $$('[data-role-user]').forEach((select) => {
    const before = select.value;
    select.addEventListener('change', async () => {
      try {
        const { data } = await api(`/admin/users/${encodeURIComponent(select.dataset.roleUser)}/role`, { method: 'PUT', body: { role: select.value } });
        toast(`${data.name} sekarang ${ROLE_ID[data.role] || data.role}.`, 'success');
      } catch (error) {
        select.value = before;
        actionFailed(error);
      }
    });
  });
  focusHeading();
}
