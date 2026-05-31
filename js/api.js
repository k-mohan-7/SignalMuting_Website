async function apiPost(endpoint, data) {
  const body = new URLSearchParams(data);
  const res = await fetch(API_BASE_URL + endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString()
  });
  return res.json();
}

async function apiGet(endpoint, params = {}) {
  const qs = new URLSearchParams(params).toString();
  const url = API_BASE_URL + endpoint + (qs ? '?' + qs : '');
  const res = await fetch(url);
  return res.json();
}

const API = {
  register: (d) => apiPost('register.php', d),
  login: (d) => apiPost('login.php', d),
  saveProfile: (d) => apiPost('save_profile.php', d),
  getProfile: (userId) => apiGet('get_profile.php', { user_id: userId }),
  saveLocation: (d) => apiPost('save_location.php', d),
  getLocations: (userId) => apiGet('get_locations.php', { user_id: userId }),
  toggleLocation: (locationId, isActive) => apiPost('toggle_location.php', { location_id: locationId, is_active: isActive }),
  deleteLocation: (locationId) => apiPost('delete_location.php', { location_id: locationId }),
  saveBreakTime: (d) => apiPost('save_break_time.php', d),
  getBreakTimes: (userId, locationId) => {
    const p = { user_id: userId };
    if (locationId) p.location_id = locationId;
    return apiGet('get_break_times.php', p);
  },
  deleteBreakTime: (breakTimeId) => apiPost('delete_break_time.php', { break_time_id: breakTimeId }),
};
