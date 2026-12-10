/**
 * Admin Control Panel & Request Tracking Module
 * Full admin dashboard: stats, request tracker, user manager, inventory overview, audit logs.
 */
import { api } from './api.js';
import { showToast } from './app.js';

// ── STATUS & BADGE HELPERS ──────────────────────────────
const STATUS_CONFIG = {
  PENDING:              { label: 'Pending',           color: '#d97706', bg: '#fef3c7', border: '#fde68a', icon: '⏳' },
  VERIFIED:             { label: 'Verified',          color: '#2563eb', bg: '#dbeafe', border: '#bfdbfe', icon: '🔵' },
  INVENTORY_CHECKING:   { label: 'Checking Stock',    color: '#7c3aed', bg: '#ede9fe', border: '#c4b5fd', icon: '🔍' },
  PARTIALLY_FULFILLED:  { label: 'Partial Fill',      color: '#d97706', bg: '#fef3c7', border: '#fde68a', icon: '⚡' },
  DONOR_MATCHING:       { label: 'Matching Donors',   color: '#059669', bg: '#ecfdf5', border: '#a7f3d0', icon: '🔗' },
  FULFILLED:            { label: 'Fulfilled',         color: '#059669', bg: '#d1fae5', border: '#6ee7b7', icon: '✅' },
  CANCELLED:            { label: 'Cancelled',         color: '#6b7280', bg: '#f3f4f6', border: '#d1d5db', icon: '❌' },
  EXPIRED:              { label: 'Expired',           color: '#9ca3af', bg: '#f9fafb', border: '#e5e7eb', icon: '⌛' },
};

const URGENCY_CONFIG = {
  EMERGENCY: { label: 'EMERGENCY', color: '#dc2626', bg: '#fee2e2', icon: '🚨' },
  URGENT:    { label: 'URGENT',    color: '#d97706', bg: '#fef3c7', icon: '⚠️'  },
  ROUTINE:   { label: 'ROUTINE',   color: '#2563eb', bg: '#dbeafe', icon: 'ℹ️'  },
};

const ROLE_CONFIG = {
  ADMIN:            { label: 'Admin',            color: '#7c3aed', bg: '#ede9fe' },
  HOSPITAL_STAFF:   { label: 'Hospital Staff',   color: '#2563eb', bg: '#dbeafe' },
  BLOOD_BANK_STAFF: { label: 'Blood Bank Staff', color: '#059669', bg: '#ecfdf5' },
  DONOR:            { label: 'Donor',            color: '#d97706', bg: '#fef3c7' },
  PATIENT:          { label: 'Patient',          color: '#dc2626', bg: '#fee2e2' },
};

function statusBadge(status) {
  const cfg = STATUS_CONFIG[status] || { label: status, color: '#6b7280', bg: '#f3f4f6', icon: '•' };
  return `<span style="display:inline-flex;align-items:center;gap:5px;padding:3px 10px;border-radius:9999px;font-size:0.75rem;font-weight:700;background:${cfg.bg};color:${cfg.color};">${cfg.icon} ${cfg.label}</span>`;
}

function urgencyBadge(urgency) {
  const cfg = URGENCY_CONFIG[urgency] || { label: urgency, color: '#6b7280', bg: '#f3f4f6', icon: '' };
  return `<span style="display:inline-flex;align-items:center;gap:5px;padding:3px 10px;border-radius:9999px;font-size:0.75rem;font-weight:700;background:${cfg.bg};color:${cfg.color};">${cfg.icon} ${cfg.label}</span>`;
}

function roleBadge(role) {
  const cfg = ROLE_CONFIG[role] || { label: role, color: '#6b7280', bg: '#f3f4f6' };
  return `<span style="display:inline-flex;padding:2px 8px;border-radius:9999px;font-size:0.72rem;font-weight:700;background:${cfg.bg};color:${cfg.color};">${cfg.label}</span>`;
}

function bloodGroupBadge(bg) {
  return `<span style="display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;border-radius:8px;background:#fee2e2;color:#991b1b;font-size:0.95rem;font-weight:800;">${bg}</span>`;
}

