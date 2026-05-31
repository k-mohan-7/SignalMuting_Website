/* =====================================================
   SilentZone — Unified Dashboard Core Engine
   ===================================================== */

const DAYS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

let currentUser = null;
let profile = null;
let locations = [];
let allBreakTimes = [];
let map = null;
let simMarker = null;
let zoneCircles = [];
let addLocationMap = null;
let addMarker = null;
let addCircle = null;
let lastState = null;
let geoWatchId = null;

// Initial simulator default coordinates (Yadamarri/Chittoor area)
let simLat = 13.1456;
let simLng = 78.9774;
let useSimulator = false;

// Simulated Android status constraints
let simDnd = true;
let simBgLoc = true;

/* ── INIT ─────────────────────────────────────────── */
function init() {
  const raw = localStorage.getItem('sz_user');
  if (!raw) { window.location.replace('login.html'); return; }
  currentUser = JSON.parse(raw);

  // Set top-bar header names
  document.getElementById('tvWelcome').textContent = `Hello, ${(currentUser.username || 'User')}! 👋`;
  document.getElementById('sidebarUsername').textContent = currentUser.username || 'User';
  document.getElementById('sidebarEmail').textContent = currentUser.email || '';
  document.getElementById('sidebarInitial').textContent = (currentUser.username || 'U')[0].toUpperCase();

  // Load all components
  loadAll();
  
  // Set up event listeners and background engines
  setupEventListeners();
  requestNotifPermission();
  startAutomationEngine();
}

async function loadAll() {
  await Promise.all([loadProfile(), loadLocations()]);
  await loadBreakTimes();
  
  // Initialize map and render lists
  initMainMap();
  renderOverview();
  renderZones();
  renderBreakTimes();
  updateMapCircles();
}

/* ── EVENT LISTENERS ── */
function setupEventListeners() {
  // Simulator Switch
  const simToggle = document.getElementById('useSimToggle');
  simToggle.addEventListener('change', function() {
    useSimulator = this.checked;
    if (useSimulator) {
      simLat = +document.getElementById('simLat').value || 13.1456;
      simLng = +document.getElementById('simLng').value || 78.9774;
      placeSimMarker(simLat, simLng);
      map.setView([simLat, simLng], 14);
      showToast('success', 'Simulator Active', 'Drag the marker on the map to simulate location.');
    } else {
      if (simMarker) { simMarker.remove(); simMarker = null; }
      showToast('outside-zone', 'GPS Simulator Disabled', 'Tracking real device hardware GPS.');
    }
    runEngine();
  });

  // Simulator apply/update buttons
  document.getElementById('useSimBtn').addEventListener('click', () => {
    useSimulator = simToggle.checked;
    if (useSimulator) {
      simLat = +document.getElementById('simLat').value || 13.1456;
      simLng = +document.getElementById('simLng').value || 78.9774;
      placeSimMarker(simLat, simLng);
    }
    runEngine();
  });

  document.getElementById('updateSimBtn').addEventListener('click', () => {
    simLat = +document.getElementById('simLat').value;
    simLng = +document.getElementById('simLng').value;
    if (useSimulator && simLat && simLng) {
      placeSimMarker(simLat, simLng);
      map.setView([simLat, simLng], 15);
      runEngine();
    }
  });

  // Logout Button
  document.getElementById('logoutBtn').addEventListener('click', () => {
    localStorage.removeItem('sz_user');
    window.location.replace('login.html');
  });

  // Radius range slider listener in modal
  document.getElementById('addZoneRange').addEventListener('input', function() {
    document.getElementById('addZoneRangeVal').textContent = this.value + 'm';
    if (addMarker) updateAddCircle(addMarker.getLatLng().lat, addMarker.getLatLng().lng, +this.value);
  });
}

/* ── DATA LOADERS ────────────────────────────────── */
async function loadProfile() {
  try {
    const d = await API.getProfile(currentUser.id);
    profile = d.profile || d.data || d;
  } catch(e) {
    profile = {};
  }
}

async function loadLocations() {
  try {
    const d = await API.getLocations(currentUser.id);
    locations = d.locations || d.data || d || [];
    if (!Array.isArray(locations)) locations = [];
  } catch(e) { locations = []; }
  
  // Populate locations dropdown in break modal
  populateLocationsDropdown();
}

async function loadBreakTimes(locationId) {
  try {
    const d = await API.getBreakTimes(currentUser.id, locationId);
    allBreakTimes = d.break_times || d.data || d || [];
    if (!Array.isArray(allBreakTimes)) allBreakTimes = [];
  } catch(e) { allBreakTimes = []; }
}

