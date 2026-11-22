import { api } from './api.js';
import { auth } from './auth.js';
import { locationHelper } from './location.js';

let currentUser = null;
let activeTab = 'home';
let hospitalsList = [];
let bloodBanksList = [];

// Service Worker Registration
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/service-worker.js').catch((err) => {
      console.warn('Service worker registration failed:', err);
    });
  });
}

// PWA Install Prompt
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  const btn = document.getElementById('installBtn');
  if (btn) btn.style.display = 'inline-flex';
});

document.addEventListener('DOMContentLoaded', async () => {
  setupEventListeners();
  currentUser = auth.getUser();
  if (currentUser && api.getToken()) {
    try {
      currentUser = await auth.fetchMe();
    } catch {
      currentUser = null;
    }
  }
  await loadCommonData();
  renderApp();
});

async function loadCommonData() {
  try {
    hospitalsList = await api.get('/hospitals').catch(() => []);
    bloodBanksList = await api.get('/blood-banks').catch(() => []);
  } catch (err) {
    console.warn('Failed loading common data:', err);
  }
}

function setupEventListeners() {
  document.getElementById('installBtn')?.addEventListener('click', async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      deferredPrompt = null;
      document.getElementById('installBtn').style.display = 'none';
    }
  });

  document.getElementById('logoutBtn')?.addEventListener('click', () => {
    auth.logout();
  });
}

export function renderApp() {
  renderHeader();
  renderMain();
}

function renderHeader() {
  const userStatusEl = document.getElementById('userStatus');
  if (!userStatusEl) return;

  if (currentUser) {
    userStatusEl.innerHTML = `
      <span class="badge badge-info">${currentUser.role}</span>
      <span style="font-weight:600; font-size:0.9rem;">${currentUser.fullName}</span>
      <button class="btn btn-secondary btn-sm" id="logoutBtn">Logout</button>
    `;
    document.getElementById('logoutBtn')?.addEventListener('click', () => auth.logout());
  } else {
    userStatusEl.innerHTML = `
      <button class="btn btn-secondary btn-sm" id="loginBtn">Login</button>
      <button class="btn btn-primary btn-sm" id="registerBtn">Sign Up</button>
    `;
    document.getElementById('loginBtn')?.addEventListener('click', () => showAuthModal('login'));
    document.getElementById('registerBtn')?.addEventListener('click', () => showAuthModal('register'));
  }
}

function renderMain() {
  const mainEl = document.getElementById('mainContent');
  if (!mainEl) return;

  if (!currentUser) {
    mainEl.innerHTML = renderLandingPage();
    attachLandingEvents();
    return;
  }

  // Role-based dashboard routing
  switch (currentUser.role) {
    case 'PATIENT':
      renderPatientDashboard(mainEl);
      break;
    case 'DONOR':
      renderDonorDashboard(mainEl);
      break;
    case 'HOSPITAL_STAFF':
      renderHospitalDashboard(mainEl);
      break;
    case 'BLOOD_BANK_STAFF':
      renderBloodBankDashboard(mainEl);
      break;
    case 'ADMIN':
      renderAdminDashboard(mainEl);
      break;
    default:
      mainEl.innerHTML = renderLandingPage();
  }
}

