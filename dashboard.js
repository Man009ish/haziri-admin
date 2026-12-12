// =========================================================================
// dashboard.js - AgriHaziri Pro Controller (v3.0)
// Includes: Admin PIN Security, Auto-Lock, Audit Trail, Block Filter &
//           Employee 360° Monthly Tour & Leave Profile Modal
// =========================================================================
let globalData = {};
let currentSalaryReport = [];
let currentTodayFilter = "ALL";
let autoSyncTimer = null;
let idleTimer = null;

// Employee 360 Profile State
let activeProfileEmpId = null;
let activeProfileSubTab = "ALL"; // ALL | TOUR | LEAVE

const LIVE_SYNC_INTERVAL_MS = 15000;
const IDLE_LOCK_MS = 10 * 60 * 1000; // 10 Minutes Auto-Lock
const DEFAULT_PIN = "2026";

// ==================== 1. SECURITY & PIN LOCK ENGINE ====================
async function sha256(text) {
  if (window.crypto && crypto.subtle) {
    const msgBuffer = new TextEncoder().encode(String(text));
    const hashBuffer = await crypto.subtle.digest("SHA-256", msgBuffer);
    return Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, "0")).join("");
  }
  return "PLAIN_" + String(text);
}

async function getStoredPinHash() {
  const saved = localStorage.getItem("agrihaziri_admin_pin_hash");
  if (saved) return saved;
  return await sha256(DEFAULT_PIN);
}

function logAudit(action, details) {
  const logs = JSON.parse(localStorage.getItem("agrihaziri_audit_logs") || "[]");
  logs.unshift({
    time: new Date().toLocaleString("en-IN"),
    action,
    details
  });
  localStorage.setItem("agrihaziri_audit_logs", JSON.stringify(logs.slice(0, 100)));
  renderAuditLogs();
}

function renderAuditLogs() {
  const tbody = document.getElementById("auditLogsBody");
  if (!tbody) return;
  const logs = JSON.parse(localStorage.getItem("agrihaziri_audit_logs") || "[]");
  if (logs.length === 0) {
    tbody.innerHTML = `<tr><td colspan="3" class="p-4 text-center text-gray-400">कोई ऑडिट लॉग उपलब्ध नहीं है।</td></tr>`;
    return;
  }
  tbody.innerHTML = logs.map(l => `
    <tr class="border-b hover:bg-slate-50">
      <td class="p-3 font-mono text-slate-500">${l.time}</td>
      <td class="p-3 font-bold text-emerald-800">${l.action}</td>
      <td class="p-3 text-slate-700">${l.details}</td>
    </tr>
  `).join("");
}

function clearAuditLogs() {
  if (!confirm("क्या आप सभी लोकल ऑडिट लॉग साफ़ करना चाहते हैं?")) return;
  localStorage.removeItem("agrihaziri_audit_logs");
  renderAuditLogs();
}

async function verifyAdminPin(e) {
  e.preventDefault();
  const lockUntil = Number(localStorage.getItem("agrihaziri_lock_until") || 0);
  const errEl = document.getElementById("pinErrorMsg");

  if (Date.now() < lockUntil) {
    const mins = Math.ceil((lockUntil - Date.now()) / 60000);
    errEl.innerText = `⚠️ बहुत अधिक गलत प्रयास! कृपया ${mins} मिनट बाद पुनः प्रयास करें।`;
    errEl.classList.remove("hidden");
    return;
  }

  const entered = document.getElementById("adminPinInput").value.trim();
  const enteredHash = await sha256(entered);
  const validHash = await getStoredPinHash();

  if (enteredHash === validHash) {
    localStorage.removeItem("agrihaziri_failed_attempts");
    localStorage.removeItem("agrihaziri_lock_until");
    sessionStorage.setItem("agrihaziri_unlocked", "1");
    document.getElementById("securityLockOverlay").classList.add("hidden");
    document.getElementById("adminPinInput").value = "";
    errEl.classList.add("hidden");
    logAudit("ADMIN_LOGIN", "Admin Portal PIN के माध्यम से अनलॉक किया गया");
    resetIdleTimer();
    loadDashboard(false);
    startLiveAutoSync();
  } else {
    const attempts = Number(localStorage.getItem("agrihaziri_failed_attempts") || 0) + 1;
    localStorage.setItem("agrihaziri_failed_attempts", String(attempts));
    logAudit("FAILED_LOGIN", `गलत PIN प्रयास (${attempts}/3)`);

    if (attempts >= 3) {
      localStorage.setItem("agrihaziri_lock_until", String(Date.now() + 5 * 60 * 1000));
      localStorage.setItem("agrihaziri_failed_attempts", "0");
      errEl.innerText = "🚨 3 बार गलत PIN! सुरक्षा हेतु 5 मिनट के लिए लॉक किया गया।";
    } else {
      errEl.innerText = `❌ गलत PIN! शेष प्रयास: ${3 - attempts}`;
    }
    errEl.classList.remove("hidden");
  }
}