function populateLocationsDropdown() {
  const select = document.getElementById('breakLocationId');
  if (!select) return;
  if (locations.length === 0) {
    select.innerHTML = `<option value="">-- Add a location first --</option>`;
    return;
  }
  // Load active locations into select
  select.innerHTML = locations
    .filter(z => +z.is_active === 1)
    .map(z => `<option value="${z.id}">${esc(z.name)}</option>`)
    .join('');
}

/* ── OVERVIEW & SYSTEM STATUS BAR ───────────────── */
function renderOverview() {
  updateStatusPanel();
}

/* ── SIMULATED SYSTEM STATUS BAR (PERMISSIONS) ── */
function updateSystemStatusBar() {
  const dndEl = document.getElementById('tvDndStatus');
  const bgEl = document.getElementById('tvBgLocationStatus');
  const modeEl = document.getElementById('tvDeviceMode');

  // DND Access status
  if (simDnd) {
    dndEl.textContent = "🟢 DND access granted";
    dndEl.className = "health-chip granted";
  } else {
    dndEl.textContent = "🔴 DND access required — tap to enable";
    dndEl.className = "health-chip required";
  }

  // Background Location status
  if (simBgLoc) {
    bgEl.textContent = "🟢 Background location granted";
    bgEl.className = "health-chip granted";
  } else {
    bgEl.textContent = "🔴 Background location: set to Allow all the time";
    bgEl.className = "health-chip required";
  }

  // Current phone mode status text
  const state = computeCurrentState();
  let modeLabel = "Normal Mode";
  if (state.type === 'zone') {
    modeLabel = formatMode(state.zone.silent_mode_type);
  } else if (state.type === 'break') {
    modeLabel = formatMode(state.breakMode);
  } else {
    modeLabel = formatMode(state.mode);
  }
  modeEl.textContent = `📱 Phone mode now: ${modeLabel}`;
}

function toggleSimDnd() {
  simDnd = !simDnd;
  updateSystemStatusBar();
  showToast(simDnd ? 'success' : 'error', simDnd ? 'DND Access Granted' : 'DND Access Revoked', simDnd ? 'Silent and Vibrate modes will execute correctly.' : 'DND permissions are now simulated as missing.');
  runEngine();
}

function toggleSimBgLoc() {
  simBgLoc = !simBgLoc;
  updateSystemStatusBar();
  showToast(simBgLoc ? 'success' : 'error', simBgLoc ? 'Background GPS Active' : 'Background GPS Paused', simBgLoc ? 'Automation monitors position continuously.' : 'Background tracking is now simulated as missing.');
  runEngine();
}

