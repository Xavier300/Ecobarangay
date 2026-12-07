/* Shared web heartbeat and Admin presentation. No timestamps are written by clients. */
(() => {
  let interaction = Date.now();
  let actor = null;
  let lastAttempt = 0;
  let busy = false;
  function eligible() {
    const state = window.EB?.state;
    return (
      document.visibilityState === "visible" &&
      navigator.onLine !== false &&
      state?.session &&
      state.profile?.status === "Active" &&
      ["admin", "official"].includes(state.role) &&
      Date.now() - interaction < 300000
    );
  }
  async function tick() {
    const identity = window.EB?.state?.session?.user?.id || null;
    if (identity !== actor) {
      actor = identity;
      lastAttempt = 0;
    }
    if (busy || !eligible() || Date.now() - lastAttempt < 60000) return;
    lastAttempt = Date.now();
    busy = true;
    try {
      await window.EB.supabase.rpc("record_user_activity");
    } catch (_) {
      /* Non-critical telemetry must not interrupt authentication or operations. */
    } finally {
      busy = false;
    }
  }
  function used(event) {
    if (!event.isTrusted) return;
    interaction = Date.now();
    void tick();
  }
  for (const event of ["pointerdown", "keydown", "wheel", "touchstart"]) {
    window.addEventListener(event, used, { passive: true });
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      interaction = Date.now();
      void tick();
    }
  });
  document.addEventListener("eb:ready", () => {
    interaction = Date.now();
    void tick();
  });
  window.addEventListener("online", () => {
    void tick();
  });
  setInterval(() => {
    void tick();
  }, 30000);
  function timestamp(value) {
    if (!value) return null;
    const time = Date.parse(value);
    return Number.isFinite(time) ? time : null;
  }
  function exact(value) {
    const time = timestamp(value);
    return time === null
      ? "Not recorded yet"
      : new Date(time).toLocaleString("en-PH", {
          timeZone: "Asia/Manila",
          year: "numeric",
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
          second: "2-digit",
        }) + " (Philippine time)";
  }
  function relative(value, now = Date.now()) {
    const time = timestamp(value);
    if (time === null) return "Not recorded yet";
    if (time > now + 60000) return "Timestamp unavailable";
    const elapsed = Math.max(0, now - time);
    if (elapsed < 60000) return "Just now";
    if (elapsed < 3600000) return `${Math.floor(elapsed / 60000)} minutes ago`;
    if (elapsed < 86400000) return `${Math.floor(elapsed / 3600000)} hours ago`;
    const day = (date) => new Date(date).toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
    if (day(time) === day(now - 86400000)) return "Yesterday";
    return new Date(time).toLocaleDateString("en-PH", {
      timeZone: "Asia/Manila",
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  }
  window.EBActivityTime = { exact, relative };
})();