function lockPortalNow() {
  sessionStorage.removeItem("agrihaziri_unlocked");
  document.getElementById("securityLockOverlay").classList.remove("hidden");
  document.getElementById("adminPinInput").focus();
  logAudit("SCREEN_LOCKED", "एडमिन स्क्रीन लॉक की गई");
}

function resetIdleTimer() {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if (sessionStorage.getItem("agrihaziri_unlocked") === "1") {
      lockPortalNow();
    }
  }, IDLE_LOCK_MS);
}

async function handleChangeAdminPin(e) {
  e.preventDefault();
  const oldPin = document.getElementById("oldPinInput").value.trim();
  const newPin = document.getElementById("newPinInput").value.trim();

  if (newPin.length < 4) return alert("नया PIN कम से कम 4 अंकों का होना चाहिए!");
  const oldHash = await sha256(oldPin);
  const validHash = await getStoredPinHash();
  if (oldHash !== validHash) return alert("❌ वर्तमान PIN गलत है!");

  const newHash = await sha256(newPin);
  localStorage.setItem("agrihaziri_admin_pin_hash", newHash);
  e.target.reset();
  logAudit("PIN_CHANGED", "एडमिन सुरक्षा PIN सफलतापूर्वक बदला गया");
  alert("✅ नया सुरक्षा PIN सेव हो गया है!");
}

// ==================== 2. INITIALIZATION & NAVIGATION ====================
document.addEventListener("DOMContentLoaded", () => {
  const now = new Date();
  const yyyyMm = now.toISOString().slice(0, 7);
  document.getElementById("reportMonthInput").value = yyyyMm;
  renderAuditLogs();

  ["click", "mousemove", "keydown", "touchstart"].forEach(evt =>
    document.addEventListener(evt, resetIdleTimer, { passive: true })
  );

  if (sessionStorage.getItem("agrihaziri_unlocked") === "1") {
    document.getElementById("securityLockOverlay").classList.add("hidden");
    resetIdleTimer();
    loadDashboard(false);
    startLiveAutoSync();
  }
});

function startLiveAutoSync() {
  if (autoSyncTimer) clearInterval(autoSyncTimer);
  autoSyncTimer = setInterval(() => {
    const isUnlocked = sessionStorage.getItem("agrihaziri_unlocked") === "1";
    const loader = document.getElementById("globalLoader");
    const isBusy = loader && !loader.classList.contains("hidden");
    if (isUnlocked && !document.hidden && !isBusy) {
      loadDashboard(true);
    }
  }, LIVE_SYNC_INTERVAL_MS);
}

function switchTab(tabId) {
  document.querySelectorAll(".tab-section").forEach(el => el.classList.add("hidden"));
  document.getElementById(tabId).classList.remove("hidden");

  document.querySelectorAll(".nav-btn").forEach(btn => btn.classList.remove("bg-emerald-700", "text-white", "font-semibold"));
  const activeBtn = document.querySelector(`[data-tab="${tabId}"]`);
  if (activeBtn) activeBtn.classList.add("bg-emerald-700", "text-white", "font-semibold");
}

function setLoading(isLoading) {
  const loader = document.getElementById("globalLoader");
  if (isLoading) loader.classList.remove("hidden");
  else loader.classList.add("hidden");
}

async function loadDashboard(isSilent = false) {
  if (!isSilent) setLoading(true);
  const res = await callApi({ action: "get_dashboard_data" });
  if (!isSilent) setLoading(false);

  if (res.status !== "success") {
    if (!isSilent) alert("डेटा लोड करने में त्रुटि: " + res.message);
    return;
  }

  globalData = res;
  const syncTime = new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  document.getElementById("headerDate").innerHTML =
    `दिनांक: <b>${res.todayDate}</b> &nbsp;|&nbsp; <span class="text-emerald-700 font-semibold">🟢 Live Sync: ${syncTime}</span>`;

  populateLocationDropdown(res.locations || []);
  renderTodayAttendance(res.todayLogs || [], res.employees || []);
  renderLocationsTable(res.locations || []);
  renderRequestsTable(res.requests || []);
  renderEmployeesTable(res.employees || []);

  // If 360 modal is currently open, refresh its data live
  if (activeProfileEmpId && !document.getElementById("empProfileModal").classList.contains("hidden")) {
    refreshEmployeeProfileData();
  }
}

function populateLocationDropdown(locations) {
  const sel = document.getElementById("liveLocationFilter");
  if (!sel) return;
  const currentVal = sel.value;
  sel.innerHTML = `<option value="ALL">सभी ऑफिस / नर्सरी</option>` +
    locations.map(l => `<option value="${l.LocationName}">${l.LocationName} (${l.LocID})</option>`).join("");
  if ([...sel.options].some(o => o.value === currentVal)) sel.value = currentVal;
}