/* ── STATUS CARD PANEL (MIRRORS ANDROID STUDIO) ── */
function updateStatusPanel() {
  const state = computeCurrentState();
  const titleModeEl = document.getElementById('statusMode');
  const descDetailEl = document.getElementById('statusDetail');

  const modeTextEl = document.getElementById('tvStatusMode');
  const coordsEl = document.getElementById('tvStatusCoords');
  const locationEl = document.getElementById('tvStatusLocation');
  const breakStatusEl = document.getElementById('tvBreakStatus');
  const addressEl = document.getElementById('tvStatusAddress');

  let modeLabel = '';
  let colorClass = 'green';
  let emojiMode = '';

  // Get active coordinates
  const lat = useSimulator ? simLat : (simLat);
  const lng = useSimulator ? simLng : (simLng);

  // Set system permissions status
  updateSystemStatusBar();

  // Evaluate DND check
  let currentActiveMode = 'normal';
  if (state.type === 'zone') {
    currentActiveMode = state.zone.silent_mode_type;
  } else if (state.type === 'break') {
    currentActiveMode = state.breakMode;
  } else {
    currentActiveMode = state.mode;
  }

  // Override mode to Normal if DND is turned off and target is Silent/DND
  if (!simDnd && (currentActiveMode === 'silent' || currentActiveMode === 'dnd')) {
    currentActiveMode = 'normal';
  }

  // Format Status details
  switch (currentActiveMode.toLowerCase()) {
    case 'silent':
      emojiMode = "🔴 Silent Mode Active";
      colorClass = "red";
      break;
    case 'dnd':
      emojiMode = "🔴 Do Not Disturb Active";
      colorClass = "red";
      break;
    case 'vibrate':
      emojiMode = "🟡 Vibrate Mode Active";
      colorClass = "amber";
      break;
    default:
      emojiMode = "🟢 Normal Mode Active";
      colorClass = "green";
      break;
  }

  titleModeEl.textContent = emojiMode;
  titleModeEl.className = 'status-mode ' + colorClass;
  modeTextEl.textContent = emojiMode;
  modeTextEl.className = 'status-indicator-text ' + colorClass;

  if (lat && lng) {
    coordsEl.textContent = `📡 GPS Coords: ${lat.toFixed(5)}, ${lng.toFixed(5)} • ±10m`;
  } else {
    coordsEl.textContent = `📡 Waiting for location...`;
  }

  // Nearest Zone details
  if (locations.length === 0) {
    locationEl.textContent = "📍 No silent zones configured.";
    addressEl.textContent = "🏠 No address available.";
  } else {
    const nearest = locations.map(zone => {
      const dist = haversineDistance(lat, lng, +zone.latitude, +zone.longitude);
      return { zone, dist };
    }).minByOrNull(item => item.dist);

    if (nearest) {
      const { zone, dist } = nearest;
      const within = dist <= +zone.range_metres;

      if (within) {
        if (state.type === 'break') {
          locationEl.textContent = `📍 ${zone.name} • Within ${Math.round(dist)}m (${zone.range_metres}m)`;
          breakStatusEl.style.display = 'block';
          breakStatusEl.textContent = `⏸ Break time active • Restoring ${formatMode(state.breakMode)}`;
        } else {
          locationEl.textContent = `📍 ${zone.name} • Within ${Math.round(dist)}m (${zone.range_metres}m) • ${formatMode(zone.silent_mode_type)}`;
          breakStatusEl.style.display = 'none';
        }
        addressEl.textContent = `🏠 ${zone.address || 'Address fetched.'}`;
        descDetailEl.textContent = `Within geofence limit of "${zone.name}".`;
      } else {
        locationEl.textContent = `📍 Nearest: ${zone.name} • ${Math.round(dist)}m away • ${formatMode(zone.silent_mode_type)}`;
        breakStatusEl.style.display = 'none';
        addressEl.textContent = `🏠 Outside active ranges.`;
        descDetailEl.textContent = `Outside active geofence boundaries.`;
      }
    }
  }
}

function formatMode(m) {
  if (!m) return 'Normal Mode';
  return { normal: 'Normal Mode', ring: 'Ring Mode', silent: 'Silent Mode', vibrate: 'Vibrate Mode', dnd: 'Do Not Disturb' }[m] || m;
}

// Custom minBy helper to resemble Kotlin's minByOrNull
Array.prototype.minByOrNull = function(fn) {
  if (this.length === 0) return null;
  let minElem = this[0];
  let minVal = fn(this[0]);
  for (let i = 1; i < this.length; i++) {
    const val = fn(this[i]);
    if (val < minVal) {
      minVal = val;
      minElem = this[i];
    }
  }
  return minElem;
};

/* ── ZONES LIST ──────────────────────────────────── */
function renderZones() {
  const container = document.getElementById('zonesList');
  const noZones = document.getElementById('tvNoZones');
  
  if (!locations.length) {
    container.innerHTML = '';
    noZones.style.display = 'block';
    return;
  }
  
  noZones.style.display = 'none';
  container.innerHTML = locations.map(z => {
    const active = +z.is_active;
    const modeColor = { silent: 'red', vibrate: 'amber', dnd: 'red' }[z.silent_mode_type] || 'indigo';
    const breaks = allBreakTimes.filter(b => +b.location_id === +z.id);
    return `
    <div class="card zone-card" id="zone-${z.id}">
      <div class="zone-header">
        <div>
          <div class="zone-name">${esc(z.name)}</div>
          <div class="zone-address">${esc(z.address || 'Click map to view address')}</div>
        </div>
        <label class="toggle" title="${active ? 'Disable' : 'Enable'} zone">
          <input type="checkbox" ${active ? 'checked' : ''} onchange="toggleZone(${z.id}, this.checked)" />
          <span class="toggle-slider"></span>
        </label>
      </div>
      <div class="zone-meta">
        <span class="badge badge-${modeColor}">${formatMode(z.silent_mode_type)}</span>
        <span class="badge ${active ? 'badge-green' : 'badge-red'}">${active ? 'Active' : 'Inactive'}</span>
        <span class="zone-range">📍 ${z.range_metres}m radius</span>
      </div>
      <div class="zone-meta" style="margin-top:8px; font-size:12px; color:var(--muted); border-top:1px solid rgba(255,255,255,0.03); padding-top:8px;">
        <span>🕐 ${breaks.length} break schedule${breaks.length !== 1 ? 's' : ''}</span>
        <span style="margin-left:auto">Lat: ${(+z.latitude).toFixed(4)}, Lng: ${(+z.longitude).toFixed(4)}</span>
      </div>
      <div class="zone-actions" style="margin-top:12px; justify-content: flex-end">
        <button class="btn btn-ghost btn-sm" onclick="openBreakModal(${z.id}, '${esc(z.name)}')">⏰ Add Break</button>
        <button class="btn btn-danger btn-sm" onclick="deleteZone(${z.id})">🗑 Delete</button>
        <button class="btn btn-ghost btn-sm" onclick="focusZoneOnMap(${z.latitude}, ${z.longitude}, '${esc(z.name)}')">🗺 View</button>
      </div>
    </div>`;
  }).join('');
}

