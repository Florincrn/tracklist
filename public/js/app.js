// Router pe hash, sidebar si pornire.
import { S, refresh, icon, today, toast } from './core.js';
import { mountTimerBar } from './timer.js';
import * as todayPage from './pages/today.js';
import * as tasksPage from './pages/tasks.js';
import * as financePage from './pages/finance.js';
import * as timerPage from './pages/timer.js';
import * as settingsPage from './pages/settings.js';
import * as contentPage from './pages/content.js';
import * as habitsPage from './pages/habits.js';
import * as reportPage from './pages/report.js';

const ROUTES = [
  { path: 'azi', label: 'Azi', icon: 'house', page: todayPage },
  { path: 'tasks', label: 'Tasks', icon: 'list-checks', page: tasksPage },
  { path: 'finance', label: 'Finance', icon: 'wallet', page: financePage },
  { path: 'timer', label: 'Timer', icon: 'timer', page: timerPage },
  { path: 'obiceiuri', label: 'Obiceiuri', icon: 'plant', page: habitsPage },
  { path: 'content', label: 'Content', icon: 'video-camera', page: contentPage },
  { path: 'raport', label: 'Raport', icon: 'chart-bar', page: reportPage },
  { path: 'setari', label: 'Setări', icon: 'gear-six', page: settingsPage },
];

const pageEl = document.getElementById('page');
const navEl = document.getElementById('nav');
let lastPath = null;

function current() {
  const [p, param] = (location.hash.replace(/^#\/?/, '') || 'azi').split('/');
  const route = ROUTES.find((r) => r.path === p) || ROUTES[0];
  return { route, param: route.path === p ? param : undefined };
}

function renderNav(route) {
  const open = S.data.tasks.filter((t) => !t.done && !t.parent_id && t.due && t.due <= today()).length;
  navEl.innerHTML = ROUTES.map((r) => `
    <a href="#/${r.path}" class="${r === route ? 'active' : ''}" ${r === route ? 'aria-current="page"' : ''}>
      ${icon(r.icon)}<span>${r.label}</span>
      ${r.path === 'azi' && open ? `<span class="badge num">${open}</span>` : ''}
    </a>`).join('');
}

function render() {
  const { route, param } = current();
  const key = `${route.path}/${param ?? ''}`;
  renderNav(route);
  // Nu redesena editorul cat timp are modificari nesalvate (pierde cursorul)
  if (lastPath === key && route.page.isDirty?.()) return;
  const scroll = window.scrollY;
  const view = document.createElement('div');
  view.innerHTML = route.page.render(param);
  pageEl.replaceChildren(view);
  route.page.bind(view, param);
  // Animatie doar la schimbarea paginii, nu la fiecare actualizare
  if (lastPath !== key) {
    pageEl.style.animation = 'none';
    void pageEl.offsetWidth;
    pageEl.style.animation = '';
    window.scrollTo(0, 0);
  } else {
    window.scrollTo(0, scroll);
  }
  lastPath = key;
}

S.rerender = render;
window.addEventListener('hashchange', render);

// Re-incarca datele cand se schimba ziua (rollover, recurente)
let day = today();
setInterval(async () => {
  if (today() !== day) {
    day = today();
    await refresh();
    render();
  }
}, 60000);

(async () => {
  try {
    await refresh();
    render();
    mountTimerBar(document.getElementById('timerbar'));
  } catch (e) {
    pageEl.innerHTML = '<div class="empty">Nu mă pot conecta la server. Pornește aplicația din start.bat.</div>';
    toast(e.message, 'error');
  }
})();
