import { api } from './api.js';
import { auth } from './auth.js';
import { locationHelper } from './location.js';
import { renderAdminDashboard } from './admin.js';

// ── GLOBAL STATE ───────────────────────────────────────
let currentUser = null;
let activeView = 'lookup'; // 'lookup' | 'emergency' | 'centers' | 'donors' | 'dashboard'
let hospitalsList = [];
let bloodBanksList = [];
let allInventory = [];
let donorSummary = { totalDonors: 0, availableDonors: 0, byBloodGroup: {} };

// Filters for blood lookup
let selectedBloodGroup = 'ALL';
let selectedComponent = 'ALL';
let selectedBankId = 'ALL';

// Pre-fill state for emergency request
let requestPrefill = null;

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

// Compatibility Matrix (Recipient -> Compatible Donors)
const COMPATIBLE_DONORS_MAP = {
  'O-':  ['O-'],
  'O+':  ['O-', 'O+'],
  'A-':  ['O-', 'A-'],
  'A+':  ['O-', 'O+', 'A-', 'A+'],
  'B-':  ['O-', 'B-'],
  'B+':  ['O-', 'O+', 'B-', 'B+'],
  'AB-': ['O-', 'A-', 'B-', 'AB-'],
  'AB+': ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'],
};

// ── TOAST NOTIFICATION UTILITY ─────────────────────────
export function showToast(message, type = 'info', duration = 4000) {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const icons = {
    success: '✅',
    error: '❌',
    info: 'ℹ️',
    warning: '⚠️',
  };

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `
    <span style="font-size: 1.2rem;">${icons[type] || 'ℹ️'}</span>
    <span style="flex: 1;">${message}</span>
  `;

  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(100%)';
    setTimeout(() => toast.remove(), 300);
  }, duration);
}

// ── INITIALIZATION ─────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  setupNavigationEvents();
  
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
    const [hospitals, bloodBanks, inventory, donors] = await Promise.allSettled([
      api.get('/hospitals'),
      api.get('/blood-banks'),
      api.get('/inventory'),
      api.get('/donors/public-summary'),
    ]);

    if (hospitals.status === 'fulfilled') hospitalsList = hospitals.value || [];
    if (bloodBanks.status === 'fulfilled') bloodBanksList = bloodBanks.value || [];
    if (inventory.status === 'fulfilled') allInventory = inventory.value || [];
    if (donors.status === 'fulfilled') donorSummary = donors.value || { totalDonors: 0, availableDonors: 0, byBloodGroup: {} };
  } catch (err) {
    console.warn('Failed to load initial dataset:', err);
  }
}

function setupNavigationEvents() {
  // Brand Logo Click -> Go to Lookup
  document.getElementById('homeLogoBtn')?.addEventListener('click', (e) => {
    e.preventDefault();
    switchView('lookup');
  });

  // Nav Links
  document.querySelectorAll('#primaryNav [data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const view = btn.getAttribute('data-nav');
      switchView(view);
    });
  });

  // Install PWA
  document.getElementById('installBtn')?.addEventListener('click', async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      deferredPrompt = null;
      document.getElementById('installBtn').style.display = 'none';
    }
  });
}

