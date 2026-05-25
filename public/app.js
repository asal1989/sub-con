'use strict';

const storage = (() => {
  const memory = new Map();
  try {
    if (typeof window.localStorage !== 'undefined') {
      return window.localStorage;
    }
  } catch (error) {
    // Some embedded browsers disable localStorage.
  }
  return {
    getItem: (key) => memory.get(key) || null,
    setItem: (key, value) => memory.set(key, String(value)),
    removeItem: (key) => memory.delete(key),
  };
})();

const api = {
  async request(path, options = {}) {
    const token = storage.getItem('authToken');
    const response = await fetch(path, {
      ...options,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      },
    });
    let body = null;
    try {
      body = await response.json();
    } catch (error) {
      body = {};
    }
    if (!response.ok) {
      const message = body && body.error
        ? body.error
        : body && body.offline
          ? 'Offline — please check your connection'
          : `Request failed (${response.status})`;
      const err = new Error(message);
      err.status = response.status;
      err.offline = !!(body && body.offline);
      throw err;
    }
    return body;
  },
  get(path) {
    return this.request(path);
  },
  post(path, body) {
    return this.request(path, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  patch(path, body) {
    return this.request(path, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },
};

const state = {
  view: 'dashboard',
  user: JSON.parse(storage.getItem('authUser') || 'null'),
  loaded: new Set(),
  inflight: 0,
  data: {
    subcontractors: [],
    projects: [],
    workOrders: [],
    measurementBooks: [],
    bills: [],
    approvals: [],
    payments: [],
    documents: [],
    notifications: [],
    dashboard: null,
    billRegister: [],
    ledger: [],
    auditLogs: [],
    users: [],
    roles: [],
    permissions: [],
    aging: null,
    risk: null,
  },
  filters: {
    bills: {},
    measurements: {},
    payments: {},
    documents: {},
    subcontractors: {},
  },
};

const titles = {
  dashboard: 'Dashboard',
  subcontractors: 'Subcontractors',
  projects: 'Projects',
  workOrders: 'Work Orders',
  measurements: 'Measurement Book',
  bills: 'Bills',
  approvals: 'Approvals',
  payments: 'Payments',
  documents: 'Documents',
  notifications: 'Notifications',
  reports: 'Reports',
  finance: 'Finance Center',
  users: 'Users & Roles',
  portal: 'Vendor Portal',
  ai: 'AI & OCR',
  activity: 'Activity Logs',
  account: 'Account',
};

const viewDependencies = {
  dashboard: ['dashboard', 'bills', 'payments', 'workOrders', 'projects', 'measurementBooks', 'notifications'],
  subcontractors: ['subcontractors'],
  projects: ['projects', 'subcontractors'],
  workOrders: ['workOrders', 'projects', 'subcontractors'],
  measurements: ['measurementBooks', 'workOrders'],
  bills: ['bills', 'workOrders', 'projects', 'subcontractors', 'measurementBooks'],
  approvals: ['approvals', 'bills', 'measurementBooks', 'workOrders', 'subcontractors'],
  payments: ['payments', 'bills', 'subcontractors'],
  documents: ['documents', 'subcontractors', 'projects', 'workOrders', 'bills'],
  notifications: ['notifications'],
  reports: ['billRegister', 'ledger', 'projects', 'subcontractors'],
  finance: ['aging', 'subcontractors', 'bills', 'payments'],
  users: ['users', 'roles', 'permissions'],
  portal: ['subcontractors', 'bills', 'payments', 'documents'],
  ai: ['risk'],
  activity: ['auditLogs', 'users'],
  account: [],
};

const dataLoaders = {
  subcontractors: () => api.get('/api/v1/subcontractors'),
  projects: () => api.get('/api/v1/projects'),
  workOrders: () => api.get('/api/v1/work-orders'),
  measurementBooks: () => api.get('/api/v1/measurement-books'),
  bills: () => api.get('/api/v1/bills'),
  approvals: () => api.get('/api/v1/approvals'),
  payments: () => api.get('/api/v1/payment-vouchers'),
  documents: () => api.get('/api/v1/documents'),
  notifications: () => api.get('/api/v1/notifications'),
  dashboard: () => api.get('/api/v1/dashboard/summary'),
  billRegister: () => api.get('/api/v1/reports/bill-register'),
  ledger: () => api.get('/api/v1/reports/subcontractor-ledger'),
  auditLogs: () => (can('viewAudit') ? api.get('/api/v1/audit-logs') : Promise.resolve([])),
  roles: () => (can('manageUsers') || can('viewAudit') ? api.get('/api/v1/admin/roles') : Promise.resolve([])),
  users: () => (can('manageUsers') ? api.get('/api/v1/admin/users') : Promise.resolve([])),
  permissions: () => (can('manageUsers') || can('viewAudit') ? api.get('/api/v1/admin/permissions') : Promise.resolve([])),
  aging: () => (can('viewFinance') ? api.get('/api/v1/finance/payment-aging') : Promise.resolve(null)),
  risk: () => (can('viewAi') ? api.get('/api/v1/ai/risk-summary') : Promise.resolve(null)),
};

const viewEl = document.querySelector('#view');
const titleEl = document.querySelector('#pageTitle');
const loadingEl = document.querySelector('#loadingBar');
const modalRoot = document.querySelector('#modalRoot');
const cmdkRoot = document.querySelector('#cmdkRoot');
const toastStack = document.querySelector('#toastStack');
const navToggle = document.querySelector('#navToggle');
const sidebarEl = document.querySelector('#primaryNav');
const appEl = document.querySelector('#app');
const sidebarToggle = document.querySelector('#sidebarToggle');
const cmdkTrigger = document.querySelector('#cmdkTrigger');
const cmdkKeyEl = document.querySelector('#cmdkKey');
const breadcrumbEl = document.querySelector('#breadcrumb');
const onlinePillEl = document.querySelector('#onlinePill');
const bellButton = document.querySelector('#bellButton');
const bellCount = document.querySelector('#bellCount');

const breadcrumbs = {
  dashboard: 'Command Center / Dashboard',
  notifications: 'Command Center / Notifications',
  subcontractors: 'Operations / Subcontractors',
  projects: 'Operations / Projects',
  workOrders: 'Operations / Work Orders',
  measurements: 'Operations / Measurement Book',
  bills: 'Finance / Bills',
  approvals: 'Finance / Approvals',
  payments: 'Finance / Payments',
  reports: 'Finance / Reports',
  finance: 'Finance / Finance Center',
  documents: 'Control / Documents',
  users: 'Control / Users & Roles',
  portal: 'Control / Vendor Portal',
  ai: 'Control / AI & OCR',
  activity: 'Control / Activity Logs',
  account: 'Settings / Account',
};

const icons = {
  dashboard: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 13h6V4H4v9Zm10 7h6V4h-6v16ZM4 20h6v-5H4v5Z"/></svg>',
  notifications: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22a2.4 2.4 0 0 0 2.3-1.7H9.7A2.4 2.4 0 0 0 12 22Zm7-6.2V11a7 7 0 0 0-5-6.7V3a2 2 0 0 0-4 0v1.3A7 7 0 0 0 5 11v4.8L3.5 18v.8h17V18L19 15.8Z"/></svg>',
  subcontractors: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm8.5 1a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2 21v-1.8C2 15.8 4.8 13 8.2 13h.6c3.4 0 6.2 2.8 6.2 6.2V21H2Zm13.2 0v-1.8c0-2-.8-3.9-2-5.2h3.4c3 0 5.4 2.4 5.4 5.4V21h-6.8Z"/></svg>',
  projects: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 21V5l6-2 6 2 6-2v16l-6 2-6-2-6 2Zm7-4 4 1.3V7l-4-1.3V17Z"/></svg>',
  workOrders: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2h9l5 5v15H6V2Zm8 1.5V8h4.5L14 3.5ZM4 6v18h12v-2H6V6H4Zm5 6h8v2H9v-2Zm0 4h8v2H9v-2Z"/></svg>',
  measurements: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 3h16v18H4V3Zm3 4v2h10V7H7Zm0 4v2h10v-2H7Zm0 4v2h6v-2H7Z"/></svg>',
  bills: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2h12v20l-3-1.8-3 1.8-3-1.8L6 22V2Zm4 5h6V5h-6v2Zm-2 4h8V9H8v2Zm0 4h5v-2H8v2Z"/></svg>',
  approvals: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.2 16.6-4.1-4.1-1.4 1.4 5.5 5.5L21 7.6l-1.4-1.4L9.2 16.6Z"/></svg>',
  payments: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18v12H3V6Zm2 3v6h14V9H5Zm7 5a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z"/></svg>',
  reports: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h16v2H4v-2Zm1-9h4v7H5v-7Zm5-7h4v14h-4V4Zm5 4h4v10h-4V8Z"/></svg>',
  finance: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14H4V5Zm2 2v10h12V7H6Zm2 2h3v2H8V9Zm0 4h8v2H8v-2Zm5-4h3v2h-3V9Z"/></svg>',
  users: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm8.5 1a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2 21a7 7 0 0 1 14 0H2Zm14.2 0a8.8 8.8 0 0 0-2-5.6h2.4A5.4 5.4 0 0 1 22 20.8v.2h-5.8Z"/></svg>',
  portal: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h18v14H3V4Zm2 2v10h14V6H5Zm3 14h8v2H8v-2Z"/></svg>',
  ai: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 2h2v3h-2V2Zm0 17h2v3h-2v-3ZM2 11h3v2H2v-2Zm17 0h3v2h-3v-2ZM6.3 4.9 7.7 3.5l2.1 2.1-1.4 1.4-2.1-2.1Zm8 13.5 1.4-1.4 2.1 2.1-1.4 1.4-2.1-2.1ZM3.5 16.3l2.1-2.1 1.4 1.4-2.1 2.1-1.4-1.4ZM16.3 7.7l-1.4-1.4 2.1-2.1 1.4 1.4-2.1 2.1ZM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10Z"/></svg>',
  documents: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 2h10l4 4v16H5V2Zm9 1.5V7h3.5L14 3.5ZM8 12h8v2H8v-2Zm0 4h8v2H8v-2Z"/></svg>',
  activity: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16v4H4V4Zm0 6h16v4H4v-4Zm0 6h16v4H4v-4Z"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17.7 6.3A8 8 0 1 0 20 12h-2a6 6 0 1 1-1.8-4.2L13 11h8V3l-3.3 3.3Z"/></svg>',
  light: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0-5h0 0v3h0V2Zm0 17v3h0v-3h0Zm9-7h3v0h-3v0ZM0 12h3v0H0v0Zm17.7-6.3 2.1-2.1 1.4 1.4-2.1 2.1-1.4-1.4ZM2.8 18.3l2.1-2.1 1.4 1.4-2.1 2.1-1.4-1.4ZM6.3 4.9 4.2 2.8 5.6 1.4l2.1 2.1L6.3 4.9Zm12 13.4-1.4 1.4 2.1 2.1 1.4-1.4-2.1-2.1Z"/></svg>',
  dark: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/></svg>',
  account: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm-9 10a9 9 0 0 1 18 0H3Z"/></svg>',
  logout: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h8v2H7v14h6v2H5V3Zm10.6 5.4L19.2 12l-3.6 3.6-1.4-1.4L15.4 13H10v-2h5.4l-1.2-1.2 1.4-1.4Z"/></svg>',
  submit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 20h18v2H3v-2Zm9-18 7 7h-4v8H9V9H5l7-7Z"/></svg>',
  print: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 2h10v5H7V2Zm-2 7h14a3 3 0 0 1 3 3v6h-4v4H6v-4H2v-6a3 3 0 0 1 3-3Zm3 8v3h8v-3H8Zm10-4.5a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"/></svg>',
  reject: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6.4 5 12.6 12.6-1.4 1.4L5 6.4 6.4 5Zm12.6 1.4L6.4 19 5 17.6 17.6 5 19 6.4Z"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.2 16.6-4.1-4.1-1.4 1.4 5.5 5.5L21 7.6l-1.4-1.4L9.2 16.6Z"/></svg>',
};

const SAFE_HTML = Symbol('safeHtml');
function safe(html) {
  return { [SAFE_HTML]: true, html: String(html) };
}
function renderCell(cell) {
  if (cell == null) {
    return '';
  }
  if (typeof cell === 'object' && cell[SAFE_HTML]) {
    return cell.html;
  }
  return escapeHtml(cell);
}

if (!state.user) {
  document.body.classList.add('logged-out');
}
decorateShellIcons();
applyInitialTheme();
applySidebarPref();
applyCmdkKeyHint();
registerServiceWorker();
setupOnlineIndicator();
setupGlobalShortcuts();

document.querySelectorAll('.nav-link').forEach((button) => {
  button.addEventListener('click', () => {
    setView(button.dataset.view);
    closeSidebar();
  });
});

document.querySelector('#refreshButton').addEventListener('click', () => refresh(true));
document.querySelector('#themeButton').addEventListener('click', () => {
  toggleTheme();
});
document.querySelector('#logoutButton').addEventListener('click', () => {
  storage.removeItem('authToken');
  storage.removeItem('authUser');
  state.user = null;
  state.loaded.clear();
  renderLogin();
});
document.querySelector('#accountButton').addEventListener('click', () => setView('account'));

if (bellButton) {
  bellButton.addEventListener('click', () => setView('notifications'));
}

if (navToggle) {
  navToggle.addEventListener('click', () => {
    const expanded = sidebarEl.classList.toggle('open');
    navToggle.setAttribute('aria-expanded', expanded ? 'true' : 'false');
  });
}

if (sidebarToggle) {
  sidebarToggle.addEventListener('click', () => {
    const collapsed = appEl.classList.toggle('collapsed');
    storage.setItem('sidebarCollapsed', collapsed ? '1' : '0');
    sidebarToggle.setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
  });
}

if (cmdkTrigger) {
  cmdkTrigger.addEventListener('click', () => openCommandPalette());
}

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    closeSidebar();
  }
});

// Event delegation for actions and filters
viewEl.addEventListener('click', (event) => {
  const actionButton = event.target.closest('[data-action]');
  if (actionButton) {
    event.preventDefault();
    handleAction(actionButton.dataset.action, actionButton.dataset.id);
  }
  const clearButton = event.target.closest('[data-clear-filters]');
  if (clearButton) {
    state.filters[clearButton.dataset.clearFilters] = {};
    render();
  }
});

