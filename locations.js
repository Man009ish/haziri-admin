// =========================================================================
// location.js - Multi-Location Lat-Long & Radius Manager (v3.0)
// =========================================================================
let cachedLocations = [];

function renderLocationsTable(locations) {
  cachedLocations = locations || [];
  const tbody = document.getElementById("locationsTableBody");
  if (!tbody) return;

  if (cachedLocations.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="p-4 text-center text-gray-500">कोई लोकेशन दर्ज नहीं है। ऊपर से नई लोकेशन जोड़ें।</td></tr>`;
    return;
  }

  tbody.innerHTML = cachedLocations.map(loc => `
    <tr class="border-b hover:bg-gray-50">
      <td class="p-3 font-mono text-xs text-gray-600">${loc.LocID}</td>
      <td class="p-3 font-semibold text-gray-800">${loc.LocationName}</td>
      <td class="p-3 text-sm font-mono">${loc.Latitude}, ${loc.Longitude}</td>
      <td class="p-3 text-sm"><span class="bg-blue-100 text-blue-800 px-2.5 py-0.5 rounded-full text-xs font-bold">${loc.RadiusMeters}m</span></td>
      <td class="p-3 text-sm">
        <span class="px-2.5 py-0.5 rounded-full text-xs font-semibold ${loc.Status === 'Active' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}">
          ${loc.Status}
        </span>
      </td>
      <td class="p-3 text-sm space-x-2">
        <button onclick="editLocation('${loc.LocID}')" class="bg-amber-500 hover:bg-amber-600 text-white px-2.5 py-1 rounded-lg text-xs font-semibold">Edit</button>
        <button onclick="removeLocation('${loc.LocID}')" class="bg-red-600 hover:bg-red-700 text-white px-2.5 py-1 rounded-lg text-xs font-semibold">Delete</button>
        <a href="https://maps.google.com/?q=${loc.Latitude},${loc.Longitude}" target="_blank" class="text-blue-600 underline text-xs ml-1 font-semibold">Map</a>
      </td>
    </tr>
  `).join("");
}

function editLocation(locId) {
  const loc = cachedLocations.find(l => String(l.LocID) === String(locId));
  if (!loc) return;

  document.getElementById("locIdInput").value = loc.LocID;
  document.getElementById("locNameInput").value = loc.LocationName;
  document.getElementById("locLatInput").value = loc.Latitude;
  document.getElementById("locLngInput").value = loc.Longitude;
  document.getElementById("locRadiusInput").value = loc.RadiusMeters;
  document.getElementById("locStatusInput").value = loc.Status;
  document.getElementById("locFormTitle").innerText = "लोकेशन एडिट करें (" + loc.LocID + ")";
  document.getElementById("cancelLocEditBtn").classList.remove("hidden");
}

function resetLocationForm() {
  document.getElementById("locIdInput").value = "";
  document.getElementById("locNameInput").value = "";
  document.getElementById("locLatInput").value = "";
  document.getElementById("locLngInput").value = "";
  document.getElementById("locRadiusInput").value = "60";
  document.getElementById("locStatusInput").value = "Active";
  document.getElementById("locFormTitle").innerText = "नई ऑफिस / नर्सरी लोकेशन जोड़ें";
  document.getElementById("cancelLocEditBtn").classList.add("hidden");
}

async function handleSaveLocation(e) {
  e.preventDefault();
  const payload = {
    action: "save_location",
    locId: document.getElementById("locIdInput").value.trim(),
    name: document.getElementById("locNameInput").value.trim(),
    lat: document.getElementById("locLatInput").value.trim(),
    lng: document.getElementById("locLngInput").value.trim(),
    radius: document.getElementById("locRadiusInput").value.trim(),
    status: document.getElementById("locStatusInput").value
  };

  setLoading(true);
  const res = await callApi(payload);
  setLoading(false);
  if (typeof logAudit === "function") {
    logAudit("SAVE_LOCATION", `लोकेशन '${payload.name}' (${payload.radius}m) सेव की गई`);
  }
  alert(res.message);
  if (res.status === "success") {
    resetLocationForm();
    loadDashboard(false);
  }
}

async function removeLocation(locId) {
  if (!confirm("क्या आप वाकई इस लोकेशन (" + locId + ") को डिलीट करना चाहते हैं?")) return;
  setLoading(true);
  const res = await callApi({ action: "delete_location", locId });
  setLoading(false);
  if (typeof logAudit === "function") {
    logAudit("DELETE_LOCATION", `लोकेशन ${locId} डिलीट की गई`);
  }
  alert(res.message);
  if (res.status === "success") loadDashboard(false);
}