export function switchView(viewName, params = null) {
  activeView = viewName;
  if (params?.prefill) {
    requestPrefill = params.prefill;
  }

  // Update navigation button active state
  document.querySelectorAll('#primaryNav [data-nav]').forEach((btn) => {
    if (btn.getAttribute('data-nav') === viewName) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });

  renderApp();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ── MAIN RENDER CONTROLLER ─────────────────────────────
export function renderApp() {
  renderHeader();
  renderMain();
}

function renderHeader() {
  const userStatusEl = document.getElementById('userStatus');
  if (!userStatusEl) return;

  if (currentUser) {
    userStatusEl.innerHTML = `
      <button class="btn btn-outline-primary btn-sm" id="myDashboardBtn">📊 My Dashboard</button>
      <span class="badge badge-info">${currentUser.role}</span>
      <span style="font-weight:600; font-size:0.9rem;" title="${currentUser.email}">${currentUser.fullName}</span>
      <button class="btn btn-secondary btn-sm" id="logoutBtn">Logout</button>
    `;

    document.getElementById('myDashboardBtn')?.addEventListener('click', () => switchView('dashboard'));
    document.getElementById('logoutBtn')?.addEventListener('click', () => {
      auth.logout();
      showToast('You have been signed out.', 'info');
    });
  } else {
    userStatusEl.innerHTML = `
      <button class="btn btn-secondary btn-sm" id="loginBtn">Sign In</button>
      <button class="btn btn-primary btn-sm" id="registerBtn">Sign Up</button>
      <button class="btn btn-secondary btn-sm" id="installBtn" style="${deferredPrompt ? 'display:inline-flex;' : 'display:none;'}">📲 Install</button>
    `;

    document.getElementById('loginBtn')?.addEventListener('click', () => showAuthModal('login'));
    document.getElementById('registerBtn')?.addEventListener('click', () => showAuthModal('register'));
  }
}

function renderMain() {
  const mainEl = document.getElementById('mainContent');
  if (!mainEl) return;

  switch (activeView) {
    case 'lookup':
      mainEl.innerHTML = renderBloodLookupView();
      attachLookupEvents();
      break;

    case 'emergency':
      mainEl.innerHTML = renderEmergencyRequestView();
      attachEmergencyEvents();
      break;

    case 'centers':
      mainEl.innerHTML = renderCentersView();
      attachCentersEvents();
      break;

    case 'donors':
      mainEl.innerHTML = renderDonorsView();
      attachDonorsEvents();
      break;

    case 'dashboard':
      if (!currentUser) {
        switchView('lookup');
        return;
      }
      renderRoleDashboard(mainEl);
      break;

    default:
      mainEl.innerHTML = renderBloodLookupView();
      attachLookupEvents();
  }
}

// ═══════════════════════════════════════════════════════
// VIEW 1: BLOOD AVAILABILITY LOOKUP (PUBLIC)
// ═══════════════════════════════════════════════════════
function renderBloodLookupView() {
  const bloodGroups = ['ALL', 'O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'];
  const components = [
    { value: 'ALL', label: 'All Components' },
    { value: 'WHOLE_BLOOD', label: 'Whole Blood' },
    { value: 'RED_CELLS', label: 'Packed Red Cells (PRBC)' },
    { value: 'PLATELETS', label: 'Platelets' },
    { value: 'PLASMA', label: 'Fresh Frozen Plasma (FFP)' },
    { value: 'CRYOPRECIPITATE', label: 'Cryoprecipitate' },
  ];

  // Filter inventory
  let filtered = [...allInventory];
  if (selectedBloodGroup !== 'ALL') {
    filtered = filtered.filter(item => item.bloodGroup === selectedBloodGroup);
  }
  if (selectedComponent !== 'ALL') {
    filtered = filtered.filter(item => item.componentType === selectedComponent);
  }
  if (selectedBankId !== 'ALL') {
    filtered = filtered.filter(item => item.bloodBankId === selectedBankId);
  }

  // Calculate compatibility details
  let compatHtml = '';
  if (selectedBloodGroup !== 'ALL') {
    const donors = COMPATIBLE_DONORS_MAP[selectedBloodGroup] || [selectedBloodGroup];
    compatHtml = `
      <div class="compatibility-box">
        <div class="compatibility-info">
          <div class="compatibility-icon">🩸</div>
          <div>
            <strong>Recipient Compatibility for ${selectedBloodGroup}:</strong>
            <div class="compatible-pills">
              ${donors.map(d => `<span class="compatible-chip">${d}</span>`).join('')}
            </div>
          </div>
        </div>
        <div style="font-size:0.85rem; color:var(--text-secondary);">
          Patients with <strong>${selectedBloodGroup}</strong> blood can safely receive red blood cells from <strong>${donors.join(', ')}</strong> donors.
        </div>
      </div>
    `;
  }

  // Blood bank lookup map
  const bankMap = new Map();
  bloodBanksList.forEach(b => bankMap.set(b.id, b));

  return `
    <!-- Hero Banner -->
    <div class="hero-banner">
      <div class="hero-content">
        <div class="badge badge-emergency" style="background:rgba(255,255,255,0.2); color:white; border-color:rgba(255,255,255,0.4); margin-bottom:12px;">
          ⚡ 24/7 Verified Emergency Network
        </div>
        <h1 class="hero-title">Real-Time Blood Availability Lookup</h1>
        <p class="hero-subtitle">
          Search live, verified blood bank inventory across certified centers. Instantly find available blood units, check compatibility, and initiate rapid hospital reservations.
        </p>
        <div class="hero-actions">
          <button class="btn btn-success btn-lg emergency-pulse" id="heroNeedBloodBtn">
            🚨 I Urgently Need Blood Now
          </button>
          <button class="btn btn-secondary btn-lg" id="heroJoinDonorBtn">
            🤝 Become a Blood Donor
          </button>
        </div>
      </div>
    </div>

    <!-- Stats Quick Glance -->
    <div class="grid-stats">
      <div class="stat-card">
        <div class="stat-card-title">Verified Centers</div>
        <div class="stat-card-number">${bloodBanksList.length + hospitalsList.length || '2+'}</div>
        <div class="stat-card-label">Hospitals & Blood Banks</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-title">Live Inventory Tracked</div>
        <div class="stat-card-number">${allInventory.reduce((acc, i) => acc + (i.totalUnits - i.reservedUnits), 0)}</div>
        <div class="stat-card-label">Available units ready to allocate</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-title">Registered Donors</div>
        <div class="stat-card-number">${donorSummary.totalDonors || '10+'}</div>
        <div class="stat-card-label">Eligible under 6-month rule</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-title">Dispatch Engine</div>
        <div class="stat-card-number" style="color:var(--success);">Active</div>
        <div class="stat-card-label">Cloudflare Edge & D1 Persistence</div>
      </div>
    </div>

    <!-- Blood Lookup Box -->
    <div class="lookup-card">
      <div class="lookup-header">
        <div class="lookup-title">
          <span>🔍</span> Filter Available Inventory
        </div>
        <div style="font-size:0.9rem; color:var(--text-muted);">
          Showing <strong>${filtered.length}</strong> inventory records
        </div>
      </div>

      <!-- Blood Group Selectors -->
      <label>1. Select Recipient Blood Group</label>
      <div class="blood-selector-grid" id="bloodSelector">
        ${bloodGroups.map(bg => `
          <button class="blood-pill-btn ${selectedBloodGroup === bg ? 'active' : ''}" data-bg="${bg}">
            ${bg}
          </button>
        `).join('')}
      </div>

      ${compatHtml}

      <!-- Component & Bank Filters -->
      <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap:16px; margin-top:16px;">
        <div class="form-group" style="margin-bottom:0;">
          <label>2. Component Type</label>
          <select id="componentSelect">
            ${components.map(c => `<option value="${c.value}" ${selectedComponent === c.value ? 'selected' : ''}>${c.label}</option>`).join('')}
          </select>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label>3. Blood Bank Location</label>
          <select id="bankSelect">
            <option value="ALL" ${selectedBankId === 'ALL' ? 'selected' : ''}>All Certified Blood Banks</option>
            ${bloodBanksList.map(b => `<option value="${b.id}" ${selectedBankId === b.id ? 'selected' : ''}>${b.name} (${b.address || 'Central'})</option>`).join('')}
          </select>
        </div>
      </div>
    </div>

    <!-- Results Display -->
    <div style="margin-top:24px;">
      <h3 style="font-size:1.3rem; margin-bottom:16px; display:flex; align-items:center; gap:8px;">
        <span>📦</span> Available Blood Inventory
      </h3>

      ${filtered.length === 0 ? `
        <div class="card" style="text-align:center; padding:40px 20px;">
          <div style="font-size:2.5rem; margin-bottom:12px;">🏥</div>
          <h3>No inventory units currently in stock for this filter</h3>
          <p style="color:var(--text-muted); max-width:600px; margin:8px auto 20px auto;">
            Our verified blood banks are currently experiencing a shortage for ${selectedBloodGroup !== 'ALL' ? selectedBloodGroup : 'the selected'} blood.
            Click below to initiate an urgent emergency request — our system will immediately notify eligible nearby registered donors!
          </p>
          <button class="btn btn-primary btn-lg" onclick="window.initiateEmergencyRequest('${selectedBloodGroup !== 'ALL' ? selectedBloodGroup : 'O+'}')">
            🚨 Activate Emergency Donor Request
          </button>
        </div>
      ` : `
        <div class="inventory-cards-grid">
          ${filtered.map(item => {
            const bank = bankMap.get(item.bloodBankId) || { name: 'Verified Blood Bank', phone: '108', address: 'Medical District' };
            const availableUnits = Math.max(0, item.totalUnits - item.reservedUnits);
            
            let stockBadge = `<span class="stock-badge-high">🟢 High (${availableUnits} units)</span>`;
            if (availableUnits <= 0) {
              stockBadge = `<span class="stock-badge-out">🔴 Out of Stock</span>`;
            } else if (availableUnits <= 2) {
              stockBadge = `<span class="stock-badge-low">🟡 Low Stock (${availableUnits} units)</span>`;
            }

            return `
              <div class="inventory-card">
                <div>
                  <div class="inv-card-top">
                    <div class="inv-badge-large">${item.bloodGroup}</div>
                    <div class="inv-stock-level">
                      <div class="inv-units-available" style="color:${availableUnits > 0 ? 'var(--success)' : 'var(--danger)'}">
                        ${availableUnits}
                      </div>
                      <div class="inv-units-label">Units Available</div>
                    </div>
                  </div>

                  <h4 style="font-size:1.1rem; margin-bottom:4px;">${item.componentType.replace(/_/g, ' ')}</h4>
                  <div style="margin-bottom:12px;">${stockBadge}</div>

                  <div class="inv-meta">
                    <div><strong>Center:</strong> ${bank.name}</div>
                    <div><strong>Address:</strong> ${bank.address || 'Main Campus'}</div>
                    <div style="font-size:0.8rem; color:var(--text-muted); margin-top:4px;">
                      Total in storage: ${item.totalUnits} • Reserved: ${item.reservedUnits}
                    </div>
                  </div>
                </div>

                <div class="inv-actions">
                  <button class="btn btn-primary btn-sm btn-block" onclick="window.requestSpecificStock('${item.bloodGroup}', '${item.componentType}', '${bank.hospitalId || ''}')">
                    🩸 Request This Blood
                  </button>
                  ${bank.phone ? `
                    <a href="tel:${bank.phone}" class="btn btn-secondary btn-sm" title="Call Blood Bank">
                      📞 Call
                    </a>
                  ` : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `}
    </div>
  `;
}

function attachLookupEvents() {
  // Blood group pill buttons
  document.querySelectorAll('#bloodSelector [data-bg]').forEach(btn => {
    btn.addEventListener('click', () => {
      selectedBloodGroup = btn.getAttribute('data-bg');
      renderApp();
    });
  });

  // Component dropdown
  document.getElementById('componentSelect')?.addEventListener('change', (e) => {
    selectedComponent = e.target.value;
    renderApp();
  });

  // Bank dropdown
  document.getElementById('bankSelect')?.addEventListener('change', (e) => {
    selectedBankId = e.target.value;
    renderApp();
  });

  // Hero CTAs
  document.getElementById('heroNeedBloodBtn')?.addEventListener('click', () => switchView('emergency'));
  document.getElementById('heroJoinDonorBtn')?.addEventListener('click', () => {
    if (!currentUser) {
      showAuthModal('register', 'DONOR');
    } else {
      switchView('donors');
    }
  });

  // Global helper hooks
  window.initiateEmergencyRequest = (bg) => {
    switchView('emergency', { prefill: { bloodGroup: bg } });
  };

  window.requestSpecificStock = (bg, component, hospitalId) => {
    switchView('emergency', { prefill: { bloodGroup: bg, componentType: component, hospitalId } });
  };
}

// ═══════════════════════════════════════════════════════
// VIEW 2: EMERGENCY BLOOD REQUEST ("PERSON LOOKING FOR BLOOD")
// ═══════════════════════════════════════════════════════
function renderEmergencyRequestView() {
  const prefill = requestPrefill || {};
  const hospitalOptions = hospitalsList.map(h => `
    <option value="${h.id}" ${prefill.hospitalId === h.id ? 'selected' : ''}>
      ${h.name} (${h.address || 'Emergency Wing'})
    </option>
  `).join('');

  return `
    <div style="max-width: 800px; margin: 0 auto;">
      <!-- Emergency Header -->
      <div class="card" style="border-top: 4px solid var(--primary); margin-bottom: 24px;">
        <div style="display:flex; align-items:center; gap:12px; margin-bottom:8px;">
          <span style="font-size:1.8rem;" class="emergency-pulse">🚨</span>
          <div>
            <h2 style="font-size:1.5rem; margin:0;">Emergency Blood Request Form</h2>
            <p style="color:var(--text-secondary); font-size:0.92rem; margin:0;">
              For patients, family members, or attendants urgently seeking blood.
            </p>
          </div>
        </div>
        <p style="font-size:0.9rem; color:var(--text-muted); margin-top:12px; border-top:1px solid var(--border); padding-top:10px;">
          ⚡ <strong>How LifeStream Fulfills Your Request:</strong> We automatically check and reserve matching units in verified blood bank storage. If there is an inventory shortage, the system instantly alerts nearby eligible donors (within 50km) who are medically cleared under our strict 6-month safety cooldown.
        </p>
      </div>

      <!-- Main Request Form -->
      <div class="card">
        <form id="emergencyRequestForm">
          <h3 style="font-size:1.15rem; margin-bottom:16px; border-bottom:1px solid var(--border); padding-bottom:8px;">
            1. Patient & Medical Need
          </h3>

          <div class="form-group">
            <label>Patient Full Name</label>
            <input type="text" id="emPatientName" placeholder="Patient Name (or leave blank for confidential emergency)" />
            <div class="form-hint">Patient names are kept strictly confidential and only shown to verified hospital staff.</div>
          </div>

          <div style="display:grid; grid-template-columns: 1fr 1fr; gap:16px;">
            <div class="form-group">
              <label>Blood Group Needed *</label>
              <select id="emBloodGroup" required>
                ${['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map(bg => `
                  <option value="${bg}" ${prefill.bloodGroup === bg ? 'selected' : ''}>${bg}</option>
                `).join('')}
              </select>
            </div>

            <div class="form-group">
              <label>Component Type *</label>
              <select id="emComponent" required>
                <option value="WHOLE_BLOOD" ${prefill.componentType === 'WHOLE_BLOOD' ? 'selected' : ''}>Whole Blood</option>
                <option value="RED_CELLS" ${prefill.componentType === 'RED_CELLS' ? 'selected' : ''}>Packed Red Cells (PRBC)</option>
                <option value="PLATELETS" ${prefill.componentType === 'PLATELETS' ? 'selected' : ''}>Platelets</option>
                <option value="PLASMA" ${prefill.componentType === 'PLASMA' ? 'selected' : ''}>Fresh Frozen Plasma (FFP)</option>
                <option value="CRYOPRECIPITATE" ${prefill.componentType === 'CRYOPRECIPITATE' ? 'selected' : ''}>Cryoprecipitate</option>
              </select>
            </div>
          </div>

          <div style="display:grid; grid-template-columns: 1fr 1fr; gap:16px;">
            <div class="form-group">
              <label>Required Units *</label>
              <input type="number" id="emUnits" min="1" max="20" value="2" required />
            </div>

            <div class="form-group">
              <label>Urgency Level *</label>
              <select id="emUrgency" required>
                <option value="EMERGENCY">🚨 EMERGENCY (Immediate surgery / Trauma)</option>
                <option value="URGENT">⚠️ URGENT (Required within 12 hours)</option>
                <option value="ROUTINE">ℹ️ ROUTINE (Scheduled procedure)</option>
              </select>
            </div>
          </div>

          <div class="form-group">
            <label>Receiving Hospital *</label>
            <select id="emHospital" required>
              ${hospitalOptions.length > 0 ? hospitalOptions : '<option value="">No verified hospitals found</option>'}
            </select>
            <div class="form-hint">Select the hospital where the patient is currently admitted or being transported.</div>
          </div>

          <div class="form-group">
            <label>Emergency Notes / Ward / Doctor (Optional)</label>
            <textarea id="emNotes" rows="2" placeholder="e.g. Admitted in ICU Bed 14, Dr. Smith on call"></textarea>
          </div>

          <!-- Seamless Guest Authentication Section -->
          ${!currentUser ? `
            <div style="margin-top:24px; padding:18px; background:var(--surface-alt); border-radius:var(--radius); border:1px solid var(--border);">
              <h3 style="font-size:1.1rem; margin-bottom:8px; color:var(--text);">
                2. Requester Contact Information
              </h3>
              <p style="font-size:0.85rem; color:var(--text-muted); margin-bottom:14px;">
                Enter your details so hospital staff and coordinators can contact you with updates. An account is created automatically to track your request in real-time.
              </p>

              <div class="form-group">
                <label>Your Name *</label>
                <input type="text" id="guestFullName" placeholder="Family member or attendant name" required />
              </div>

              <div style="display:grid; grid-template-columns: 1fr 1fr; gap:16px;">
                <div class="form-group">
                  <label>Mobile / WhatsApp Number *</label>
                  <input type="tel" id="guestPhone" placeholder="+919876543210" required />
                </div>
                <div class="form-group">
                  <label>Email Address *</label>
                  <input type="email" id="guestEmail" placeholder="attendant@example.com" required />
                </div>
              </div>

              <div class="form-group">
                <label>Create a Password (to track your request) *</label>
                <input type="password" id="guestPassword" placeholder="Minimum 8 characters" required minlength="8" />
              </div>

              <div style="font-size:0.85rem; text-align:right;">
                <a href="#" id="toggleGuestLogin" style="color:var(--primary); font-weight:600;">
                  Already have an account? Sign in here
                </a>
              </div>
            </div>
          ` : `
            <div style="margin-top:20px; padding:12px; background:var(--surface-alt); border-radius:var(--radius); font-size:0.9rem;">
              Submitting as: <strong>${currentUser.fullName}</strong> (${currentUser.email})
            </div>
          `}

          <div style="margin-top:24px;">
            <button type="submit" class="btn btn-primary btn-lg btn-block emergency-pulse" id="submitRequestBtn">
              🚨 Submit Emergency Request & Track Live
            </button>
          </div>
        </form>
      </div>

      <!-- Quick Hotline Card -->
      <div class="card" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:16px;">
        <div>
          <div style="font-weight:700;">Need direct medical dispatch support?</div>
          <div style="font-size:0.88rem; color:var(--text-muted);">Hospitals and blood banks operate emergency dispatch lines 24/7.</div>
        </div>
        <div>
          <a href="tel:108" class="btn btn-secondary">📞 Call Emergency 108</a>
        </div>
      </div>
    </div>
  `;
}

function attachEmergencyEvents() {
  document.getElementById('toggleGuestLogin')?.addEventListener('click', (e) => {
    e.preventDefault();
    showAuthModal('login');
  });

  const form = document.getElementById('emergencyRequestForm');
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById('submitRequestBtn');
    submitBtn.disabled = true;
    submitBtn.innerText = 'Submitting Emergency Request...';

    try {
      // 1. If guest, register and log in first
      if (!currentUser) {
        const fullName = document.getElementById('guestFullName')?.value;
        const phone = document.getElementById('guestPhone')?.value;
        const email = document.getElementById('guestEmail')?.value;
        const password = document.getElementById('guestPassword')?.value;

        if (!fullName || !phone || !email || !password) {
          throw new Error('Please fill in all contact information fields.');
        }

        const regResult = await auth.register({
          fullName,
          email,
          password,
          phone,
          role: 'PATIENT',
        });
        currentUser = auth.getUser();
        renderHeader();
      }

      // 2. Submit the blood request
      const payload = {
        patientName: document.getElementById('emPatientName').value || undefined,
        bloodGroup: document.getElementById('emBloodGroup').value,
        componentType: document.getElementById('emComponent').value,
        requiredUnits: Number(document.getElementById('emUnits').value),
        urgency: document.getElementById('emUrgency').value,
        hospitalId: document.getElementById('emHospital').value,
        notes: document.getElementById('emNotes').value || undefined,
      };

      const requestRes = await api.post('/requests', payload);

      showToast('Emergency request submitted! Live tracking activated.', 'success', 6000);
      requestPrefill = null;
      
      // Navigate to patient dashboard to track
      switchView('dashboard');
    } catch (err) {
      showToast(`Request submission failed: ${err.message}`, 'error', 6000);
      submitBtn.disabled = false;
      submitBtn.innerText = '🚨 Submit Emergency Request & Track Live';
    }
  });
}

// ═══════════════════════════════════════════════════════
// VIEW 3: MEDICAL CENTERS & BLOOD BANKS DIRECTORY
// ═══════════════════════════════════════════════════════
function renderCentersView() {
  return `
    <div class="card" style="margin-bottom:24px;">
      <h2 style="font-size:1.5rem; margin-bottom:8px;">🏥 Verified Medical Centers & Blood Banks</h2>
      <p style="color:var(--text-secondary); font-size:0.95rem;">
        All centers connected to LifeStream are certified, inspected, and maintain active inventory locks for emergency dispatches.
      </p>
    </div>

    <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap:20px;">
      <!-- Hospitals -->
      <div class="card">
        <h3 style="font-size:1.2rem; margin-bottom:16px; display:flex; align-items:center; gap:8px;">
          <span>🏥</span> Emergency Hospitals (${hospitalsList.length})
        </h3>
        ${hospitalsList.map(h => `
          <div style="padding:14px 0; border-bottom:1px solid var(--border);">
            <div style="display:flex; justify-content:space-between; align-items:flex-start;">
              <div>
                <h4 style="font-size:1.05rem; margin-bottom:4px;">${h.name}</h4>
                <div style="font-size:0.85rem; color:var(--text-secondary);">${h.address || 'Central District'}</div>
                <div style="font-size:0.8rem; color:var(--text-muted); margin-top:2px;">
                  GPS: ${h.latitude}, ${h.longitude}
                </div>
              </div>
              <span class="badge badge-success">Verified</span>
            </div>
            <div style="margin-top:10px; display:flex; gap:10px;">
              ${h.phone ? `<a href="tel:${h.phone}" class="btn btn-secondary btn-sm">📞 Call Hospital</a>` : ''}
              <button class="btn btn-primary btn-sm" onclick="window.requestForHospital('${h.id}')">
                🩸 Request Blood Here
              </button>
            </div>
          </div>
        `).join('')}
      </div>

      <!-- Blood Banks -->
      <div class="card">
        <h3 style="font-size:1.2rem; margin-bottom:16px; display:flex; align-items:center; gap:8px;">
          <span>🩸</span> Connected Blood Banks (${bloodBanksList.length})
        </h3>
        ${bloodBanksList.map(b => `
          <div style="padding:14px 0; border-bottom:1px solid var(--border);">
            <div style="display:flex; justify-content:space-between; align-items:flex-start;">
              <div>
                <h4 style="font-size:1.05rem; margin-bottom:4px;">${b.name}</h4>
                <div style="font-size:0.85rem; color:var(--text-secondary);">${b.address || 'Medical Corridor'}</div>
              </div>
              <span class="badge badge-info">Real-time Stock</span>
            </div>
            <div style="margin-top:10px; display:flex; gap:10px;">
              ${b.phone ? `<a href="tel:${b.phone}" class="btn btn-secondary btn-sm">📞 Call Bank</a>` : ''}
              <button class="btn btn-secondary btn-sm" onclick="window.viewBankStock('${b.id}')">
                📦 Check Live Stock
              </button>
            </div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

function attachCentersEvents() {
  window.requestForHospital = (hospitalId) => {
    switchView('emergency', { prefill: { hospitalId } });
  };

  window.viewBankStock = (bankId) => {
    selectedBankId = bankId;
    switchView('lookup');
  };
}

// ═══════════════════════════════════════════════════════
// VIEW 4: PUBLIC DONORS NETWORK & 6-MONTH COOLDOWN
// ═══════════════════════════════════════════════════════
function renderDonorsView() {
  const bgCounts = donorSummary.byBloodGroup || {};
  const bloodGroups = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'];

  return `
    <div class="hero-banner" style="background: linear-gradient(135deg, #0f766e 0%, #115e59 100%);">
      <div class="hero-content">
        <h1 class="hero-title">LifeStream Volunteer Donor Network</h1>
        <p class="hero-subtitle">
          When blood bank storage has shortages during major emergencies, our automated dispatch algorithm matches nearby verified donors within 50km based on strict health eligibility.
        </p>
        <div class="hero-actions">
          <button class="btn btn-primary btn-lg" id="joinDonorBtn">
            🤝 Register as a Blood Donor
          </button>
        </div>
      </div>
    </div>

    <!-- Aggregate Stats -->
    <div class="grid-stats">
      <div class="stat-card">
        <div class="stat-card-title">Network Donors</div>
        <div class="stat-card-number" style="color:#0f766e;">${donorSummary.totalDonors || '10+'}</div>
        <div class="stat-card-label">Registered life savers</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-title">Ready for Match</div>
        <div class="stat-card-number" style="color:var(--success);">${donorSummary.availableDonors || '8+'}</div>
        <div class="stat-card-label">Active & in geographic range</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-title">Safety Protocol</div>
        <div class="stat-card-number" style="color:var(--warning);">6 Months</div>
        <div class="stat-card-label">Enforced recovery cooldown</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-title">Privacy Protection</div>
        <div class="stat-card-number" style="color:var(--info);">Zero PII</div>
        <div class="stat-card-label">No patient data leaked</div>
      </div>
    </div>

    <!-- Blood Group Network Distribution -->
    <div class="card">
      <div class="card-title">Registered Donors by Blood Group</div>
      <div class="blood-selector-grid" style="margin-top:16px;">
        ${bloodGroups.map(bg => `
          <div class="stat-card" style="text-align:center; padding:16px 8px; margin:0;">
            <div style="font-size:1.4rem; font-weight:800; color:var(--primary);">${bg}</div>
            <div style="font-size:1.2rem; font-weight:700; margin-top:4px;">${bgCounts[bg] || 0}</div>
            <div style="font-size:0.75rem; color:var(--text-muted);">Donors</div>
          </div>
        `).join('')}
      </div>
    </div>

    <!-- 6-Month Rule Card -->
    <div class="card">
      <h3 style="font-size:1.2rem; margin-bottom:12px; color:var(--text);">
        🛡️ Why the 6-Month Cooldown Rule is Enforced
      </h3>
      <p style="font-size:0.92rem; color:var(--text-secondary); line-height:1.7;">
        Under medical safety regulations, safe red blood cell replenishment requires time. LifeStream's dispatch algorithm strictly enforces a <strong>6-month recovery period</strong> from any confirmed donation before a donor becomes eligible to be matched again. This prevents donor fatigue, protects hemoglobin levels, and ensures every transfusion is safe for both donor and recipient.
      </p>
    </div>
  `;
}

function attachDonorsEvents() {
  document.getElementById('joinDonorBtn')?.addEventListener('click', () => {
    if (!currentUser) {
      showAuthModal('register', 'DONOR');
    } else if (currentUser.role === 'DONOR') {
      showToast('You are already registered as a donor!', 'info');
      switchView('dashboard');
    } else {
      showToast('You are currently signed in as a Patient/Staff. Sign out to create a donor account.', 'info');
    }
  });
}

// ═══════════════════════════════════════════════════════
// VIEW 5: ROLE-BASED DASHBOARDS
// ═══════════════════════════════════════════════════════
function renderRoleDashboard(container) {
  switch (currentUser.role) {
    case 'PATIENT':
      renderPatientDashboard(container);
      break;
    case 'DONOR':
      renderDonorDashboard(container);
      break;
    case 'HOSPITAL_STAFF':
      renderHospitalDashboard(container);
      break;
    case 'BLOOD_BANK_STAFF':
      renderBloodBankDashboard(container);
      break;
    case 'ADMIN':
      renderAdminDashboard(container);
      break;
    default:
      switchView('lookup');
  }
}

// ── PATIENT DASHBOARD ──────────────────────────────────
async function renderPatientDashboard(container) {
  container.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:20px; flex-wrap:wrap; gap:12px;">
      <div>
        <h2>Patient / Requester Dashboard</h2>
        <p style="color:var(--text-muted); font-size:0.9rem;">Track live progress and fulfillment status of your blood requests</p>
      </div>
      <button class="btn btn-primary" id="dashboardNewReqBtn">🚨 + New Emergency Request</button>
    </div>
    <div id="requestsList"><p>Loading your requests...</p></div>
  `;

  document.getElementById('dashboardNewReqBtn')?.addEventListener('click', () => switchView('emergency'));
  loadPatientRequests();
}

async function loadPatientRequests() {
  const container = document.getElementById('requestsList');
  if (!container) return;

  try {
    const list = await api.get('/requests');
    if (list.length === 0) {
      container.innerHTML = `
        <div class="card" style="text-align:center; padding:40px 20px;">
          <p style="color:var(--text-muted); margin-bottom:16px;">You haven't submitted any blood requests yet.</p>
          <button class="btn btn-primary" onclick="window.switchView('emergency')">Submit Emergency Request</button>
        </div>
      `;
      return;
    }

    container.innerHTML = list.map(r => {
      const invPercent = Math.round((r.inventoryUnits / (r.requiredUnits || 1)) * 100);
      const donorPercent = Math.round(((r.requiredUnits - r.donorUnitsRequired - r.inventoryUnits) / (r.requiredUnits || 1)) * 100);

      let statusBadgeClass = 'badge-warning';
      if (r.status === 'FULFILLED') statusBadgeClass = 'badge-success';
      if (r.status === 'CANCELLED') statusBadgeClass = 'badge-muted';
      if (r.status === 'DONOR_MATCHING' || r.status === 'VERIFIED') statusBadgeClass = 'badge-info';

      return `
        <div class="card" style="border-left: 4px solid ${r.urgency === 'EMERGENCY' ? 'var(--primary)' : 'var(--warning)'};">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:12px;">
            <div>
              <span class="badge ${r.urgency === 'EMERGENCY' ? 'badge-emergency emergency-pulse' : 'badge-warning'}">${r.urgency}</span>
              <span class="badge ${statusBadgeClass}">${r.status}</span>
              <span style="font-size:0.85rem; color:var(--text-muted); margin-left:6px;">ID: ${r.id.slice(0, 8)}</span>
              
              <h3 style="margin-top:10px; font-size:1.3rem;">
                ${r.requiredUnits} Units of ${r.bloodGroup} (${r.componentType.replace(/_/g, ' ')})
              </h3>
              <p style="color:var(--text-secondary); font-size:0.88rem; margin-top:2px;">
                Patient: <strong>${r.patientName || 'Confidential Patient'}</strong> • Submitted: ${new Date(r.createdAt).toLocaleString()}
              </p>
            </div>

            <div>
              ${['PENDING', 'VERIFIED', 'PARTIALLY_FULFILLED', 'DONOR_MATCHING'].includes(r.status) ? `
                <button class="btn btn-danger btn-sm" onclick="window.cancelRequest('${r.id}')">Cancel Request</button>
              ` : ''}
              <button class="btn btn-secondary btn-sm" onclick="window.loadPatientRequests()" title="Refresh Status">🔄 Refresh</button>
            </div>
          </div>

          <!-- Fulfillment Progress Meter -->
          <div style="margin-top:16px;">
            <div style="display:flex; justify-content:space-between; font-size:0.85rem; font-weight:600;">
              <span>Fulfillment Progress</span>
              <span>${r.inventoryUnits} / ${r.requiredUnits} Units Secured</span>
            </div>
            <div class="fulfillment-meter">
              <div class="meter-inventory" style="width:${invPercent}%;" title="Blood Bank Stock: ${r.inventoryUnits} units"></div>
              <div class="meter-donors" style="width:${Math.max(0, donorPercent)}%;" title="Donor Fulfilled"></div>
            </div>
          </div>

          <div style="margin-top:14px; background:var(--surface-alt); padding:12px; border-radius:var(--radius); display:flex; flex-wrap:wrap; gap:20px; font-size:0.9rem;">
            <div><strong>Blood Bank Units Reserved:</strong> ${r.inventoryUnits}</div>
            <div><strong>Shortage Needed from Donors:</strong> ${r.donorUnitsRequired}</div>
            <div><strong>Current Stage:</strong> ${r.status}</div>
          </div>
        </div>
      `;
    }).join('');
  } catch (err) {
    container.innerHTML = `<p style="color:var(--danger)">Failed loading requests: ${err.message}</p>`;
  }
}
window.loadPatientRequests = loadPatientRequests;

// ── DONOR DASHBOARD ────────────────────────────────────
async function renderDonorDashboard(container) {
  const donorProfile = currentUser.donorProfile || {};
  const eligibility = currentUser.eligibility || { isEligible: true };

  container.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:20px; flex-wrap:wrap; gap:12px;">
      <div>
        <h2>Volunteer Donor Portal</h2>
        <p style="color:var(--text-muted); font-size:0.9rem;">Manage availability, receive nearby emergency alerts, and view donation history</p>
      </div>
      <button class="btn btn-primary btn-sm" id="updateLocationBtn">📍 Update GPS Coordinates</button>
    </div>

    <div class="grid-stats">
      <div class="stat-card">
        <div class="stat-card-title">Registered Blood Group</div>
        <div class="stat-card-number">${donorProfile.bloodGroup || 'O+'}</div>
        <div class="stat-card-label">Verified Medical Group</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-title">6-Month Cooldown</div>
        <div class="stat-card-number" style="color:${eligibility.isEligible ? 'var(--success)' : 'var(--primary)'}">
          ${eligibility.isEligible ? 'Eligible' : 'Cooldown'}
        </div>
        <div class="stat-card-label">
          ${eligibility.isEligible ? 'Ready to respond' : `Next: ${new Date(eligibility.nextEligibleDate).toLocaleDateString()}`}
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-card-title">Availability Status</div>
        <div class="stat-card-number" style="color:var(--success);">Active</div>
        <div class="stat-card-label">Alerts sent via Push & Dashboard</div>
      </div>
    </div>

    <!-- Active Matches -->
    <div class="card">
      <div class="card-title">Active Emergency Match Alerts</div>
      <div id="donorMatchesList"><p>Loading alerts...</p></div>
    </div>

    <!-- Donation History -->
    <div class="card">
      <div class="card-title">My Donation History</div>
      <div id="donorHistoryList"><p>Loading history...</p></div>
    </div>
  `;

  document.getElementById('updateLocationBtn')?.addEventListener('click', async () => {
    try {
      const coords = await locationHelper.getCurrentCoordinates();
      await api.put('/donors/me/location', coords);
      showToast(`GPS Location updated (${coords.latitude}, ${coords.longitude})`, 'success');
    } catch (e) {
      showToast(`Location update failed: ${e.message}`, 'error');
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
      container.innerHTML = `<p style="color:var(--text-muted)">No active alerts right now. When a patient nearby needs your blood group, an instant alert will appear here.</p>`;
      return;
    }

    container.innerHTML = matches.map(m => `
      <div style="border-bottom:1px solid var(--border); padding:16px 0; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
        <div>
          <span class="badge ${m.status === 'NOTIFIED' ? 'badge-emergency emergency-pulse' : 'badge-success'}">${m.status}</span>
          <span style="font-weight:700; margin-left:8px; font-size:1.05rem;">Distance: ~${m.distanceKm || 2} km away</span>
          <p style="font-size:0.85rem; color:var(--text-muted); margin-top:4px;">Notified: ${new Date(m.createdAt).toLocaleString()}</p>
        </div>
        <div>
          ${m.status === 'NOTIFIED' ? `
            <button class="btn btn-success btn-sm" onclick="window.respondMatch('${m.id}', 'ACCEPT')">Accept & Donate</button>
            <button class="btn btn-secondary btn-sm" onclick="window.respondMatch('${m.id}', 'REJECT')">Decline</button>
          ` : `
            <span class="badge badge-info">${m.status}</span>
          `}
        </div>
      </div>
    `).join('');
  } catch (err) {
    container.innerHTML = `<p style="color:var(--danger)">Failed loading match alerts: ${err.message}</p>`;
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
      <div class="table-responsive">
        <table>
          <thead>
            <tr><th>Date</th><th>Blood Group</th><th>Units Donated</th><th>Status</th></tr>
          </thead>
          <tbody>
            ${list.map(d => `
              <tr>
                <td>${new Date(d.donationDate).toLocaleDateString()}</td>
                <td><span class="badge badge-info">${d.bloodGroup}</span></td>
                <td><strong>${d.unitsDonated}</strong></td>
                <td><span class="badge badge-success">${d.status}</span></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  } catch (err) {
    container.innerHTML = `<p style="color:var(--danger)">Failed loading donation history: ${err.message}</p>`;
  }
}

// ── HOSPITAL DASHBOARD ─────────────────────────────────
async function renderHospitalDashboard(container) {
  container.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:20px; flex-wrap:wrap; gap:12px;">
      <div>
        <h2>Hospital Staff Coordination Queue</h2>
        <p style="color:var(--text-muted); font-size:0.9rem;">Verify emergency blood requests and trigger automated inventory locks</p>
      </div>
    </div>
    <div class="tabs">
      <button class="tab-btn active" id="tabReqBtn">Pending Requests Queue</button>
      <button class="tab-btn" id="tabInvBtn">Live Blood Bank Inventory</button>
    </div>
    <div id="hospitalTabContent"><p>Loading...</p></div>
  `;

  document.getElementById('tabReqBtn')?.addEventListener('click', (e) => {
    setActiveTab(e.target);
    loadHospitalRequests();
  });
  document.getElementById('tabInvBtn')?.addEventListener('click', (e) => {
    setActiveTab(e.target);
    loadHospitalInventory();
  });

  loadHospitalRequests();
}

function setActiveTab(el) {
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  el.classList.add('active');
}

async function loadHospitalRequests() {
  const container = document.getElementById('hospitalTabContent');
  if (!container) return;
  try {
    const list = await api.get('/requests');
    if (list.length === 0) {
      container.innerHTML = `<div class="card"><p>No blood requests currently in queue.</p></div>`;
      return;
    }

    // Sort: EMERGENCY first, then URGENT, then ROUTINE
    const urgencyOrder = { EMERGENCY: 0, URGENT: 1, ROUTINE: 2 };
    list.sort((a, b) => (urgencyOrder[a.urgency] ?? 3) - (urgencyOrder[b.urgency] ?? 3));

    container.innerHTML = list.map(r => `
      <div class="card" style="border-left: 4px solid ${r.urgency === 'EMERGENCY' ? 'var(--primary)' : 'var(--warning)'};">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:12px;">
          <div>
            <span class="badge ${r.urgency === 'EMERGENCY' ? 'badge-emergency emergency-pulse' : 'badge-warning'}">${r.urgency}</span>
            <span class="badge badge-info">${r.status}</span>
            <h3 style="margin-top:8px;">${r.requiredUnits} Units of ${r.bloodGroup} (${r.componentType})</h3>
            <p style="font-size:0.85rem; color:var(--text-secondary); margin-top:2px;">
              Patient: <strong>${r.patientName || 'Anonymous / Confidential'}</strong> • Notes: ${r.notes || 'None'}
            </p>
          </div>
          <div style="display:flex; gap:8px;">
            ${r.status === 'PENDING' ? `
              <button class="btn btn-primary btn-sm emergency-pulse" onclick="window.verifyRequest('${r.id}')">
                🛡️ Verify & Check Stock
              </button>
            ` : ''}
            ${['PARTIALLY_FULFILLED', 'DONOR_MATCHING'].includes(r.status) ? `
              <button class="btn btn-secondary btn-sm" onclick="window.viewCandidates('${r.id}')">
                👥 Review Donor Candidates
              </button>
            ` : ''}
          </div>
        </div>
        <div style="margin-top:14px; background:var(--surface-alt); padding:10px 14px; border-radius:var(--radius); font-size:0.9rem; display:flex; gap:20px;">
          <span><strong>Inventory Reserved:</strong> ${r.inventoryUnits}</span>
          <span><strong>Shortage for Donors:</strong> ${r.donorUnitsRequired}</span>
        </div>
      </div>
    `).join('');
  } catch (err) {
    container.innerHTML = `<p style="color:var(--danger)">Failed loading hospital queue: ${err.message}</p>`;
  }
}

async function loadHospitalInventory() {
  const container = document.getElementById('hospitalTabContent');
  if (!container) return;
  try {
    const stock = await api.get('/inventory');
    container.innerHTML = `
      <div class="card">
        <div class="card-title">Real-Time Blood Bank Storage</div>
        <div class="table-responsive">
          <table>
            <thead>
              <tr><th>Blood Group</th><th>Component</th><th>Total Stock</th><th>Reserved</th><th>Available Units</th></tr>
            </thead>
            <tbody>
              ${stock.map(s => `
                <tr>
                  <td><span class="badge badge-emergency">${s.bloodGroup}</span></td>
                  <td>${s.componentType.replace(/_/g, ' ')}</td>
                  <td>${s.totalUnits}</td>
                  <td><span style="color:var(--primary); font-weight:600;">${s.reservedUnits}</span></td>
                  <td><strong style="color:var(--success); font-size:1.1rem;">${Math.max(0, s.totalUnits - s.reservedUnits)}</strong></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } catch (err) {
    container.innerHTML = `<p style="color:var(--danger)">Failed loading inventory: ${err.message}</p>`;
  }
}

// ── BLOOD BANK DASHBOARD ───────────────────────────────
async function renderBloodBankDashboard(container) {
  container.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:20px; flex-wrap:wrap; gap:12px;">
      <div>
        <h2>Blood Bank Stock Management</h2>
        <p style="color:var(--text-muted); font-size:0.9rem;">Maintain live stock levels and component inventories</p>
      </div>
      <button class="btn btn-primary" id="updateStockBtn">+ Add / Update Inventory Entry</button>
    </div>
    <div id="bankInventoryList"><p>Loading stock...</p></div>
  `;

  document.getElementById('updateStockBtn')?.addEventListener('click', () => showStockModal());
  loadBankInventory();
}

async function loadBankInventory() {
  try {
    const stock = await api.get('/inventory');
    document.getElementById('bankInventoryList').innerHTML = `
      <div class="card">
        <div class="table-responsive">
          <table>
            <thead>
              <tr><th>Blood Group</th><th>Component</th><th>Total Units</th><th>Reserved Units</th><th>Available for Allocation</th></tr>
            </thead>
            <tbody>
              ${stock.map(s => {
                const avail = Math.max(0, s.totalUnits - s.reservedUnits);
                return `
                  <tr>
                    <td><span class="badge badge-emergency">${s.bloodGroup}</span></td>
                    <td>${s.componentType.replace(/_/g, ' ')}</td>
                    <td>${s.totalUnits}</td>
                    <td>${s.reservedUnits}</td>
                    <td>
                      <strong style="color:${avail > 0 ? 'var(--success)' : 'var(--danger)'}; font-size:1.1rem;">
                        ${avail}
                      </strong>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } catch (err) {
    document.getElementById('bankInventoryList').innerHTML = `<p style="color:var(--danger)">Failed loading inventory: ${err.message}</p>`;
  }
}

// ── ADMIN DASHBOARD ──── delegated to admin.js ─────────
// renderAdminDashboard is imported from './admin.js' at the top of this file.

// ═══════════════════════════════════════════════════════
// GLOBAL ACTIONS & WORKFLOW TRIGGERS
// ═══════════════════════════════════════════════════════
window.verifyRequest = async function(requestId) {
  if (!confirm('Verify request and automatically reserve available blood bank inventory?')) return;
  try {
    const res = await api.patch(`/requests/${requestId}/verify`, {});
    showToast(`Verified! Reserved ${res.inventoryUnits} inventory units. Shortage for donors: ${res.donorUnitsRequired}. Matches notified: ${res.matchesGenerated}`, 'success', 6000);
    renderApp();
  } catch (err) {
    showToast(`Verification failed: ${err.message}`, 'error');
  }
};

window.cancelRequest = async function(requestId) {
  if (!confirm('Are you sure you want to cancel this request? Any reserved inventory will be released back to the stock pool.')) return;
  try {
    await api.patch(`/requests/${requestId}/cancel`);
    showToast('Request cancelled. Inventory reservations released.', 'info');
    renderApp();
  } catch (err) {
    showToast(`Cancellation failed: ${err.message}`, 'error');
  }
};

window.respondMatch = async function(matchId, action) {
  try {
    await api.patch(`/matches/${matchId}/respond`, { action });
    showToast(`Match response recorded: ${action}`, 'success');
    renderApp();
  } catch (err) {
    showToast(`Failed to respond: ${err.message}`, 'error');
  }
};

window.viewCandidates = async function(requestId) {
  try {
    const matches = await api.get(`/matches/request/${requestId}`);
    showCandidatesModal(matches, requestId);
  } catch (err) {
    showToast(`Failed to load candidates: ${err.message}`, 'error');
  }
};

window.switchView = switchView;

// ═══════════════════════════════════════════════════════
// MODALS
// ═══════════════════════════════════════════════════════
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

  // Close on backdrop click
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) overlay.remove();
  });
}

function showAuthModal(mode = 'login', prefillRole = 'PATIENT') {
  const isLogin = mode === 'login';
  const html = `
    <form id="authForm">
      <div class="form-group" id="nameGroup" style="display:${isLogin ? 'none' : 'block'};">
        <label>Full Name</label>
        <input type="text" id="authName" placeholder="e.g. Jane Doe" ${isLogin ? '' : 'required'} />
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
          <option value="PATIENT" ${prefillRole === 'PATIENT' ? 'selected' : ''}>Patient / Family Requester</option>
          <option value="DONOR" ${prefillRole === 'DONOR' ? 'selected' : ''}>Volunteer Blood Donor</option>
        </select>
      </div>
      <div class="form-group" id="bloodGroupDiv" style="display:${!isLogin && prefillRole === 'DONOR' ? 'block' : 'none'};">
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
        <label>Mobile / WhatsApp Number</label>
        <input type="tel" id="authPhone" placeholder="+919876543210" />
      </div>
      <button type="submit" class="btn btn-primary btn-block">${isLogin ? 'Sign In' : 'Create Account'}</button>
      <div style="text-align:center; margin-top:14px; font-size:0.88rem;">
        <a href="#" id="toggleAuthMode" style="color:var(--primary); font-weight:600;">
          ${isLogin ? "Don't have an account? Sign up" : 'Already have an account? Sign in'}
        </a>
      </div>
    </form>
  `;

  showModal(isLogin ? 'Sign In to LifeStream' : 'Create an Account', html);

  const roleSelect = document.getElementById('authRole');
  roleSelect?.addEventListener('change', () => {
    document.getElementById('bloodGroupDiv').style.display = roleSelect.value === 'DONOR' ? 'block' : 'none';
  });

  document.getElementById('toggleAuthMode')?.addEventListener('click', (e) => {
    e.preventDefault();
    showAuthModal(isLogin ? 'register' : 'login', prefillRole);
  });

  document.getElementById('authForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('authEmail').value;
    const password = document.getElementById('authPassword').value;

    try {
      if (isLogin) {
        await auth.login(email, password);
        showToast('Welcome back!', 'success');
      } else {
        const fullName = document.getElementById('authName').value;
        const role = document.getElementById('authRole').value;
        const phone = document.getElementById('authPhone').value;
        const bloodGroup = document.getElementById('authBloodGroup')?.value;
        await auth.register({ fullName, email, password, role, phone, bloodGroup });
        showToast('Account created successfully!', 'success');
      }
      document.getElementById('appModal')?.remove();
      currentUser = auth.getUser();
      renderApp();
    } catch (err) {
      showToast(`Authentication failed: ${err.message}`, 'error');
    }
  });
}
window.showAuthModal = showAuthModal;

function showCandidatesModal(matches, requestId) {
  const html = `
    <p style="margin-bottom:14px; color:var(--text-secondary); font-size:0.9rem;">
      Candidates ranked by compatibility score, Haversine proximity, and 6-month cooldown clearance.
    </p>
    ${matches.length === 0 ? '<p style="color:var(--text-muted)">No donor candidates matched yet.</p>' : `
      <div class="table-responsive">
        <table>
          <thead>
            <tr><th>Status</th><th>Distance</th><th>Rank Score</th><th>Action</th></tr>
          </thead>
          <tbody>
            ${matches.map(m => `
              <tr>
                <td><span class="badge ${m.status === 'DONATED' ? 'badge-success' : 'badge-warning'}">${m.status}</span></td>
                <td>~${m.distanceKm || 0} km</td>
                <td><strong>${Math.round((m.rankScore || 0) * 100)}%</strong></td>
                <td>
                  ${m.status !== 'DONATED' ? `
                    <button class="btn btn-success btn-sm" onclick="window.confirmDonation('${m.id}')">Confirm Donated</button>
                  ` : 'Completed'}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `}
  `;
  showModal('Donor Candidates Review', html);
}

window.confirmDonation = async function(matchId) {
  const notes = prompt('Enter donation confirmation notes (optional):', 'Standard hospital transfusion');
  try {
    const res = await api.patch(`/matches/${matchId}/confirm`, { notes });
    showToast(`Donation confirmed! Request Status: ${res.requestStatus}. Shortage remaining: ${res.remainingShortage}`, 'success');
    document.getElementById('appModal')?.remove();
    renderApp();
  } catch (err) {
    showToast(`Confirmation failed: ${err.message}`, 'error');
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
          <option value="RED_CELLS">Packed Red Cells (PRBC)</option>
          <option value="PLATELETS">Platelets</option>
          <option value="PLASMA">Plasma (FFP)</option>
          <option value="CRYOPRECIPITATE">Cryoprecipitate</option>
        </select>
      </div>
      <div class="form-group">
        <label>Total Units in Storage</label>
        <input type="number" id="stockUnits" min="0" max="200" step="1" value="5" required />
      </div>
      <button type="submit" class="btn btn-primary btn-block">Save Inventory Stock</button>
    </form>
  `;
  showModal('Add / Update Blood Inventory Stock', html);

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
      showToast('Inventory stock updated successfully!', 'success');
      await loadCommonData();
      renderApp();
    } catch (err) {
      showToast(`Stock update failed: ${err.message}`, 'error');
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
        <label>Email Address</label>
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
      <button type="submit" class="btn btn-primary btn-block">Provision Staff Account</button>
    </form>
  `;
  showModal('Provision Staff Member Account', html);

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
      showToast('Staff member provisioned successfully!', 'success');
      renderApp();
    } catch (err) {
      showToast(`Provisioning failed: ${err.message}`, 'error');
    }
  });
}