async function toggleZone(locationId, isActive) {
  try {
    await API.toggleLocation(locationId, isActive ? 1 : 0);
    const z = locations.find(l => +l.id === +locationId);
    if (z) z.is_active = isActive ? 1 : 0;
    
    // Repopulate active locations selector dropdown
    populateLocationsDropdown();
    
    renderOverview();
    updateStatusPanel();
    renderZones();
    renderBreakTimes();
    updateMapCircles();
    showToast('success', isActive ? 'Location Activated' : 'Location Deactivated', `Geofence bounds for location updated.`);
  } catch(e) { showToast('error', 'Failed to update zone.'); }
}

async function deleteZone(locationId) {
  if (!confirm('Are you sure you want to delete this Silent Zone and all associated break times?')) return;
  try {
    await API.deleteLocation(locationId);
    locations = locations.filter(l => +l.id !== +locationId);
    allBreakTimes = allBreakTimes.filter(b => +b.location_id !== +locationId);
    
    populateLocationsDropdown();
    renderOverview();
    renderZones();
    renderBreakTimes();
    updateMapCircles();
    showToast('success', 'Silent Zone Deleted');
  } catch(e) { showToast('error', 'Failed to delete zone.'); }
}

/* ── ADD ZONE MODAL ──────────────────────────────── */
function openAddZoneModal() {
  document.getElementById('addZoneModal').style.display = 'flex';
  setTimeout(() => {
    if (!addLocationMap) {
      initAddLocationMap();
    } else {
      addLocationMap.invalidateSize();
    }
    
    // Default the map center and marker directly to your web browser's GPS coordinates!
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition((pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        addLocationMap.setView([lat, lng], 15);
        placeAddMarker(lat, lng);
        reverseGeocode(lat, lng);
      }, () => {
        // Fallback to active simulator/live marker coordinates
        const fallbackLat = simLat || 13.1456;
        const fallbackLng = simLng || 78.9774;
        addLocationMap.setView([fallbackLat, fallbackLng], 14);
        placeAddMarker(fallbackLat, fallbackLng);
        reverseGeocode(fallbackLat, fallbackLng);
      });
    } else {
      const fallbackLat = simLat || 13.1456;
      const fallbackLng = simLng || 78.9774;
      addLocationMap.setView([fallbackLat, fallbackLng], 14);
      placeAddMarker(fallbackLat, fallbackLng);
      reverseGeocode(fallbackLat, fallbackLng);
    }
  }, 150);
}

function closeAddZoneModal() {
  document.getElementById('addZoneModal').style.display = 'none';
  document.getElementById('addZoneForm').reset();
  document.getElementById('addZoneLat').value = '';
  document.getElementById('addZoneLng').value = '';
  document.getElementById('addZoneAddress').value = '';
  if (addMarker) { addMarker.remove(); addMarker = null; }
  if (addCircle) { addCircle.remove(); addCircle = null; }
}

function initAddLocationMap() {
  addLocationMap = L.map('addMap').setView([13.1456, 78.9774], 12);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© OpenStreetMap contributors', maxZoom: 19
  }).addTo(addLocationMap);

  addLocationMap.on('click', (e) => {
    const { lat, lng } = e.latlng;
    placeAddMarker(lat, lng);
    reverseGeocode(lat, lng);
  });
}