function ago(ts) {
  if (!ts) return '-';
  const ms = Date.now() - new Date(ts).getTime();
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function fmtDate(ts) {
  if (!ts) return '-';
  return new Date(ts).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' });
}

// ══════════════════════════════════════════════════════
// MAIN ADMIN DASHBOARD RENDERER
// ══════════════════════════════════════════════════════
export async function renderAdminDashboard(container) {
  container.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:24px;flex-wrap:wrap;gap:12px;">
      <div>
        <h2 style="font-size:1.6rem;font-weight:800;margin-bottom:4px;">⚙️ Admin Control Centre</h2>
        <p style="color:var(--text-muted);font-size:0.92rem;">Full-platform visibility — requests, users, inventory, and audit trail.</p>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <button class="btn btn-primary btn-sm" id="adminRefreshBtn">🔄 Refresh</button>
        <button class="btn btn-secondary btn-sm" id="adminCreateStaffBtn">👤 + Staff Account</button>
      </div>
    </div>

    <!-- Tab Navigation -->
    <div class="tabs" id="adminTabs">
      <button class="tab-btn active" data-admin-tab="tracker">📋 Request Tracker</button>
      <button class="tab-btn" data-admin-tab="users">👥 User Management</button>
      <button class="tab-btn" data-admin-tab="inventory">🩸 Inventory Overview</button>
      <button class="tab-btn" data-admin-tab="stats">📊 Platform Stats</button>
      <button class="tab-btn" data-admin-tab="audit">🔐 Audit Logs</button>
    </div>

    <div id="adminTabContent">
      <div style="text-align:center;padding:40px;color:var(--text-muted);">Loading...</div>
    </div>
  `;

  // Tab wiring
  document.querySelectorAll('#adminTabs [data-admin-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#adminTabs [data-admin-tab]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      loadAdminTab(btn.getAttribute('data-admin-tab'));
    });
  });

  document.getElementById('adminRefreshBtn')?.addEventListener('click', () => {
    const active = document.querySelector('#adminTabs [data-admin-tab].active');
    if (active) loadAdminTab(active.getAttribute('data-admin-tab'));
  });

  document.getElementById('adminCreateStaffBtn')?.addEventListener('click', () => showStaffModal());

  // Load default tab
  loadAdminTab('tracker');
}

async function loadAdminTab(tab) {
  const content = document.getElementById('adminTabContent');
  if (!content) return;
  content.innerHTML = `<div style="text-align:center;padding:40px;color:var(--text-muted);">Loading ${tab}...</div>`;
  try {
    switch (tab) {
      case 'tracker':   await renderRequestTracker(content); break;
      case 'users':     await renderUserManagement(content); break;
      case 'inventory': await renderInventoryOverview(content); break;
      case 'stats':     await renderPlatformStats(content); break;
      case 'audit':     await renderAuditLogs(content); break;
    }
  } catch (err) {
    content.innerHTML = `<div class="card" style="color:var(--danger);padding:24px;"><strong>Error loading ${tab}:</strong> ${err.message}</div>`;
  }
}

// ══════════════════════════════════════════════════════
// TAB 1: REQUEST TRACKER
// ══════════════════════════════════════════════════════
async function renderRequestTracker(container) {
  const requests = await api.get('/admin/requests');

  // Filter state
  let filterStatus = 'ALL';
  let filterUrgency = 'ALL';
  let filterSearch = '';

  function getFiltered() {
    return requests.filter(r => {
      if (filterStatus !== 'ALL' && r.status !== filterStatus) return false;
      if (filterUrgency !== 'ALL' && r.urgency !== filterUrgency) return false;
      if (filterSearch) {
        const q = filterSearch.toLowerCase();
        if (!r.id.toLowerCase().includes(q) &&
            !(r.patientName || '').toLowerCase().includes(q) &&
            !(r.bloodGroup || '').toLowerCase().includes(q) &&
            !(r.hospital?.name || '').toLowerCase().includes(q) &&
            !(r.requester?.fullName || '').toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }

  function renderTable() {
    const filtered = getFiltered();
    const tbody = document.getElementById('requestsTbody');
    if (!tbody) return;

    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;padding:32px;color:var(--text-muted);">No requests match the current filters</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered.map(r => {
      const invPct = r.requiredUnits > 0 ? Math.round((r.inventoryUnits / r.requiredUnits) * 100) : 0;
      const hospital = r.hospital?.name || '-';
      const requester = r.requester?.fullName || 'Unknown';

      return `
        <tr style="cursor:pointer;" onclick="window.openRequestDetail('${r.id}')">
          <td>
            <div style="display:flex;align-items:center;gap:8px;">
              ${bloodGroupBadge(r.bloodGroup)}
              <div>
                <div style="font-weight:700;font-size:0.95rem;">${r.bloodGroup}</div>
                <div style="font-size:0.76rem;color:var(--text-muted);">${r.componentType.replace(/_/g,' ')}</div>
              </div>
            </div>
          </td>
          <td>${urgencyBadge(r.urgency)}</td>
          <td>${statusBadge(r.status)}</td>
          <td>
            <div style="font-size:0.9rem;">
              <strong>${r.inventoryUnits}</strong>/<span style="color:var(--text-muted);">${r.requiredUnits}</span> units
            </div>
            <div style="margin-top:4px;background:#e2e8f0;border-radius:9999px;height:6px;overflow:hidden;">
              <div style="background:${invPct >= 100 ? 'var(--success)' : invPct > 50 ? 'var(--warning)' : 'var(--danger)'};width:${Math.min(invPct,100)}%;height:100%;border-radius:9999px;"></div>
            </div>
          </td>
          <td style="font-size:0.88rem;">${hospital}</td>
          <td style="font-size:0.88rem;">${requester}</td>
          <td style="font-size:0.82rem;color:var(--text-muted);">${fmtDate(r.createdAt)}</td>
          <td style="font-size:0.82rem;color:var(--text-muted);">${ago(r.updatedAt)}</td>
          <td>
            <button class="btn btn-secondary btn-sm" onclick="event.stopPropagation();window.openRequestDetail('${r.id}')">View</button>
          </td>
        </tr>
      `;
    }).join('');
  }

  container.innerHTML = `
    <!-- Filter Bar -->
    <div class="card" style="margin-bottom:16px;padding:16px 20px;">
      <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;">
        <div style="flex:1;min-width:200px;">
          <input type="text" id="reqSearch" placeholder="Search by ID, patient, blood group, hospital…" style="margin:0;" />
        </div>
        <select id="reqStatusFilter" style="width:auto;margin:0;">
          <option value="ALL">All Statuses</option>
          ${Object.entries(STATUS_CONFIG).map(([k, v]) => `<option value="${k}">${v.icon} ${v.label}</option>`).join('')}
        </select>
        <select id="reqUrgencyFilter" style="width:auto;margin:0;">
          <option value="ALL">All Urgencies</option>
          ${Object.entries(URGENCY_CONFIG).map(([k, v]) => `<option value="${k}">${v.icon} ${v.label}</option>`).join('')}
        </select>
        <div style="color:var(--text-muted);font-size:0.88rem;white-space:nowrap;">
          <strong id="reqCount">${requests.length}</strong> requests total
        </div>
      </div>
    </div>

    <!-- Summary Chips -->
    <div style="display:flex;flex-wrap:wrap;gap:10px;margin-bottom:20px;">
      ${Object.entries(STATUS_CONFIG).map(([status, cfg]) => {
        const count = requests.filter(r => r.status === status).length;
        if (count === 0) return '';
        return `
          <div style="display:flex;align-items:center;gap:6px;padding:6px 14px;background:${cfg.bg};border-radius:9999px;cursor:pointer;border:1px solid ${cfg.border};"
               onclick="document.getElementById('reqStatusFilter').value='${status}';document.getElementById('reqStatusFilter').dispatchEvent(new Event('change'));">
            <span>${cfg.icon}</span>
            <span style="font-size:0.82rem;font-weight:700;color:${cfg.color};">${cfg.label}: ${count}</span>
          </div>
        `;
      }).join('')}
    </div>

    <!-- Data Table -->
    <div class="card" style="padding:0;overflow:hidden;">
      <div class="table-responsive">
        <table>
          <thead>
            <tr>
              <th>Blood Group</th>
              <th>Urgency</th>
              <th>Status</th>
              <th>Fulfillment</th>
              <th>Hospital</th>
              <th>Requester</th>
              <th>Created</th>
              <th>Updated</th>
              <th></th>
            </tr>
          </thead>
          <tbody id="requestsTbody"></tbody>
        </table>
      </div>
    </div>
  `;

  // Filter event handlers
  document.getElementById('reqSearch')?.addEventListener('input', e => {
    filterSearch = e.target.value;
    document.getElementById('reqCount').textContent = getFiltered().length;
    renderTable();
  });
  document.getElementById('reqStatusFilter')?.addEventListener('change', e => {
    filterStatus = e.target.value;
    document.getElementById('reqCount').textContent = getFiltered().length;
    renderTable();
  });
  document.getElementById('reqUrgencyFilter')?.addEventListener('change', e => {
    filterUrgency = e.target.value;
    document.getElementById('reqCount').textContent = getFiltered().length;
    renderTable();
  });

  renderTable();

  // Global: open request detail modal
  window.openRequestDetail = async (requestId) => {
    const detail = await api.get(`/admin/requests/${requestId}/detail`).catch(e => null);
    if (!detail) {
      showToast('Failed to load request detail', 'error');
      return;
    }
    showRequestDetailModal(detail);
  };
}

function showRequestDetailModal(r) {
  const hospital = r.hospital?.name || 'Unknown Hospital';
  const requester = r.requester?.fullName || 'Unknown Requester';
  const invPct = r.requiredUnits > 0 ? Math.round((r.inventoryUnits / r.requiredUnits) * 100) : 0;
  const donorPct = r.requiredUnits > 0 ? Math.round(((r.requiredUnits - r.donorUnitsRequired - r.inventoryUnits) / r.requiredUnits) * 100) : 0;

  const matchRows = (r.matches || []).map(m => `
    <tr>
      <td>${m.status}</td>
      <td>~${m.distanceKm ?? '-'} km</td>
      <td>${Math.round((m.rankScore || 0) * 100)}%</td>
      <td style="font-size:0.8rem;color:var(--text-muted);">${fmtDate(m.createdAt)}</td>
    </tr>
  `).join('') || `<tr><td colspan="4" style="text-align:center;color:var(--text-muted);padding:16px;">No donor matches yet</td></tr>`;

  const html = `
    <!-- Status Header -->
    <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:20px;padding-bottom:16px;border-bottom:1px solid var(--border);">
      <div>
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;">
          ${bloodGroupBadge(r.bloodGroup)}
          <div>
            <div style="font-size:1.3rem;font-weight:800;">${r.bloodGroup} — ${r.componentType.replace(/_/g,' ')}</div>
            <div style="font-size:0.82rem;color:var(--text-muted);">ID: ${r.id}</div>
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${urgencyBadge(r.urgency)} ${statusBadge(r.status)}
        </div>
      </div>
      <div style="text-align:right;">
        <div style="font-size:0.82rem;color:var(--text-muted);">Created: ${fmtDate(r.createdAt)}</div>
        <div style="font-size:0.82rem;color:var(--text-muted);">Updated: ${fmtDate(r.updatedAt)}</div>
      </div>
    </div>

    <!-- Fulfillment Progress -->
    <div style="margin-bottom:20px;">
      <div style="display:flex;justify-content:space-between;font-size:0.9rem;font-weight:600;margin-bottom:6px;">
        <span>Fulfillment Progress</span>
        <span>${r.inventoryUnits} of ${r.requiredUnits} units secured</span>
      </div>
      <div style="background:#e2e8f0;border-radius:9999px;height:14px;overflow:hidden;display:flex;">
        <div style="background:var(--success);width:${invPct}%;transition:width 0.4s;" title="Blood Bank: ${r.inventoryUnits} units"></div>
        <div style="background:var(--warning);width:${Math.max(0,donorPct)}%;transition:width 0.4s;" title="Donor fulfilled"></div>
      </div>
      <div style="display:flex;gap:16px;margin-top:8px;font-size:0.82rem;">
        <span style="color:var(--success);">🟢 Blood Bank: ${r.inventoryUnits} units</span>
        <span style="color:var(--warning);">🟡 Donors: ${r.requiredUnits - r.donorUnitsRequired - r.inventoryUnits > 0 ? r.requiredUnits - r.donorUnitsRequired - r.inventoryUnits : 0} units</span>
        <span style="color:var(--danger);">🔴 Shortage: ${r.donorUnitsRequired} units</span>
      </div>
    </div>

    <!-- Detail Grid -->
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:20px;">
      <div>
        <div style="font-size:0.8rem;color:var(--text-muted);font-weight:600;margin-bottom:4px;">PATIENT</div>
        <div style="font-weight:600;">${r.patientName || 'Confidential / Anonymous'}</div>
      </div>
      <div>
        <div style="font-size:0.8rem;color:var(--text-muted);font-weight:600;margin-bottom:4px;">REQUESTER</div>
        <div style="font-weight:600;">${requester}</div>
      </div>
      <div>
        <div style="font-size:0.8rem;color:var(--text-muted);font-weight:600;margin-bottom:4px;">HOSPITAL</div>
        <div style="font-weight:600;">${hospital}</div>
      </div>
      <div>
        <div style="font-size:0.8rem;color:var(--text-muted);font-weight:600;margin-bottom:4px;">REQUIRED UNITS</div>
        <div style="font-weight:600;">${r.requiredUnits} units</div>
      </div>
      ${r.notes ? `
        <div style="grid-column:1/-1;">
          <div style="font-size:0.8rem;color:var(--text-muted);font-weight:600;margin-bottom:4px;">CLINICAL NOTES</div>
          <div style="background:var(--surface-alt);padding:10px;border-radius:6px;font-size:0.9rem;">${r.notes}</div>
        </div>
      ` : ''}
    </div>

    <!-- Donor Matches Table -->
    <div>
      <div style="font-size:1rem;font-weight:700;margin-bottom:10px;">
        Donor Match Candidates (${r.matchCount || 0} total · ${r.acceptedMatches || 0} accepted · ${r.donatedMatches || 0} donated)
      </div>
      <div class="table-responsive">
        <table>
          <thead><tr><th>Status</th><th>Distance</th><th>Rank Score</th><th>Notified</th></tr></thead>
          <tbody>${matchRows}</tbody>
        </table>
      </div>
    </div>

    <!-- Admin Actions -->
    <div style="margin-top:20px;padding-top:16px;border-top:1px solid var(--border);display:flex;gap:10px;flex-wrap:wrap;">
      ${['PENDING','VERIFIED','PARTIALLY_FULFILLED','DONOR_MATCHING'].includes(r.status) ? `
        <button class="btn btn-danger btn-sm" onclick="window.adminCancelRequest('${r.id}')">🚫 Cancel Request</button>
      ` : ''}
      <button class="btn btn-secondary btn-sm" onclick="document.getElementById('appModal')?.remove();">Close</button>
    </div>
  `;

  showAdminModal(`Request Detail — ${r.bloodGroup} ${r.urgency}`, html);
}

function showAdminModal(title, body) {
  const existing = document.getElementById('appModal');
  if (existing) existing.remove();
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'appModal';
  overlay.innerHTML = `
    <div class="modal" style="max-width:720px;">
      <div class="modal-header">
        <h3 style="font-size:1.1rem;">${title}</h3>
        <button class="close-btn" onclick="document.getElementById('appModal').remove()">&times;</button>
      </div>
      <div class="modal-body">${body}</div>
    </div>
  `;
  document.body.appendChild(overlay);
  overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
}

window.adminCancelRequest = async function(requestId) {
  if (!confirm('Cancel this request? Reserved inventory will be released.')) return;
  try {
    await api.patch(`/requests/${requestId}/cancel`);
    showToast('Request cancelled and inventory released.', 'success');
    document.getElementById('appModal')?.remove();
    loadAdminTab('tracker');
  } catch (err) {
    showToast(`Cancel failed: ${err.message}`, 'error');
  }
};

// ══════════════════════════════════════════════════════
// TAB 2: USER MANAGEMENT
// ══════════════════════════════════════════════════════
async function renderUserManagement(container) {
  const users = await api.get('/admin/users');

  let filterRole = 'ALL';
  let filterSearch = '';

  function getFiltered() {
    return users.filter(u => {
      if (filterRole !== 'ALL' && u.role !== filterRole) return false;
      if (filterSearch) {
        const q = filterSearch.toLowerCase();
        if (!u.fullName.toLowerCase().includes(q) && !u.email.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }

  function renderUserRows() {
    const tbody = document.getElementById('usersTbody');
    if (!tbody) return;
    const filtered = getFiltered();
    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:24px;color:var(--text-muted);">No users match filters</td></tr>`;
      return;
    }
    tbody.innerHTML = filtered.map(u => `
      <tr>
        <td>
          <div style="font-weight:700;">${u.fullName}</div>
          <div style="font-size:0.8rem;color:var(--text-muted);">${u.email}</div>
          ${u.phone ? `<div style="font-size:0.78rem;color:var(--text-muted);">${u.phone}</div>` : ''}
        </td>
        <td>${roleBadge(u.role)}</td>
        <td>
          <span style="display:inline-flex;align-items:center;gap:5px;padding:3px 10px;border-radius:9999px;font-size:0.75rem;font-weight:700;background:${u.isActive ? '#d1fae5' : '#f3f4f6'};color:${u.isActive ? '#065f46' : '#6b7280'};">
            ${u.isActive ? '🟢 Active' : '⚫ Inactive'}
          </span>
        </td>
        <td>
          <span style="display:inline-flex;padding:2px 8px;border-radius:9999px;font-size:0.72rem;font-weight:700;background:${u.isVerified ? '#dbeafe' : '#fef9c3'};color:${u.isVerified ? '#1e40af' : '#92400e'};">
            ${u.isVerified ? 'Verified' : 'Unverified'}
          </span>
        </td>
        <td style="font-size:0.82rem;color:var(--text-muted);">${fmtDate(u.createdAt)}</td>
        <td>
          ${u.role !== 'ADMIN' ? `
            <button class="btn btn-sm" style="background:${u.isActive ? '#fee2e2' : '#d1fae5'};color:${u.isActive ? '#dc2626' : '#059669'};border:none;"
                    onclick="window.adminToggleUser('${u.id}', ${u.isActive})">
              ${u.isActive ? '🚫 Deactivate' : '✅ Activate'}
            </button>
          ` : '<span style="font-size:0.8rem;color:var(--text-muted);">Protected</span>'}
        </td>
      </tr>
    `).join('');
  }

  // Role counts
  const roleCounts = {};
  users.forEach(u => { roleCounts[u.role] = (roleCounts[u.role] || 0) + 1; });

  container.innerHTML = `
    <!-- Role Summary Chips -->
    <div style="display:flex;flex-wrap:wrap;gap:10px;margin-bottom:20px;">
      ${Object.entries(ROLE_CONFIG).map(([role, cfg]) => {
        const count = roleCounts[role] || 0;
        return `
          <div style="display:flex;align-items:center;gap:6px;padding:6px 14px;background:${cfg.bg};border-radius:9999px;cursor:pointer;"
               onclick="document.getElementById('userRoleFilter').value='${role}';document.getElementById('userRoleFilter').dispatchEvent(new Event('change'));">
            <span style="font-size:0.82rem;font-weight:700;color:${cfg.color};">${cfg.label}: ${count}</span>
          </div>
        `;
      }).join('')}
    </div>

    <!-- Filter Bar -->
    <div class="card" style="margin-bottom:16px;padding:16px 20px;">
      <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;">
        <div style="flex:1;min-width:200px;">
          <input type="text" id="userSearch" placeholder="Search by name or email…" style="margin:0;" />
        </div>
        <select id="userRoleFilter" style="width:auto;margin:0;">
          <option value="ALL">All Roles</option>
          ${Object.entries(ROLE_CONFIG).map(([role, cfg]) => `<option value="${role}">${cfg.label}</option>`).join('')}
        </select>
        <button class="btn btn-primary btn-sm" onclick="window.showStaffModalAdmin()">👤 + Create Staff</button>
      </div>
    </div>

    <!-- Users Table -->
    <div class="card" style="padding:0;overflow:hidden;">
      <div class="table-responsive">
        <table>
          <thead>
            <tr>
              <th>User</th>
              <th>Role</th>
              <th>Status</th>
              <th>Verified</th>
              <th>Joined</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody id="usersTbody"></tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('userSearch')?.addEventListener('input', e => {
    filterSearch = e.target.value;
    renderUserRows();
  });
  document.getElementById('userRoleFilter')?.addEventListener('change', e => {
    filterRole = e.target.value;
    renderUserRows();
  });

  renderUserRows();

  window.adminToggleUser = async (userId, currentlyActive) => {
    const action = currentlyActive ? 'deactivate' : 'activate';
    if (!confirm(`Are you sure you want to ${action} this account?`)) return;
    try {
      const res = await api.patch(`/admin/users/${userId}/toggle-active`, {});
      showToast(`User ${res.isActive ? 'activated' : 'deactivated'} successfully.`, 'success');
      await renderUserManagement(container);
    } catch (err) {
      showToast(`Action failed: ${err.message}`, 'error');
    }
  };

  window.showStaffModalAdmin = showStaffModal;
}

// ══════════════════════════════════════════════════════
// TAB 3: INVENTORY OVERVIEW
// ══════════════════════════════════════════════════════
async function renderInventoryOverview(container) {
  const inventory = await api.get('/admin/inventory');

  // Group by blood bank
  const byBank = {};
  inventory.forEach(item => {
    const bankName = item.bloodBank?.name || item.bloodBankId;
    if (!byBank[bankName]) byBank[bankName] = { bank: item.bloodBank, items: [] };
    byBank[bankName].items.push(item);
  });

  // Global totals
  const totalAvailable = inventory.reduce((s, i) => s + i.availableUnits, 0);
  const totalReserved = inventory.reduce((s, i) => s + i.reservedUnits, 0);
  const totalStock = inventory.reduce((s, i) => s + i.totalUnits, 0);

  container.innerHTML = `
    <!-- Summary Cards -->
    <div class="grid-stats" style="margin-bottom:24px;">
      <div class="stat-card">
        <div class="stat-card-title">Total Units in Storage</div>
        <div class="stat-card-number">${totalStock}</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-title">Available for Allocation</div>
        <div class="stat-card-number" style="color:var(--success);">${totalAvailable}</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-title">Currently Reserved</div>
        <div class="stat-card-number" style="color:var(--warning);">${totalReserved}</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-title">Blood Groups Tracked</div>
        <div class="stat-card-number">${new Set(inventory.map(i => i.bloodGroup)).size}</div>
      </div>
    </div>

    ${Object.entries(byBank).map(([bankName, { bank, items }]) => `
      <div class="card" style="margin-bottom:20px;">
        <div class="card-title">
          <span>🏦 ${bankName}</span>
          <span style="font-size:0.82rem;color:var(--text-muted);">${bank?.address || 'Main Facility'}</span>
        </div>
        <div class="table-responsive">
          <table>
            <thead>
              <tr>
                <th>Blood Group</th>
                <th>Component</th>
                <th>Total</th>
                <th>Reserved</th>
                <th>Available</th>
                <th>Utilization</th>
                <th>Alert</th>
              </tr>
            </thead>
            <tbody>
              ${items.map(item => {
                const utilPct = item.totalUnits > 0 ? Math.round((item.reservedUnits / item.totalUnits) * 100) : 0;
                const alert = item.availableUnits === 0 ? { text: '🔴 Out of Stock', color: 'var(--danger)' }
                            : item.availableUnits <= 2  ? { text: '🟡 Low Stock',    color: 'var(--warning)' }
                            : { text: '🟢 Adequate',      color: 'var(--success)' };
                return `
                  <tr>
                    <td>${bloodGroupBadge(item.bloodGroup)}</td>
                    <td>${item.componentType.replace(/_/g,' ')}</td>
                    <td><strong>${item.totalUnits}</strong></td>
                    <td>${item.reservedUnits}</td>
                    <td><strong style="color:${item.availableUnits > 0 ? 'var(--success)' : 'var(--danger)'};">${item.availableUnits}</strong></td>
                    <td>
                      <div style="display:flex;align-items:center;gap:8px;">
                        <div style="flex:1;background:#e2e8f0;border-radius:9999px;height:8px;overflow:hidden;">
                          <div style="background:${utilPct >= 80 ? 'var(--danger)' : utilPct >= 50 ? 'var(--warning)' : 'var(--success)'};width:${utilPct}%;height:100%;border-radius:9999px;"></div>
                        </div>
                        <span style="font-size:0.8rem;color:var(--text-muted);">${utilPct}%</span>
                      </div>
                    </td>
                    <td style="color:${alert.color};font-size:0.82rem;font-weight:600;">${alert.text}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `).join('')}
  `;
}

// ══════════════════════════════════════════════════════
// TAB 4: PLATFORM STATS
// ══════════════════════════════════════════════════════
async function renderPlatformStats(container) {
  const stats = await api.get('/admin/stats');

  const statItems = [
    { label: 'Total Registered Users',   value: stats.totalUsers,        color: 'var(--info)',    icon: '👥' },
    { label: 'Registered Donors',        value: stats.donorsCount,       color: 'var(--warning)', icon: '🤝' },
    { label: 'All Time Requests',        value: stats.totalRequests,     color: 'var(--text)',    icon: '📋' },
    { label: 'Active Requests',          value: stats.activeRequests,    color: 'var(--primary)', icon: '⚡' },
    { label: 'Fulfilled Requests',       value: stats.fulfilledRequests, color: 'var(--success)', icon: '✅' },
    { label: 'Total Recorded Donations', value: stats.totalDonations,    color: 'var(--success)', icon: '🩸' },
    { label: 'Verified Hospitals',       value: stats.hospitalsCount,    color: 'var(--info)',    icon: '🏥' },
    { label: 'Blood Banks Connected',    value: stats.bloodBanksCount,   color: 'var(--info)',    icon: '🏦' },
  ];

  const fulfillmentRate = stats.totalRequests > 0
    ? Math.round((stats.fulfilledRequests / stats.totalRequests) * 100)
    : 0;

  container.innerHTML = `
    <div class="grid-stats">
      ${statItems.map(s => `
        <div class="stat-card">
          <div style="font-size:1.6rem;margin-bottom:6px;">${s.icon}</div>
          <div class="stat-card-title">${s.label}</div>
          <div class="stat-card-number" style="color:${s.color};">${s.value}</div>
        </div>
      `).join('')}
    </div>

    <!-- Fulfillment Rate Card -->
    <div class="card">
      <div class="card-title">Platform Fulfillment Rate</div>
      <div style="display:flex;align-items:center;gap:20px;flex-wrap:wrap;">
        <div style="font-size:3rem;font-weight:800;color:${fulfillmentRate >= 70 ? 'var(--success)' : fulfillmentRate >= 40 ? 'var(--warning)' : 'var(--danger)'};">
          ${fulfillmentRate}%
        </div>
        <div style="flex:1;">
          <div style="background:#e2e8f0;border-radius:9999px;height:16px;overflow:hidden;">
            <div style="background:${fulfillmentRate >= 70 ? 'var(--success)' : fulfillmentRate >= 40 ? 'var(--warning)' : 'var(--danger)'};width:${fulfillmentRate}%;height:100%;border-radius:9999px;transition:width 0.5s;"></div>
          </div>
          <div style="font-size:0.85rem;color:var(--text-muted);margin-top:8px;">
            ${stats.fulfilledRequests} fulfilled out of ${stats.totalRequests} total requests.
            ${fulfillmentRate < 50 ? ' Donor network expansion may help close this gap.' : ' Excellent network performance.'}
          </div>
        </div>
      </div>
    </div>

    <!-- Active Emergency Alert -->
    ${stats.activeRequests > 0 ? `
      <div class="card" style="border-left:4px solid var(--primary);background:#fff5f5;">
        <div style="display:flex;align-items:center;gap:12px;">
          <span style="font-size:1.5rem;" class="emergency-pulse">🚨</span>
          <div>
            <div style="font-weight:700;font-size:1.05rem;">
              ${stats.activeRequests} Active Blood Request${stats.activeRequests > 1 ? 's' : ''} In Progress
            </div>
            <div style="font-size:0.85rem;color:var(--text-muted);">
              Switch to Request Tracker to monitor and take action on these.
            </div>
          </div>
        </div>
      </div>
    ` : `
      <div class="card" style="border-left:4px solid var(--success);background:#f0fdf4;">
        <div style="display:flex;align-items:center;gap:12px;">
          <span style="font-size:1.5rem;">✅</span>
          <div style="font-weight:700;">No active emergency requests at this time.</div>
        </div>
      </div>
    `}
  `;
}

// ══════════════════════════════════════════════════════
// TAB 5: AUDIT LOGS
// ══════════════════════════════════════════════════════
async function renderAuditLogs(container) {
  const logs = await api.get('/admin/audit-logs');

  const ACTION_ICONS = {
    CREATE_BLOOD_REQUEST:   '📋',
    VERIFY_REQUEST:         '✅',
    CANCEL_REQUEST:         '🚫',
    CONFIRM_DONATION:       '🩸',
    CREATE_STAFF_ACCOUNT:   '👤',
    ACTIVATE_USER:          '🔓',
    DEACTIVATE_USER:        '🔒',
    LOGIN:                  '🔑',
    REGISTER:               '📝',
  };

  container.innerHTML = `
    <div class="card" style="padding:0;overflow:hidden;">
      <div style="padding:16px 20px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;">
        <div style="font-weight:700;">Last ${logs.length} Security & Action Events (Immutable D1 Record)</div>
        <span style="font-size:0.82rem;color:var(--text-muted);">Auto-refreshed on tab switch</span>
      </div>
      <div class="table-responsive">
        <table>
          <thead>
            <tr>
              <th>Event</th>
              <th>Action</th>
              <th>Resource</th>
              <th>Details</th>
              <th>Time</th>
            </tr>
          </thead>
          <tbody>
            ${logs.length === 0
              ? `<tr><td colspan="5" style="text-align:center;padding:32px;color:var(--text-muted);">No audit events recorded yet</td></tr>`
              : logs.map(l => {
                  const icon = ACTION_ICONS[l.action] || '•';
                  let details = '';
                  try { details = JSON.stringify(JSON.parse(l.details || '{}'), null, 0).replace(/[{}""]/g, '').slice(0, 60); } catch { details = l.details || ''; }
                  return `
                    <tr>
                      <td><span style="font-size:1.2rem;">${icon}</span></td>
                      <td><code style="font-size:0.8rem;background:var(--surface-alt);padding:2px 6px;border-radius:4px;">${l.action}</code></td>
                      <td style="font-size:0.85rem;">${l.resourceType}</td>
                      <td style="font-size:0.82rem;color:var(--text-muted);max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${details}">${details}</td>
                      <td style="font-size:0.82rem;color:var(--text-muted);white-space:nowrap;">${fmtDate(l.createdAt)}</td>
                    </tr>
                  `;
                }).join('')
            }
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// ══════════════════════════════════════════════════════
// STAFF PROVISIONING MODAL (accessible from any admin tab)
// ══════════════════════════════════════════════════════
function showStaffModal() {
  const html = `
    <form id="staffFormAdmin">
      <div class="form-group">
        <label>Full Name</label>
        <input type="text" id="sName" required placeholder="Dr. Jane Smith" />
      </div>
      <div class="form-group">
        <label>Email Address</label>
        <input type="email" id="sEmail" required placeholder="staff@hospital.org" />
      </div>
      <div class="form-group">
        <label>Mobile / WhatsApp</label>
        <input type="tel" id="sPhone" placeholder="+919876543210" />
      </div>
      <div class="form-group">
        <label>Temporary Password</label>
        <input type="password" id="sPassword" required minlength="8" placeholder="Minimum 8 characters" />
      </div>
      <div class="form-group">
        <label>Staff Role</label>
        <select id="sRole">
          <option value="HOSPITAL_STAFF">Hospital Staff (Verifies requests & reviews donors)</option>
          <option value="BLOOD_BANK_STAFF">Blood Bank Staff (Manages live inventory)</option>
        </select>
      </div>
      <button type="submit" class="btn btn-primary btn-block">Provision Staff Account</button>
    </form>
  `;
  showAdminModal('Provision New Staff Member', html);

  document.getElementById('staffFormAdmin')?.addEventListener('submit', async e => {
    e.preventDefault();
    try {
      await api.post('/admin/create-staff', {
        fullName: document.getElementById('sName').value,
        email: document.getElementById('sEmail').value,
        phone: document.getElementById('sPhone').value || undefined,
        password: document.getElementById('sPassword').value,
        role: document.getElementById('sRole').value,
      });
      document.getElementById('appModal')?.remove();
      showToast('Staff member provisioned successfully!', 'success');
    } catch (err) {
      showToast(`Provisioning failed: ${err.message}`, 'error');
    }
  });
}
