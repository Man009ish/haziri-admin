// =========================================================================
// dashboard.js - Main Controller, Clickable Filters, Satellite Map & Live Sync
// =========================================================================
let globalData = {};
let currentSalaryReport = [];
let currentTodayFilter = "ALL";
let autoSyncTimer = null;
const LIVE_SYNC_INTERVAL_MS = 15000;

document.addEventListener("DOMContentLoaded", () => {
  const now = new Date();
  const yyyyMm = now.toISOString().slice(0, 7);
  document.getElementById("reportMonthInput").value = yyyyMm;

  loadDashboard(false);
  startLiveAutoSync();
});

function startLiveAutoSync() {
  if (autoSyncTimer) clearInterval(autoSyncTimer);
  autoSyncTimer = setInterval(() => {
    const loader = document.getElementById("globalLoader");
    const isBusy = loader && !loader.classList.contains("hidden");
    if (!document.hidden && !isBusy) {
      loadDashboard(true);
    }
  }, LIVE_SYNC_INTERVAL_MS);
}

function switchTab(tabId) {
  document.querySelectorAll(".tab-section").forEach(el => el.classList.add("hidden"));
  document.getElementById(tabId).classList.remove("hidden");

  document.querySelectorAll(".nav-btn").forEach(btn => btn.classList.remove("bg-emerald-700", "text-white"));
  document.querySelector(`[data-tab="${tabId}"]`).classList.add("bg-emerald-700", "text-white");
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

  renderTodayAttendance(res.todayLogs, res.employees);
  renderLocationsTable(res.locations);
  renderRequestsTable(res.requests);
  renderEmployeesTable(res.employees);
}

// कार्ड क्लिक करने पर फ़िल्टर बदलना (ALL / PRESENT / LATE / ABSENT)
function filterTodayView(filterType) {
  currentTodayFilter = filterType;
  document.querySelectorAll(".stat-card").forEach(c => c.classList.remove("ring-2", "ring-slate-500"));
  const activeCard = document.getElementById("cardFilter" + filterType);
  if (activeCard) activeCard.classList.add("ring-2", "ring-slate-500");

  renderTodayAttendance(globalData.todayLogs || [], globalData.employees || []);
}

