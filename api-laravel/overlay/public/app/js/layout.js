'use strict';

/* Site header: logo, navigation, account menu, and a hamburger menu on small screens. */

const LOGO = `
  <a href="#/courses" class="flex items-center gap-2.5 rounded-card text-[17px] font-extrabold tracking-tight text-ink" aria-label="ClassHub, ke beranda">
    <span class="relative flex h-8 w-8 items-center justify-center rounded-full border-2 border-brand-600" aria-hidden="true">
      <span class="h-4 w-4 rounded-full bg-brand-600"></span>
    </span>
    ClassHub
  </a>`;

function navLinks() {
  const links = [['#/courses', 'Kursus']];
  if (session.token) links.push(['#/dashboard', 'Belajar saya'], ['#/orders', 'Pesanan saya']);
  if (session.token && isStaff()) links.push(['#/admin/courses', isAdmin() ? 'Panel admin' : 'Panel pengajar']);
  return links;
}

function isCurrent(href) {
  const hash = location.hash || '#/courses';
  if (href.startsWith('#/admin')) return hash.startsWith('#/admin');
  if (href === '#/dashboard') return /^#\/(dashboard|learn|attempts|certificates)/.test(hash) || /^#\/courses\/\d+\/tryouts/.test(hash);
  return hash === href || (href === '#/courses' && /^#\/(courses\/?\d*$|courses$|checkout)/.test(hash));
}

function renderHeader() {
  const desktopLinks = navLinks()
    .map(([href, label]) => `<a href="${href}" ${isCurrent(href) ? 'aria-current="page"' : ''}
        class="rounded-card px-3 py-2 text-sm font-semibold text-muted hover:text-ink aria-[current=page]:text-brand-700">${label}</a>`)
    .join('');

  const account = session.token
    ? accountMenu()
    : `<a href="#/login" class="${BTN_QUIET} !px-4 !py-2">Masuk</a>
       <a href="#/register" class="${BTN_PRIMARY} !px-4 !py-2">Daftar gratis</a>`;

  $('#header').innerHTML = `
    <div class="mx-auto flex h-16 max-w-page items-center justify-between gap-4 px-4 sm:px-6">
      <div class="flex items-center gap-8">
        ${LOGO}
        <nav aria-label="Navigasi utama" class="hidden items-center gap-1 md:flex">${desktopLinks}</nav>
      </div>
      <div class="hidden items-center gap-2 md:flex">${account}</div>
      <button type="button" id="menu-toggle" class="flex h-10 w-10 items-center justify-center rounded-card text-ink hover:bg-paper md:hidden"
              aria-expanded="false" aria-controls="mobile-menu" aria-label="Buka menu">${ICON.menu(22)}</button>
    </div>
    <div id="mobile-menu" class="hidden border-t border-line bg-white md:hidden">${mobileMenu()}</div>`;

  wireHeader();
}

function accountMenu() {
  const name = session.user ? session.user.name : '';
  return `
    <div class="relative" id="account">
      <button type="button" id="account-toggle" aria-haspopup="menu" aria-expanded="false" aria-controls="account-menu"
              class="flex items-center gap-2.5 rounded-card py-1.5 pl-1.5 pr-2.5 hover:bg-paper">
        <span class="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-xs font-bold text-brand-800" aria-hidden="true">${esc(initials(name))}</span>
        <span class="max-w-[10rem] truncate text-sm font-semibold text-ink">${esc(name || 'Akun saya')}</span>
        <span class="text-muted">${ICON.chevronDown(16)}</span>
      </button>
      <div id="account-menu" role="menu" aria-labelledby="account-toggle"
           class="absolute right-0 mt-2 hidden w-56 rounded-card border border-line bg-white p-1.5 shadow-card">
        <p class="truncate px-3 pb-2 pt-1.5 text-xs text-muted">${esc(session.user ? session.user.email : '')}</p>
        ${isStaff() ? `<a role="menuitem" href="#/admin/courses" class="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-ink hover:bg-paper">${ICON.panel(18)}${isAdmin() ? 'Panel admin' : 'Panel pengajar'}</a>` : ''}
        <a role="menuitem" href="#/dashboard" class="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-ink hover:bg-paper">${ICON.book(18)}Belajar saya</a>
        <a role="menuitem" href="#/orders" class="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-ink hover:bg-paper">${ICON.receipt(18)}Pesanan saya</a>
        <a role="menuitem" href="#/profile" class="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-ink hover:bg-paper">${ICON.user(18)}Profil</a>
        <button role="menuitem" type="button" data-logout class="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium text-danger-600 hover:bg-danger-50">${ICON.logout(18)}Keluar</button>
      </div>
    </div>`;
}

function mobileMenu() {
  const links = navLinks()
    .map(([href, label]) => `<a href="${href}" ${isCurrent(href) ? 'aria-current="page"' : ''}
        class="block rounded-card px-3 py-3 text-[15px] font-semibold text-ink hover:bg-paper aria-[current=page]:text-brand-700">${label}</a>`)
    .join('');

  const footer = session.token
    ? `<div class="mt-2 flex items-center gap-3 border-t border-line px-3 pt-4">
         <span class="flex h-9 w-9 items-center justify-center rounded-full bg-brand-100 text-xs font-bold text-brand-800" aria-hidden="true">${esc(initials(session.user && session.user.name))}</span>
         <div class="min-w-0 flex-1">
           <p class="truncate text-sm font-semibold">${esc(session.user ? session.user.name : 'Akun saya')}</p>
           <p class="truncate text-xs text-muted">${esc(session.user ? session.user.email : '')}</p>
         </div>
         <button type="button" data-logout class="${BTN_SECONDARY} !px-3 !py-2 text-danger-600">Keluar</button>
       </div>
       <a href="#/profile" class="mt-2 block rounded-card px-3 py-3 text-[15px] font-semibold text-ink hover:bg-paper">Profil</a>`
    : `<div class="mt-2 grid grid-cols-2 gap-2 border-t border-line px-3 pt-4">
         <a href="#/login" class="${BTN_SECONDARY}">Masuk</a>
         <a href="#/register" class="${BTN_PRIMARY}">Daftar gratis</a>
       </div>`;

  return `<nav aria-label="Navigasi utama" class="mx-auto max-w-page px-2 pb-4 pt-2">${links}${footer}</nav>`;
}

function setOpen(toggle, panel, open) {
  toggle.setAttribute('aria-expanded', String(open));
  panel.classList.toggle('hidden', !open);
}

function wireHeader() {
  const menuToggle = $('#menu-toggle');
  const mobile = $('#mobile-menu');
  menuToggle.addEventListener('click', () => {
    const open = menuToggle.getAttribute('aria-expanded') !== 'true';
    setOpen(menuToggle, mobile, open);
    menuToggle.setAttribute('aria-label', open ? 'Tutup menu' : 'Buka menu');
    menuToggle.innerHTML = open ? ICON.close(22) : ICON.menu(22);
  });

  const accountToggle = $('#account-toggle');
  if (accountToggle) {
    const panel = $('#account-menu');
    accountToggle.addEventListener('click', () => {
      const open = accountToggle.getAttribute('aria-expanded') !== 'true';
      setOpen(accountToggle, panel, open);
      if (open) $('[role="menuitem"]', panel).focus();
    });
  }

  $$('[data-logout]', $('#header')).forEach((btn) => btn.addEventListener('click', logout));
}

/* Close the account menu on outside click or Escape. */
document.addEventListener('click', (event) => {
  const account = $('#account');
  if (account && !account.contains(event.target)) setOpen($('#account-toggle'), $('#account-menu'), false);
});
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  const toggle = $('#account-toggle');
  if (toggle && toggle.getAttribute('aria-expanded') === 'true') {
    setOpen(toggle, $('#account-menu'), false);
    toggle.focus();
  }
});

async function logout() {
  try {
    await api('/auth/logout', { method: 'POST' });
  } catch (e) { /* the token may already be invalid */ }
  clearSession();
  toast('Kamu sudah keluar.');
  go('#/courses');
}