viewEl.addEventListener('input', (event) => {
  const filter = event.target.closest('[data-filter]');
  if (!filter) {
    return;
  }
  const scope = filter.dataset.filterScope;
  const name = filter.dataset.filter;
  state.filters[scope] = state.filters[scope] || {};
  state.filters[scope][name] = filter.value;
  scheduleRender(filter);
});

viewEl.addEventListener('change', (event) => {
  const filter = event.target.closest('[data-filter]');
  if (!filter || filter.tagName === 'INPUT') {
    return;
  }
  const scope = filter.dataset.filterScope;
  const name = filter.dataset.filter;
  state.filters[scope] = state.filters[scope] || {};
  state.filters[scope][name] = filter.value;
  render();
});

let renderTimer = null;
function scheduleRender(focusedEl) {
  clearTimeout(renderTimer);
  renderTimer = setTimeout(() => {
    const id = focusedEl?.id || `filter-${focusedEl?.dataset.filterScope}-${focusedEl?.dataset.filter}`;
    const selectionStart = focusedEl?.selectionStart;
    const selectionEnd = focusedEl?.selectionEnd;
    render();
    const restored = document.querySelector(`[data-filter-scope="${focusedEl?.dataset.filterScope}"][data-filter="${focusedEl?.dataset.filter}"]`);
    if (restored) {
      restored.focus();
      if (typeof selectionStart === 'number') {
        try {
          restored.setSelectionRange(selectionStart, selectionEnd);
        } catch (error) {
          // not all input types support setSelectionRange
        }
      }
    }
  }, 180);
}

async function setView(view) {
  state.view = view;
  document.querySelectorAll('.nav-link').forEach((button) => {
    const active = button.dataset.view === view;
    button.classList.toggle('active', active);
    if (active) {
      button.setAttribute('aria-current', 'page');
    } else {
      button.removeAttribute('aria-current');
    }
  });
  titleEl.textContent = titles[view];
  if (breadcrumbEl) breadcrumbEl.textContent = breadcrumbs[view] || titles[view];
  document.title = `${titles[view]} · SunContractor ERP`;
  await refresh();
  titleEl.focus();
}

async function refresh(force = false) {
  if (!state.user) {
    renderLogin();
    return;
  }
  const deps = viewDependencies[state.view] || [];
  const needsLoad = force || deps.some((key) => !state.loaded.has(key));
  if (needsLoad) {
    renderSkeleton();
  }
  showLoading(true);
  try {
    await loadDataForView(state.view, force);
    render();
  } catch (error) {
    showToast(error.message, true);
    render();
  } finally {
    showLoading(false);
  }
}

function renderSkeleton() {
  document.querySelector('#logoutButton').hidden = false;
  document.querySelector('#accountButton').hidden = false;
  viewEl.innerHTML = `
    <section class="grid cols-4">
      ${'<div class="metric skeleton-card skeleton"></div>'.repeat(5)}
    </section>
    <section class="grid cols-2">
      <div class="panel">
        <div class="skeleton skeleton-line lg" style="width:30%"></div>
        <div class="skeleton skeleton-line"></div>
        <div class="skeleton skeleton-line" style="width:80%"></div>
        <div class="skeleton skeleton-line" style="width:60%"></div>
        <div class="skeleton skeleton-line" style="width:90%"></div>
      </div>
      <div class="panel">
        <div class="skeleton skeleton-line lg" style="width:40%"></div>
        <div class="skeleton skeleton-line"></div>
        <div class="skeleton skeleton-line" style="width:70%"></div>
        <div class="skeleton skeleton-line" style="width:85%"></div>
        <div class="skeleton skeleton-line" style="width:55%"></div>
      </div>
    </section>
  `;
}

async function loadDataForView(view, force) {
  const deps = viewDependencies[view] || [];
  const missing = deps.filter((key) => force || !state.loaded.has(key));
  if (missing.length === 0) {
    return;
  }
  const results = await Promise.all(missing.map((key) => dataLoaders[key]().catch((error) => {
    if (error.offline) {
      throw error;
    }
    return null;
  })));
  missing.forEach((key, index) => {
    if (results[index] !== null) {
      state.data[key] = results[index];
    }
    state.loaded.add(key);
  });
}

function showLoading(active) {
  state.inflight += active ? 1 : -1;
  if (state.inflight < 0) state.inflight = 0;
  loadingEl.hidden = state.inflight === 0;
}

function render() {
  document.body.classList.remove('logged-out');
  document.querySelector('#logoutButton').hidden = false;
  document.querySelector('#accountButton').hidden = false;
  if (bellButton) bellButton.hidden = false;
  updateBellCount();
  const userBadge = document.querySelector('#userBadge');
  userBadge.hidden = false;
  userBadge.classList.add('with-avatar');
  userBadge.innerHTML = `
    <div class="avatar" aria-hidden="true">${escapeHtml(initialsOf(state.user.fullName))}</div>
    <div>
      <strong>${escapeHtml(state.user.fullName)}</strong>
      <span>${escapeHtml(state.user.roleName || state.user.roleCode)}</span>
    </div>
  `;
  document.querySelectorAll('.admin-only').forEach((element) => {
    element.hidden = !can('viewAudit');
  });
  const renderers = {
    dashboard: renderDashboard,
    subcontractors: renderSubcontractors,
    projects: renderProjects,
    workOrders: renderWorkOrders,
    measurements: renderMeasurements,
    bills: renderBills,
    approvals: renderApprovals,
    payments: renderPayments,
    documents: renderDocuments,
    notifications: renderNotifications,
    reports: renderReports,
    finance: renderFinance,
    users: renderUsers,
    portal: renderPortal,
    ai: renderAi,
    activity: renderActivity,
    account: renderAccount,
  };
  viewEl.innerHTML = renderers[state.view]();
  bindViewEvents();
}

function renderLogin() {
  document.body.classList.add('logged-out');
  document.querySelector('#logoutButton').hidden = true;
  document.querySelector('#accountButton').hidden = true;
  document.querySelector('#userBadge').hidden = true;
  if (bellButton) bellButton.hidden = true;
  // Clear any active-state on nav buttons
  document.querySelectorAll('.nav-link').forEach((b) => {
    b.classList.remove('active');
    b.removeAttribute('aria-current');
  });
  titleEl.textContent = 'Welcome back';
  if (breadcrumbEl) breadcrumbEl.textContent = '';
  document.title = 'Sign in · SunContractor ERP';
  const tick = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-11"/></svg>';
  viewEl.innerHTML = `
    <section class="login-shell">
      <div class="login-grid">
        <aside class="login-aside">
          <div>
            <span class="hero-eyebrow">SunContractor ERP</span>
            <h2>Construction billing, streamlined for finance teams.</h2>
            <ul class="login-features">
              <li>${tick}<span>Generate RA / Final / Advance bills with GST, retention &amp; TDS in one click.</span></li>
              <li>${tick}<span>Site engineers submit Measurement Books with geo &amp; photo evidence.</span></li>
              <li>${tick}<span>Auditable approval workflow with per-role permissions and immutable logs.</span></li>
              <li>${tick}<span>Vendor self-service portal: bills, payments, statements on demand.</span></li>
            </ul>
          </div>
          <div class="login-foot">v1.0 · Secure access via signed JWT · MFA available per user.</div>
        </aside>
        <div class="login-card">
          <p class="eyebrow">Secure Access</p>
          <h2 style="font-size:22px;margin-bottom:18px">Sign in to your workspace</h2>
          <form id="loginForm" class="grid" autocomplete="on">
            <div class="field"><label for="email">Work email</label><input id="email" name="email" type="email" autocomplete="username" required placeholder="you@company.com"></div>
            <div class="field"><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required placeholder="••••••••"></div>
            <button class="primary" type="submit" style="justify-content:center;width:100%;min-height:44px;margin-top:6px">Sign in</button>
            <p class="muted" style="font-size:12px;margin:8px 0 0;text-align:center">Need access? Ask your administrator to create your account.</p>
          </form>
        </div>
      </div>
    </section>
  `;
  bindForm('#loginForm', async (data) => {
    const result = await api.post('/api/v1/auth/login', data);
    storage.setItem('authToken', result.token);
    storage.setItem('authUser', JSON.stringify(result.user));
    state.user = result.user;
    state.loaded.clear();
    document.body.classList.remove('logged-out');
    state.view = 'dashboard';
    await setView('dashboard');
  });
}

function renderAccount() {
  return `
    <section class="grid cols-2">
      <div class="panel">
        <h2>Account</h2>
        <p><strong>${escapeHtml(state.user.fullName)}</strong></p>
        <p class="muted">${escapeHtml(state.user.email)}</p>
        <p>${badge(state.user.roleCode)}</p>
        <p class="muted">Multi-factor authentication: ${state.user.mfaEnabled ? badge('ENABLED') : badge('DISABLED')}</p>
      </div>
      <div class="form-panel">
        <h2>Change Password</h2>
        <form id="passwordForm" class="grid" autocomplete="on">
          <div class="field"><label for="currentPassword">Current Password</label><input id="currentPassword" name="currentPassword" type="password" autocomplete="current-password" required></div>
          <div class="field"><label for="newPassword">New Password</label><input id="newPassword" name="newPassword" type="password" autocomplete="new-password" minlength="8" required></div>
          <p id="passwordStrength" class="muted" aria-live="polite">Use at least 8 characters with a mix of letters, numbers, and symbols.</p>
          <button class="primary" type="submit">Update Password</button>
        </form>
      </div>
    </section>
  `;
}

function renderDashboard() {
  const summary = state.data.dashboard || {};
  const approved = state.data.bills.filter((bill) => bill.status === 'APPROVED');
  const pending = state.data.bills.filter((bill) => bill.status === 'SUBMITTED');
  const approvedTotal = Number(summary.totalLiabilities || 0);
  const submittedTotal = pending.reduce((total, bill) => total + Number(bill.summary?.netPayable || 0), 0);
  const paidTotal = Number(summary.totalPaid || state.data.payments.reduce((total, payment) => total + Number(payment.paidAmount || 0), 0));
  const overdueEstimate = Math.max(0, Number(summary.outstandingPayable || 0));
  const workProgress = state.data.workOrders.map((wo) => {
    const billed = state.data.bills
      .filter((bill) => bill.workOrderId === wo.id)
      .flatMap((bill) => bill.items || [])
      .reduce((total, item) => total + item.currentBilledQuantity, 0);
    const qty = (wo.boqItems || []).reduce((total, item) => total + item.quantity, 0) || 1;
    return { code: wo.workOrderCode, percent: Math.min(100, Math.round((billed / qty) * 100)) };
  });

  const paidRatio = approvedTotal ? Math.round((paidTotal / approvedTotal) * 100) : 0;
  const greeting = greetingFor(new Date());

  return `
    <section class="hero">
      <div class="hero-grid">
        <div>
          <span class="hero-eyebrow">Live overview</span>
          <h2>${escapeHtml(greeting)}, ${escapeHtml(firstNameOf(state.user.fullName))}</h2>
          <p class="hero-sub">You have <strong style="color:#fff">${pending.length}</strong> bill${pending.length === 1 ? '' : 's'} awaiting approval and <strong style="color:#fff">${money(overdueEstimate)}</strong> outstanding to subcontractors.</p>
          <div class="hero-actions">
            ${can('generateBills') ? `<button class="primary" type="button" data-action="goto-bills">Generate RA bill</button>` : ''}
            ${can('approveBills') || can('approveMeasurements') ? `<button class="ghost-on-dark" type="button" data-action="goto-approvals">Review approvals</button>` : ''}
            <button class="ghost-on-dark" type="button" data-action="goto-reports">Open reports</button>
          </div>
        </div>
        <div class="hero-side">
          <div class="hero-kpi">
            <div class="kpi-label">Cash Position</div>
            <div class="kpi-value">${escapeHtml(money(paidTotal))}</div>
            <div class="kpi-delta">${paidRatio}% of liabilities settled</div>
          </div>
          <div class="hero-kpi">
            <div class="kpi-label">Open Liability</div>
            <div class="kpi-value">${escapeHtml(money(overdueEstimate))}</div>
            <div class="kpi-delta ${overdueEstimate > 0 ? 'down' : ''}">${overdueEstimate > 0 ? 'Needs follow-up' : 'All cleared'}</div>
          </div>
        </div>
      </div>
    </section>
    <section class="grid cols-4">
      ${metricSpark('Total Liabilities', money(approvedTotal), 'Approved payable', 'bills', generateSpark([approvedTotal * 0.6, approvedTotal * 0.7, approvedTotal * 0.85, approvedTotal * 0.95, approvedTotal]))}
      ${metricSpark('Pending Bills', summary.pendingBills || 0, `${pending.length} awaiting approval`, 'approvals', generateSpark([1, 3, 2, 4, pending.length || 1]))}
      ${metricSpark('Outstanding', money(overdueEstimate), 'After recorded payments', 'payments', generateSpark([overdueEstimate * 0.8, overdueEstimate * 1.1, overdueEstimate * 0.95, overdueEstimate * 1.05, overdueEstimate]))}
      ${metricSpark('Work Orders', summary.workOrders || 0, `${summary.projects || 0} projects`, 'workOrders', generateSpark([1, 2, 3, 4, summary.workOrders || 1]))}
      ${metricSpark('Unread Alerts', summary.unreadNotifications || 0, 'Needs attention', 'notifications', generateSpark([2, 1, 3, 2, summary.unreadNotifications || 1]))}
    </section>
    <section class="grid cols-3 dashboard-analytics">
      <div class="panel chart-panel">
        <div class="panel-title">
          <div>
            <p class="eyebrow">Finance</p>
            <h2>Payable Split</h2>
          </div>
          ${badge(`${state.data.bills.length} bills`)}
        </div>
        ${donutChart([
          { label: 'Approved', value: approvedTotal, color: 'var(--success)' },
          { label: 'Submitted', value: submittedTotal, color: 'var(--accent)' },
          { label: 'Paid', value: paidTotal, color: 'var(--primary)' },
        ])}
      </div>
      <div class="panel chart-panel">
        <div class="panel-title">
          <div>
            <p class="eyebrow">Workflow</p>
            <h2>Approval Queue</h2>
          </div>
        </div>
        ${barChart([
          { label: 'Bills', value: pending.length },
          { label: 'MBs', value: state.data.measurementBooks.filter((mb) => mb.status === 'SUBMITTED').length },
          { label: 'Alerts', value: Number(summary.unreadNotifications || 0) },
        ])}
      </div>
      <div class="panel chart-panel">
        <div class="panel-title">
          <div>
            <p class="eyebrow">Cash Flow</p>
            <h2>Payment Position</h2>
          </div>
        </div>
        ${barChart([
          { label: 'Approved', value: approvedTotal, money: true },
          { label: 'Paid', value: paidTotal, money: true },
          { label: 'Open', value: overdueEstimate, money: true },
        ])}
      </div>
    </section>
    <section class="grid cols-2">
      <div class="panel">
        <div class="panel-title">
          <div>
            <p class="eyebrow">Execution</p>
            <h2>Work Completion Status</h2>
          </div>
        </div>
        ${workProgress.length ? workProgress.map((item) => `
          <div class="field">
            <label>${escapeHtml(item.code)} - ${item.percent}%</label>
            <div class="progress"><div style="width:${item.percent}%"></div></div>
          </div>
        `).join('') : empty('No work orders yet')}
      </div>
      <div class="panel">
        <div class="panel-title">
          <div>
            <p class="eyebrow">Budget Control</p>
            <h2>Cost Vs Budget</h2>
          </div>
        </div>
        ${table(['Project', 'Budget', 'Billed', 'Use'], state.data.projects.map((project) => {
          const billed = approved.filter((bill) => bill.projectId === project.id).reduce((total, bill) => total + bill.summary.netPayable, 0);
          const use = project.budgetAmount ? Math.round((billed / project.budgetAmount) * 100) : 0;
          return [project.name, money(project.budgetAmount), money(billed), `${use}%`];
        }))}
      </div>
    </section>
    <section class="panel">
      <div class="panel-title">
        <div>
          <p class="eyebrow">Action Desk</p>
          <h2>Pending Approvals</h2>
        </div>
      </div>
      ${billTable(pending)}
    </section>
  `;
}