function renderLandingPage() {
  return `
    <div class="emergency-banner">
      <div>
        <h2>Emergency Blood Coordination PWA</h2>
        <p>Connecting patients with verified blood-bank inventory first, and nearby eligible donors for shortages.</p>
      </div>
      <div>
        <button class="btn btn-secondary" onclick="window.showAuthModal('login')">Sign In to Continue</button>
      </div>
    </div>

    <div class="grid-stats">
      <div class="card">
        <div class="card-title">Verified Hospitals</div>
        <div class="stat-number">${hospitalsList.length || '1+'}</div>
        <div class="stat-label">Active medical centers</div>
      </div>
      <div class="card">
        <div class="card-title">Blood Banks</div>
        <div class="stat-number">${bloodBanksList.length || '1+'}</div>
        <div class="stat-label">Real-time inventory connected</div>
      </div>
      <div class="card">
        <div class="card-title">6-Month Eligibility</div>
        <div class="stat-number">Rule Active</div>
        <div class="stat-label">Donor health protection enforced</div>
      </div>
    </div>

    <div class="card">
      <div class="card-title">How It Works</div>
      <ol style="margin-left: 20px; line-height: 2;">
        <li><strong>Request Created:</strong> Hospital or patient submits blood group, component, units and urgency.</li>
        <li><strong>Inventory Reserved First:</strong> System checks verified blood bank stock and locks available units atomically.</li>
        <li><strong>Shortage Calculation:</strong> If inventory has insufficient stock, exact shortage is computed.</li>
        <li><strong>Donor Matching:</strong> Nearby donors (within 50km) who haven't donated in the last 6 months are ranked and notified.</li>
      </ol>
    </div>
  `;
}

function attachLandingEvents() {
  window.showAuthModal = showAuthModal;
}