function applyLiveFilters() {
  renderTodayAttendance(globalData.todayLogs || [], globalData.employees || []);
}

// ==================== 3. TODAY'S ATTENDANCE & ANALYTICS ====================
function filterTodayView(filterType) {
  currentTodayFilter = filterType;
  document.querySelectorAll(".stat-card").forEach(c => c.classList.remove("ring-2", "ring-slate-400"));
  const activeCard = document.getElementById("cardFilter" + filterType);
  if (activeCard) activeCard.classList.add("ring-2", "ring-slate-400");

  renderTodayAttendance(globalData.todayLogs || [], globalData.employees || []);
}

function renderTodayAttendance(logs, employees) {
  const activeEmps = employees.filter(e => String(e.Status).trim() === "Active");
  const total = activeEmps.length;
  const presentLogs = logs.filter(l => l.Status === "Present" || l.Status === "Tour");
  const lateLogs = logs.filter(l => l.Status === "Late" || l.Status === "Half-Day");
  const punchedIds = new Set(logs.map(l => String(l.EmpID).trim()));
  const absentEmps = activeEmps.filter(e => !punchedIds.has(String(e.EmpID).trim()));

  document.getElementById("statTotal").innerText = total;
  document.getElementById("statPresent").innerText = presentLogs.length;
  document.getElementById("statLate").innerText = lateLogs.length;
  document.getElementById("statAbsent").innerText = absentEmps.length;

  // Update Visual Ratio Progress Bar
  const safeTotal = total || 1;
  const pPct = Math.round((presentLogs.length / safeTotal) * 100);
  const lPct = Math.round((lateLogs.length / safeTotal) * 100);
  const aPct = Math.max(0, 100 - pPct - lPct);
  const attendedPct = Math.round(((presentLogs.length + lateLogs.length) / safeTotal) * 100);

  document.getElementById("barPresent").style.width = pPct + "%";
  document.getElementById("barLate").style.width = lPct + "%";
  document.getElementById("barAbsent").style.width = aPct + "%";
  document.getElementById("attendancePercentBadge").innerText = `${attendedPct}% उपस्थिति (${presentLogs.length + lateLogs.length}/${total})`;

  const searchQ = (document.getElementById("liveSearchInput")?.value || "").toLowerCase().trim();
  const locQ = document.getElementById("liveLocationFilter")?.value || "ALL";

  const liveBox = document.getElementById("liveLogsBox");
  const absentBox = document.getElementById("absentListBox");

  if (currentTodayFilter === "ABSENT") {
    liveBox.classList.add("hidden");
    absentBox.classList.remove("hidden");
    const filteredAbsent = absentEmps.filter(e =>
      (!searchQ || String(e.Name).toLowerCase().includes(searchQ) || String(e.EmpID).toLowerCase().includes(searchQ))
    );
    renderAbsentTable(filteredAbsent);
    return;
  }

  absentBox.classList.add("hidden");
  liveBox.classList.remove("hidden");

  let filteredLogs = logs;
  let heading = "आज का लाइव लॉग (सभी उपस्थित कर्मचारी)";
  if (currentTodayFilter === "PRESENT") {
    filteredLogs = presentLogs;
    heading = "समय पर उपस्थित व फील्ड टूर कर्मचारी (" + presentLogs.length + ")";
  } else if (currentTodayFilter === "LATE") {
    filteredLogs = lateLogs;
    heading = "विलंब (Late) व अर्ध-दिवस (Half-Day) कर्मचारी (" + lateLogs.length + ")";
  }

  filteredLogs = filteredLogs.filter(l => {
    const matchSearch = !searchQ || String(l.Name).toLowerCase().includes(searchQ) || String(l.EmpID).toLowerCase().includes(searchQ);
    const matchLoc = locQ === "ALL" || String(l.LocationName) === locQ;
    return matchSearch && matchLoc;
  });

  document.getElementById("todayTableHeading").innerText = heading;

  const tbody = document.getElementById("todayLogsBody");
  if (filteredLogs.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="p-5 text-center text-gray-500">इस फ़िल्टर में कोई रिकॉर्ड नहीं है।</td></tr>`;
    return;
  }

  tbody.innerHTML = filteredLogs.map(l => {
    const mapBtns = buildMapButtons(l.Remarks, l.Name, l.LocationName);
    return `
    <tr class="border-b hover:bg-emerald-50/30 transition">
      <td class="p-3 font-mono text-xs">${l.EmpID}</td>
      <td class="p-3">
        <button onclick="openEmployeeProfile('${l.EmpID}')" class="emp-link text-left" title="मासिक टूर और छुट्टी विवरण देखें">
          ${l.Name}
        </button>
      </td>
      <td class="p-3 text-xs text-gray-700">
        <div class="font-semibold">${l.LocationName}</div>
        <div class="mt-1 space-x-1">${mapBtns}</div>
      </td>
      <td class="p-3 text-sm font-semibold text-emerald-700">${l.InTime || '-'}</td>
      <td class="p-3 text-sm font-semibold text-blue-700">${l.OutTime || 'Pending'}</td>
      <td class="p-3 text-sm font-bold">${l.TotalHours || '0.00'} hrs</td>
      <td class="p-3 text-xs space-x-2">
        ${l.InSelfie && l.InSelfie.startsWith('http') ? `<a href="${l.InSelfie}" target="_blank" class="text-blue-600 underline font-semibold">In-Photo</a>` : ''}
        ${l.OutSelfie && l.OutSelfie.startsWith('http') ? `<a href="${l.OutSelfie}" target="_blank" class="text-purple-600 underline font-semibold">Out-Photo</a>` : ''}
      </td>
      <td class="p-3">
        <span class="px-2.5 py-1 rounded-full text-xs font-bold ${getStatusBadge(l.Status)}">${l.Status}</span>
      </td>
    </tr>
  `}).join("");
}

function renderAbsentTable(absentEmps) {
  const tbody = document.getElementById("absentLogsBody");
  if (absentEmps.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="p-5 text-center text-emerald-700 font-bold">🎉 आज सभी सक्रिय कर्मचारी उपस्थित हैं!</td></tr>`;
    return;
  }

  const todayStr = globalData.todayDate || "";
  const reqs = globalData.requests || [];

  tbody.innerHTML = absentEmps.map(emp => {
    const empId = String(emp.EmpID).trim();
    const approvedLeave = reqs.find(r =>
      String(r.EmpID).trim() === empId &&
      r.AdminStatus === "Approved" &&
      todayStr >= String(r.FromDate).slice(0, 10) &&
      todayStr <= String(r.ToDate).slice(0, 10)
    );

    const statusHtml = approvedLeave
      ? `<span class="bg-blue-100 text-blue-800 px-2.5 py-1 rounded-full text-xs font-bold">✅ स्वीकृत (${approvedLeave.Type})</span>`
      : `<span class="bg-red-100 text-red-800 px-2.5 py-1 rounded-full text-xs font-bold">❌ बिना सूचना अनुपस्थित</span>`;

    const cleanPhone = String(emp.Mobile || "").replace(/\D/g, "");
    const waPhone = cleanPhone.length === 10 ? "91" + cleanPhone : cleanPhone;
    const waMsg = encodeURIComponent(`कार्यालय सहायक कृषि अभियंता, दंतेवाड़ा: आज दिनांक ${todayStr} को आपकी उपस्थिति दर्ज नहीं हुई है। कृपया तत्काल सूचित करें।`);
    const waBtn = waPhone
      ? `<a href="https://wa.me/${waPhone}?text=${waMsg}" target="_blank" class="bg-green-600 hover:bg-green-700 text-white px-2.5 py-1 rounded-lg text-xs font-semibold">WhatsApp अलर्ट</a>`
      : `<span class="text-xs text-gray-400">No Mobile</span>`;

    return `
      <tr class="border-b hover:bg-red-50/40">
        <td class="p-3 font-mono text-xs">${emp.EmpID}</td>
        <td class="p-3">
          <button onclick="openEmployeeProfile('${emp.EmpID}')" class="emp-link text-left">${emp.Name}</button>
        </td>
        <td class="p-3 text-xs">${emp.Designation}</td>
        <td class="p-3 text-xs font-mono text-blue-700">${emp.AssignedLocations || 'ALL'}</td>
        <td class="p-3">${statusHtml}</td>
        <td class="p-3">${approvedLeave ? '-' : waBtn}</td>
      </tr>
    `;
  }).join("");
}