function renderSubcontractors() {
  const search = (state.filters.subcontractors?.search || '').toLowerCase();
  const subcontractors = state.data.subcontractors.filter((item) => {
    if (!search) return true;
    const haystack = `${item.companyName} ${item.subcontractorCode} ${item.tradeCategory} ${item.contactPerson || ''}`.toLowerCase();
    return haystack.includes(search);
  });
  return `
    ${can('manageSubcontractors') ? `<section class="form-panel">
      <h2>Create Subcontractor</h2>
      <form id="subcontractorForm" class="form-grid">
        ${input('companyName', 'Company Name', true)}
        ${input('contactPerson', 'Contact Person', true)}
        ${input('mobileNumber', 'Mobile Number', true, 'tel')}
        ${input('email', 'Email', false, 'email')}
        ${input('gstNumber', 'GST Number')}
        ${input('panNumber', 'PAN Number')}
        ${select('tradeCategory', 'Trade Category', ['Electrical', 'Plumbing', 'Civil', 'HVAC', 'Painting', 'Fire Safety'], true)}
        ${input('contractStartDate', 'Contract Start', false, 'date')}
        ${input('contractEndDate', 'Contract End', false, 'date')}
        ${select('status', 'Status', ['ACTIVE', 'INACTIVE', 'BLACKLISTED'])}
        <div class="field full"><button class="primary" type="submit">Create Subcontractor</button></div>
      </form>
    </section>` : ''}
    <section class="panel">
      <div class="toolbar">
        <h2>Subcontractor Master</h2>
        <span class="muted">${subcontractors.length} of ${state.data.subcontractors.length} records</span>
      </div>
      <div class="filter-panel">
        <div class="field">
          <label for="subcontractorSearch">Search</label>
          <input id="subcontractorSearch" type="search" placeholder="Company, code, trade, contact" value="${escapeHtml(state.filters.subcontractors?.search || '')}" data-filter="search" data-filter-scope="subcontractors">
        </div>
        <div class="field filter-action"><label>&nbsp;</label><button class="secondary compact-button" type="button" data-clear-filters="subcontractors">Clear</button></div>
      </div>
      ${table(['ID', 'Company', 'Trade', 'Contact', 'GST', 'PAN', 'Contract End', 'Status'], subcontractors.map((item) => [
        item.subcontractorCode,
        item.companyName,
        item.tradeCategory,
        safe(`${escapeHtml(item.contactPerson)}<br><span class="muted">${escapeHtml(item.mobileNumber)}</span>`),
        item.gstNumber || '-',
        item.panNumber || '-',
        item.contractEndDate || '-',
        safe(badge(item.status)),
      ]))}
    </section>
  `;
}

function renderProjects() {
  return `
    <section class="grid cols-2">
      ${can('manageProjects') ? `<div class="form-panel">
        <h2>Create Project</h2>
        <form id="projectForm" class="form-grid">
          ${input('name', 'Project Name', true)}
          ${input('clientName', 'Client')}
          ${input('budgetAmount', 'Budget Amount', false, 'number')}
          ${input('startDate', 'Start Date', false, 'date')}
          ${input('endDate', 'End Date', false, 'date')}
          ${select('status', 'Status', ['ACTIVE', 'PLANNED', 'COMPLETED'])}
          <div class="field full"><button class="primary" type="submit">Create Project</button></div>
        </form>
      </div>` : ''}
      ${can('manageProjects') ? `<div class="form-panel">
        <h2>Assign Subcontractor</h2>
        <form id="assignmentForm" class="form-grid">
          ${selectFrom('projectId', 'Project', state.data.projects, 'id', 'name', true)}
          ${selectFrom('subcontractorId', 'Subcontractor', state.data.subcontractors, 'id', 'companyName', true)}
          <div class="field full">${textarea('scopeOfWork', 'Scope Of Work')}</div>
          <div class="field full"><button class="primary" type="submit">Assign</button></div>
        </form>
      </div>` : ''}
    </section>
    <section class="panel">
      <h2>Projects</h2>
      ${table(['Code', 'Project', 'Client', 'Budget', 'Status'], state.data.projects.map((item) => [
        item.projectCode,
        item.name,
        item.clientName || '-',
        money(item.budgetAmount),
        safe(badge(item.status)),
      ]))}
    </section>
  `;
}

function renderWorkOrders() {
  return `
    ${can('manageWorkOrders') ? `<section class="form-panel">
      <h2>Create Work Order</h2>
      <form id="workOrderForm" class="form-grid">
        ${selectFrom('projectId', 'Project', state.data.projects, 'id', 'name', true)}
        ${selectFrom('subcontractorId', 'Subcontractor', state.data.subcontractors, 'id', 'companyName', true)}
        ${input('scopeOfWork', 'Scope Of Work', true)}
        ${input('retentionPercent', 'Retention %', false, 'number', '5')}
        ${input('gstPercent', 'GST %', false, 'number', '18')}
        ${input('tdsPercent', 'TDS %', false, 'number', '1')}
        <div class="field full">
          <label>BOQ Items</label>
          <div class="repeat-rows" data-repeat="boqItems">
            ${boqRowTemplate(0)}
          </div>
          <button class="secondary compact-button add-row" type="button" data-add-row="boqItems">+ Add BOQ Item</button>
        </div>
        <div class="field full"><button class="primary" type="submit">Create Work Order</button></div>
      </form>
    </section>` : ''}
    <section class="panel">
      <h2>Work Orders</h2>
      ${table(['Code', 'Project', 'Subcontractor', 'Scope', 'Value', 'BOQ Items', 'Status'], state.data.workOrders.map((item) => [
        item.workOrderCode,
        projectName(item.projectId),
        subcontractorName(item.subcontractorId),
        item.scopeOfWork,
        money(item.revisedValue),
        safe((item.boqItems || []).map((boq) => `${escapeHtml(boq.itemCode)}: ${escapeHtml(String(boq.quantity))} ${escapeHtml(boq.unit)} @ ${escapeHtml(money(boq.rate))}`).join('<br>')),
        safe(badge(item.status)),
      ]))}
    </section>
  `;
}

function boqRowTemplate(index) {
  return `
    <div class="repeat-row" data-row-index="${index}">
      <div class="field"><label>Item Code</label><input name="itemCode[]" type="text" required></div>
      <div class="field"><label>Description</label><input name="description[]" type="text" required></div>
      <div class="field"><label>Unit</label><input name="unit[]" type="text" required></div>
      <div class="field"><label>Quantity</label><input name="quantity[]" type="number" step="any" required></div>
      <div class="field"><label>Rate</label><input name="rate[]" type="number" step="any" required></div>
      <div class="field"><label>GST %</label><input name="gstPercent[]" type="number" step="any"></div>
      <button class="remove-row" type="button" data-remove-row aria-label="Remove row">&times;</button>
    </div>
  `;
}

function mbRowTemplate(boqItems) {
  const options = boqItems.map((b) => `<option value="${escapeHtml(b.itemCode)}">${escapeHtml(b.itemCode)} — ${escapeHtml(b.description)}</option>`).join('');
  return `
    <div class="repeat-row">
      <div class="field"><label>BOQ Item</label><select name="itemCode[]" required>${options}</select></div>
      <div class="field"><label>Completed Qty</label><input name="completedQuantity[]" type="number" step="any" required></div>
      <div class="field"><label>Progress %</label><input name="progressPercent[]" type="number" step="any"></div>
      <div class="field"><label>Latitude</label><input name="latitude[]" type="number" step="any"></div>
      <div class="field"><label>Longitude</label><input name="longitude[]" type="number" step="any"></div>
      <div class="field"><label>Photo IDs</label><input name="photoIds[]" type="text" placeholder="comma-separated"></div>
      <button class="remove-row" type="button" data-remove-row aria-label="Remove row">&times;</button>
    </div>
  `;
}

function renderMeasurements() {
  const filters = state.filters.measurements || {};
  const measurementBooks = state.data.measurementBooks.filter((item) => {
    const statusOk = !filters.status || item.status === filters.status;
    const workOrderOk = !filters.workOrderId || item.workOrderId === filters.workOrderId;
    const fromOk = !filters.dateFrom || String(item.measurementDate || '') >= filters.dateFrom;
    const toOk = !filters.dateTo || String(item.measurementDate || '') <= filters.dateTo;
    const searchOk = !filters.search || `${item.mbNumber} ${workOrderCodeText(item.workOrderId)} ${item.remarks || ''}`.toLowerCase().includes(filters.search.toLowerCase());
    return statusOk && workOrderOk && fromOk && toOk && searchOk;
  });
  const selectedWorkOrder = state.data.workOrders[0];
  const initialBoq = selectedWorkOrder?.boqItems || [];
  return `
    ${can('createMeasurements') ? `<section class="form-panel">
      <h2>Measurement Book Entry</h2>
      <form id="measurementForm" class="form-grid">
        ${selectFrom('workOrderId', 'Work Order', state.data.workOrders, 'id', 'workOrderCode', true)}
        ${input('measurementDate', 'Measurement Date', true, 'date', new Date().toISOString().slice(0, 10))}
        <div class="field full">${textarea('remarks', 'Remarks')}</div>
        <div class="field full">
          <label>Measurement Items</label>
          <div class="repeat-rows" data-repeat="mbItems">
            ${initialBoq.length ? mbRowTemplate(initialBoq) : `<p class="empty-source">Select a work order with BOQ items to add measurements.</p>`}
          </div>
          <button class="secondary compact-button add-row" type="button" data-add-row="mbItems">+ Add Measurement</button>
        </div>
        <div class="field full"><button class="primary" type="submit">Create And Submit MB</button></div>
      </form>
    </section>` : ''}
    <section class="panel">
      <div class="toolbar"><h2>Measurement Books</h2><span class="muted">${measurementBooks.length} of ${state.data.measurementBooks.length} records</span></div>
      ${filterPanel('measurements', [
        filterInput('search', 'Search MB', filters.search, 'MB no, work order, remarks'),
        filterSelect('status', 'Status', ['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED'], filters.status),
        filterSelectFrom('workOrderId', 'Work Order', state.data.workOrders, 'id', 'workOrderCode', filters.workOrderId),
        filterInput('dateFrom', 'From Date', filters.dateFrom, '', 'date'),
        filterInput('dateTo', 'To Date', filters.dateTo, '', 'date'),
      ])}
      ${table(['MB No', 'Work Order', 'Date', 'Items', 'Status', 'Actions'], measurementBooks.map((item) => [
        item.mbNumber,
        workOrderCodeText(item.workOrderId),
        item.measurementDate,
        safe((item.items || []).map((mbi) => `${escapeHtml(mbi.itemCode)}: ${escapeHtml(String(mbi.completedQuantity))} ${escapeHtml(mbi.unit)}`).join('<br>')),
        safe(badge(item.status)),
        safe(item.status === 'SUBMITTED' && can('approveMeasurements') ? rowActions([
          actionButton('approve-mb', item.id, 'Approve', 'secondary', 'check'),
          actionButton('reject-mb', item.id, 'Reject', 'danger', 'reject'),
        ]) : '-'),
      ]))}
    </section>
  `;
}

function renderBills() {
  const filters = state.filters.bills || {};
  const bills = state.data.bills.filter((bill) => {
    const statusOk = !filters.status || bill.status === filters.status;
    const projectOk = !filters.projectId || bill.projectId === filters.projectId;
    const subcontractorOk = !filters.subcontractorId || bill.subcontractorId === filters.subcontractorId;
    const typeOk = !filters.billType || bill.billType === filters.billType;
    const searchOk = !filters.search || `${bill.billNumber} ${projectNameText(bill.projectId)} ${subcontractorNameText(bill.subcontractorId)}`.toLowerCase().includes(filters.search.toLowerCase());
    return statusOk && projectOk && subcontractorOk && typeOk && searchOk;
  });
  const approvedMbs = state.data.measurementBooks.filter((mb) => mb.status === 'APPROVED');
  return `
    ${can('generateBills') ? `<section class="form-panel">
      <h2>Generate RA Bill</h2>
      <form id="billForm" class="form-grid">
        ${selectFrom('workOrderId', 'Work Order', state.data.workOrders, 'id', 'workOrderCode', true)}
        <div class="field full">
          <label for="measurementBookIds">Approved Measurement Books</label>
          ${approvedMbs.length
            ? `<select id="measurementBookIds" name="measurementBookIds" multiple size="${Math.min(6, Math.max(3, approvedMbs.length))}" required>${approvedMbs.map((mb) => `<option value="${escapeHtml(mb.id)}">${escapeHtml(mb.mbNumber)} (${escapeHtml(mb.measurementDate)})</option>`).join('')}</select>`
            : `<p class="empty-source">No approved measurement books yet.</p>`}
        </div>
        ${select('billType', 'Bill Type', ['RA', 'FINAL', 'ADVANCE', 'EXTRA_ITEM'])}
        ${input('retentionPercent', 'Retention %', false, 'number', '5')}
        ${input('tdsPercent', 'TDS %', false, 'number', '1')}
        ${input('mobilizationAdvanceRecovery', 'Advance Recovery', false, 'number', '0')}
        ${input('materialRecovery', 'Material Recovery', false, 'number', '0')}
        ${input('penaltyDeduction', 'Penalty', false, 'number', '0')}
        ${input('otherAdjustments', 'Other Adjustments', false, 'number', '0')}
        <div class="field full"><button class="primary" type="submit">Generate Bill</button></div>
      </form>
    </section>` : ''}
    <section class="panel">
      <div class="toolbar"><h2>Bill Register</h2><span class="muted">${bills.length} of ${state.data.bills.length} records</span></div>
      ${filterPanel('bills', [
        filterInput('search', 'Search Bills', filters.search, 'Bill, project, vendor'),
        filterSelect('status', 'Status', ['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED'], filters.status),
        filterSelect('billType', 'Bill Type', ['RA', 'FINAL', 'ADVANCE', 'EXTRA_ITEM'], filters.billType),
        filterSelectFrom('projectId', 'Project', state.data.projects, 'id', 'name', filters.projectId),
        filterSelectFrom('subcontractorId', 'Subcontractor', state.data.subcontractors, 'id', 'companyName', filters.subcontractorId),
      ])}
      ${billTable(bills, true)}
    </section>
  `;
}

