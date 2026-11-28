// Hash router, sidebar navigation, and app bootstrap.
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
  { path: 'today', label: 'Today', icon: 'house', page: todayPage },
  { path: 'tasks', label: 'Tasks', icon: 'list-checks', page: tasksPage },
  { path: 'finance', label: 'Finance', icon: 'wallet', page: financePage },
  { path: 'timer', label: 'Timer', icon: 'timer', page: timerPage },
  { path: 'habits', label: 'Habits', icon: 'plant', page: habitsPage },
  { path: 'content', label: 'Content', icon: 'video-camera', page: contentPage },
  { path: 'report', label: 'Report', icon: 'chart-bar', page: reportPage },
  { path: 'settings', label: 'Settings', icon: 'gear-six', page: settingsPage },
];

const LEGACY_ALIASES = {
  azi: 'today',
  obiceiuri: 'habits',
  raport: 'report',
  setari: 'settings',
};

const pageEl = document.getElementById('page');
const navEl = document.getElementById('nav');
let lastPath = null;

function current() {
  const [raw, param] = (location.hash.replace(/^#\/?/, '') || 'today').split('/');
  const p = LEGACY_ALIASES[raw] || raw;
  const route = ROUTES.find((r) => r.path === p) || ROUTES[0];
  return { route, param: route.path === p ? param : undefined };
}

function renderNav(route) {
  const open = S.data.tasks.filter((t) => !t.done && !t.parent_id && t.due && t.due <= today()).length;
  navEl.innerHTML = ROUTES.map((r) => `
    <a href="#/${r.path}" class="${r === route ? 'active' : ''}" ${r === route ? 'aria-current="page"' : ''}>
      ${icon(r.icon)}<span>${r.label}</span>
      ${r.path === 'today' && open ? `<span class="badge num">${open}</span>` : ''}
    </a>`).join('');
}

function render() {
  const { route, param } = current();
  const key = `${route.path}/${param ?? ''}`;
  renderNav(route);
  // Skip re-render while an editor has unsaved edits or focus (preserves cursor)
  if (lastPath === key && route.page.isDirty?.()) return;
  const scroll = window.scrollY;
  const view = document.createElement('div');
  view.innerHTML = route.page.render(param);
  pageEl.replaceChildren(view);
  route.page.bind(view, param);
  // Play enter animation only on route change, not state refresh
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

// Reload data on midnight rollover (recurring transactions & overdue tasks)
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
    pageEl.innerHTML = '<div class="empty">Cannot connect to the local server. Start Tracklist via start.bat or npm start.</div>';
    toast(e.message, 'error');
  }
})();