function buildMapButtons(remarks, empName, locName) {
  if (!remarks) return "";
  const str = String(remarks);
  let html = "";
  const inMatch = str.match(/IN:([0-9.-]+,[0-9.-]+)/);
  const outMatch = str.match(/OUT:([0-9.-]+,[0-9.-]+)/);

  if (inMatch) {
    html += `<button onclick="openSatMap('${inMatch[1]}', '${empName} - IN (${locName})')" class="bg-emerald-100 hover:bg-emerald-200 text-emerald-800 px-2 py-0.5 rounded text-[11px] font-bold">🛰️ In-Map</button>`;
  }
  if (outMatch) {
    html += `<button onclick="openSatMap('${outMatch[1]}', '${empName} - OUT (${locName})')" class="bg-blue-100 hover:bg-blue-200 text-blue-800 px-2 py-0.5 rounded text-[11px] font-bold">🛰️ Out-Map</button>`;
  }
  return html;
}

function openSatMap(coords, label) {
  document.getElementById("satMapTitle").innerText = "🛰️ " + label;
  document.getElementById("satMapCoords").innerText = "GPS Coordinates: " + coords;
  document.getElementById("satMapFrame").src = `https://maps.google.com/maps?q=${coords}&t=k&z=18&output=embed`;
  document.getElementById("satMapExternalLink").href = `https://www.google.com/maps/search/?api=1&query=${coords}`;
  document.getElementById("satMapModal").classList.remove("hidden");
}