function renderApprovals() {
  const pendingBills = state.data.bills.filter((bill) => bill.status === 'SUBMITTED');
  const pendingMbs = state.data.measurementBooks.filter((mb) => mb.status === 'SUBMITTED');
  return `
    <section class="grid cols-2">
      ${can('approveBills') ? `<div class="panel">
        <h2>Pending Bill Approvals</h2>
        ${table(['Bill', 'Vendor', 'Amount', 'Action'], pendingBills.map((bill) => [
          bill.billNumber,
          subcontractorNameText(bill.subcontractorId),
          money(bill.summary.netPayable),
          safe(rowActions([
            actionButton('approve-bill', bill.id, 'Approve', 'secondary', 'check'),
            actionButton('reject-bill', bill.id, 'Reject', 'danger', 'reject'),
            actionButton('print-bill', bill.id, 'Print', 'secondary', 'print'),
            actionButton('pdf-bill', bill.id, 'PDF', 'secondary', 'submit'),
          ])),
        ]))}
      </div>` : ''}
      ${can('approveMeasurements') ? `<div class="panel">
        <h2>Pending MB Approvals</h2>
        ${table(['MB', 'Work Order', 'Date', 'Action'], pendingMbs.map((mb) => [
          mb.mbNumber,
          workOrderCodeText(mb.workOrderId),
          mb.measurementDate,
          safe(rowActions([
            actionButton('approve-mb', mb.id, 'Approve', 'secondary', 'check'),
            actionButton('reject-mb', mb.id, 'Reject', 'danger', 'reject'),
          ])),
        ]))}
      </div>` : ''}
    </section>
    <section class="panel">
      <h2>Approval History</h2>
      ${table(['Entity', 'Status', 'Role', 'Comments', 'At'], state.data.approvals.map((item) => [
        safe(`${escapeHtml(item.entityType)}<br><span class="muted">${escapeHtml(item.entityId)}</span>`),
        safe(badge(item.toStatus)),
        item.roleCode,
        item.comments || item.rejectionReason || '-',
        formatDateTime(item.actedAt),
      ]))}
    </section>
  `;
}

function renderPayments() {
  const filters = state.filters.payments || {};
  const payments = state.data.payments.filter((item) => {
    const modeOk = !filters.paymentMode || item.paymentMode === filters.paymentMode;
    const vendorOk = !filters.subcontractorId || item.subcontractorId === filters.subcontractorId;
    const fromOk = !filters.dateFrom || String(item.paymentDate || '') >= filters.dateFrom;
    const toOk = !filters.dateTo || String(item.paymentDate || '') <= filters.dateTo;
    const searchOk = !filters.search || `${item.voucherNumber} ${billNumberText(item.billId)} ${subcontractorNameText(item.subcontractorId)} ${item.bankReference || ''} ${item.chequeNumber || ''}`.toLowerCase().includes(filters.search.toLowerCase());
    return modeOk && vendorOk && fromOk && toOk && searchOk;
  });
  return `
    ${can('createPayments') ? `<section class="form-panel">
      <h2>Create Payment Voucher</h2>
      <form id="paymentForm" class="form-grid">
        ${selectFrom('billId', 'Approved Bill', state.data.bills.filter((bill) => bill.status === 'APPROVED'), 'id', 'billNumber', true)}
        ${select('paymentMode', 'Payment Mode', ['BANK_TRANSFER', 'CHEQUE', 'UPI', 'CASH'])}
        ${input('paymentDate', 'Payment Date', true, 'date', new Date().toISOString().slice(0, 10))}
        ${input('paidAmount', 'Paid Amount', true, 'number')}
        ${input('bankReference', 'Bank Reference / UTR')}
        ${input('chequeNumber', 'Cheque Number')}
        <div class="field full"><button class="primary" type="submit">Create Voucher</button></div>
      </form>
    </section>` : ''}
    <section class="panel">
      <div class="toolbar"><h2>Payment Vouchers</h2><span class="muted">${payments.length} of ${state.data.payments.length} records</span></div>
      ${filterPanel('payments', [
        filterInput('search', 'Search Payments', filters.search, 'Voucher, bill, vendor, ref'),
        filterSelect('paymentMode', 'Mode', ['BANK_TRANSFER', 'CHEQUE', 'UPI', 'CASH'], filters.paymentMode),
        filterSelectFrom('subcontractorId', 'Subcontractor', state.data.subcontractors, 'id', 'companyName', filters.subcontractorId),
        filterInput('dateFrom', 'From Date', filters.dateFrom, '', 'date'),
        filterInput('dateTo', 'To Date', filters.dateTo, '', 'date'),
      ])}
      ${table(['Voucher', 'Bill', 'Vendor', 'Mode', 'Date', 'Paid', 'Status', 'Actions'], payments.map((item) => [
        item.voucherNumber,
        billNumberText(item.billId),
        subcontractorNameText(item.subcontractorId),
        item.paymentMode,
        item.paymentDate,
        money(item.paidAmount),
        safe(badge(item.status)),
        safe(rowActions([
          actionButton('print-voucher', item.id, 'Print', 'secondary', 'print'),
          actionButton('pdf-voucher', item.id, 'PDF', 'secondary', 'submit'),
        ])),
      ]))}
    </section>
  `;
}

function renderDocuments() {
  const entityOptions = [
    ...state.data.subcontractors.map((item) => ({ id: `SUBCONTRACTOR:${item.id}`, label: `Subcontractor - ${item.companyName}` })),
    ...state.data.projects.map((item) => ({ id: `PROJECT:${item.id}`, label: `Project - ${item.name}` })),
    ...state.data.workOrders.map((item) => ({ id: `WORK_ORDER:${item.id}`, label: `Work Order - ${item.workOrderCode}` })),
    ...state.data.bills.map((item) => ({ id: `BILL:${item.id}`, label: `Bill - ${item.billNumber}` })),
  ];
  const filters = state.filters.documents || {};
  const today = new Date().toISOString().slice(0, 10);
  const documents = state.data.documents.filter((doc) => {
    const typeOk = !filters.documentType || doc.documentType === filters.documentType;
    const entityOk = !filters.entityType || doc.entityType === filters.entityType;
    const currentOk = !filters.currentOnly || doc.isCurrent;
    const expiryOk = !filters.expiryStatus
      || (filters.expiryStatus === 'EXPIRED' && doc.expiryDate && doc.expiryDate < today)
      || (filters.expiryStatus === 'VALID' && (!doc.expiryDate || doc.expiryDate >= today))
      || (filters.expiryStatus === 'NO_EXPIRY' && !doc.expiryDate);
    const searchOk = !filters.search || `${doc.fileName} ${doc.documentType} ${linkedEntityName(doc.entityType, doc.entityId)}`.toLowerCase().includes(filters.search.toLowerCase());
    return typeOk && entityOk && currentOk && expiryOk && searchOk;
  });

  return `
    <section class="form-panel">
      <h2>Upload Document</h2>
      <form id="documentForm" class="form-grid">
        ${selectFrom('entityRef', 'Linked Record', entityOptions, 'id', 'label', true)}
        ${select('documentType', 'Document Type', ['AGREEMENT', 'INSURANCE', 'INVOICE', 'WORK_COMPLETION_CERTIFICATE', 'COMPLIANCE', 'SAFETY_CERTIFICATION', 'OTHER'], true)}
        ${input('expiryDate', 'Expiry Date', false, 'date')}
        <div class="field full"><label for="documentFile">File</label><input id="documentFile" name="documentFile" type="file" required></div>
        <div class="field full"><button class="primary" type="submit">Upload Document</button></div>
      </form>
    </section>
    <section class="panel">
      <div class="toolbar"><h2>Document Register</h2><span class="muted">${documents.length} of ${state.data.documents.length} records</span></div>
      ${filterPanel('documents', [
        filterInput('search', 'Search Documents', filters.search, 'File, type, linked record'),
        filterSelect('documentType', 'Document Type', ['AGREEMENT', 'INSURANCE', 'INVOICE', 'WORK_COMPLETION_CERTIFICATE', 'COMPLIANCE', 'SAFETY_CERTIFICATION', 'OTHER'], filters.documentType),
        filterSelect('entityType', 'Linked Type', ['SUBCONTRACTOR', 'PROJECT', 'WORK_ORDER', 'BILL'], filters.entityType),
        filterSelect('expiryStatus', 'Expiry', ['VALID', 'EXPIRED', 'NO_EXPIRY'], filters.expiryStatus),
        filterSelect('currentOnly', 'Version', ['CURRENT'], filters.currentOnly),
      ])}
      ${table(['File', 'Type', 'Linked To', 'Version', 'Expiry', 'Current', 'Actions'], documents.map((doc) => [
        doc.fileName,
        doc.documentType,
        safe(`${escapeHtml(doc.entityType)}<br><span class="muted">${escapeHtml(linkedEntityNameText(doc.entityType, doc.entityId))}</span>`),
        `v${doc.versionNumber}`,
        safe(expiryBadge(doc.expiryDate)),
        safe(doc.isCurrent ? badge('CURRENT') : badge('OLD')),
        safe(rowActions([
          actionButton('preview-document', doc.id, 'Preview', 'secondary', 'documents'),
          actionButton('download-document', doc.id, 'Download', 'secondary', 'submit'),
        ])),
      ]))}
    </section>
  `;
}

function renderNotifications() {
  const unread = state.data.notifications.filter((item) => item.status === 'UNREAD');
  return `
    <section class="grid cols-3">
      ${metric('Unread Alerts', unread.length, 'Open notifications')}
      ${metric('Approval Alerts', state.data.notifications.filter((item) => ['MEASUREMENT_BOOK', 'BILL'].includes(item.entityType)).length, 'MB and bill workflow')}
      ${metric('Expiry Alerts', state.data.notifications.filter((item) => ['DOCUMENT', 'SUBCONTRACTOR'].includes(item.entityType)).length, 'Documents and contracts')}
    </section>
    <section class="panel">
      <h2>Notification Center</h2>
      ${table(['Status', 'Severity', 'Subject', 'Message', 'Entity', 'Action'], state.data.notifications.map((item) => [
        safe(badge(item.status)),
        safe(badge(String(item.severity || 'info').toUpperCase())),
        item.subject,
        item.message,
        safe(`${escapeHtml(item.entityType)}<br><span class="muted">${escapeHtml(item.entityId || '-')}</span>`),
        safe(item.status === 'UNREAD'
          ? `<button class="secondary compact-button" type="button" data-action="read-notification" data-id="${escapeAttr(item.id)}">Mark Read</button>`
          : '-'),
      ]))}
    </section>
  `;
}

function renderReports() {
  return `
    <section class="grid cols-3">
      ${metric('Bill Register Total', money(state.data.billRegister.reduce((total, bill) => total + bill.netPayable, 0)), `${state.data.billRegister.length} bills`)}
      ${metric('Deduction Summary', money(state.data.billRegister.reduce((total, bill) => total + bill.totalDeductions, 0)), 'Retention, TDS, recoveries')}
      ${metric('Ledger Balance', money(lastBalance()), 'Vendor payable balance')}
    </section>
    <section class="panel">
      <h2>Exports</h2>
      <div class="actions">
        <button class="secondary" type="button" data-action="export-bills">Bill Register CSV</button>
        <button class="secondary" type="button" data-action="export-ledger">Subcontractor Ledger CSV</button>
        <button class="secondary" type="button" data-action="export-deductions">Deduction Summary CSV</button>
        <button class="secondary" type="button" data-action="export-gst">GST Report CSV</button>
        <button class="secondary" type="button" data-action="export-tds">TDS Report CSV</button>
        <button class="secondary" type="button" data-action="export-utilization">Work Order Utilization CSV</button>
        <button class="secondary" type="button" data-action="export-aging">Payment Aging CSV</button>
      </div>
    </section>
    <section class="panel">
      <div class="toolbar"><h2>Bill Register</h2><button class="secondary" type="button" data-action="export-bills">Export CSV</button></div>
      ${table(['Bill', 'Type', 'Project', 'Vendor', 'Gross', 'GST', 'Deductions', 'Net', 'Status'], state.data.billRegister.map((bill) => [
        bill.billNumber,
        bill.billType,
        projectNameText(bill.projectId),
        subcontractorNameText(bill.subcontractorId),
        money(bill.grossAmount),
        money(bill.gstAmount),
        money(bill.totalDeductions),
        money(bill.netPayable),
        safe(badge(bill.status)),
      ]))}
    </section>
    <section class="panel">
      <h2>Subcontractor Ledger</h2>
      ${table(['Date', 'Reference', 'Type', 'Debit', 'Credit', 'Balance', 'Status'], state.data.ledger.map((entry) => [
        String(entry.date).slice(0, 10),
        entry.reference,
        entry.type,
        money(entry.debitAmount),
        money(entry.creditAmount),
        money(entry.balance),
        safe(badge(entry.status)),
      ]))}
    </section>
  `;
}

