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

// 1. आज की लाइल हाज़िरी + अनुपस्थित सूची
function renderTodayAttendance(logs, employees) {
  const activeEmps = employees.filter(e => String(e.Status).trim() === "Active");
  const total = activeEmps.length;
  const presentLogs = logs.filter(l => l.Status === "Present" || l.Status === "Tour");
  const lateLogs = logs.filter(l => l.Status === "Late" || l.Status === "Half-Day");
  const punchedIds = new Set(logs.map(l => String(l.EmpID).trim()));
  const absentEmps = activeEmps.filter(e => !punchedIds.has(String(e.EmpID).trim())));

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
  `;
  }).join("");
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
        <button onclick="openEmployeeDetail('${e.EmpID}')" class="bg-green-600 hover:bg-green-700 text-white px-2 py-1 rounded text-xs font-bold">Detail</button>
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
  `).join("");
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

// ===== Employee Detail Modal (Monthly Summary) =====
let currentDetailEmployeeId = null;
let currentDetailEmployee = null;
let currentDetailRecords = [];
let currentDetailMonth = "";
let currentDetailSummary = { present: 0, cl: 0, tour: 0, absent: 0, half: 0 };

function openEmployeeDetail(employeeId) {
  currentDetailEmployeeId = employeeId;
  const monthInput = document.getElementById("empDetailMonth");
  const currentMonth = new Date().toISOString().slice(0, 7);
  if (monthInput) monthInput.value = currentMonth;
  document.getElementById("employeeDetailModal").classList.remove("hidden");
  document.body.style.overflow = "hidden";
  loadEmployeeMonthlyDetail(employeeId, currentMonth);
}

function closeEmployeeDetail() {
  document.getElementById("employeeDetailModal").classList.add("hidden");
  document.body.style.overflow = "";
}

function onEmployeeMonthChange() {
  const month = document.getElementById("empDetailMonth").value;
  if (!month || !currentDetailEmployeeId) return;
  loadEmployeeMonthlyDetail(currentDetailEmployeeId, month);
}

function normalizeStatus(status) {
  return String(status || "").trim().toUpperCase();
}

function getAllRecordsFromCache() {
  if (typeof globalData === "undefined") return [];
  return globalData.attendance || globalData.records || globalData.haziri || [];
}

function findEmployeeById(employeeId) {
  if (typeof globalData === "undefined") return null;
  const employees = globalData.employees || globalData.staff || [];
  return employees.find(emp => String(emp.EmpID || emp.id || emp.employeeId || emp.name) === String(employeeId)) || null;
}

async function loadEmployeeMonthlyDetail(employeeId, month) {
  currentDetailMonth = month;
  const tbody = document.getElementById("empDetailTableBody");
  if (tbody) tbody.innerHTML = '<tr><td colspan="5" class="p-4 text-center">Loading...</td></tr>';

  const allRecords = getAllRecordsFromCache();
  let records = allRecords.filter(record => {
    const recordEmployeeId = record.employeeId || record.empId || record.id || record.name || record.employeeName || record.EmpID;
    const recordDate = record.date || record.attendanceDate || "";
    return String(recordEmployeeId) === String(employeeId) && String(recordDate).startsWith(month);
  });

  if (records.length === 0 && typeof getEmployeeMonthlyDetailFromAPI === "function") {
    try {
      const response = await getEmployeeMonthlyDetailFromAPI(employeeId, month);
      if (response && response.success && Array.isArray(response.records)) {
        records = response.records;
        if (response.employee) currentDetailEmployee = response.employee;
      }
    } catch (error) {
      console.error("Employee detail API error:", error);
    }
  }

  currentDetailRecords = records;
  if (!currentDetailEmployee) currentDetailEmployee = findEmployeeById(employeeId);
  renderEmployeeDetail();
}

function renderEmployeeDetail() {
  const header = document.getElementById("empDetailHeader");
  const emp = currentDetailEmployee || {};
  const empName = emp.name || emp.employeeName || currentDetailEmployeeId || "-";
  const empDesignation = emp.designation || emp.post || "-";
  const empMobile = emp.mobile || emp.mobileNumber || "-";
  const empLocation = emp.location || emp.postingLocation || "-";

  if (header) {
    header.innerHTML = `
      <div class="flex items-center gap-3">
        <div class="w-12 h-12 rounded-full bg-green-600 text-white flex items-center justify-center font-bold text-lg">${String(empName).charAt(0).toUpperCase()}</div>
        <div>
          <p class="font-bold text-gray-800">${empName}</p>
          <p class="text-sm text-gray-500">${empDesignation}</p>
          <p class="text-sm text-gray-500">Mobile: ${empMobile} | ${empLocation}</p>
        </div>
      </div>`;
  }
  renderSummaryCards(currentDetailRecords);
  renderDetailTable(currentDetailRecords);
}