function closeSatMap() {
  document.getElementById("satMapFrame").src = "";
  document.getElementById("satMapModal").classList.add("hidden");
}

function getStatusBadge(status) {
  if (status === "Present") return "bg-green-100 text-green-800";
  if (status === "Late") return "bg-amber-100 text-amber-800";
  if (status === "Tour") return "bg-indigo-100 text-indigo-800";
  return "bg-red-100 text-red-800";
}

// ==================== 4. EMPLOYEE 360° MONTHLY TOUR & LEAVE PROFILE ====================
function openEmployeeProfile(empId) {
  activeProfileEmpId = String(empId).trim();
  activeProfileSubTab = "ALL";

  const reportMonth = document.getElementById("reportMonthInput")?.value || new Date().toISOString().slice(0, 7);
  document.getElementById("modalMonthPicker").value = reportMonth;

  setProfileTab("ALL");
  document.getElementById("empProfileModal").classList.remove("hidden");
  refreshEmployeeProfileData();
}

function closeEmployeeProfile() {
  activeProfileEmpId = null;
  document.getElementById("empProfileModal").classList.add("hidden");
}

function showAllMonthsInProfile() {
  document.getElementById("modalMonthPicker").value = "";
  refreshEmployeeProfileData();
}

function setProfileTab(tab) {
  activeProfileSubTab = tab;
  document.querySelectorAll(".prof-tab-btn").forEach(btn => {
    btn.classList.remove("bg-emerald-700", "text-white");
    btn.classList.add("bg-slate-100", "text-slate-700");
  });
  const activeBtn = document.getElementById("pTab" + tab);
  if (activeBtn) {
    activeBtn.classList.remove("bg-slate-100", "text-slate-700");
    activeBtn.classList.add("bg-emerald-700", "text-white");
  }
  refreshEmployeeProfileData();
}