function placeAddMarker(lat, lng) {
  if (addMarker) addMarker.remove();
  addMarker = L.marker([lat, lng], { draggable: true }).addTo(addLocationMap);
  addMarker.on('dragend', (e) => {
    const pos = e.target.getLatLng();
    document.getElementById('addZoneLat').value = pos.lat.toFixed(6);
    document.getElementById('addZoneLng').value = pos.lng.toFixed(6);
    updateAddCircle(pos.lat, pos.lng, +document.getElementById('addZoneRange').value);
    reverseGeocode(pos.lat, pos.lng);
  });
  document.getElementById('addZoneLat').value = lat.toFixed(6);
  document.getElementById('addZoneLng').value = lng.toFixed(6);
  updateAddCircle(lat, lng, +document.getElementById('addZoneRange').value);
}

function updateAddCircle(lat, lng, radius) {
  if (addCircle) addCircle.remove();
  addCircle = L.circle([lat, lng], {
    radius, color: '#6366f1', fillColor: '#6366f1', fillOpacity: 0.12, weight: 2
  }).addTo(addLocationMap);
}

async function reverseGeocode(lat, lng) {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`);
    const d = await r.json();
    if (d.display_name) document.getElementById('addZoneAddress').value = d.display_name;
  } catch(e) {}
}

async function searchAddress() {
  const q = document.getElementById('addressSearch').value.trim();
  if (!q) return;
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&limit=1`);
    const d = await r.json();
    if (d.length) {
      const { lat, lon, display_name } = d[0];
      addLocationMap.setView([+lat, +lon], 15);
      placeAddMarker(+lat, +lon);
      document.getElementById('addZoneAddress').value = display_name;
    } else {
      alert('Address not found.');
    }
  } catch(e) { alert('Geocoding error.'); }
}

async function submitAddZone(e) {
  e.preventDefault();
  const btn = document.getElementById('addZoneBtn');
  const lat = document.getElementById('addZoneLat').value;
  const lng = document.getElementById('addZoneLng').value;
  if (!lat || !lng) { alert('Please click on the map to select coordinates.'); return; }

  btn.innerHTML = '<span class="loading-spinner"></span>'; btn.disabled = true;
  try {
    const data = await API.saveLocation({
      user_id: currentUser.id,
      name: document.getElementById('addZoneName').value.trim(),
      address: document.getElementById('addZoneAddress').value.trim(),
      lat, lng,
      range_metres: document.getElementById('addZoneRange').value,
      silent_mode_type: document.getElementById('addZoneMode').value
    });
    if (data.status === 'success' || data.success || data.id || data.location_id) {
      closeAddZoneModal();
      await loadLocations();
      renderOverview();
      renderZones();
      updateMapCircles();
      showToast('success', 'Location Created', 'Geofence silent zone added to database.');
    } else {
      alert(data.message || data.error || 'Failed to save zone.');
    }
  } catch(ex) {
    alert('API error: ' + ex.message);
  } finally {
    btn.innerHTML = 'Save Zone'; btn.disabled = false;
  }
}

/* ── BREAK TIMES LIST ────────────────────────────── */
function renderBreakTimes() {
  const container = document.getElementById('breaksList');
  if (!locations.length) {
    container.innerHTML = `<div style="color:var(--muted);font-size:13px;text-align:center;padding:20px">Add silent zones first, then configure break times.</div>`;
    return;
  }
  
  if (!allBreakTimes.length) {
    container.innerHTML = `<div style="color:var(--muted);font-size:13px;text-align:center;padding:20px;border:1px dashed var(--card-border);border-radius:12px">No active break schedules. Click + Add Break to configure.</div>`;
    return;
  }

  container.innerHTML = allBreakTimes.map(b => {
    const modeColor = { normal: 'green', ring: 'green', vibrate: 'amber', silent: 'red' }[b.mode] || 'indigo';
    return `
    <div class="card break-card" id="break-${b.id}">
      <div class="break-header">
        <div>
          <div class="break-time">🕐 ${b.start_time} – ${b.end_time}</div>
          <div style="font-size:12px;font-weight:700;color:var(--indigo);margin-top:2px">📍 Applied to: ${esc(b.location_name || 'Assigned Zone')}</div>
          <div class="break-days" style="margin-top:4px">${(b.days || '').split(',').join(' · ')}</div>
        </div>
        <div style="display:flex; align-items:center; gap:8px">
          <span class="badge badge-${modeColor}">${formatMode(b.mode)}</span>
          <button class="btn btn-danger btn-sm" style="padding:6px 10px" onclick="deleteBreak(${b.id})" title="Delete Break">🗑</button>
        </div>
      </div>
    </div>`;
  }).join('');
}