function renderFinance() {
  const aging = state.data.aging || { buckets: {}, rows: [] };
  return `
    <section class="grid cols-4">
      ${metric('0-30 Days', money(aging.buckets['0-30'] || 0), 'Current payable', 'payments')}
      ${metric('31-60 Days', money(aging.buckets['31-60'] || 0), 'Watch list', 'notifications')}
      ${metric('61-90 Days', money(aging.buckets['61-90'] || 0), 'Escalate', 'approvals')}
      ${metric('90+ Days', money(aging.buckets['90+'] || 0), 'Overdue', 'bills')}
      ${metric('Open Bills', aging.rows.length, 'Outstanding payables', 'reports')}
    </section>
    <section class="panel">
      <div class="toolbar"><h2>Payment Aging</h2><button class="secondary" type="button" data-action="export-aging">Export CSV</button></div>
      ${table(['Bill', 'Vendor', 'Approved', 'Net', 'Paid', 'Outstanding', 'Age', 'Bucket'], aging.rows.map((row) => [
        row.billNumber,
        subcontractorNameText(row.subcontractorId),
        String(row.approvedAt || '').slice(0, 10),
        money(row.netPayable),
        money(row.paidAmount),
        money(row.outstanding),
        `${row.ageDays} days`,
        safe(badge(row.bucket)),
      ]))}
    </section>
    <section class="panel">
      <h2>Vendor Ledger Drill-Down</h2>
      ${table(['Vendor', 'Trade', 'Billed', 'Paid', 'Balance', 'Actions'], state.data.subcontractors.map((subcontractor) => {
        const bills = state.data.bills.filter((bill) => bill.subcontractorId === subcontractor.id);
        const payments = state.data.payments.filter((payment) => payment.subcontractorId === subcontractor.id);
        const billed = bills.reduce((total, bill) => total + Number(bill.summary?.netPayable || 0), 0);
        const paid = payments.reduce((total, payment) => total + Number(payment.paidAmount || 0), 0);
        return [
          subcontractor.companyName,
          subcontractor.tradeCategory,
          money(billed),
          money(paid),
          money(billed - paid),
          safe(rowActions([
            actionButton('vendor-profile', subcontractor.id, 'Open', 'secondary', 'account'),
            actionButton('print-ledger', subcontractor.id, 'Print', 'secondary', 'print'),
            actionButton('pdf-ledger', subcontractor.id, 'PDF', 'secondary', 'submit'),
          ])),
        ];
      }))}
    </section>
  `;
}

function renderUsers() {
  return `
    <section class="grid cols-2">
      <div class="form-panel">
        <h2>Create User</h2>
        <form id="userForm" class="form-grid">
          ${input('fullName', 'Full Name', true)}
          ${input('email', 'Email', true, 'email')}
          ${input('mobileNumber', 'Mobile Number', false, 'tel')}
          ${select('roleCode', 'Role', state.data.roles.map((role) => role.code), true)}
          ${input('password', 'Password', true, 'password')}
          ${select('isActive', 'Status', ['true', 'false'])}
          <div class="field full"><button class="primary" type="submit">Create User</button></div>
        </form>
      </div>
      <div class="panel">
        <h2>Role Permission Matrix</h2>
        ${table(['Role', 'Permissions', 'Actions'], state.data.permissions.map((item) => [
          item.role,
          safe(item.permissions.map((p) => escapeHtml(p)).join('<br>')),
          safe(actionButton('edit-permissions', item.role, 'Edit', 'secondary', 'approvals')),
        ]))}
      </div>
    </section>
    <section class="panel">
      <h2>User Management</h2>
      ${table(['Name', 'Email', 'Mobile', 'Role', 'MFA', 'Status', 'Actions'], state.data.users.map((user) => [
        user.fullName,
        user.email,
        user.mobileNumber || '-',
        safe(badge(user.roleCode)),
        safe(user.mfaEnabled ? badge('ON') : badge('OFF')),
        safe(user.isActive ? badge('ACTIVE') : badge('INACTIVE')),
        safe(rowActions([
          actionButton('toggle-user', user.id, user.isActive ? 'Deactivate' : 'Activate', user.isActive ? 'danger' : 'secondary', user.isActive ? 'reject' : 'check'),
        ])),
      ]))}
    </section>
  `;
}

function renderPortal() {
  return `
    <section class="panel">
      <h2>Subcontractor Portal Preview</h2>
      <p class="muted">Use this view to inspect what a vendor portal user should see: own bills, payments and documents.</p>
      ${table(['Vendor', 'Bills', 'Payments', 'Documents', 'Balance', 'Actions'], state.data.subcontractors.map((subcontractor) => {
        const bills = state.data.bills.filter((bill) => bill.subcontractorId === subcontractor.id);
        const payments = state.data.payments.filter((payment) => payment.subcontractorId === subcontractor.id);
        const documents = state.data.documents.filter((doc) => doc.entityType === 'SUBCONTRACTOR' && doc.entityId === subcontractor.id);
        const billed = bills.reduce((total, bill) => total + Number(bill.summary?.netPayable || 0), 0);
        const paid = payments.reduce((total, payment) => total + Number(payment.paidAmount || 0), 0);
        return [
          subcontractor.companyName,
          bills.length,
          payments.length,
          documents.length,
          money(billed - paid),
          safe(actionButton('vendor-profile', subcontractor.id, 'Open Portal', 'secondary', 'portal')),
        ];
      }))}
    </section>
    <section class="panel">
      <h2>Mobile MB Entry Readiness</h2>
      <div class="actions">
        <button class="secondary" type="button" data-action="capture-location">Capture Geo Location</button>
        <button class="secondary" type="button" data-action="flush-offline">Sync Offline Queue</button>
      </div>
      <p class="muted">Photo upload, geo fields and local offline queue hooks are available for site measurement entry.</p>
    </section>
  `;
}

function renderAi() {
  const risk = state.data.risk || { delayRisk: '-', costOverrunRisk: '-', smartChecks: [] };
  return `
    <section class="grid cols-3">
      ${metric('Delay Risk', risk.delayRisk, 'Based on pending MBs', 'ai')}
      ${metric('Cost Risk', risk.costOverrunRisk, 'Based on WO utilization', 'reports')}
      ${metric('Smart Checks', risk.smartChecks.length, 'Automated review items', 'notifications')}
    </section>
    <section class="grid cols-2">
      <div class="form-panel">
        <h2>OCR Invoice Scan</h2>
        <form id="ocrForm" class="grid">
          ${input('fileName', 'Invoice File Name', true, 'text', 'invoice-001.pdf')}
          <div class="field"><label for="ocrFile">Invoice File (text/PDF optional)</label><input id="ocrFile" name="ocrFile" type="file" accept=".txt,.csv,.json,.log,.pdf,image/*"></div>
          <div class="field">${textarea('text', 'Invoice Text (paste or extract)')}</div>
          <button class="primary" type="submit">Run OCR Check</button>
        </form>
      </div>
      <div class="panel">
        <h2>Prediction Notes</h2>
        ${table(['Check'], risk.smartChecks.map((item) => [item]))}
      </div>
    </section>
  `;
}

function renderActivity() {
  return `
    <section class="panel">
      <div class="toolbar">
        <h2>Activity Logs</h2>
        <button class="secondary" type="button" data-action="export-audit">Export CSV</button>
      </div>
      ${table(['Time', 'Actor', 'Action', 'Entity', 'Entity ID', 'Details'], state.data.auditLogs.map((log) => [
        formatDateTime(log.createdAt),
        actorName(log.actorUserId),
        log.action,
        log.entityType,
        log.entityId || '-',
        auditDetail(log),
      ]))}
    </section>
  `;
}

function bindViewEvents() {
  bindForm('#subcontractorForm', async (data) => {
    await api.post('/api/v1/subcontractors', data);
    showToast('Subcontractor created');
    invalidate('subcontractors');
    await refresh();
  });

  bindForm('#projectForm', async (data) => {
    data.budgetAmount = number(data.budgetAmount);
    await api.post('/api/v1/projects', data);
    showToast('Project created');
    invalidate('projects');
    await refresh();
  });

  bindForm('#assignmentForm', async (data) => {
    await api.post(`/api/v1/projects/${data.projectId}/assign-subcontractor`, data);
    showToast('Subcontractor assigned');
    invalidate('projects');
    await refresh();
  });

  const workOrderForm = document.querySelector('#workOrderForm');
  if (workOrderForm) {
    workOrderForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      try {
        const data = collectFormFields(workOrderForm);
        const boqItems = collectRepeatRows(workOrderForm, 'boqItems', ['itemCode', 'description', 'unit', 'quantity', 'rate', 'gstPercent']);
        if (boqItems.length === 0) {
          showToast('Add at least one BOQ item', true);
          return;
        }
        await api.post('/api/v1/work-orders', {
          projectId: data.projectId,
          subcontractorId: data.subcontractorId,
          scopeOfWork: data.scopeOfWork,
          retentionPercent: number(data.retentionPercent),
          gstPercent: number(data.gstPercent),
          tdsPercent: number(data.tdsPercent),
          boqItems: boqItems.map((row) => ({
            itemCode: row.itemCode,
            description: row.description,
            unit: row.unit,
            quantity: number(row.quantity),
            rate: number(row.rate),
            gstPercent: row.gstPercent === '' ? undefined : number(row.gstPercent),
          })),
        });
        showToast('Work order created');
        invalidate('workOrders');
        await refresh();
      } catch (error) {
        showToast(error.message, true);
      }
    });
  }

  const measurementForm = document.querySelector('#measurementForm');
  if (measurementForm) {
    // When WO changes, rebuild the items rows
    const woSelect = measurementForm.querySelector('[name="workOrderId"]');
    if (woSelect) {
      woSelect.addEventListener('change', () => {
        const wo = state.data.workOrders.find((item) => item.id === woSelect.value);
        const container = measurementForm.querySelector('[data-repeat="mbItems"]');
        if (container && wo) {
          container.innerHTML = mbRowTemplate(wo.boqItems || []);
        }
      });
    }
    measurementForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      try {
        const data = collectFormFields(measurementForm);
        const workOrder = state.data.workOrders.find((item) => item.id === data.workOrderId);
        if (!workOrder) {
          showToast('Select a work order', true);
          return;
        }
        const rows = collectRepeatRows(measurementForm, 'mbItems', ['itemCode', 'completedQuantity', 'progressPercent', 'latitude', 'longitude', 'photoIds']);
        if (rows.length === 0) {
          showToast('Add at least one measurement', true);
          return;
        }
        const items = rows.map((row) => {
          const boq = (workOrder.boqItems || []).find((b) => b.itemCode === row.itemCode);
          return {
            itemCode: row.itemCode,
            completedQuantity: number(row.completedQuantity),
            unit: boq?.unit || '',
            progressPercent: row.progressPercent ? number(row.progressPercent) : 0,
            latitude: row.latitude ? number(row.latitude) : null,
            longitude: row.longitude ? number(row.longitude) : null,
            photoIds: row.photoIds ? row.photoIds.split(',').map((s) => s.trim()).filter(Boolean) : [],
          };
        });
        const mb = await api.post('/api/v1/measurement-books', {
          projectId: workOrder.projectId,
          subcontractorId: workOrder.subcontractorId,
          workOrderId: workOrder.id,
          measurementDate: data.measurementDate,
          remarks: data.remarks,
          items,
        });
        await api.post(`/api/v1/measurement-books/${mb.id}/submit`, {});
        showToast('Measurement book created and submitted');
        invalidate('measurementBooks');
        await refresh();
      } catch (error) {
        if (!navigator.onLine) {
          queueOfflineMeasurement(collectFormFields(measurementForm));
          showToast('Offline: measurement saved locally for sync');
          return;
        }
        showToast(error.message, true);
      }
    });
  }

  const billForm = document.querySelector('#billForm');
  if (billForm) {
    billForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      try {
        const data = collectFormFields(billForm);
        const measurementBookIds = Array.from(billForm.querySelectorAll('[name="measurementBookIds"] option:checked')).map((opt) => opt.value);
        if (measurementBookIds.length === 0) {
          showToast('Select at least one approved measurement book', true);
          return;
        }
        await api.post('/api/v1/bills/generate', {
          billType: data.billType,
          workOrderId: data.workOrderId,
          measurementBookIds,
          deductions: {
            retentionPercent: number(data.retentionPercent),
            tdsPercent: number(data.tdsPercent),
            mobilizationAdvanceRecovery: number(data.mobilizationAdvanceRecovery),
            materialRecovery: number(data.materialRecovery),
            penaltyDeduction: number(data.penaltyDeduction),
            otherAdjustments: number(data.otherAdjustments),
          },
        });
        showToast('Bill generated');
        invalidate('bills');
        await refresh();
      } catch (error) {
        showToast(error.message, true);
      }
    });
  }

  bindForm('#paymentForm', async (data) => {
    const bill = state.data.bills.find((item) => item.id === data.billId);
    await api.post('/api/v1/payment-vouchers', {
      billId: data.billId,
      subcontractorId: bill.subcontractorId,
      paymentMode: data.paymentMode,
      paymentDate: data.paymentDate,
      paidAmount: number(data.paidAmount),
      bankReference: data.bankReference,
      chequeNumber: data.chequeNumber,
    });
    showToast('Payment voucher created');
    invalidate('payments');
    await refresh();
  });

  const passwordForm = document.querySelector('#passwordForm');
  if (passwordForm) {
    const newPwField = passwordForm.querySelector('#newPassword');
    const meter = passwordForm.querySelector('#passwordStrength');
    if (newPwField && meter) {
      newPwField.addEventListener('input', () => {
        meter.textContent = describePasswordStrength(newPwField.value);
      });
    }
    passwordForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      try {
        const data = Object.fromEntries(new FormData(passwordForm).entries());
        await api.post('/api/v1/auth/change-password', data);
        showToast('Password updated');
        passwordForm.reset();
        if (meter) meter.textContent = 'Use at least 8 characters with a mix of letters, numbers, and symbols.';
      } catch (error) {
        showToast(error.message, true);
      }
    });
  }

  bindForm('#userForm', async (data) => {
    await api.post('/api/v1/admin/users', {
      ...data,
      isActive: data.isActive === 'true',
    });
    showToast('User created');
    invalidate('users');
    await refresh();
  });

  const ocrForm = document.querySelector('#ocrForm');
  if (ocrForm) {
    ocrForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      try {
        const formData = new FormData(ocrForm);
        const file = formData.get('ocrFile');
        let text = formData.get('text') || '';
        if (file && file.size > 0 && !text) {
          if (/^(text|application\/(json|xml))/.test(file.type) || /\.(txt|csv|json|log)$/i.test(file.name)) {
            text = await file.text();
          }
        }
        const result = await api.post('/api/v1/ai/invoice-ocr', {
          fileName: formData.get('fileName') || (file && file.name) || 'invoice',
          text,
        });
        showToast(`OCR ready: ${result.note}`);
      } catch (error) {
        showToast(error.message, true);
      }
    });
  }

  const documentForm = document.querySelector('#documentForm');
  if (documentForm) {
    documentForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      try {
        const formData = new FormData(documentForm);
        const [entityType, entityId] = String(formData.get('entityRef')).split(':');
        const file = formData.get('documentFile');
        const contentBase64 = await fileToBase64(file);
        await api.post('/api/v1/documents', {
          entityType,
          entityId,
          documentType: formData.get('documentType'),
          expiryDate: formData.get('expiryDate') || null,
          fileName: file.name,
          contentBase64,
        });
        showToast('Document uploaded');
        invalidate('documents');
        documentForm.reset();
        await refresh();
      } catch (error) {
        showToast(error.message, true);
      }
    });
  }

  // Repeating-row controls (delegated to view but bound here for clarity)
  viewEl.querySelectorAll('[data-add-row]').forEach((button) => {
    button.addEventListener('click', () => {
      const key = button.dataset.addRow;
      const container = viewEl.querySelector(`[data-repeat="${key}"]`);
      if (!container) return;
      if (key === 'boqItems') {
        container.insertAdjacentHTML('beforeend', boqRowTemplate(container.children.length));
      } else if (key === 'mbItems') {
        const woSelect = button.closest('form')?.querySelector('[name="workOrderId"]');
        const wo = state.data.workOrders.find((item) => item.id === (woSelect?.value || ''));
        container.insertAdjacentHTML('beforeend', mbRowTemplate(wo?.boqItems || []));
      }
    });
  });

  viewEl.querySelectorAll('[data-remove-row]').forEach((button) => {
    button.addEventListener('click', () => {
      const row = button.closest('.repeat-row');
      if (row && row.parentElement.children.length > 1) {
        row.remove();
      } else {
        showToast('At least one row is required', true);
      }
    });
  });
}

