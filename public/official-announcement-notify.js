/* Manual push resends reuse the private database outbox, never device tokens. */
(() => {
  let request = null;
  let busy = false;
  let completed = false;
  const attempts = new Map();
  const node = (id) => document.getElementById(`ann-notify-${id}`);
  const records = () => (typeof ANNOUNCEMENTS === "undefined" ? [] : ANNOUNCEMENTS);
  const allowed = () =>
    !!window.EB?.state?.session && window.EB.hasOfficialPermission("announcements.manage");
  const keyFor = (actor, id) => `eb_ann_notify:${actor}:${id}`;
  function attempt(actor, id) {
    const key = keyFor(actor, id);
    let value = attempts.get(key);
    try {
      value ||= sessionStorage.getItem(key);
    } catch (_) {}
    if (!/^[0-9a-f-]{36}$/i.test(value || "")) value = crypto.randomUUID();
    attempts.set(key, value);
    try {
      sessionStorage.setItem(key, value);
    } catch (_) {}
    return value;
  }
  function forget(value) {
    const key = keyFor(value.actor, value.id);
    attempts.delete(key);
    try {
      sessionStorage.removeItem(key);
    } catch (_) {}
  }
  function sync() {
    if (!request || busy || completed) return;
    const current = records().find((a) => a.id === request.id);
    const valid =
      allowed() &&
      window.EB.state.session.user.id === request.actor &&
      current?.status === "Published";
    node("submit").disabled = !valid;
    if (!valid)
      node("result").textContent =
        "Access or publication status changed. Close this dialog and refresh.";
  }
  window.notifyAnn = (id) => {
    if (busy || !allowed()) return;
    const announcement = records().find((a) => a.id === id && a.status === "Published");
    if (!announcement) return;
    const actor = window.EB.state.session.user.id;
    request = { id, actor, attempt: attempt(actor, id), submitted: false };
    completed = false;
    node("summary").textContent = announcement.title;
    node("audience").textContent = /^Zone:/i.test(announcement.type)
      ? `Audience: active Residents in ${announcement.type.replace(/^Zone:\s*/i, "")}. Collectors are excluded.`
      : "Audience: active Residents and Collectors (general announcement).";
    node("result").textContent = "";
    node("submit").hidden = false;
    node("submit").disabled = false;
    node("submit").textContent = "Queue push notification";
    node("cancel").textContent = "Cancel";
    node("dialog").showModal();
    node("cancel").focus();
  };
  document.addEventListener("DOMContentLoaded", () => {
    node("form").addEventListener("submit", async (event) => {
      event.preventDefault();
      if (busy || completed || !request) return;
      sync();
      if (node("submit").disabled) return;
      const sending = request;
      sending.submitted = true;
      busy = true;
      node("submit").disabled = true;
      node("cancel").disabled = true;
      node("result").textContent = "Queuing push notification…";
      try {
        const result = await window.EB.notifyAnnouncement(sending.id, sending.attempt);
        if (
          !result ||
          !["eligible_accounts", "registered_accounts", "jobs_queued"].every(
            (k) => Number.isInteger(result[k]) && result[k] >= 0,
          )
        )
          throw new Error("Queue response could not be confirmed.");
        forget(sending);
        completed = true;
        node("result").textContent =
          `${result.already_accepted ? "This attempt was already accepted. " : ""}${result.jobs_queued} push jobs queued for ${result.eligible_accounts} eligible accounts; ${result.registered_accounts} had registered notification devices when accepted. Delivery and reads are not confirmed.`;
        node("submit").hidden = true;
        node("cancel").textContent = "Close";
      } catch (error) {
        node("result").textContent =
          `${error.message || "Queue request failed."} Acceptance is not confirmed. Retry uses the same attempt ID to avoid duplicate jobs, even after closing or reloading this tab.`;
        node("submit").textContent = "Retry same push attempt";
      } finally {
        busy = false;
        node("submit").disabled = false;
        node("cancel").disabled = false;
        sync();
      }
    });
    node("cancel").addEventListener("click", () => {
      if (!busy) node("dialog").close();
    });
    node("dialog").addEventListener("cancel", (event) => {
      if (busy) event.preventDefault();
    });
    node("dialog").addEventListener("close", () => {
      if (request && !request.submitted) forget(request);
      request = null;
    });
  });
  document.addEventListener("eb:permissions", sync);
  window.EBAnnouncementNotify = { sync };
})();