function openBreakModal(locationId = null, locationName = '') {
  const dropdown = document.getElementById('breakLocationId');
  const nameLabel = document.getElementById('breakLocationName');
  
  document.getElementById('addBreakModal').style.display = 'flex';
  
  if (locationId) {
    // Hardcoded selection when triggered from card
    dropdown.value = locationId;
    dropdown.style.display = 'none';
    nameLabel.textContent = `📍 Assigned to: ${locationName}`;
    nameLabel.style.display = 'block';
  } else {
    // Generic dropdown selection when triggered from header
    dropdown.style.display = 'block';
    nameLabel.style.display = 'none';
  }
  selectAllDays();
}

function closeBreakModal() {
  document.getElementById('addBreakModal').style.display = 'none';
  document.getElementById('addBreakForm').reset();
  document.querySelectorAll('#addBreakModal .day-chip').forEach(c => c.classList.add('selected'));
}

function toggleDay(chip) {
  chip.classList.toggle('selected');
}

function selectAllDays() {
  document.querySelectorAll('#addBreakModal .day-chip').forEach(c => c.classList.add('selected'));
}

async function submitBreak(e) {
  e.preventDefault();
  const btn = document.getElementById('addBreakBtn');
  const chips = document.querySelectorAll('#addBreakModal .day-chip.selected');
  const days = Array.from(chips).map(c => c.dataset.day).join(',');
  
  const locationIdSelect = document.getElementById('breakLocationId').value;
  if (!locationIdSelect) { alert('Please select a silent zone.'); return; }
  if (!days) { alert('Select at least one day.'); return; }

  btn.innerHTML = '<span class="loading-spinner"></span>'; btn.disabled = true;
  try {
    const data = await API.saveBreakTime({
      user_id: currentUser.id,
      location_id: locationIdSelect,
      start_time: document.getElementById('breakStart').value,
      end_time: document.getElementById('breakEnd').value,
      days,
      mode: document.getElementById('breakMode').value
    });
    if (data.status === 'success' || data.success || data.id || data.break_time_id) {
      closeBreakModal();
      await loadBreakTimes();
      renderBreakTimes();
      renderOverview();
      showToast('success', 'Break Time Configured', 'Break schedule saved successfully.');
    } else {
      alert(data.message || data.error || 'Failed to save break time.');
    }
  } catch(ex) {
    alert('API error: ' + ex.message);
  } finally {
    btn.innerHTML = 'Save Break Time'; btn.disabled = false;
  }
}

async function deleteBreak(id) {
  if (!confirm('Are you sure you want to delete this Break Time?')) return;
  try {
    await API.deleteBreakTime(id);
    allBreakTimes = allBreakTimes.filter(b => +b.id !== +id);
    renderBreakTimes();
    renderOverview();
    showToast('success', 'Break Schedule Removed');
  } catch(e) { showToast('error', 'Failed to delete break time.'); }
}

/* ── PROFILE & SETTINGS ────────────────────────── */
function renderProfile() {
  if (!profile) return;
  const el = id => document.getElementById(id);
  const v = profile;
  el('profName').value = v.full_name || '';
  el('profCity').value = v.city || '';
  el('profOutside').value = v.outside_mode || 'normal';
  el('profBreak').value = v.break_mode || 'normal';
  const initial = (currentUser.username || 'U')[0].toUpperCase();
  el('profileInitial').textContent = initial;
}

async function submitProfile(e) {
  e.preventDefault();
  const btn = document.getElementById('saveProfileBtn');
  btn.innerHTML = '<span class="loading-spinner"></span>'; btn.disabled = true;
  try {
    const data = await API.saveProfile({
      user_id: currentUser.id,
      full_name: document.getElementById('profName').value.trim(),
      city: document.getElementById('profCity').value.trim(),
      lat: 0, lng: 0,
      outside_mode: document.getElementById('profOutside').value,
      break_mode: document.getElementById('profBreak').value
    });
    if (data.status === 'success' || data.success) {
      profile.full_name = document.getElementById('profName').value.trim();
      profile.outside_mode = document.getElementById('profOutside').value;
      profile.break_mode = document.getElementById('profBreak').value;
      closeSettingsModal();
      
      runEngine();
      showToast('success', 'Settings Updated', 'Default modes saved successfully.');
    } else {
      alert(data.message || 'Failed to save profile.');
    }
  } catch(ex) {
    alert('API error: ' + ex.message);
  } finally {
    btn.innerHTML = 'Save Settings'; btn.disabled = false;
  }
}