function collectFormFields(form) {
  const data = {};
  form.querySelectorAll('input, select, textarea').forEach((el) => {
    if (!el.name || el.name.endsWith('[]')) return;
    data[el.name] = el.value;
  });
  return data;
}

function collectRepeatRows(form, repeatKey, fields) {
  const container = form.querySelector(`[data-repeat="${repeatKey}"]`);
  if (!container) return [];
  const rows = container.querySelectorAll('.repeat-row');
  return Array.from(rows).map((row) => {
    const result = {};
    fields.forEach((name) => {
      const el = row.querySelector(`[name="${name}[]"]`);
      result[name] = el ? el.value : '';
    });
    return result;
  });
}

async function handleAction(action, id) {
  try {
    if (action === 'approve-mb') {
      const comments = await openPromptModal('Approve measurement book', { label: 'Comments (optional)', multiline: true, required: false });
      if (comments === null) return;
      await api.post(`/api/v1/measurement-books/${id}/approve`, {
        approverId: state.user.id,
        roleCode: state.user.roleCode,
        comments,
      });
      showToast('Measurement approved');
      invalidate('measurementBooks', 'approvals');
      await refresh();
      return;
    }
    if (action === 'reject-mb') {
      const reason = await openPromptModal('Reject measurement book', { label: 'Reason', multiline: true, required: true });
      if (!reason) return;
      await api.post(`/api/v1/measurement-books/${id}/reject`, {
        approverId: state.user.id,
        roleCode: state.user.roleCode,
        reason,
      });
      showToast('Measurement rejected');
      invalidate('measurementBooks', 'approvals');
      await refresh();
      return;
    }
    if (action === 'submit-bill') {
      await api.post(`/api/v1/bills/${id}/submit`, {});
      showToast('Bill submitted');
      invalidate('bills');
      await refresh();
      return;
    }
    if (action === 'approve-bill') {
      const comments = await openPromptModal('Approve bill', { label: 'Comments (optional)', multiline: true, required: false });
      if (comments === null) return;
      await api.post(`/api/v1/bills/${id}/approve`, {
        approverId: state.user.id,
        roleCode: state.user.roleCode,
        comments,
      });
      showToast('Bill approved');
      invalidate('bills', 'approvals');
      await refresh();
      return;
    }
    if (action === 'reject-bill') {
      const reason = await openPromptModal('Reject bill', { label: 'Reason', multiline: true, required: true });
      if (!reason) return;
      await api.post(`/api/v1/bills/${id}/reject`, {
        approverId: state.user.id,
        roleCode: state.user.roleCode,
        reason,
      });
      showToast('Bill rejected');
      invalidate('bills', 'approvals');
      await refresh();
      return;
    }
    if (action === 'export-bills') { await downloadProtectedFile('/api/v1/reports/bill-register.csv', 'bill-register.csv'); return; }
    if (action === 'export-ledger') { await downloadProtectedFile('/api/v1/reports/subcontractor-ledger.csv', 'subcontractor-ledger.csv'); return; }
    if (action === 'export-deductions') { await downloadProtectedFile('/api/v1/reports/deductions.csv', 'deduction-summary.csv'); return; }
    if (action === 'export-gst') { await downloadProtectedFile('/api/v1/reports/gst.csv', 'gst-report.csv'); return; }
    if (action === 'export-tds') { await downloadProtectedFile('/api/v1/reports/tds.csv', 'tds-report.csv'); return; }
    if (action === 'export-utilization') { await downloadProtectedFile('/api/v1/reports/work-order-utilization.csv', 'work-order-utilization.csv'); return; }
    if (action === 'export-aging') { await downloadProtectedFile('/api/v1/reports/payment-aging.csv', 'payment-aging.csv'); return; }
    if (action === 'print-bill') { await openProtectedHtml(`/api/v1/bills/${id}/print`); return; }
    if (action === 'pdf-bill') { await downloadProtectedFile(`/api/v1/bills/${id}/pdf`, 'bill.pdf'); return; }
    if (action === 'export-audit') { exportCsv('activity-logs.csv', state.data.auditLogs); return; }
    if (action === 'download-document') { await downloadDocument(id); return; }
    if (action === 'preview-document') { await openProtectedHtml(`/api/v1/documents/${id}/preview`); return; }
    if (action === 'print-voucher') { await openProtectedHtml(`/api/v1/payment-vouchers/${id}/print`); return; }
    if (action === 'pdf-voucher') { await downloadProtectedFile(`/api/v1/payment-vouchers/${id}/pdf`, 'payment-voucher.pdf'); return; }
    if (action === 'print-ledger') { await openProtectedHtml(`/api/v1/finance/subcontractors/${id}/ledger/print`); return; }
    if (action === 'pdf-ledger') { await downloadProtectedFile(`/api/v1/finance/subcontractors/${id}/ledger/pdf`, 'subcontractor-ledger.pdf'); return; }
    if (action === 'edit-permissions') {
      const current = state.data.permissions.find((item) => item.role === id);
      const value = await openPromptModal(`Edit permissions for ${id}`, {
        label: 'One permission per line',
        multiline: true,
        defaultValue: (current?.permissions || []).join('\n'),
      });
      if (value === null) return;
      await api.patch(`/api/v1/admin/permissions/${id}`, { permissions: value });
      showToast('Permissions updated');
      invalidate('permissions');
      await refresh();
      return;
    }
    if (action === 'vendor-profile') {
      const profile = await api.get(`/api/v1/finance/subcontractors/${id}/profile`);
      showVendorProfile(profile);
      return;
    }
    if (action === 'toggle-user') {
      const user = state.data.users.find((item) => item.id === id);
      const confirmed = await openConfirmModal(`${user.isActive ? 'Deactivate' : 'Activate'} user "${user.fullName}"?`, user.isActive ? 'Deactivate' : 'Activate', user.isActive);
      if (!confirmed) return;
      await api.patch(`/api/v1/admin/users/${id}`, { isActive: !user.isActive });
      showToast('User status updated');
      invalidate('users');
      await refresh();
      return;
    }
    if (action === 'goto-bills') { setView('bills'); return; }
    if (action === 'goto-approvals') { setView('approvals'); return; }
    if (action === 'goto-reports') { setView('reports'); return; }
    if (action === 'capture-location') { captureLocation(); return; }
    if (action === 'flush-offline') { await flushOfflineMeasurements(); return; }
    if (action === 'read-notification') {
      await api.post(`/api/v1/notifications/${id}/read`, {});
      showToast('Notification marked read');
      invalidate('notifications');
      await refresh();
      return;
    }
  } catch (error) {
    showToast(error.message, true);
  }
}

function invalidate(...keys) {
  keys.forEach((key) => state.loaded.delete(key));
}

function bindForm(selector, handler) {
  const form = document.querySelector(selector);
  if (!form) {
    return;
  }
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    try {
      await handler(data);
      form.reset();
    } catch (error) {
      showToast(error.message, true);
    }
  });
}

function metric(label, value, detail, iconName = 'dashboard') {
  return `
    <div class="metric">
      <div class="metric-head">
        <span>${escapeHtml(label)}</span>
        <span class="metric-icon" aria-hidden="true">${icons[iconName] || icons.dashboard}</span>
      </div>
      <strong>${escapeHtml(value)}</strong>
      <small>${escapeHtml(detail)}</small>
    </div>
  `;
}

function metricSpark(label, value, detail, iconName, sparkSvg) {
  return `
    <div class="metric">
      <div class="metric-head">
        <span>${escapeHtml(label)}</span>
        <span class="metric-icon" aria-hidden="true">${icons[iconName] || icons.dashboard}</span>
      </div>
      <strong>${escapeHtml(value)}</strong>
      <small>${escapeHtml(detail)}</small>
      ${sparkSvg}
    </div>
  `;
}

function generateSpark(values) {
  const series = values.map((v) => Number(v) || 0);
  if (!series.length) return '';
  const min = Math.min(...series);
  const max = Math.max(...series);
  const range = max - min || 1;
  const w = 100;
  const h = 36;
  const step = w / (series.length - 1 || 1);
  const points = series.map((v, i) => {
    const x = i * step;
    const y = h - ((v - min) / range) * (h - 6) - 3;
    return [x, y];
  });
  const linePath = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const fillPath = `${linePath} L${w} ${h} L0 ${h} Z`;
  return `<svg class="metric-spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><path class="fill" d="${fillPath}"/><path d="${linePath}" stroke="currentColor"/></svg>`;
}

function initialsOf(name) {
  if (!name) return '?';
  return String(name)
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();
}

function firstNameOf(name) {
  if (!name) return 'there';
  return String(name).trim().split(/\s+/)[0];
}

function greetingFor(date) {
  const h = date.getHours();
  if (h < 5) return 'Working late';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  if (h < 21) return 'Good evening';
  return 'Good night';
}

function updateBellCount() {
  if (!bellCount || !bellButton) return;
  const count = state.data.notifications ? state.data.notifications.filter((item) => item.status === 'UNREAD').length : 0;
  if (count > 0) {
    bellCount.hidden = false;
    bellCount.textContent = count > 99 ? '99+' : String(count);
  } else {
    bellCount.hidden = true;
  }
}

function input(name, label, required = false, type = 'text', value = '') {
  const autocomplete = type === 'password' ? ' autocomplete="new-password"' : type === 'email' ? ' autocomplete="email"' : type === 'tel' ? ' autocomplete="tel"' : '';
  return `<div class="field"><label for="${escapeAttr(name)}">${escapeHtml(label)}</label><input id="${escapeAttr(name)}" name="${escapeAttr(name)}" type="${escapeAttr(type)}" value="${escapeAttr(value)}"${autocomplete} ${required ? 'required' : ''}></div>`;
}

function textarea(name, label) {
  return `<div class="field full"><label for="${escapeAttr(name)}">${escapeHtml(label)}</label><textarea id="${escapeAttr(name)}" name="${escapeAttr(name)}"></textarea></div>`;
}

function select(name, label, options, required = false) {
  const opts = [`<option value="" disabled ${required ? 'selected' : ''}>— Select —</option>`]
    .concat(options.map((option) => `<option value="${escapeAttr(option)}">${escapeHtml(option)}</option>`))
    .join('');
  return `<div class="field"><label for="${escapeAttr(name)}">${escapeHtml(label)}</label><select id="${escapeAttr(name)}" name="${escapeAttr(name)}" ${required ? 'required' : ''}>${opts}</select></div>`;
}

function selectFrom(name, label, records, valueKey, labelKey, required = false) {
  if (!records.length) {
    return `<div class="field"><label for="${escapeAttr(name)}">${escapeHtml(label)}</label><select id="${escapeAttr(name)}" name="${escapeAttr(name)}" disabled><option>No options available</option></select><p class="empty-source">Create a ${escapeHtml(label.toLowerCase())} first.</p></div>`;
  }
  const opts = [`<option value="" disabled ${required ? 'selected' : ''}>— Select —</option>`]
    .concat(records.map((record) => `<option value="${escapeAttr(record[valueKey])}">${escapeHtml(record[labelKey])}</option>`))
    .join('');
  return `<div class="field"><label for="${escapeAttr(name)}">${escapeHtml(label)}</label><select id="${escapeAttr(name)}" name="${escapeAttr(name)}" ${required ? 'required' : ''}>${opts}</select></div>`;
}

function filterPanel(scope, controls) {
  return `
    <div class="filter-panel">
      ${controls.join('')}
      <div class="field filter-action">
        <label>&nbsp;</label>
        <button class="secondary compact-button" type="button" data-clear-filters="${escapeAttr(scope)}">Clear</button>
      </div>
    </div>
  `;
}

function filterInput(name, label, value = '', placeholder = '', type = 'text') {
  return `
    <div class="field">
      <label for="filter-${escapeAttr(state.view)}-${escapeAttr(name)}">${escapeHtml(label)}</label>
      <input id="filter-${escapeAttr(state.view)}-${escapeAttr(name)}" type="${escapeAttr(type)}" value="${escapeAttr(value || '')}" placeholder="${escapeAttr(placeholder)}" data-filter="${escapeAttr(name)}" data-filter-scope="${escapeAttr(state.view)}">
    </div>
  `;
}