// 1. आज की लाइव हाज़िरी + अनुपस्थित सूची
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

  const liveBox = document.getElementById("liveLogsBox");
  const absentBox = document.getElementById("absentListBox");

  if (currentTodayFilter === "ABSENT") {
    liveBox.classList.add("hidden");
    absentBox.classList.remove("hidden");
    renderAbsentTable(absentEmps);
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
  document.getElementById("todayTableHeading").innerText = heading;

  const tbody = document.getElementById("todayLogsBody");
  if (filteredLogs.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="p-4 text-center text-gray-500">इस श्रेणी में कोई रिकॉर्ड नहीं है।</td></tr>`;
    return;
  }

  tbody.innerHTML = filteredLogs.map(l => {
    const mapBtns = buildMapButtons(l.Remarks, l.Name, l.LocationName);
    return `
    <tr class="border-b hover:bg-gray-50">
      <td class="p-3 font-mono text-xs">${l.EmpID}</td>
      <td class="p-3 font-semibold">${l.Name}</td>
      <td class="p-3 text-xs text-gray-700">
        <div class="font-medium">${l.LocationName}</div>
        <div class="mt-1 space-x-1">${mapBtns}</div>
      </td>
      <td class="p-3 text-sm font-medium text-emerald-700">${l.InTime || '-'}</td>
      <td class="p-3 text-sm font-medium text-blue-700">${l.OutTime || 'Pending'}</td>
      <td class="p-3 text-sm font-bold">${l.TotalHours || '0.00'} hrs</td>
      <td class="p-3 text-xs space-x-2">
        ${l.InSelfie && l.InSelfie.startsWith('http') ? `<a href="${l.InSelfie}" target="_blank" class="text-blue-600 underline">In-Photo</a>` : ''}
        ${l.OutSelfie && l.OutSelfie.startsWith('http') ? `<a href="${l.OutSelfie}" target="_blank" class="text-purple-600 underline">Out-Photo</a>` : ''}
      </td>
      <td class="p-3">
        <span class="px-2 py-1 rounded text-xs font-bold ${getStatusBadge(l.Status)}">${l.Status}</span>
      </td>
    </tr>
  `}).join("");
}

function renderAbsentTable(absentEmps) {
  const tbody = document.getElementById("absentLogsBody");
  if (absentEmps.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="p-4 text-center text-emerald-700 font-bold">🎉 आज सभी सक्रिय कर्मचारी उपस्थित हैं!</td></tr>`;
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
      ? `<span class="bg-blue-100 text-blue-800 px-2 py-1 rounded text-xs font-bold">✅ स्वीकृत अवकाश (${approvedLeave.Type})</span>`
      : `<span class="bg-red-100 text-red-800 px-2 py-1 rounded text-xs font-bold">❌ बिना सूचना अनुपस्थित</span>`;

    const cleanPhone = String(emp.Mobile || "").replace(/\D/g, "");
    const waPhone = cleanPhone.length === 10 ? "91" + cleanPhone : cleanPhone;
    const waMsg = encodeURIComponent(`कार्यालय सहायक कृषि अभियंता, दंतेवाड़ा: आज दिनांक ${todayStr} को आपकी उपस्थिति दर्ज नहीं हुई है। कृपया तत्काल सूचित करें।`);
    const waBtn = waPhone
      ? `<a href="https://wa.me/${waPhone}?text=${waMsg}" target="_blank" class="bg-green-600 hover:bg-green-700 text-white px-2.5 py-1 rounded text-xs font-semibold">WhatsApp अलर्ट</a>`
      : `<span class="text-xs text-gray-400">No Mobile</span>`;

    return `
      <tr class="border-b hover:bg-red-50/40">
        <td class="p-3 font-mono text-xs">${emp.EmpID}</td>
        <td class="p-3 font-semibold">${emp.Name}</td>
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

// 2. छुट्टी (CL/EL/OL) और टूर अप्रूवल
function renderRequestsTable(reqs) {
  const pendingCount = reqs.filter(r => r.AdminStatus === "Pending").length;
  document.getElementById("pendingBadge").innerText = pendingCount;

  const tbody = document.getElementById("requestsTableBody");
  if (reqs.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="p-4 text-center text-gray-500">कोई आवेदन नहीं है।</td></tr>`;
    return;
  }

  tbody.innerHTML = [...reqs].reverse().map(r => `
    <tr class="border-b hover:bg-gray-50">
      <td class="p-3 font-mono text-xs">${r.ReqID}</td>
      <td class="p-3 font-semibold">${r.Name} <span class="text-xs text-gray-500">(${r.EmpID})</span></td>
      <td class="p-3"><span class="bg-purple-100 text-purple-800 px-2 py-0.5 rounded text-xs font-bold">${r.Type}</span></td>
      <td class="p-3 text-xs">${String(r.FromDate).slice(0,10)} से ${String(r.ToDate).slice(0,10)}</td>
      <td class="p-3 font-bold text-sm">${r.Days}</td>
      <td class="p-3 text-xs text-gray-700">${r.Reason_Place}</td>
      <td class="p-3 text-xs font-bold ${r.AdminStatus === 'Approved' ? 'text-green-600' : r.AdminStatus === 'Rejected' ? 'text-red-600' : 'text-amber-600'}">
        ${r.AdminStatus}
      </td>
      <td class="p-3 space-x-1">
        ${r.AdminStatus === "Pending" ? `
          <button onclick="decideRequest('${r.ReqID}', 'Approved')" class="bg-green-600 hover:bg-green-700 text-white px-2 py-1 rounded text-xs">Approve</button>
          <button onclick="decideRequest('${r.ReqID}', 'Rejected')" class="bg-red-600 hover:bg-red-700 text-white px-2 py-1 rounded text-xs">Reject</button>
        ` : '-'}
      </td>
    </tr>
  `).join("");
}

async function decideRequest(reqId, decision) {
  setLoading(true);
  const res = await callApi({ action: "action_request", reqId, decision });
  setLoading(false);
  alert(res.message);
  if (res.status === "success") loadDashboard(false);
}

// 3. कर्मचारी प्रबंधन व Device Reset
function renderEmployeesTable(emps) {
  const tbody = document.getElementById("employeesTableBody");
  tbody.innerHTML = emps.map(e => `
    <tr class="border-b hover:bg-gray-50">
      <td class="p-3 font-mono text-xs">${e.EmpID}</td>
      <td class="p-3 font-semibold">${e.Name}</td>
      <td class="p-3 text-xs">${e.Designation}</td>
      <td class="p-3 text-xs">${e.Mobile || '-'}</td>
      <td class="p-3 text-xs font-mono text-blue-700 font-bold">${e.AssignedLocations || 'ALL'}</td>
      <td class="p-3 text-xs font-mono">${e.DeviceID ? '🔒 Locked' : '🔓 Open'}</td>
      <td class="p-3 text-xs font-bold">CL: ${e.CL_Balance} | EL: ${e.EL_Balance} | OL: ${e.OL_Balance}</td>
      <td class="p-3 space-x-1">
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
  alert(res.message);
  if (res.status === "success") loadDashboard(false);
}

// 4. मासिक वेतन हाज़िरी रिपोर्ट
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
      <td class="p-3 font-semibold">${r.Name}</td>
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

  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `Accounts_Salary_Attendance_${month}.csv`;
  link.click();
}