/* ── LIVE MAP INITIALIZATION ─────────────────────── */
function initMainMap() {
  if (map) return;
  map = L.map('mainMap').setView([13.1456, 78.9774], 12);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© OpenStreetMap contributors', maxZoom: 19
  }).addTo(map);

  map.on('click', (e) => {
    if (useSimulator) {
      simLat = e.latlng.lat;
      simLng = e.latlng.lng;
      document.getElementById('simLat').value = simLat.toFixed(6);
      document.getElementById('simLng').value = simLng.toFixed(6);
      placeSimMarker(simLat, simLng);
      runEngine();
    }
  });

  // Track real GPS initially
  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(pos => {
      simLat = pos.coords.latitude;
      simLng = pos.coords.longitude;
      document.getElementById('simLat').value = simLat.toFixed(6);
      document.getElementById('simLng').value = simLng.toFixed(6);
      map.setView([simLat, simLng], 14);
      runEngine();
    }, () => {});
  }
}

function placeSimMarker(lat, lng) {
  if (simMarker) simMarker.remove();
  const icon = L.divIcon({
    html: '<div style="background:#6366f1;width:18px;height:18px;border-radius:50%;border:3px solid #fff;box-shadow:0 0 0 4px rgba(99,102,241,0.4)"></div>',
    className: '', iconAnchor: [9, 9]
  });
  simMarker = L.marker([lat, lng], { icon, draggable: true }).addTo(map)
    .bindPopup('<b>📍 Your Simulated Position</b>').openPopup();
  simMarker.on('dragend', (e) => {
    const pos = e.target.getLatLng();
    simLat = pos.lat; simLng = pos.lng;
    document.getElementById('simLat').value = simLat.toFixed(6);
    document.getElementById('simLng').value = simLng.toFixed(6);
    runEngine();
  });
}

function updateMapCircles() {
  if (!map) return;
  zoneCircles.forEach(c => c.remove());
  zoneCircles = [];
  for (const z of locations) {
    const active = +z.is_active;
    const color = active ? '#6366f1' : '#64748b';
    const circle = L.circle([+z.latitude, +z.longitude], {
      radius: +z.range_metres, color, fillColor: color, fillOpacity: 0.1, weight: 2
    }).addTo(map).bindPopup(`<b>${z.name}</b><br>${z.address || ''}<br>Mode: ${formatMode(z.silent_mode_type)}`);
    const marker = L.circleMarker([+z.latitude, +z.longitude], {
      radius: 6, color, fillColor: color, fillOpacity: 1, weight: 2
    }).addTo(map).bindPopup(`<b>${z.name}</b>`);
    zoneCircles.push(circle, marker);
  }
}

function focusZoneOnMap(lat, lng, name) {
  if (!map) initMainMap();
  map.setView([+lat, +lng], 15);
  updateMapCircles();
  map.invalidateSize();
  
  // Highlight visually
  showToast('success', 'Location Focused', `Viewing geofence boundaries for ${name}`);
}

/* ── AUTOMATION AUTOMATION ENGINE ───────────────── */
function startAutomationEngine() {
  runEngine();
  setInterval(runEngine, 20000); // 20s tick

  if (navigator.geolocation) {
    geoWatchId = navigator.geolocation.watchPosition(
      (pos) => {
        // Only update if simulator isn't locking it
        if (!useSimulator) {
          simLat = pos.coords.latitude;
          simLng = pos.coords.longitude;
          document.getElementById('simLat').value = simLat.toFixed(6);
          document.getElementById('simLng').value = simLng.toFixed(6);
        }
        runEngine();
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 10000 }
    );
  }
}

function runEngine() {
  const state = computeCurrentState();
  
  // Custom evaluate with simulated DND override
  let effectiveState = JSON.parse(JSON.stringify(state));
  if (!simDnd && (effectiveState.type === 'zone' && (effectiveState.zone.silent_mode_type === 'silent' || effectiveState.zone.silent_mode_type === 'dnd'))) {
    effectiveState.type = 'outside';
    effectiveState.mode = (profile && profile.outside_mode) || 'normal';
  }

  if (lastState === null || JSON.stringify(effectiveState) !== JSON.stringify(lastState)) {
    handleStateChange(effectiveState);
    lastState = effectiveState;
  }
  updateStatusPanel();
}