function filterSelect(name, label, options, value = '') {
  return `
    <div class="field">
      <label for="filter-${escapeAttr(state.view)}-${escapeAttr(name)}">${escapeHtml(label)}</label>
      <select id="filter-${escapeAttr(state.view)}-${escapeAttr(name)}" data-filter="${escapeAttr(name)}" data-filter-scope="${escapeAttr(state.view)}">
        <option value="">All</option>
        ${options.map((option) => `<option value="${escapeAttr(option)}" ${String(value || '') === option ? 'selected' : ''}>${escapeHtml(option)}</option>`).join('')}
      </select>
    </div>
  `;
}

function filterSelectFrom(name, label, records, valueKey, labelKey, value = '') {
  return `
    <div class="field">
      <label for="filter-${escapeAttr(state.view)}-${escapeAttr(name)}">${escapeHtml(label)}</label>
      <select id="filter-${escapeAttr(state.view)}-${escapeAttr(name)}" data-filter="${escapeAttr(name)}" data-filter-scope="${escapeAttr(state.view)}">
        <option value="">All</option>
        ${records.map((record) => `<option value="${escapeAttr(record[valueKey])}" ${String(value || '') === String(record[valueKey]) ? 'selected' : ''}>${escapeHtml(record[labelKey])}</option>`).join('')}
      </select>
    </div>
  `;
}

function table(headers, rows) {
  if (!rows.length) {
    return empty('No records found');
  }
  return `
    <div class="table-wrap">
      <table>
        <thead><tr>${headers.map((header) => `<th scope="col">${escapeHtml(header)}</th>`).join('')}</tr></thead>
        <tbody>${rows.map((row) => `<tr>${row.map((cell) => `<td>${renderCell(cell)}</td>`).join('')}</tr>`).join('')}</tbody>
      </table>
    </div>
  `;
}

function billTable(bills, includeActions = false) {
  return table(['Bill', 'Type', 'Project', 'Vendor', 'Gross', 'GST', 'Net', 'Status', includeActions ? 'Actions' : 'Created'].filter(Boolean), bills.map((bill) => {
    const row = [
      bill.billNumber,
      bill.billType,
      projectNameText(bill.projectId),
      subcontractorNameText(bill.subcontractorId),
      money(bill.summary.grossAmount),
      money(bill.summary.gstAmount),
      money(bill.summary.netPayable),
      safe(badge(bill.status)),
    ];
    row.push(includeActions
      ? safe(rowActions([
        bill.status === 'DRAFT' && can('generateBills') ? actionButton('submit-bill', bill.id, 'Submit', 'secondary', 'submit') : '',
        bill.status === 'SUBMITTED' && can('approveBills') ? actionButton('approve-bill', bill.id, 'Approve', 'secondary', 'check') : '',
        bill.status === 'SUBMITTED' && can('approveBills') ? actionButton('reject-bill', bill.id, 'Reject', 'danger', 'reject') : '',
        actionButton('print-bill', bill.id, 'Print', 'secondary', 'print'),
        actionButton('pdf-bill', bill.id, 'PDF', 'secondary', 'submit'),
      ]))
      : formatDateTime(bill.createdAt));
    return row;
  }));
}

function rowActions(actions) {
  const visible = actions.filter(Boolean);
  return visible.length ? `<div class="row-actions">${visible.join('')}</div>` : '-';
}

function actionButton(action, id, label, variant = 'secondary', iconName = '') {
  return `<button class="${escapeAttr(variant)} compact-button" type="button" data-action="${escapeAttr(action)}" data-id="${escapeAttr(id)}">${iconName ? `<span class="button-icon" aria-hidden="true">${icons[iconName]}</span>` : ''}<span>${escapeHtml(label)}</span></button>`;
}

