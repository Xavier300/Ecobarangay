(function () {
  const body = document.getElementById("attention-body");
  const summary = document.getElementById("notifications-summary");
  if (!body || !summary) return;
  const notificationStatus = document.getElementById("notifications-status");
  const notificationRefresh = document.getElementById("notifications-refresh");
  notificationRefresh?.addEventListener("click", () => void refresh?.());
  let snapshot = null,
    filter = new URLSearchParams(location.search).get("issue") || "all",
    refresh;
  const controls = document.createElement("div");
  controls.className = "attention-controls";
  const filters = document.createElement("div");
  filters.className = "attention-filters";
  filters.setAttribute("aria-label", "Issue category");
  const status = document.createElement("p");
  status.className = "attention-status";
  status.setAttribute("role", "status");
  const retry = document.createElement("button");
  retry.type = "button";
  retry.className = "attention-action";
  retry.textContent = "Refresh";
  retry.addEventListener("click", () => void refresh?.());
  controls.append(filters, retry);
  body.before(controls, status);
  body.className = "attention-list";
  const total = document.createElement("span");
  total.id = "attention-bell-count";
  total.hidden = true;
  document.getElementById("notifications-button")?.append(total);
  const labels = { all: "All", critical: "Critical", ...window.EBAttentionData.categories };
  if (!Object.hasOwn(labels, filter)) filter = "all";
  for (const [key, label] of Object.entries(labels)) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.attentionFilter = key;
    button.addEventListener("click", () => {
      filter = key;
      render();
    });
    filters.append(button);
    button.textContent = label;
  }
  function clearCounts() {
    total.hidden = true;
    document
      .getElementById("notifications-button")
      ?.setAttribute("aria-label", "Notifications unavailable");
    for (const id of ["overview-unassigned", "overview-reports", "overview-forms"]) {
      const el = document.getElementById(id);
      el.textContent = "—";
      el.closest(".operation-card")?.classList.remove("action-required");
      el.closest(".operation-card")?.querySelector(".operation-badge")?.setAttribute("hidden", "");
    }
  }
  function render() {
    if (!snapshot) return;
    for (const button of filters.children) {
      const key = button.dataset.attentionFilter;
      if (key === "invitations") {
        button.textContent = "Invitations (Unavailable)";
        button.setAttribute("aria-pressed", String(filter === key));
        continue;
      }
      const count =
        key === "all"
          ? snapshot.total
          : key === "critical"
            ? snapshot.critical
            : snapshot.counts[key];
      button.textContent = `${labels[key]} (${count})`;
      button.setAttribute("aria-pressed", String(filter === key));
    }
    body.replaceChildren();
    const records = snapshot.records.filter(
      (row) =>
        filter === "all" ||
        (filter === "critical" ? row.priority === "Critical" : row.category === filter),
    );
    if (!records.length) {
      body.textContent =
        filter === "invitations"
          ? "Invitation lifecycle monitoring is unavailable. Reliable failure/expiry records and approved thresholds are needed."
          : snapshot.total
            ? "No open issues for this filter."
            : "All caught up. No items currently need attention.";
    }
    for (const row of records) {
      const card = document.createElement("article");
      card.className = "attention-record";
      card.dataset.issueId = row.id;
      const top = document.createElement("div");
      top.className = "attention-record-top";
      const title = document.createElement("h4");
      title.textContent = row.title;
      const badge = document.createElement("span");
      badge.className = `attention-priority ${row.priority.toLowerCase()}`;
      badge.textContent = `${row.priority === "Critical" ? "⚠ " : ""}${row.priority}`;
      top.append(title, badge);
      const meta = document.createElement("p");
      meta.className = "attention-meta";
      meta.textContent = [labels[row.category], row.period, row.zone, row.age]
        .filter(Boolean)
        .join(" · ");
      const reason = document.createElement("p");
      reason.textContent = row.description;
      const details = document.createElement("dl");
      for (const [label, value] of row.details) {
        const dt = document.createElement("dt"),
          dd = document.createElement("dd");
        dt.textContent = label;
        dd.textContent = value;
        details.append(dt, dd);
      }
      const actions = document.createElement("div");
      actions.className = "attention-actions";
      for (const action of row.actions) {
        if (!action.href) continue;
        const link = document.createElement("a");
        link.className = "attention-action";
        link.href = action.href;
        link.textContent = action.label;
        link.addEventListener("click", async (event) => {
          event.preventDefault();
          status.textContent = "Checking record access…";
          try {
            const identity = await window.EBActivityData.authorize(window.EB.supabase);
            if (window.EB.state.role !== "admin" || window.EB.state.session?.user?.id !== identity)
              throw new Error("Admin session unavailable.");
            const kind = row.id.split(":")[0],
              table = {
                schedule: "schedules",
                report: "reports",
                form: "compliance_forms",
                account: "profiles",
              }[kind];
            const result = await window.EB.supabase
              .from(table)
              .select("id")
              .eq("id", row.id.slice(kind.length + 1))
              .maybeSingle();
            if (result.error) throw new Error("query");
            if (!result.data) {
              status.textContent = "This record is no longer available. Refresh the issue list.";
              return;
            }
            if (window.EB.state.role !== "admin" || window.EB.state.session?.user?.id !== identity)
              throw new Error("Admin session unavailable.");
            location.assign(action.href);
          } catch {
            status.textContent = "Could not verify this record or Admin access. Refresh and retry.";
          }
        });
        actions.append(link);
      }
      card.append(top, meta, reason, details, actions);
      body.append(card);
    }
    summary.replaceChildren();
    const heading = document.createElement("strong");
    heading.textContent = `${snapshot.total} open issues`;
    summary.append(heading);
    if (!snapshot.total) {
      const p = document.createElement("p");
      p.textContent = "All caught up. No items currently need attention.";
      summary.append(p);
    }
    for (const row of snapshot.records.slice(0, 3)) {
      const link = document.createElement("a");
      link.className = "notification-preview";
      link.href = `/admin.html?view=attention&issue=${row.category}`;
      const priority = document.createElement("span");
      priority.className = `attention-priority ${row.priority.toLowerCase()}`;
      priority.textContent = row.priority;
      const title = document.createElement("span");
      title.textContent = row.title;
      const meta = document.createElement("small");
      meta.textContent = [labels[row.category], row.zone, row.period].filter(Boolean).join(" · ");
      link.append(priority, title, meta);
      summary.append(link);
    }
    const categories = document.createElement("div");
    categories.className = "notification-categories";
    for (const [key, count] of Object.entries(snapshot.counts)) {
      if (!count) continue;
      const a = document.createElement("a");
      a.href = `/admin.html?view=attention&issue=${key}`;
      a.textContent = `${count} ${labels[key].toLowerCase()} issues`;
      categories.append(a);
    }
    summary.append(categories);
    total.textContent = String(snapshot.total);
    total.hidden = !snapshot.total;
    document
      .getElementById("notifications-button")
      ?.setAttribute("aria-label", `Notifications: ${snapshot.total} open issues`);
    for (const [id, key] of [
      ["overview-unassigned", "schedules"],
      ["overview-reports", "reports"],
      ["overview-forms", "compliance"],
    ]) {
      const el = document.getElementById(id),
        card = el.closest(".operation-card"),
        count = snapshot.counts[key];
      el.textContent = String(count);
      card.classList.toggle("action-required", count > 0);
      card.querySelector(".operation-badge").hidden = !count;
      card.dataset.issueCategory = key;
    }
  }
  window.EBAdminAttention = {
    begin() {
      status.textContent = snapshot ? "Refreshing current issues…" : "Loading current issues…";
      retry.disabled = true;
      if (notificationStatus) notificationStatus.textContent = status.textContent;
      if (notificationRefresh) notificationRefresh.disabled = true;
    },
    update(data) {
      snapshot = window.EBAttentionData.model(data);
      status.textContent = "Updated just now · Philippine time (Asia/Manila)";
      if (notificationStatus)
        notificationStatus.textContent = `Updated ${new Date().toLocaleTimeString("en-PH", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" })} · Philippine time`;
      if (notificationRefresh) {
        notificationRefresh.disabled = false;
        notificationRefresh.textContent = "Refresh issues";
      }
      retry.disabled = false;
      retry.textContent = "Refresh";
      render();
    },
    fail() {
      snapshot = null;
      clearCounts();
      body.replaceChildren();
      body.textContent = "Current issues could not be loaded. Counts are unavailable.";
      summary.textContent = "Could not load current issues. Open Needs Attention to retry.";
      if (notificationStatus)
        notificationStatus.textContent =
          "Issues unavailable. Check your connection or session and retry.";
      if (notificationRefresh) {
        notificationRefresh.disabled = false;
        notificationRefresh.textContent = "Retry loading issues";
      }
      status.textContent =
        "Supabase query or Admin access failed. Retry when your connection and session are available.";
      retry.disabled = false;
      retry.textContent = "Retry";
      for (const button of filters.children)
        button.textContent = labels[button.dataset.attentionFilter];
    },
    init(callback) {
      refresh = callback;
      setInterval(() => {
        if (!document.hidden && window.EB?.state?.role === "admin") void refresh();
      }, 30000);
    },
  };
  const note = document.createElement("p");
  note.className = "attention-limitations";
  note.textContent =
    "Invitation failure/expiry alerts and response deadlines need approved backend lifecycle rules. No invitation problems or overdue review deadlines are inferred.";
  body.after(note);
})();
