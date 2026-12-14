/* WF PUNDIT — ADMIN COMPOSER FOR ANONYMOUS VISITOR WEB PUSH */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const status = $("readerPushStatus");
  const count = $("readerPushSubscriberCount");
  const countryRows = $("readerPushCountryRows");
  const locationRows = $("readerPushLocationRows");
  const refresh = $("refreshReaderPushCount");
  const send = $("sendReaderPushButton");
  const title = $("readerPushTitle");
  const message = $("readerPushMessage");
  const url = $("readerPushUrl");
  const supportDestination = $("setSupportPushDestination");
  if (!status || !send) return;
  let authRetries = 0;

  supportDestination?.addEventListener("click", () => {
    if (url) {
      url.value = "/support.html#support-checkout";
      status.textContent = "Support destination selected · notification taps will open the contribution card.";
      url.focus();
    }
  });

  async function request(path, options = {}) {
    const response = await fetch(path, {
      credentials: "same-origin",
      cache: "no-store",
      ...options,
      headers: {
        "Accept": "application/json",
        ...(options.headers || {})
      }
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) throw new Error(result.error || "The request could not be completed.");
    return result;
  }

  async function refreshCount() {
    refresh.disabled = true;
    status.textContent = "Checking subscribed visitor browsers…";
    try {
      const result = await request("/api/admin/push-broadcast");
      count.textContent = Number(result.subscriberCount || 0).toLocaleString("en-GB");
      if (countryRows) {
        countryRows.replaceChildren();
        const countries = Array.isArray(result.countryCounts) ? result.countryCounts : [];
        if (!countries.length) {
          const row = document.createElement("tr");
          const cell = document.createElement("td");
          cell.colSpan = 2;
          cell.textContent = "No subscribed browsers yet.";
          row.appendChild(cell);
          countryRows.appendChild(row);
        } else {
          countries.forEach(item => {
            const row = document.createElement("tr");
            const countryCell = document.createElement("td");
            const countCell = document.createElement("td");
            countryCell.textContent = item.country || "Country unavailable";
            countCell.textContent = Number(item.subscribers || 0).toLocaleString("en-GB");
            row.append(countryCell, countCell);
            countryRows.appendChild(row);
          });
        }
      }
      if (locationRows) {
        locationRows.replaceChildren();
        const locations = Array.isArray(result.locationCounts) ? result.locationCounts : [];
        if (!locations.length) { const row=document.createElement("tr"), cell=document.createElement("td"); cell.colSpan=4; cell.textContent="No subscribed reader browsers yet."; row.appendChild(cell); locationRows.appendChild(row); }
        else locations.forEach(item => { const row=document.createElement("tr"); [item.country||"Country unavailable",item.region||"Region unavailable",item.city||"Location unavailable",Number(item.subscribers||0).toLocaleString("en-GB")].forEach(value=>{const cell=document.createElement("td");cell.textContent=String(value);row.appendChild(cell);});locationRows.appendChild(row); });
      }
      status.textContent = result.configured
        ? "Ready · these are anonymous browser subscriptions, not newsletter or registered accounts."
        : "Add the secure Web Push keys in Cloudflare Pages settings before sending.";
      send.disabled = !result.configured || !result.subscriberCount;
    } catch (error) {
      status.textContent = error.message || "Could not load visitor notification settings.";
      send.disabled = true;
      if (/administrator access required/i.test(String(error.message || "")) && authRetries < 5) {
        authRetries++;
        window.setTimeout(refreshCount, 1200);
      }
    } finally {
      refresh.disabled = false;
    }
  }

  refresh.addEventListener("click", () => { authRetries = 0; refreshCount(); });
  send.addEventListener("click", async () => {
    send.disabled = true;
    status.textContent = "Sending your notification to subscribed browsers…";
    try {
      const result = await request("/api/admin/push-broadcast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.value.trim(),
          message: message.value.trim(),
          url: url.value.trim() || "/"
        })
      });
      status.textContent = result.message +
        (result.failed ? " " + result.failed + " delivery attempts failed." : "");
      await refreshCount();
    } catch (error) {
      status.textContent = error.message || "The notification could not be sent.";
      send.disabled = false;
    }
  });
  refreshCount();
})();