function refreshEmployeeProfileData() {
  if (!activeProfileEmpId) return;

  const emps = globalData.employees || [];
  const reqs = globalData.requests || [];
  const emp = emps.find(e => String(e.EmpID).trim() === activeProfileEmpId) || {
    EmpID: activeProfileEmpId,
    Name: activeProfileEmpId,
    Designation: "-",
    Mobile: "",
    AssignedLocations: "ALL",
    CL_Balance: "-",
    EL_Balance: "-",
    OL_Balance: "-"
  };

  const selectedMonth = document.getElementById("modalMonthPicker").value; // e.g., "2026-12" or ""

  document.getElementById("modalEmpName").innerText = `${emp.Name} (${emp.EmpID})`;
  document.getElementById("modalEmpMeta").innerText =
    `पद: ${emp.Designation} | मोबाइल: ${emp.Mobile || '-'} | ऑफिस: ${emp.AssignedLocations || 'ALL'} | डिवाइस: ${emp.DeviceID ? 'Locked' : 'Open'}`;

  // Filter all requests belonging to this employee
  let empReqs = reqs.filter(r => String(r.EmpID).trim() === activeProfileEmpId);

  // Filter by selected month if picked (checks if FromDate or ToDate falls in YYYY-MM)
  if (selectedMonth) {
    empReqs = empReqs.filter(r => {
      const fromM = String(r.FromDate || "").slice(0, 7);
      const toM = String(r.ToDate || "").slice(0, 7);
      return fromM === selectedMonth || toM === selectedMonth;
    });
  }

  // Calculate monthly Tour & Leave summary
  let tourDays = 0;
  let leaveDays = 0;
  empReqs.forEach(r => {
    const d = Number(r.Days) || 0;
    const typeUpper = String(r.Type || "").toUpperCase();
    if (r.AdminStatus !== "Rejected") {
      if (typeUpper === "TOUR") tourDays += d;
      else leaveDays += d;
    }
  });

  document.getElementById("profTourDays").innerText = tourDays;
  document.getElementById("profLeaveDays").innerText = leaveDays;
  document.getElementById("profClBal").innerText = emp.CL_Balance ?? "-";
  document.getElementById("profElBal").innerText = emp.EL_Balance ?? "-";
  document.getElementById("profOlBal").innerText = emp.OL_Balance ?? "-";
  document.getElementById("profTotalReqs").innerText = empReqs.length;

  // Apply sub-tab filter (ALL / TOUR / LEAVE)
  let displayReqs = empReqs;
  if (activeProfileSubTab === "TOUR") {
    displayReqs = empReqs.filter(r => String(r.Type || "").toUpperCase() === "TOUR");
  } else if (activeProfileSubTab === "LEAVE") {
    displayReqs = empReqs.filter(r => String(r.Type || "").toUpperCase() !== "TOUR");
  }

  // WhatsApp Summary Link
  const cleanPhone = String(emp.Mobile || "").replace(/\D/g, "");
  const waPhone = cleanPhone.length === 10 ? "91" + cleanPhone : cleanPhone;
  const periodLabel = selectedMonth || "समस्त रिकॉर्ड";
  const summaryMsg = encodeURIComponent(
    `*AgriHaziri विवरण (${periodLabel})*\nनाम: ${emp.Name} (${emp.EmpID})\nकुल Tour दिन: ${tourDays}\nकुल अवकाश दिन: ${leaveDays}\nशेष बैलेंस -> CL: ${emp.CL_Balance}, EL: ${emp.EL_Balance}, OL: ${emp.OL_Balance}`
  );
  const waBtn = document.getElementById("modalWhatsAppBtn");
  waBtn.href = waPhone ? `https://wa.me/${waPhone}?text=${summaryMsg}` : `https://wa.me/?text=${summaryMsg}`;

  const tbody = document.getElementById("modalRequestsBody");
  if (displayReqs.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="p-6 text-center text-gray-500">चयनित माह (${periodLabel}) में कोई टूर या छुट्टी आवेदन दर्ज नहीं है।</td></tr>`;
    return;
  }

  tbody.innerHTML = [...displayReqs].reverse().map(r => {
    const isTour = String(r.Type || "").toUpperCase() === "TOUR";
    const typeBadge = isTour
      ? `<span class="bg-indigo-100 text-indigo-800 px-2 py-0.5 rounded-full font-bold">🚙 Tour</span>`
      : `<span class="bg-purple-100 text-purple-800 px-2 py-0.5 rounded-full font-bold">📝 ${r.Type}</span>`;

    const statusBadge = r.AdminStatus === "Approved"
      ? `<span class="bg-green-100 text-green-800 px-2 py-0.5 rounded-full font-bold">Approved</span>`
      : r.AdminStatus === "Rejected"
        ? `<span class="bg-red-100 text-red-800 px-2 py-0.5 rounded-full font-bold">Rejected</span>`
        : `<span class="bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full font-bold">Pending</span>`;

    return `
      <tr class="border-b hover:bg-slate-50">
        <td class="p-3 font-mono">${r.ReqID}</td>
        <td class="p-3">${typeBadge}</td>
        <td class="p-3 font-semibold">${String(r.FromDate).slice(0, 10)} से ${String(r.ToDate).slice(0, 10)}</td>
        <td class="p-3 text-center font-extrabold">${r.Days}</td>
        <td class="p-3 text-slate-700">${r.Reason_Place || '-'}</td>
        <td class="p-3">${statusBadge}</td>
        <td class="p-3 no-print space-x-1">
          ${r.AdminStatus === "Pending" ? `
            <button onclick="decideRequest('${r.ReqID}', 'Approved')" class="bg-green-600 hover:bg-green-700 text-white px-2 py-1 rounded font-bold">Approve</button>
            <button onclick="decideRequest('${r.ReqID}', 'Rejected')" class="bg-red-600 hover:bg-red-700 text-white px-2 py-1 rounded font-bold">Reject</button>
          ` : '-'}
        </td>
      </tr>
    `;
  }).join("");
}

// ==================== 5. LEAVE & TOUR REQUESTS ====================
function renderRequestsTable(reqs) {
  const pendingCount = reqs.filter(r => r.AdminStatus === "Pending").length;
  document.getElementById("pendingBadge").innerText = pendingCount;

  const statusF = document.getElementById("reqStatusFilter")?.value || "ALL";
  const typeF = document.getElementById("reqTypeFilter")?.value || "ALL";

  const filtered = reqs.filter(r => {
    const matchStatus = statusF === "ALL" || r.AdminStatus === statusF;
    const matchType = typeF === "ALL" || String(r.Type || "").toUpperCase() === typeF.toUpperCase();
    return matchStatus && matchType;
  });

  const tbody = document.getElementById("requestsTableBody");
  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="p-5 text-center text-gray-500">इस फ़िल्टर में कोई आवेदन नहीं है।</td></tr>`;
    return;
  }

  tbody.innerHTML = [...filtered].reverse().map(r => `
    <tr class="border-b hover:bg-gray-50">
      <td class="p-3 font-mono text-xs">${r.ReqID}</td>
      <td class="p-3">
        <button onclick="openEmployeeProfile('${r.EmpID}')" class="emp-link text-left">${r.Name}</button>
        <span class="text-xs text-gray-500">(${r.EmpID})</span>
      </td>
      <td class="p-3"><span class="bg-purple-100 text-purple-800 px-2.5 py-0.5 rounded-full text-xs font-bold">${r.Type}</span></td>
      <td class="p-3 text-xs font-medium">${String(r.FromDate).slice(0,10)} से ${String(r.ToDate).slice(0,10)}</td>
      <td class="p-3 font-bold text-sm">${r.Days}</td>
      <td class="p-3 text-xs text-gray-700">${r.Reason_Place}</td>
      <td class="p-3 text-xs font-bold ${r.AdminStatus === 'Approved' ? 'text-green-600' : r.AdminStatus === 'Rejected' ? 'text-red-600' : 'text-amber-600'}">
        ${r.AdminStatus}
      </td>
      <td class="p-3 space-x-1">
        ${r.AdminStatus === "Pending" ? `
          <button onclick="decideRequest('${r.ReqID}', 'Approved')" class="bg-green-600 hover:bg-green-700 text-white px-2.5 py-1 rounded-lg text-xs font-semibold">Approve</button>
          <button onclick="decideRequest('${r.ReqID}', 'Rejected')" class="bg-red-600 hover:bg-red-700 text-white px-2.5 py-1 rounded-lg text-xs font-semibold">Reject</button>
        ` : '-'}
      </td>
    </tr>
  `).join("");
}

