'use strict';

/* ClassHub web app entry point: hash router and start-up. Views live in js/*.js. */

const routes = [
  [/^\/courses$/, viewCourses],
  [/^\/courses\/(\d+)$/, viewCourse],
  [/^\/courses\/(\d+)\/tryouts\/(\d+)$/, viewTryoutIntro],
  [/^\/checkout\/(\d+)$/, viewCheckout],
  [/^\/learn\/(\d+)$/, viewLearn],
  [/^\/attempts\/(\d+)$/, viewAttempt],
  [/^\/tryouts\/(\d+)\/leaderboard$/, viewLeaderboard],
  [/^\/orders$/, viewOrders],
  [/^\/dashboard$/, viewDashboard],
  [/^\/certificates\/([A-Za-z0-9-]+)$/, viewCertificate],
  [/^\/profile$/, viewProfile],
  [/^\/forgot-password$/, viewForgotPassword],
  [/^\/reset-password$/, viewResetPassword],
  [/^\/login$/, viewLogin],
  [/^\/register$/, viewRegister],
  [/^\/verify$/, viewVerify],
  [/^\/admin$/, () => go('#/admin/courses')],
  [/^\/admin\/courses$/, viewAdminCourses],
  [/^\/admin\/courses\/(new|\d+)$/, viewAdminCourse],
  [/^\/admin\/courses\/(\d+)\/tryouts\/(\d+)$/, viewAdminQuestions],
  [/^\/admin\/reports$/, viewAdminReports],
  [/^\/admin\/promos$/, viewAdminPromos],
  [/^\/admin\/users$/, viewAdminUsers],
  [/^\/admin\/refunds$/, viewAdminRefunds],
];

async function route() {
  runLeaveHandlers();
  renderHeader(); // refreshes the current-page highlight and closes open menus

  const raw = (location.hash || '#/courses').slice(1);
  const [path, query] = raw.split('?');
  const params = new URLSearchParams(query || '');

  for (const [pattern, handler] of routes) {
    const match = path.match(pattern);
    if (!match) continue;
    try {
      await handler(...match.slice(1), params);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) requireAuth(location.hash);
      else setView(`<div class="mx-auto max-w-2xl">${errorState(e)}</div>`);
    }
    return;
  }
  go('#/courses');
}

async function start() {
  renderHeader();
  if (session.token) {
    try {
      const { user } = await api('/auth/me');
      session.user = user;
    } catch (e) {
      clearSession();
    }
    renderHeader();
  }
  window.addEventListener('hashchange', route);
  route();
}

start();