function renderSummaryCards(records) {
  const summary = { present: 0, cl: 0, tour: 0, absent: 0, half: 0 };
  records.forEach(record => {
    const status = normalizeStatus(record.status || record.type);
    if (status === "PRESENT" || status === "P") summary.present++;
    else if (status === "CL") summary.cl++;
    else if (status === "TOUR") summary.tour++;
    else if (status === "ABSENT" || status === "A") summary.absent++;
    else if (status === "HALF" || status === "HALF DAY") summary.half++;
  });
  currentDetailSummary = summary;

  const cards = [
    { label: "Present", value: summary.present, color: "bg-green-100 text-green-700" },
    { label: "CL", value: summary.cl, color: "bg-orange-100 text-orange-700" },
    { label: "Tour", value: summary.tour, color: "bg-blue-100 text-blue-700" },
    { label: "Absent", value: summary.absent, color: "bg-red-100 text-red-700" },
    { label: "Half Day", value: summary.half, color: "bg-yellow-100 text-yellow-700" },
    { label: "Total Record", value: records.length, color: "bg-gray-100 text-gray-700" }
  ];

  const container = document.getElementById("empSummaryCards");
  if (container) {
    container.innerHTML = cards.map(card => `
      <div class="${card.color} rounded-xl p-3 text-center">
        <p class="text-xl font-bold">${card.value}</p>
        <p class="text-xs font-semibold">${card.label}</p>
      </div>`).join("");
  }
}

function getStatusBadge(status) {
  const normalized = normalizeStatus(status);
  let badgeClass = "bg-gray-100 text-gray-700";
  if (normalized === "PRESENT" || normalized === "P") badgeClass = "bg-green-100 text-green-700";
  else if (normalized === "CL") badgeClass = "bg-orange-100 text-orange-700";
  else if (normalized === "TOUR") badgeClass = "bg-blue-100 text-blue-700";
  else if (normalized === "ABSENT" || normalized === "A") badgeClass = "bg-red-100 text-red-700";
  else if (normalized === "HALF" || normalized === "HALF DAY") badgeClass = "bg-yellow-100 text-yellow-700";
  return `<span class="px-2 py-1 rounded-full text-xs font-bold ${badgeClass}">${normalized || "-"}</span>`;
}

function renderDetailTable(records) {
  const tbody = document.getElementById("empDetailTableBody");
  const emptyBox = document.getElementById("empDetailEmpty");
  if (!tbody) return;
  if (!records.length) {
    tbody.innerHTML = "";
    if (emptyBox) emptyBox.classList.remove("hidden");
    return;
  }
  if (emptyBox) emptyBox.classList.add("hidden");
  const sortedRecords = [...records].sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
  tbody.innerHTML = sortedRecords.map(record => {
    const dateValue = record.date || record.attendanceDate || "-";
    const status = record.status || record.type || "-";
    const inTime = record.inTime || record.punchIn || "-";
    const outTime = record.outTime || record.punchOut || "-";
    const remark = record.remark || record.tourPlace || record.location || record.place || "-";
    return `<tr class="border-t">
      <td class="px-3 py-2 whitespace-nowrap">${dateValue}</td>
      <td class="px-3 py-2">${getStatusBadge(status)}</td>
      <td class="px-3 py-2">${inTime}</td>
      <td class="px-3 py-2">${outTime}</td>
      <td class="px-3 py-2">${remark}</td>
    </tr>`;
  }).join("");
}

function applyDetailFilter(filterType, buttonElement) {
  document.querySelectorAll(".detail-filter-btn").forEach(btn => btn.classList.remove("ring-2", "ring-green-600"));
  if (buttonElement) buttonElement.classList.add("ring-2", "ring-green-600");
  if (filterType === "ALL") { renderDetailTable(currentDetailRecords); return; }
  const filtered = currentDetailRecords.filter(record => normalizeStatus(record.status || record.type) === filterType);
  renderDetailTable(filtered);
}

function shareEmployeeSummaryOnWhatsApp() {
  const emp = currentDetailEmployee || {};
  const empName = emp.name || emp.employeeName || currentDetailEmployeeId || "Employee";
  const mobile = String(emp.mobile || emp.mobileNumber || "").replace(/\D/g, "");
  const message = `Namaskar ${empName}, aapka ${currentDetailMonth} month ka summary:\nPresent: ${currentDetailSummary.present}\nCL: ${currentDetailSummary.cl}\nTour: ${currentDetailSummary.tour}\nAbsent: ${currentDetailSummary.absent}\nHalf Day: ${currentDetailSummary.half}`;
  const whatsappNumber = mobile.length === 10 ? `91${mobile}` : mobile;
  const url = whatsappNumber ? `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}` : `https://wa.me/?text=${encodeURIComponent(message)}`;
  window.open(url, "_blank");
}