async function decideRequest(reqId, decision) {
  setLoading(true);
  const res = await callApi({ action: "action_request", reqId, decision });
  setLoading(false);
  logAudit("REQUEST_" + decision.toUpperCase(), `आवेदन ${reqId} को ${decision} किया गया`);
  alert(res.message);
  if (res.status === "success") loadDashboard(false);
}

async function approveAllPending() {
  const pendingReqs = (globalData.requests || []).filter(r => r.AdminStatus === "Pending");
  if (pendingReqs.length === 0) return alert("कोई भी Pending आवेदन शेष नहीं है।");
  if (!confirm(`क्या आप सभी ${pendingReqs.length} Pending आवेदनों को एक साथ Approve करना चाहते हैं?`)) return;

  setLoading(true);
  for (const req of pendingReqs) {
    await callApi({ action: "action_request", reqId: req.ReqID, decision: "Approved" });
  }
  setLoading(false);
  logAudit("BULK_APPROVE", `${pendingReqs.length} आवेदनों को एक साथ स्वीकृत किया गया`);
  alert(`✅ सभी ${pendingReqs.length} आवेदन स्वीकृत कर दिए गए हैं!`);
  loadDashboard(false);
}

// ==================== 6. EMPLOYEES MASTER & DEVICE RESET ====================
function renderEmployeesTable(emps) {
  const searchQ = (document.getElementById("empSearchInput")?.value || "").toLowerCase().trim();
  const filtered = emps.filter(e =>
    !searchQ ||
    String(e.Name).toLowerCase().includes(searchQ) ||
    String(e.EmpID).toLowerCase().includes(searchQ) ||
    String(e.Designation).toLowerCase().includes(searchQ)
  );

  const tbody = document.getElementById("employeesTableBody");
  tbody.innerHTML = filtered.map(e => `
    <tr class="border-b hover:bg-gray-50">
      <td class="p-3 font-mono text-xs">${e.EmpID}</td>
      <td class="p-3">
        <button onclick="openEmployeeProfile('${e.EmpID}')" class="emp-link text-left">${e.Name}</button>
      </td>
      <td class="p-3 text-xs">${e.Designation}</td>
      <td class="p-3 text-xs">${e.Mobile || '-'}</td>
      <td class="p-3 text-xs font-mono text-blue-700 font-bold">${e.AssignedLocations || 'ALL'}</td>
      <td class="p-3 text-xs font-mono">${e.DeviceID ? '🔒 Locked' : '🔓 Open'}</td>
      <td class="p-3 text-xs font-bold">CL: ${e.CL_Balance} | EL: ${e.EL_Balance} | OL: ${e.OL_Balance}</td>
      <td class="p-3 space-x-1">
        <button onclick="openEmployeeProfile('${e.EmpID}')" class="bg-emerald-700 hover:bg-emerald-800 text-white px-2 py-1 rounded text-xs font-semibold">360° प्रोफाइल</button>
        <button onclick="fillEmployeeForm('${e.EmpID}')" class="bg-amber-500 hover:bg-amber-600 text-white px-2 py-1 rounded text-xs">Edit</button>
        <button onclick="resetDevice('${e.EmpID}')" class="bg-gray-700 hover:bg-gray-800 text-white px-2 py-1 rounded text-xs">Reset Phone</button>
      </td>
    </tr>
  `).join("");
}