function can(action) {
  const role = state.user?.roleCode;
  const permissions = {
    manageSubcontractors: ['ADMIN'],
    manageProjects: ['ADMIN', 'PROJECT_MANAGER'],
    manageWorkOrders: ['ADMIN', 'PROJECT_MANAGER'],
    createMeasurements: ['ADMIN', 'SITE_ENGINEER'],
    approveMeasurements: ['ADMIN', 'PROJECT_MANAGER'],
    generateBills: ['ADMIN', 'BILLING_ENGINEER'],
    approveBills: ['ADMIN', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER'],
    createPayments: ['ADMIN', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER'],
    viewAudit: ['ADMIN', 'FINANCE_MANAGER'],
    manageUsers: ['ADMIN'],
    viewFinance: ['ADMIN', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER'],
    viewAi: ['ADMIN', 'PROJECT_MANAGER', 'BILLING_ENGINEER', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER'],
  };
  return (permissions[action] || []).includes(role);
}

function badge(value) {
  const text = String(value || '-');
  const statusClass = ['APPROVED', 'ACTIVE', 'CREATED', 'ENABLED', 'ON', 'CURRENT'].includes(text)
    ? 'success'
    : ['SUBMITTED', 'DRAFT', 'PLANNED'].includes(text)
      ? 'warning'
      : ['REJECTED', 'BLACKLISTED', 'INACTIVE', 'DISABLED', 'OFF', 'OLD'].includes(text)
        ? 'danger'
        : '';
  return `<span class="badge ${statusClass}">${escapeHtml(text)}</span>`;
}

function empty(message) {
  return `<div class="empty">${escapeHtml(message)}</div>`;
}

function donutChart(items) {
  const usable = items.filter((item) => Number(item.value) > 0);
  const total = usable.reduce((sum, item) => sum + Number(item.value), 0);
  if (!total) {
    return empty('No financial data yet');
  }
  let cursor = 0;
  const stops = usable.map((item) => {
    const start = cursor;
    cursor += (Number(item.value) / total) * 100;
    return `${item.color} ${start}% ${cursor}%`;
  }).join(', ');
  return `
    <div class="donut-layout">
      <div class="donut" style="--segments:${stops}" role="img" aria-label="Donut chart total ${escapeAttr(money(total))}">
        <span>${escapeHtml(money(total))}</span>
      </div>
      <div class="chart-legend">
        ${usable.map((item) => `
          <div class="legend-row">
            <span class="legend-dot" style="background:${item.color}"></span>
            <span>${escapeHtml(item.label)}</span>
            <strong>${escapeHtml(money(item.value))}</strong>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

function barChart(items) {
  const max = Math.max(...items.map((item) => Number(item.value) || 0), 1);
  return `
    <div class="bar-chart">
      ${items.map((item) => {
        const value = Number(item.value) || 0;
        const width = Math.max(4, Math.round((value / max) * 100));
        return `
          <div class="bar-row">
            <div class="bar-label">
              <span>${escapeHtml(item.label)}</span>
              <strong>${escapeHtml(item.money ? money(value) : String(value))}</strong>
            </div>
            <div class="bar-track"><div style="width:${width}%"></div></div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

// Text-returning helpers (NOT HTML-escaped) for plain text contexts
function projectNameText(id) {
  return (state.data.projects.find((item) => item.id === id) || {}).name || '-';
}
function subcontractorNameText(id) {
  return (state.data.subcontractors.find((item) => item.id === id) || {}).companyName || '-';
}
function workOrderCodeText(id) {
  return (state.data.workOrders.find((item) => item.id === id) || {}).workOrderCode || '-';
}
function billNumberText(id) {
  return (state.data.bills.find((item) => item.id === id) || {}).billNumber || '-';
}
function linkedEntityNameText(entityType, entityId) {
  if (entityType === 'SUBCONTRACTOR') return subcontractorNameText(entityId);
  if (entityType === 'PROJECT') return projectNameText(entityId);
  if (entityType === 'WORK_ORDER') return workOrderCodeText(entityId);
  if (entityType === 'BILL') return billNumberText(entityId);
  return entityId || '-';
}

// HTML-escaped variants (used inside safe() blocks)
function projectName(id) { return escapeHtml(projectNameText(id)); }
function subcontractorName(id) { return escapeHtml(subcontractorNameText(id)); }
function workOrderCode(id) { return escapeHtml(workOrderCodeText(id)); }
function billNumber(id) { return escapeHtml(billNumberText(id)); }
function linkedEntityName(entityType, entityId) { return escapeHtml(linkedEntityNameText(entityType, entityId)); }

function expiryBadge(value) {
  if (!value) {
    return '-';
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const expiry = new Date(value);
  const days = Math.ceil((expiry - today) / (1000 * 60 * 60 * 24));
  if (days < 0) {
    return `<span class="badge danger">${escapeHtml(value)} expired</span>`;
  }
  if (days <= 30) {
    return `<span class="badge warning">${escapeHtml(value)} due soon</span>`;
  }
  return `<span class="badge success">${escapeHtml(value)}</span>`;
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(reader.error || new Error('Unable to read file'));
    reader.readAsDataURL(file);
  });
}

async function downloadDocument(id) {
  const result = await api.get(`/api/v1/documents/${id}/download`);
  const bytes = Uint8Array.from(atob(result.contentBase64), (char) => char.charCodeAt(0));
  const blob = new Blob([bytes]);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = result.fileName;
  link.click();
  URL.revokeObjectURL(url);
  showToast('Document download started');
}

async function downloadProtectedFile(path, fileName) {
  const token = storage.getItem('authToken');
  const response = await fetch(path, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({ error: 'Download failed' }));
    throw new Error(body.error || 'Download failed');
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
  showToast(`${fileName} export started`);
}

async function openProtectedHtml(path) {
  const token = storage.getItem('authToken');
  const response = await fetch(path, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({ error: 'Print view failed' }));
    throw new Error(body.error || 'Print view failed');
  }
  const html = await response.text();
  const blob = new Blob([html], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank', 'noopener');
}

function actorName(id) {
  if (!id) {
    return 'System';
  }
  if (state.user?.id === id) {
    return state.user.fullName;
  }
  const user = state.data.users.find((item) => item.id === id);
  return user ? user.fullName : id;
}

function auditDetail(log) {
  const data = log.afterData || log.beforeData || {};
  const summary = data.companyName || data.name || data.workOrderCode || data.mbNumber || data.billNumber || data.voucherNumber || data.email || '';
  return summary || '-';
}

function money(value) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(value || 0));
}

function number(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatDateTime(value) {
  if (!value) {
    return '-';
  }
  return new Date(value).toLocaleString();
}

function lastBalance() {
  const last = state.data.ledger[state.data.ledger.length - 1];
  return last ? last.balance : 0;
}

function showToast(message, isError = false) {
  if (!toastStack) return;
  const item = document.createElement('div');
  item.className = `toast-item ${isError ? 'error' : ''}`;
  item.innerHTML = `
    <div class="toast-marker" aria-hidden="true">${isError ? '!' : '✓'}</div>
    <div class="toast-body"></div>
    <button class="toast-close" type="button" aria-label="Dismiss">×</button>
  `;
  item.querySelector('.toast-body').textContent = message;
  const dismiss = () => {
    if (item.classList.contains('leaving')) return;
    item.classList.add('leaving');
    setTimeout(() => item.remove(), 220);
  };
  item.querySelector('.toast-close').addEventListener('click', dismiss);
  toastStack.appendChild(item);
  while (toastStack.children.length > 5) {
    toastStack.firstElementChild.remove();
  }
  if (!isError) {
    setTimeout(dismiss, 4000);
  } else {
    setTimeout(dismiss, 7000);
  }
}

function hideToast() {
  if (!toastStack) return;
  toastStack.innerHTML = '';
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function escapeAttr(value) {
  return escapeHtml(value);
}

function describePasswordStrength(value) {
  if (!value) return 'Use at least 8 characters with a mix of letters, numbers, and symbols.';
  let score = 0;
  if (value.length >= 12) score += 2;
  else if (value.length >= 8) score += 1;
  if (/[A-Z]/.test(value)) score += 1;
  if (/[a-z]/.test(value)) score += 1;
  if (/\d/.test(value)) score += 1;
  if (/[^A-Za-z0-9]/.test(value)) score += 1;
  const labels = ['Very weak', 'Weak', 'Fair', 'Good', 'Strong', 'Strong', 'Strong'];
  return `Strength: ${labels[Math.min(score, labels.length - 1)]}`;
}

function showVendorProfile(profile) {
  const html = `
    <section class="panel spotlight-panel">
      <div class="toolbar">
        <h2>${escapeHtml(profile.subcontractor.companyName)}</h2>
        <button class="secondary compact-button" type="button" data-action="print-ledger" data-id="${escapeAttr(profile.subcontractor.id)}">Print Ledger</button>
      </div>
      <section class="grid cols-4">
        ${metric('Billed', money(profile.summary.billed), 'Total net bills', 'bills')}
        ${metric('Paid', money(profile.summary.paid), 'Voucher total', 'payments')}
        ${metric('Balance', money(profile.summary.balance), 'Open payable', 'finance')}
        ${metric('Documents', profile.summary.documents, 'Compliance files', 'documents')}
        ${metric('Work Orders', profile.summary.workOrders, 'Assigned scope', 'workOrders')}
      </section>
    </section>
  `;
  viewEl.insertAdjacentHTML('afterbegin', html);
  // No rebinding required because clicks are handled by event delegation on viewEl
}

function captureLocation() {
  if (!navigator.geolocation) {
    showToast('Geolocation is not available in this browser', true);
    return;
  }
  navigator.geolocation.getCurrentPosition((position) => {
    showToast(`Location captured: ${position.coords.latitude.toFixed(5)}, ${position.coords.longitude.toFixed(5)}`);
  }, () => showToast('Unable to capture location', true));
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
}

function queueOfflineMeasurement(data) {
  const queue = JSON.parse(storage.getItem('offlineMeasurementQueue') || '[]');
  queue.push({ data, queuedAt: new Date().toISOString() });
  storage.setItem('offlineMeasurementQueue', JSON.stringify(queue));
}

async function flushOfflineMeasurements() {
  const queue = JSON.parse(storage.getItem('offlineMeasurementQueue') || '[]');
  if (!queue.length) {
    showToast('Offline queue is empty');
    return;
  }
  for (const item of queue) {
    const workOrder = state.data.workOrders.find((record) => record.id === item.data.workOrderId);
    const firstBoq = (workOrder?.boqItems || [])[0];
    if (!workOrder || !firstBoq) {
      continue;
    }
    const mb = await api.post('/api/v1/measurement-books', {
      projectId: workOrder.projectId,
      subcontractorId: workOrder.subcontractorId,
      workOrderId: workOrder.id,
      measurementDate: item.data.measurementDate,
      remarks: item.data.remarks,
      items: [{
        itemCode: firstBoq.itemCode,
        completedQuantity: number(item.data.completedQuantity),
        unit: firstBoq.unit,
        progressPercent: number(item.data.progressPercent),
        latitude: item.data.latitude ? number(item.data.latitude) : null,
        longitude: item.data.longitude ? number(item.data.longitude) : null,
        photoIds: item.data.photoIds ? item.data.photoIds.split(',').map((entry) => entry.trim()).filter(Boolean) : [],
      }],
    });
    await api.post(`/api/v1/measurement-books/${mb.id}/submit`, {});
  }
  storage.removeItem('offlineMeasurementQueue');
  showToast(`${queue.length} offline measurement(s) synced`);
  invalidate('measurementBooks');
  await refresh();
}

function decorateShellIcons() {
  document.querySelectorAll('.nav-link').forEach((button) => {
    const code = button.querySelector('.nav-code');
    if (code && icons[button.dataset.view]) {
      code.innerHTML = icons[button.dataset.view];
    }
  });
  [
    ['#refreshButton', 'refresh', 'Refresh'],
    ['#accountButton', 'account', 'Account'],
    ['#logoutButton', 'logout', 'Logout'],
  ].forEach(([selector, iconName, label]) => {
    const button = document.querySelector(selector);
    if (button) {
      button.innerHTML = `<span class="button-icon" aria-hidden="true">${icons[iconName]}</span><span>${label}</span>`;
    }
  });
  decorateThemeButton();
}

function decorateThemeButton() {
  const button = document.querySelector('#themeButton');
  if (!button) return;
  const isDark = document.body.classList.contains('dark');
  button.setAttribute('aria-pressed', isDark ? 'true' : 'false');
  button.innerHTML = `<span class="button-icon" aria-hidden="true">${isDark ? icons.light : icons.dark}</span><span>${isDark ? 'Light' : 'Dark'}</span>`;
}

function applyInitialTheme() {
  const stored = storage.getItem('theme');
  if (stored === 'dark') {
    document.body.classList.add('dark');
  } else if (!stored && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    document.body.classList.add('dark');
  }
  decorateThemeButton();
}

function toggleTheme() {
  const dark = document.body.classList.toggle('dark');
  storage.setItem('theme', dark ? 'dark' : 'light');
  decorateThemeButton();
}

function closeSidebar() {
  if (sidebarEl) {
    sidebarEl.classList.remove('open');
  }
  if (navToggle) {
    navToggle.setAttribute('aria-expanded', 'false');
  }
}

function exportCsv(fileName, rows) {
  const values = rows.length ? Object.keys(rows[0]) : [];
  const csv = [
    values.join(','),
    ...rows.map((row) => values.map((key) => JSON.stringify(row[key] ?? '')).join(',')),
  ].join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

// ---------- Modal helpers ----------
function openPromptModal(title, opts = {}) {
  const { label = 'Enter value', defaultValue = '', multiline = false, required = false, confirmLabel = 'Confirm', cancelLabel = 'Cancel' } = opts;
  return new Promise((resolve) => {
    const id = `modal-input-${Date.now()}`;
    const fieldHtml = multiline
      ? `<textarea id="${id}" rows="6" style="width:100%;border:1px solid var(--line);border-radius:8px;padding:9px 11px;background:var(--panel);color:var(--text);font:inherit"></textarea>`
      : `<input id="${id}" type="text" style="width:100%;border:1px solid var(--line);border-radius:8px;min-height:40px;padding:9px 11px;background:var(--panel);color:var(--text)">`;
    modalRoot.innerHTML = `
      <div class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div class="modal-panel">
          <h2 id="modal-title">${escapeHtml(title)}</h2>
          <div class="field" style="margin-top:10px">
            <label for="${id}">${escapeHtml(label)}</label>
            ${fieldHtml}
          </div>
          <div class="modal-actions">
            <button class="secondary" type="button" data-modal-action="cancel">${escapeHtml(cancelLabel)}</button>
            <button class="primary" type="button" data-modal-action="confirm">${escapeHtml(confirmLabel)}</button>
          </div>
        </div>
      </div>
    `;
    const field = modalRoot.querySelector(`#${id}`);
    field.value = defaultValue;
    field.focus();
    const close = (result) => {
      modalRoot.innerHTML = '';
      resolve(result);
    };
    modalRoot.querySelector('[data-modal-action="cancel"]').addEventListener('click', () => close(null));
    modalRoot.querySelector('[data-modal-action="confirm"]').addEventListener('click', () => {
      const value = field.value.trim();
      if (required && !value) {
        field.focus();
        return;
      }
      close(value);
    });
    modalRoot.querySelector('.modal-backdrop').addEventListener('click', (event) => {
      if (event.target === event.currentTarget) close(null);
    });
    document.addEventListener('keydown', function onEsc(e) {
      if (e.key === 'Escape') {
        document.removeEventListener('keydown', onEsc);
        close(null);
      }
    });
  });
}

function openConfirmModal(message, confirmLabel = 'Confirm', destructive = false) {
  return new Promise((resolve) => {
    modalRoot.innerHTML = `
      <div class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div class="modal-panel">
          <h2 id="modal-title">Please confirm</h2>
          <p>${escapeHtml(message)}</p>
          <div class="modal-actions">
            <button class="secondary" type="button" data-modal-action="cancel">Cancel</button>
            <button class="${destructive ? 'danger' : 'primary'}" type="button" data-modal-action="confirm">${escapeHtml(confirmLabel)}</button>
          </div>
        </div>
      </div>
    `;
    const close = (result) => {
      modalRoot.innerHTML = '';
      resolve(result);
    };
    modalRoot.querySelector('[data-modal-action="cancel"]').addEventListener('click', () => close(false));
    modalRoot.querySelector('[data-modal-action="confirm"]').addEventListener('click', () => close(true));
    modalRoot.querySelector('[data-modal-action="confirm"]').focus();
    modalRoot.querySelector('.modal-backdrop').addEventListener('click', (event) => {
      if (event.target === event.currentTarget) close(false);
    });
    document.addEventListener('keydown', function onEsc(e) {
      if (e.key === 'Escape') {
        document.removeEventListener('keydown', onEsc);
        close(false);
      }
    });
  });
}

// ---------- Sidebar / shortcuts / online / cmdk ----------

function applySidebarPref() {
  if (storage.getItem('sidebarCollapsed') === '1') {
    appEl.classList.add('collapsed');
    if (sidebarToggle) sidebarToggle.setAttribute('aria-label', 'Expand sidebar');
  }
}

function applyCmdkKeyHint() {
  if (!cmdkKeyEl) return;
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || '');
  cmdkKeyEl.textContent = isMac ? '⌘ K' : 'Ctrl K';
}

function setupOnlineIndicator() {
  if (!onlinePillEl) return;
  const update = () => {
    const online = navigator.onLine;
    onlinePillEl.classList.toggle('offline', !online);
    onlinePillEl.querySelector('span').textContent = online ? 'Online' : 'Offline';
  };
  update();
  window.addEventListener('online', () => {
    update();
    showToast('Back online');
  });
  window.addEventListener('offline', () => {
    update();
    showToast('You are offline. Changes will queue where possible.', true);
  });
}

function setupGlobalShortcuts() {
  document.addEventListener('keydown', (event) => {
    // Ignore if focus is inside an editable field (except for cmd+k)
    const target = event.target;
    const inEditable = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      openCommandPalette();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key === '\\') {
      event.preventDefault();
      if (appEl && window.innerWidth > 980) {
        appEl.classList.toggle('collapsed');
        storage.setItem('sidebarCollapsed', appEl.classList.contains('collapsed') ? '1' : '0');
      }
      return;
    }
    if (inEditable) return;
    if (event.key === 'r' || event.key === 'R') {
      event.preventDefault();
      refresh(true);
    }
    if (event.key === '?') {
      event.preventDefault();
      openHelpModal();
    }
  });
}

function openHelpModal() {
  modalRoot.innerHTML = `
    <div class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-panel">
        <h2 id="modal-title">Keyboard shortcuts</h2>
        <div class="grid" style="gap:6px;font-size:13px">
          <div><kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>K</kbd> — Open command palette</div>
          <div><kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>\\</kbd> — Toggle sidebar</div>
          <div><kbd>R</kbd> — Refresh current view</div>
          <div><kbd>?</kbd> — Show this help</div>
          <div><kbd>Esc</kbd> — Close modal/menu</div>
        </div>
        <div class="modal-actions">
          <button class="primary" type="button" data-modal-action="confirm">Got it</button>
        </div>
      </div>
    </div>
  `;
  const close = () => { modalRoot.innerHTML = ''; };
  modalRoot.querySelector('[data-modal-action="confirm"]').addEventListener('click', close);
  modalRoot.querySelector('.modal-backdrop').addEventListener('click', (e) => { if (e.target === e.currentTarget) close(); });
  document.addEventListener('keydown', function onEsc(e) {
    if (e.key === 'Escape') { document.removeEventListener('keydown', onEsc); close(); }
  });
}

function commandPaletteItems() {
  const items = [];
  Object.entries(titles).forEach(([view, label]) => {
    if (view === 'account' && !state.user) return;
    items.push({
      type: 'navigate',
      view,
      label,
      hint: 'Go to',
      section: 'Navigate',
      keywords: `${label} ${view}`,
    });
  });
  items.push({ type: 'action', section: 'Actions', label: 'Refresh data', hint: 'R', run: () => refresh(true), keywords: 'refresh reload' });
  items.push({ type: 'action', section: 'Actions', label: 'Toggle theme', hint: 'Theme', run: () => toggleTheme(), keywords: 'theme dark light' });
  items.push({ type: 'action', section: 'Actions', label: 'Toggle sidebar', hint: 'Ctrl \\', run: () => {
    if (window.innerWidth > 980) {
      appEl.classList.toggle('collapsed');
      storage.setItem('sidebarCollapsed', appEl.classList.contains('collapsed') ? '1' : '0');
    } else {
      sidebarEl.classList.toggle('open');
    }
  }, keywords: 'sidebar collapse menu' });
  items.push({ type: 'action', section: 'Actions', label: 'Sign out', hint: 'Logout', run: () => document.querySelector('#logoutButton').click(), keywords: 'logout sign out exit' });
  items.push({ type: 'action', section: 'Help', label: 'Keyboard shortcuts', hint: '?', run: () => openHelpModal(), keywords: 'help shortcuts keyboard' });
  return items;
}

let cmdkSelected = 0;
let cmdkVisibleItems = [];

function openCommandPalette() {
  if (!state.user) return;
  cmdkSelected = 0;
  cmdkRoot.innerHTML = `
    <div class="cmdk-backdrop" role="dialog" aria-modal="true" aria-label="Command palette">
      <div class="cmdk-panel">
        <div class="cmdk-search">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M10 2a8 8 0 1 1-5.3 14L1 19.8 2.2 21l3.8-3.7A8 8 0 0 1 10 2Zm0 2a6 6 0 1 0 0 12 6 6 0 0 0 0-12Z"/></svg>
          <input id="cmdkInput" type="text" placeholder="Type to search views and actions…" autocomplete="off">
          <span class="cmdk-key">Esc</span>
        </div>
        <div id="cmdkList" class="cmdk-list" role="listbox"></div>
      </div>
    </div>
  `;
  const input = cmdkRoot.querySelector('#cmdkInput');
  const listEl = cmdkRoot.querySelector('#cmdkList');
  const backdrop = cmdkRoot.querySelector('.cmdk-backdrop');
  const close = () => { cmdkRoot.innerHTML = ''; document.removeEventListener('keydown', onKey); };
  const renderItems = () => {
    const query = input.value.trim().toLowerCase();
    const all = commandPaletteItems();
    const items = query
      ? all.filter((item) => item.label.toLowerCase().includes(query) || (item.keywords || '').toLowerCase().includes(query))
      : all;
    cmdkVisibleItems = items;
    if (cmdkSelected >= items.length) cmdkSelected = 0;
    if (!items.length) {
      listEl.innerHTML = `<div class="cmdk-empty">No matches for "${escapeHtml(query)}"</div>`;
      return;
    }
    const grouped = {};
    items.forEach((item, index) => {
      grouped[item.section] = grouped[item.section] || [];
      grouped[item.section].push({ item, index });
    });
    listEl.innerHTML = Object.entries(grouped).map(([section, entries]) => `
      <div class="cmdk-section-label">${escapeHtml(section)}</div>
      ${entries.map(({ item, index }) => {
        const iconHtml = item.type === 'navigate' ? (icons[item.view] || icons.dashboard) : (icons.refresh);
        return `<button class="cmdk-item" type="button" role="option" data-cmdk-index="${index}" aria-selected="${index === cmdkSelected}">
          <span class="nav-code" aria-hidden="true">${iconHtml}</span>
          <span>${escapeHtml(item.label)}</span>
          <span class="cmdk-hint">${escapeHtml(item.hint || '')}</span>
        </button>`;
      }).join('')}
    `).join('');
    listEl.querySelectorAll('.cmdk-item').forEach((el) => {
      el.addEventListener('mouseenter', () => {
        cmdkSelected = Number(el.dataset.cmdkIndex);
        updateSelection();
      });
      el.addEventListener('click', () => runSelected());
    });
  };
  const updateSelection = () => {
    listEl.querySelectorAll('.cmdk-item').forEach((el) => {
      const isSel = Number(el.dataset.cmdkIndex) === cmdkSelected;
      el.setAttribute('aria-selected', isSel ? 'true' : 'false');
      if (isSel) el.scrollIntoView({ block: 'nearest' });
    });
  };
  const runSelected = () => {
    const item = cmdkVisibleItems[cmdkSelected];
    if (!item) return;
    close();
    if (item.type === 'navigate') {
      setView(item.view);
    } else if (item.run) {
      item.run();
    }
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); cmdkSelected = Math.min(cmdkVisibleItems.length - 1, cmdkSelected + 1); updateSelection(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); cmdkSelected = Math.max(0, cmdkSelected - 1); updateSelection(); }
    if (e.key === 'Enter') { e.preventDefault(); runSelected(); }
  };
  input.addEventListener('input', renderItems);
  document.addEventListener('keydown', onKey);
  backdrop.addEventListener('click', (e) => { if (e.target === e.currentTarget) close(); });
  renderItems();
  input.focus();
}

// Boot
refresh();