// ── PATIENT DASHBOARD ──────────────────────────────────
async function renderPatientDashboard(container) {
  container.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:20px;">
      <h2>Patient / Attendant Dashboard</h2>
      <button class="btn btn-primary" id="newRequestBtn">+ Request Emergency Blood</button>
    </div>
    <div id="requestsList"><p>Loading your requests...</p></div>
  `;

  document.getElementById('newRequestBtn')?.addEventListener('click', () => showNewRequestModal());
  loadPatientRequests();
}

async function loadPatientRequests() {
  const container = document.getElementById('requestsList');
  if (!container) return;
  try {
    const list = await api.get('/requests');
    if (list.length === 0) {
      container.innerHTML = `<div class="card"><p>No blood requests yet. Click <strong>+ Request Emergency Blood</strong> if you need units urgently.</p></div>`;
      return;
    }

    container.innerHTML = list.map(r => `
      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:flex-start;">
          <div>
            <span class="badge ${r.urgency === 'EMERGENCY' ? 'badge-emergency' : 'badge-warning'}">${r.urgency}</span>
            <span class="badge badge-info">${r.status}</span>
            <h3 style="margin-top:8px;">${r.requiredUnits} Units of ${r.bloodGroup} (${r.componentType})</h3>
            <p style="color:var(--text-muted); font-size:0.85rem;">Patient: ${r.patientName || 'Emergency Patient'} • Created: ${new Date(r.createdAt).toLocaleString()}</p>
          </div>
          <div>
            ${['PENDING', 'VERIFIED', 'PARTIALLY_FULFILLED', 'DONOR_MATCHING'].includes(r.status) ?
              `<button class="btn btn-danger btn-sm" onclick="window.cancelRequest('${r.id}')">Cancel Request</button>` : ''}
          </div>
        </div>

        <div style="margin-top:16px; background:#f1f5f9; padding:12px; border-radius:6px; display:flex; gap:20px;">
          <div><strong>Blood Bank Units:</strong> ${r.inventoryUnits}</div>
          <div><strong>Remaining Shortage:</strong> ${r.donorUnitsRequired}</div>
          <div><strong>Status:</strong> ${r.status}</div>
        </div>
      </div>
    `).join('');
  } catch (err) {
    container.innerHTML = `<p style="color:red">Failed loading requests: ${err.message}</p>`;
  }
}

// ── DONOR DASHBOARD ────────────────────────────────────
async function renderDonorDashboard(container) {
  const donorProfile = currentUser.donorProfile || {};
  const eligibility = currentUser.eligibility || { isEligible: true };

  container.innerHTML = `
    <h2>Donor Dashboard</h2>
    <div class="grid-stats" style="margin-top:16px;">
      <div class="card">
        <div class="card-title">Blood Group</div>
        <div class="stat-number">${donorProfile.bloodGroup || 'O+'}</div>
        <div class="stat-label">Verified Registered Group</div>
      </div>
      <div class="card">
        <div class="card-title">6-Month Eligibility</div>
        <div class="stat-number" style="color:${eligibility.isEligible ? 'var(--success)' : 'var(--primary)'}">
          ${eligibility.isEligible ? 'Eligible' : 'Cooldown'}
        </div>
        <div class="stat-label">
          ${eligibility.isEligible ? 'Ready to respond' : `Next: ${new Date(eligibility.nextEligibleDate).toLocaleDateString()}`}
        </div>
      </div>
      <div class="card">
        <div class="card-title">Location Tracking</div>
        <button class="btn btn-secondary btn-sm" id="updateLocationBtn" style="margin-top:8px;">📍 Update GPS Coordinates</button>
        <div class="stat-label" style="margin-top:4px;">Enables nearby emergency alerts</div>
      </div>
    </div>

    <div class="card">
      <div class="card-title">Active Emergency Match Alerts</div>
      <div id="donorMatchesList"><p>Loading matches...</p></div>
    </div>

    <div class="card">
      <div class="card-title">My Donation History</div>
      <div id="donorHistoryList"><p>Loading history...</p></div>
    </div>
  `;

  document.getElementById('updateLocationBtn')?.addEventListener('click', async () => {
    try {
      const coords = await locationHelper.getCurrentCoordinates();
      await api.put('/donors/me/location', coords);
      alert(`Location updated successfully (${coords.latitude}, ${coords.longitude})`);
    } catch (e) {
      alert(`Location update failed: ${e.message}`);
    }
  });

  loadDonorMatches();
  loadDonorHistory();
}

async function loadDonorMatches() {
  const container = document.getElementById('donorMatchesList');
  if (!container) return;
  try {
    const matches = await api.get('/matches/mine');
    if (matches.length === 0) {
      container.innerHTML = `<p style="color:var(--text-muted)">No active alerts right now. When a patient nearby needs your blood group, you will receive an alert.</p>`;
      return;
    }

    container.innerHTML = matches.map(m => `
      <div style="border-bottom:1px solid var(--border); padding:12px 0; display:flex; justify-content:space-between; align-items:center;">
        <div>
          <span class="badge ${m.status === 'NOTIFIED' ? 'badge-emergency' : 'badge-success'}">${m.status}</span>
          <span style="font-weight:700; margin-left:8px;">Distance: ~${m.distanceKm || 2} km away</span>
          <p style="font-size:0.85rem; color:var(--text-muted); margin-top:4px;">Notified: ${new Date(m.createdAt).toLocaleString()}</p>
        </div>
        <div>
          ${m.status === 'NOTIFIED' ? `
            <button class="btn btn-success btn-sm" onclick="window.respondMatch('${m.id}', 'ACCEPT')">Accept</button>
            <button class="btn btn-secondary btn-sm" onclick="window.respondMatch('${m.id}', 'REJECT')">Decline</button>
          ` : `<span>${m.status}</span>`}
        </div>
      </div>
    `).join('');
  } catch (err) {
    container.innerHTML = `<p style="color:red">Failed loading matches: ${err.message}</p>`;
  }
}

async function loadDonorHistory() {
  const container = document.getElementById('donorHistoryList');
  if (!container) return;
  try {
    const list = await api.get('/donors/me/history');
    if (list.length === 0) {
      container.innerHTML = `<p style="color:var(--text-muted)">No recorded donations yet.</p>`;
      return;
    }
    container.innerHTML = `
      <table>
        <thead>
          <tr><th>Date</th><th>Blood Group</th><th>Units</th><th>Status</th></tr>
        </thead>
        <tbody>
          ${list.map(d => `
            <tr>
              <td>${new Date(d.donationDate).toLocaleDateString()}</td>
              <td>${d.bloodGroup}</td>
              <td>${d.unitsDonated}</td>
              <td><span class="badge badge-success">${d.status}</span></td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } catch (err) {
    container.innerHTML = `<p style="color:red">Failed loading history: ${err.message}</p>`;
  }
}

// ── HOSPITAL DASHBOARD ─────────────────────────────────
async function renderHospitalDashboard(container) {
  container.innerHTML = `
    <h2>Hospital Staff Dashboard</h2>
    <div class="tabs" style="margin-top:16px;">
      <button class="tab-btn active" id="tabReqBtn">Pending Blood Requests</button>
      <button class="tab-btn" id="tabInvBtn">Blood Bank Stock</button>
    </div>
    <div id="hospitalTabContent"><p>Loading...</p></div>
  `;

  document.getElementById('tabReqBtn')?.addEventListener('click', (e) => {
    setActiveTab(e.target, 'requests');
    loadHospitalRequests();
  });
  document.getElementById('tabInvBtn')?.addEventListener('click', (e) => {
    setActiveTab(e.target, 'inventory');
    loadHospitalInventory();
  });

  loadHospitalRequests();
}

function setActiveTab(el, tab) {
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  el.classList.add('active');
}

async function loadHospitalRequests() {
  const container = document.getElementById('hospitalTabContent');
  if (!container) return;
  try {
    const list = await api.get('/requests');
    if (list.length === 0) {
      container.innerHTML = `<p>No blood requests currently in queue.</p>`;
      return;
    }

    container.innerHTML = list.map(r => `
      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:flex-start;">
          <div>
            <span class="badge ${r.urgency === 'EMERGENCY' ? 'badge-emergency' : 'badge-warning'}">${r.urgency}</span>
            <span class="badge badge-info">${r.status}</span>
            <h3 style="margin-top:6px;">${r.requiredUnits} Units of ${r.bloodGroup} (${r.componentType})</h3>
            <p style="font-size:0.85rem; color:var(--text-muted);">Patient: ${r.patientName || 'Anonymous Patient'}</p>
          </div>
          <div>
            ${r.status === 'PENDING' ? `
              <button class="btn btn-primary btn-sm" onclick="window.verifyRequest('${r.id}')">Verify & Check Stock</button>
            ` : ''}
            ${['PARTIALLY_FULFILLED', 'DONOR_MATCHING'].includes(r.status) ? `
              <button class="btn btn-secondary btn-sm" onclick="window.viewCandidates('${r.id}')">Review Donor Matches</button>
            ` : ''}
          </div>
        </div>
        <div style="margin-top:12px; background:#f8fafc; padding:10px; border-radius:6px; font-size:0.9rem;">
          <span><strong>Inventory Reserved:</strong> ${r.inventoryUnits}</span> •
          <span><strong>Shortage for Donors:</strong> ${r.donorUnitsRequired}</span>
        </div>
      </div>
    `).join('');
  } catch (err) {
    container.innerHTML = `<p style="color:red">Failed loading hospital requests: ${err.message}</p>`;
  }
}

async function loadHospitalInventory() {
  const container = document.getElementById('hospitalTabContent');
  if (!container) return;
  const bankId = bloodBanksList[0]?.id;
  if (!bankId) {
    container.innerHTML = `<p>No blood bank configured.</p>`;
    return;
  }
  try {
    const stock = await api.get(`/inventory?bloodBankId=${bankId}`);
    container.innerHTML = `
      <div class="card">
        <div class="card-title">Live Blood Bank Stock</div>
        <table>
          <thead>
            <tr><th>Blood Group</th><th>Component</th><th>Total Units</th><th>Reserved Units</th><th>Available</th></tr>
          </thead>
          <tbody>
            ${stock.map(s => `
              <tr>
                <td><strong>${s.bloodGroup}</strong></td>
                <td>${s.componentType}</td>
                <td>${s.totalUnits}</td>
                <td><span style="color:var(--primary); font-weight:600;">${s.reservedUnits}</span></td>
                <td><strong style="color:var(--success);">${Math.max(0, s.totalUnits - s.reservedUnits)}</strong></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  } catch (err) {
    container.innerHTML = `<p style="color:red">Failed loading inventory: ${err.message}</p>`;
  }
}

// ── BLOOD BANK DASHBOARD ───────────────────────────────
async function renderBloodBankDashboard(container) {
  const bankId = bloodBanksList[0]?.id;
  container.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:20px;">
      <h2>Blood Bank Stock Management</h2>
      <button class="btn btn-primary" id="updateStockBtn">+ Update Stock Entry</button>
    </div>
    <div id="bankInventoryList"><p>Loading stock...</p></div>
  `;

  document.getElementById('updateStockBtn')?.addEventListener('click', () => showStockModal());

  if (!bankId) {
    document.getElementById('bankInventoryList').innerHTML = `<p>No blood bank record found.</p>`;
    return;
  }

  try {
    const stock = await api.get(`/inventory?bloodBankId=${bankId}`);
    document.getElementById('bankInventoryList').innerHTML = `
      <div class="card">
        <table>
          <thead>
            <tr><th>Blood Group</th><th>Component</th><th>Total Stock</th><th>Reserved</th><th>Available to Allocate</th></tr>
          </thead>
          <tbody>
            ${stock.map(s => `
              <tr>
                <td><span class="badge badge-emergency">${s.bloodGroup}</span></td>
                <td>${s.componentType}</td>
                <td>${s.totalUnits}</td>
                <td>${s.reservedUnits}</td>
                <td><strong>${Math.max(0, s.totalUnits - s.reservedUnits)}</strong></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  } catch (err) {
    document.getElementById('bankInventoryList').innerHTML = `<p style="color:red">Failed loading inventory: ${err.message}</p>`;
  }
}

// ── ADMIN DASHBOARD ────────────────────────────────────
async function renderAdminDashboard(container) {
  container.innerHTML = `
    <h2>Platform Administrator Dashboard</h2>
    <div id="adminStats"><p>Loading statistics...</p></div>
    <div style="margin-top:20px;">
      <button class="btn btn-primary" id="createStaffBtn">+ Provision Staff Account</button>
    </div>
    <div class="card" style="margin-top:20px;">
      <div class="card-title">Recent System Audit Logs</div>
      <div id="adminAuditLogs"><p>Loading logs...</p></div>
    </div>
  `;

  document.getElementById('createStaffBtn')?.addEventListener('click', () => showStaffModal());

  try {
    const stats = await api.get('/admin/stats');
    document.getElementById('adminStats').innerHTML = `
      <div class="grid-stats">
        <div class="card"><div class="card-title">Total Users</div><div class="stat-number">${stats.totalUsers}</div></div>
        <div class="card"><div class="card-title">Registered Donors</div><div class="stat-number">${stats.donorsCount}</div></div>
        <div class="card"><div class="card-title">Active Requests</div><div class="stat-number">${stats.activeRequests}</div></div>
        <div class="card"><div class="card-title">Fulfilled Requests</div><div class="stat-number" style="color:var(--success)">${stats.fulfilledRequests}</div></div>
      </div>
    `;

    const logs = await api.get('/admin/audit-logs');
    document.getElementById('adminAuditLogs').innerHTML = `
      <table>
        <thead><tr><th>Time</th><th>Action</th><th>Resource</th><th>Details</th></tr></thead>
        <tbody>
          ${logs.map(l => `
            <tr>
              <td>${new Date(l.createdAt).toLocaleTimeString()}</td>
              <td><code>${l.action}</code></td>
              <td>${l.resourceType}</td>
              <td>${l.details || '-'}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } catch (err) {
    document.getElementById('adminStats').innerHTML = `<p style="color:red">Failed loading stats: ${err.message}</p>`;
  }
}

// ── GLOBAL ACTION HANDLERS ─────────────────────────────
window.verifyRequest = async function(requestId) {
  if (!confirm('Verify request and automatically reserve available blood bank inventory?')) return;
  try {
    const res = await api.patch(`/requests/${requestId}/verify`, {});
    alert(`Verified! Reserved ${res.inventoryUnits} units from inventory. Shortage for donors: ${res.donorUnitsRequired}. Matches notified: ${res.matchesGenerated}`);
    renderApp();
  } catch (err) {
    alert(`Verification failed: ${err.message}`);
  }
};

window.cancelRequest = async function(requestId) {
  if (!confirm('Are you sure you want to cancel this request? Any reserved inventory will be released.')) return;
  try {
    await api.patch(`/requests/${requestId}/cancel`);
    alert('Request cancelled and inventory reservations released.');
    renderApp();
  } catch (err) {
    alert(`Cancellation failed: ${err.message}`);
  }
};

window.respondMatch = async function(matchId, action) {
  try {
    await api.patch(`/matches/${matchId}/respond`, { action });
    alert(`Match response recorded: ${action}`);
    renderApp();
  } catch (err) {
    alert(`Failed to respond: ${err.message}`);
  }
};

window.viewCandidates = async function(requestId) {
  try {
    const matches = await api.get(`/matches/request/${requestId}`);
    showCandidatesModal(matches, requestId);
  } catch (err) {
    alert(`Failed to load candidates: ${err.message}`);
  }
};

// ── MODALS ─────────────────────────────────────────────
function showModal(title, bodyHtml) {
  const existing = document.getElementById('appModal');
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'appModal';
  overlay.innerHTML = `
    <div class="modal">
      <div class="modal-header">
        <h3>${title}</h3>
        <button class="close-btn" onclick="document.getElementById('appModal').remove()">&times;</button>
      </div>
      <div class="modal-body">${bodyHtml}</div>
    </div>
  `;
  document.body.appendChild(overlay);
}

function showAuthModal(mode = 'login') {
  const isLogin = mode === 'login';
  const html = `
    <form id="authForm">
      <div class="form-group" id="nameGroup" style="display:${isLogin ? 'none' : 'block'};">
        <label>Full Name</label>
        <input type="text" id="authName" placeholder="Dr. Jane Doe / John Smith" ${isLogin ? '' : 'required'} />
      </div>
      <div class="form-group">
        <label>Email Address</label>
        <input type="email" id="authEmail" placeholder="user@example.com" required />
      </div>
      <div class="form-group">
        <label>Password</label>
        <input type="password" id="authPassword" placeholder="Minimum 8 characters" required />
      </div>
      <div class="form-group" id="roleGroup" style="display:${isLogin ? 'none' : 'block'};">
        <label>I want to join as</label>
        <select id="authRole">
          <option value="PATIENT">Patient / Family Requester</option>
          <option value="DONOR">Blood Donor</option>
        </select>
      </div>
      <div class="form-group" id="bloodGroupDiv" style="display:none;">
        <label>My Blood Group</label>
        <select id="authBloodGroup">
          <option value="O+">O+</option>
          <option value="O-">O-</option>
          <option value="A+">A+</option>
          <option value="A-">A-</option>
          <option value="B+">B+</option>
          <option value="B-">B-</option>
          <option value="AB+">AB+</option>
          <option value="AB-">AB-</option>
        </select>
      </div>
      <div class="form-group" id="phoneGroup" style="display:${isLogin ? 'none' : 'block'};">
        <label>WhatsApp / Phone Number</label>
        <input type="tel" id="authPhone" placeholder="+919876543210" />
      </div>
      <button type="submit" class="btn btn-primary btn-block">${isLogin ? 'Sign In' : 'Create Account'}</button>
      <div style="text-align:center; margin-top:12px; font-size:0.85rem;">
        <a href="#" id="toggleAuthMode" style="color:var(--primary); font-weight:600;">
          ${isLogin ? "Don't have an account? Sign up" : 'Already have an account? Sign in'}
        </a>
      </div>
    </form>
  `;

  showModal(isLogin ? 'Sign In' : 'Create Account', html);

  const roleSelect = document.getElementById('authRole');
  roleSelect?.addEventListener('change', () => {
    document.getElementById('bloodGroupDiv').style.display = roleSelect.value === 'DONOR' ? 'block' : 'none';
  });

  document.getElementById('toggleAuthMode')?.addEventListener('click', (e) => {
    e.preventDefault();
    showAuthModal(isLogin ? 'register' : 'login');
  });

  document.getElementById('authForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('authEmail').value;
    const password = document.getElementById('authPassword').value;

    try {
      if (isLogin) {
        await auth.login(email, password);
      } else {
        const fullName = document.getElementById('authName').value;
        const role = document.getElementById('authRole').value;
        const phone = document.getElementById('authPhone').value;
        const bloodGroup = document.getElementById('authBloodGroup')?.value;
        await auth.register({ fullName, email, password, role, phone, bloodGroup });
      }
      document.getElementById('appModal')?.remove();
      currentUser = auth.getUser();
      renderApp();
    } catch (err) {
      alert(`Authentication failed: ${err.message}`);
    }
  });
}

function showNewRequestModal() {
  const hospitalOptions = hospitalsList.map(h => `<option value="${h.id}">${h.name}</option>`).join('');
  const html = `
    <form id="requestForm">
      <div class="form-group">
        <label>Patient Name (Optional / Confidential)</label>
        <input type="text" id="reqPatientName" placeholder="Patient full name" />
      </div>
      <div class="form-group">
        <label>Blood Group Needed</label>
        <select id="reqBloodGroup">
          <option value="O+">O+</option>
          <option value="O-">O-</option>
          <option value="A+">A+</option>
          <option value="A-">A-</option>
          <option value="B+">B+</option>
          <option value="B-">B-</option>
          <option value="AB+">AB+</option>
          <option value="AB-">AB-</option>
        </select>
      </div>
      <div class="form-group">
        <label>Component Type</label>
        <select id="reqComponent">
          <option value="WHOLE_BLOOD">Whole Blood</option>
          <option value="RED_CELLS">Packed Red Blood Cells (PRBC)</option>
          <option value="PLATELETS">Platelets</option>
          <option value="PLASMA">Fresh Frozen Plasma (FFP)</option>
          <option value="CRYOPRECIPITATE">Cryoprecipitate</option>
        </select>
      </div>
      <div class="form-group">
        <label>Required Units</label>
        <input type="number" id="reqUnits" min="1" max="20" value="2" required />
      </div>
      <div class="form-group">
        <label>Urgency Level</label>
        <select id="reqUrgency">
          <option value="EMERGENCY">EMERGENCY (Immediate need / Trauma / Surgery)</option>
          <option value="URGENT">URGENT (Within 12 hours)</option>
          <option value="ROUTINE">ROUTINE (Scheduled Procedure)</option>
        </select>
      </div>
      <div class="form-group">
        <label>Hospital</label>
        <select id="reqHospital" required>${hospitalOptions}</select>
      </div>
      <button type="submit" class="btn btn-primary btn-block">Submit Emergency Request</button>
    </form>
  `;

  showModal('Create Emergency Blood Request', html);

  document.getElementById('requestForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      patientName: document.getElementById('reqPatientName').value || undefined,
      bloodGroup: document.getElementById('reqBloodGroup').value,
      componentType: document.getElementById('reqComponent').value,
      requiredUnits: Number(document.getElementById('reqUnits').value),
      urgency: document.getElementById('reqUrgency').value,
      hospitalId: document.getElementById('reqHospital').value,
    };

    try {
      await api.post('/requests', payload);
      document.getElementById('appModal')?.remove();
      alert('Emergency request created! Waiting for hospital verification.');
      renderApp();
    } catch (err) {
      alert(`Request creation failed: ${err.message}`);
    }
  });
}

function showCandidatesModal(matches, requestId) {
  const html = `
    <p style="margin-bottom:12px; color:var(--text-muted);">
      Candidates ranked by blood compatibility, Haversine distance, and 6-month cooldown eligibility.
    </p>
    ${matches.length === 0 ? '<p>No donor candidates matched yet.</p>' : `
      <table>
        <thead>
          <tr><th>Status</th><th>Distance</th><th>Rank Score</th><th>Action</th></tr>
        </thead>
        <tbody>
          ${matches.map(m => `
            <tr>
              <td><span class="badge ${m.status === 'DONATED' ? 'badge-success' : 'badge-warning'}">${m.status}</span></td>
              <td>~${m.distanceKm || 0} km</td>
              <td>${Math.round((m.rankScore || 0) * 100)}%</td>
              <td>
                ${m.status !== 'DONATED' ? `
                  <button class="btn btn-success btn-sm" onclick="window.confirmDonation('${m.id}')">Confirm Donated</button>
                ` : 'Completed'}
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `}
  `;
  showModal('Donor Match Review', html);
}

window.confirmDonation = async function(matchId) {
  const notes = prompt('Enter donation confirmation notes (optional):', 'Standard safe donation');
  try {
    const res = await api.patch(`/matches/${matchId}/confirm`, { notes });
    alert(`Donation confirmed! Request status: ${res.requestStatus}. Remaining shortage: ${res.remainingShortage}`);
    document.getElementById('appModal')?.remove();
    renderApp();
  } catch (err) {
    alert(`Confirmation failed: ${err.message}`);
  }
};

function showStockModal() {
  const bankId = bloodBanksList[0]?.id;
  const html = `
    <form id="stockForm">
      <div class="form-group">
        <label>Blood Group</label>
        <select id="stockBloodGroup">
          <option value="O+">O+</option>
          <option value="O-">O-</option>
          <option value="A+">A+</option>
          <option value="A-">A-</option>
          <option value="B+">B+</option>
          <option value="B-">B-</option>
          <option value="AB+">AB+</option>
          <option value="AB-">AB-</option>
        </select>
      </div>
      <div class="form-group">
        <label>Component Type</label>
        <select id="stockComponent">
          <option value="WHOLE_BLOOD">Whole Blood</option>
          <option value="RED_CELLS">Red Cells</option>
          <option value="PLATELETS">Platelets</option>
          <option value="PLASMA">Plasma</option>
        </select>
      </div>
      <div class="form-group">
        <label>Total Units in Stock</label>
        <input type="number" id="stockUnits" min="0" max="200" step="1" value="5" required />
      </div>
      <button type="submit" class="btn btn-primary btn-block">Save Inventory</button>
    </form>
  `;
  showModal('Update Blood Inventory Stock', html);

  document.getElementById('stockForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api.post('/inventory', {
        bloodBankId: bankId,
        bloodGroup: document.getElementById('stockBloodGroup').value,
        componentType: document.getElementById('stockComponent').value,
        totalUnits: Number(document.getElementById('stockUnits').value),
      });
      document.getElementById('appModal')?.remove();
      alert('Stock updated successfully!');
      renderApp();
    } catch (err) {
      alert(`Stock update failed: ${err.message}`);
    }
  });
}

function showStaffModal() {
  const html = `
    <form id="staffForm">
      <div class="form-group">
        <label>Full Name</label>
        <input type="text" id="staffName" required />
      </div>
      <div class="form-group">
        <label>Email</label>
        <input type="email" id="staffEmail" required />
      </div>
      <div class="form-group">
        <label>Temporary Password</label>
        <input type="password" id="staffPassword" required minlength="8" />
      </div>
      <div class="form-group">
        <label>Role</label>
        <select id="staffRole">
          <option value="HOSPITAL_STAFF">Hospital Staff</option>
          <option value="BLOOD_BANK_STAFF">Blood Bank Staff</option>
        </select>
      </div>
      <button type="submit" class="btn btn-primary btn-block">Provision Account</button>
    </form>
  `;
  showModal('Provision Staff Member', html);

  document.getElementById('staffForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api.post('/admin/create-staff', {
        fullName: document.getElementById('staffName').value,
        email: document.getElementById('staffEmail').value,
        password: document.getElementById('staffPassword').value,
        role: document.getElementById('staffRole').value,
      });
      document.getElementById('appModal')?.remove();
      alert('Staff account created successfully!');
      renderApp();
    } catch (err) {
      alert(`Provisioning failed: ${err.message}`);
    }
  });
}