function fillEmployeeForm(empId) {
  const emp = (globalData.employees || []).find(e => String(e.EmpID) === String(empId));
  if (!emp) return;
  document.getElementById("empIdInput").value = emp.EmpID;
  document.getElementById("empNameInput").value = emp.Name;
  document.getElementById("empDesigInput").value = emp.Designation;
  document.getElementById("empMobileInput").value = emp.Mobile;
  document.getElementById("empLocInput").value = emp.AssignedLocations || "ALL";
  document.getElementById("empClInput").value = emp.CL_Balance;
  document.getElementById("empElInput").value = emp.EL_Balance;
  document.getElementById("empOlInput").value = emp.OL_Balance;
}

async function handleSaveEmployee(e) {
  e.preventDefault();
  const payload = {
    action: "save_employee",
    empId: document.getElementById("empIdInput").value.trim(),
    name: document.getElementById("empNameInput").value.trim(),
    designation: document.getElementById("empDesigInput").value.trim(),
    mobile: document.getElementById("empMobileInput").value.trim(),
    assignedLocations: document.getElementById("empLocInput").value.trim().toUpperCase() || "ALL",
    cl: document.getElementById("empClInput").value,
    el: document.getElementById("empElInput").value,
    ol: document.getElementById("empOlInput").value
  };
  setLoading(true);
  const res = await callApi(payload);
  setLoading(false);
  logAudit("SAVE_EMPLOYEE", `कर्मचारी ${payload.name} (${payload.empId}) का रिकॉर्ड अपडेट किया गया`);
  alert(res.message);
  if (res.status === "success") {
    e.target.reset();
    document.getElementById("empLocInput").value = "ALL";
    loadDashboard(false);
  }
}

async function resetDevice(empId) {
  if (!confirm("क्या कर्मचारी (" + empId + ") ने नया मोबाइल लिया है? पुराना Device ID अनलॉक करें?")) return;
  setLoading(true);
  const res = await callApi({ action: "reset_device", empId });
  setLoading(false);
  logAudit("DEVICE_RESET", `कर्मचारी ${empId} का मोबाइल Device Lock रीसेट किया गया`);
  alert(res.message);
  if (res.status === "success") loadDashboard(false);
}

// ==================== 7. MONTHLY SALARY REPORT ====================
async function generateSalaryReport() {
  const monthYear = document.getElementById("reportMonthInput").value;
  if (!monthYear) return alert("कृपया महीना चुनें!");

  setLoading(true);
  const res = await callApi({ action: "get_monthly_report", monthYear });
  setLoading(false);

  if (res.status !== "success") return alert(res.message);
  currentSalaryReport = res.report;

  const tbody = document.getElementById("salaryReportBody");
  tbody.innerHTML = currentSalaryReport.map(r => {
    const lateWarn = r.Late >= 3 ? `<span title="3 या अधिक Late!" class="ml-1 text-red-600 font-extrabold">⚠️</span>` : "";
    return `
    <tr class="border-b hover:bg-gray-50">
      <td class="p-3 font-mono text-xs">${r.EmpID}</td>
      <td class="p-3">
        <button onclick="openEmployeeProfile('${r.EmpID}')" class="emp-link text-left">${r.Name}</button>
      </td>
      <td class="p-3 text-xs">${r.Designation}</td>
      <td class="p-3 text-center text-green-700 font-bold">${r.Present}</td>
      <td class="p-3 text-center text-amber-600 font-bold">${r.Late}${lateWarn}</td>
      <td class="p-3 text-center text-red-600 font-bold">${r.HalfDay}</td>
      <td class="p-3 text-center text-indigo-600 font-bold">${r.Tour}</td>
      <td class="p-3 text-center">${r.CL}</td>
      <td class="p-3 text-center">${r.EL}</td>
      <td class="p-3 text-center">${r.OL}</td>
      <td class="p-3 text-center text-xs">${r.TotalHours}</td>
      <td class="p-3 text-center bg-emerald-50 font-extrabold text-emerald-800">${r.PayableDays}</td>
    </tr>
  `}).join("");
}

function downloadSalaryCSV() {
  if (currentSalaryReport.length === 0) return alert("पहले रिपोर्ट Generate करें!");
  const month = document.getElementById("reportMonthInput").value;
  let csv = "EmpID,Name,Designation,Present,Late,HalfDay,Tour,CL,EL,OL,TotalHours,PayableDays\n";
  currentSalaryReport.forEach(r => {
    csv += `${r.EmpID},"${r.Name}","${r.Designation}",${r.Present},${r.Late},${r.HalfDay},${r.Tour},${r.CL},${r.EL},${r.OL},${r.TotalHours},${r.PayableDays}\n`;
  });

  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `Accounts_Salary_Attendance_${month}.csv`;
  link.click();
  logAudit("EXPORT_SALARY_CSV", `माह ${month} की वेतन रिपोर्ट डाउनलोड की गई`);
}