function computeCurrentState() {
  const lat = useSimulator ? simLat : (simLat);
  const lng = useSimulator ? simLng : (simLng);

  if (!lat || !lng || !locations.length) {
    return {
      type: 'outside',
      mode: (profile && profile.outside_mode) || 'normal',
      zone: null, distance: null, breakMode: null
    };
  }

  const now = new Date();
  const nowTime = now.getHours() * 60 + now.getMinutes();
  const dayName = DAYS[now.getDay()];

  let insideZone = null;
  let minDist = Infinity;

  // Background Location evaluation
  if (!simBgLoc) {
    return {
      type: 'outside',
      mode: (profile && profile.outside_mode) || 'normal',
      zone: null, distance: null, breakMode: null
    };
  }

  for (const z of locations) {
    if (!+z.is_active) continue;
    const dist = haversineDistance(lat, lng, +z.latitude, +z.longitude);
    if (dist <= +z.range_metres && dist < minDist) {
      minDist = dist;
      insideZone = z;
    }
  }

  if (!insideZone) {
    return {
      type: 'outside',
      mode: (profile && profile.outside_mode) || 'normal',
      zone: null, distance: null, breakMode: null
    };
  }

  // Evaluate break timing
  const zoneBreaks = allBreakTimes.filter(b => +b.location_id === +insideZone.id);
  for (const bt of zoneBreaks) {
    const days = (bt.days || '').split(',').map(d => d.trim());
    if (!days.includes(dayName)) continue;
    const [sh, sm] = (bt.start_time || '00:00').split(':').map(Number);
    const [eh, em] = (bt.end_time || '00:00').split(':').map(Number);
    const start = sh * 60 + sm;
    const end = eh * 60 + em;
    if (nowTime >= start && nowTime <= end) {
      return {
        type: 'break', zone: insideZone,
        breakMode: bt.mode || (profile && profile.break_mode) || 'normal',
        distance: Math.round(minDist), breakTime: bt
      };
    }
  }

  return { type: 'zone', zone: insideZone, distance: Math.round(minDist), mode: null, breakMode: null };
}

function handleStateChange(state) {
  let title = '', body = '', type = '';

  if (state.type === 'outside') {
    title = `Restored ${formatMode(state.mode)}`;
    body = 'You are outside all active silent zones.';
    type = 'outside-zone';
    addLog('📶', `Outside all zones — ${formatMode(state.mode)}`);
  } else if (state.type === 'break') {
    title = `Break Started at "${state.zone.name}"`;
    body = `Restored to ${formatMode(state.breakMode)}.`;
    type = 'break-start';
    addLog('☕', `Break active at "${state.zone.name}" — ${formatMode(state.breakMode)}`);
  } else {
    title = `Zone Detected — "${state.zone.name}"`;
    body = `Switched to ${formatMode(state.zone.silent_mode_type)} (${state.distance}m away).`;
    type = 'entering-zone';
    addLog('🔕', `Entered "${state.zone.name}" — ${formatMode(state.zone.silent_mode_type)}`);
  }

  showToast(type, title, body);
  sendDesktopNotification(title, body);
}

/* ── LOG ─────────────────────────────────────────── */
function addLog(icon, text) {
  const log = document.getElementById('logList');
  if (!log) return;
  const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const entry = document.createElement('div');
  entry.className = 'log-entry';
  entry.innerHTML = `<span class="log-icon">${icon}</span><span class="log-time">${time}</span><span class="log-text">${esc(text)}</span>`;
  log.prepend(entry);
  const count = log.querySelectorAll('.log-entry').length;
  if (count > 50) log.lastChild.remove();
  document.getElementById('logCount').textContent = count;
}

/* ── TOAST ───────────────────────────────────────── */
function showToast(type, title, body) {
  const icons = { 'entering-zone': '🔕', 'break-start': '☕', 'outside-zone': '📶', success: '✅', error: '❌' };
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = `toast ${type.replace('_', '-')}`;
  toast.innerHTML = `
    <div class="toast-icon">${icons[type] || '🔔'}</div>
    <div>
      <div class="toast-title">${esc(title)}</div>
      ${body ? `<div class="toast-body">${esc(body)}</div>` : ''}
    </div>`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.classList.add('removing');
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

/* ── DESKTOP NOTIFICATIONS ───────────────────────── */
function requestNotifPermission() {
  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission();
  }
}

function sendDesktopNotification(title, body) {
  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification('SilentZone — ' + title, { body, icon: '' });
  }
}

/* ── HAVERSINE DISTANCE MATH ─────────────────────── */
function haversineDistance(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat/2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng/2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}

/* ── UTILS ── */
function esc(str) {
  return String(str || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

/* ── BOOT ────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', init);
