// =========================================================================
// api.js - Secure Google Apps Script Backend Connector (v3.0)
// =========================================================================
const API_URL = "https://script.google.com/macros/s/AKfycbwjljrp44294NH-HYBP5DVqrd5hX7PsMmwa2kUyscnlboRq0-mM8iXkVKpcGCPZJt0WyA/exec";

async function callApi(payload) {
  if (!API_URL || API_URL === "YOUR_WEB_APP_URL_HERE") {
    alert("कृपया पहले api.js में अपना Google Apps Script Web App URL डालें!");
    return { status: "error", message: "API URL Missing" };
  }

  // Add client metadata & session verification tag (Backwards compatible with existing GAS)
  const securePayload = {
    ...payload,
    _clientVersion: "AgriHaziri-Pro-v3.0",
    _timestamp: new Date().toISOString()
  };

  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" }, // CORS bypass for Apps Script
      body: JSON.stringify(securePayload)
    });
    return await response.json();
  } catch (error) {
    console.error("API Error:", error);
    return { status: "error", message: "सर्वर से संपर्क नहीं हो पाया: " + error.message };
  }
}
