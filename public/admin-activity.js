/* One Activity Logs controller; Realtime reuses db.js invalidation events. */
(function () {
  const panel = document.getElementById("activity-panel");
  if (!panel || new URLSearchParams(location.search).get("view") !== "activity") return;
  const data = window.EBActivityData;
  panel.innerHTML = `
    <div class="activity-heading"><div><h3 id="activity-title">Activity Logs</h3><p class="muted">Authorized system history · Philippine time (Asia/Manila)</p></div><button id="activity-export" class="account-action" type="button">Export CSV</button></div>
    <form id="activity-filters" class="activity-filters">
      <label class="activity-search">Search Activity<input id="activity-search" type="search" maxlength="100" placeholder="Action, account name or record ID"></label>
      <label>Category<select id="activity-category"><option value="">All Activity</option>${Object.entries(
        data.categories,
      )
        .map(([key, label]) => `<option value="${key}">${label}</option>`)
        .join("")}</select></label>
      <label>Event Level<select id="activity-level"><option value="">All levels</option><option>INFO</option><option>WARNING</option><option>ERROR</option><option>SECURITY</option></select></label>
      <label>Date Range<select id="activity-date"><option value="">All dates</option><option value="today">Today</option><option value="7">Last 7 Days</option><option value="30">Last 30 Days</option><option value="custom">Custom Range</option></select></label>
      <div id="activity-custom" class="activity-custom" hidden><label>From<input id="activity-start" type="date"></label><label>Through<input id="activity-end" type="date"></label></div>
      <div class="activity-filter-actions"><button class="save" type="submit">Apply filters</button><button id="activity-reset" class="account-action" type="button">Reset</button></div>
    </form>
    <p class="activity-disclosure muted">Account names reflect current profiles. Unknown actors and missing change values are retained as recorded. CSV exports are limited to 5,000 filtered records.</p>
    <div id="activity-new" class="activity-new" hidden><span>New activity available</span><button id="activity-refresh" class="account-action" type="button">Refresh activity</button></div>
    <p id="activity-message" role="status" aria-live="polite"></p>
    <div id="activity-list" aria-live="polite" aria-busy="false"></div>
    <div class="activity-pagination"><label>Per page<select id="activity-size"><option value="20">20</option><option value="50">50</option></select></label><span id="activity-count">Loading activity…</span><div><button id="activity-prev" class="account-action" type="button" disabled>Previous</button><button id="activity-next" class="account-action" type="button" disabled>Next</button></div></div>`;
  const element = (id) => document.getElementById("activity-" + id);
  const list = element("list");
  let page = 1,
    size = 20,
    total = 0,
    sequence = 0,
    started = false,
    loading = false,
    exporting = false;
  let activeFilters = {},
    records = new Map(),
    sessionId = "",
    lastHead;
  function filters() {
    return {
      search: element("search").value.trim(),
      category: element("category").value,
      level: element("level").value,
      date: element("date").value,
      start: element("start").value,
      end: element("end").value,
    };
  }
  function isFiltered() {
    return Boolean(
      activeFilters.search || activeFilters.category || activeFilters.level || activeFilters.date,
    );
  }
  function text(tag, value, className) {
    const node = document.createElement(tag);
    node.textContent = value;
    if (className) node.className = className;
    return node;
  }
  function sessionCurrent(identity) {
    return window.EB?.state?.role === "admin" && window.EB?.state?.session?.user?.id === identity;
  }
  function pagination() {
    element("count").textContent =
      `Page ${page} of ${Math.max(1, Math.ceil(total / size))} · ${total.toLocaleString()} results`;
    element("prev").disabled = loading || page === 1;
    element("next").disabled = loading || page * size >= total;
  }
  function render(rows, profiles) {
    list.replaceChildren();
    records = new Map();
    if (!rows.length) {
      list.append(
        text(
          "p",
          isFiltered() ? "No results for current filters." : "No logs recorded.",
          "activity-state",
        ),
      );
      return;
    }
    let lastGroup, day;
    for (const log of rows) {
      const item = data.present(log, profiles);
      const group = data.group(item.localDay);
      if (lastGroup !== group) {
        day = document.createElement("section");
        day.className = "activity-day";
        day.append(text("h4", group, "activity-group"));
        list.append(day);
        lastGroup = group;
      }
      const card = document.createElement("article");
      card.className = "activity-card";
      const header = document.createElement("div");
      header.className = "activity-card-heading";
      header.append(
        text("h4", item.title),
        text("span", item.level, "activity-level level-" + item.level.toLowerCase()),
        text("span", item.category, "activity-category"),
      );
      const date = text("time", item.date + " · " + item.time);
      if (Number.isFinite(Date.parse(log.created_at))) date.dateTime = log.created_at;
      const details = document.createElement("dl");
      details.className = "activity-details";
      details.append(
        text("dt", "Performed by"),
        text("dd", item.actor),
        text("dt", item.referenced?.type === "account" ? "Affected account" : "Affected record"),
        text("dd", item.affected),
      );
      if (item.referenced?.type === "account")
        details.append(
          text("dt", "Account reference"),
          text("dd", item.referenced.id, "activity-reference"),
        );
      if (item.permission) details.append(text("dt", "Permission"), text("dd", item.permission));
      if (item.position) details.append(text("dt", "Recorded position"), text("dd", item.position));
      if (item.before) details.append(text("dt", "Previous value"), text("dd", item.before));
      if (item.after) details.append(text("dt", "New value"), text("dd", item.after));
      const description = text("p", `${item.title} · ${item.affected}`, "activity-description");
      card.append(header, date, description, details);
      if (item.referenced) {
        const label = log.action?.startsWith("Official permission ")
          ? "Manage Permissions"
          : {
              account:
                data.category(log) === "invitations" ? "View Invited Account" : "View Account",
              report: "View Report",
              form: "View Form",
              schedule: "View Schedule",
              announcement: "View Announcement",
              zone: "View Zone",
            }[item.referenced.type];
        const button = text("button", label, "account-action");
        button.type = "button";
        button.dataset.activityId = log.id;
        card.append(button);
        records.set(log.id, log);
      }
      day.append(card);
    }
  }
  async function load() {
    const request = ++sequence;
    const identity = window.EB?.state?.session?.user?.id;
    loading = true;
    pagination();
    list.setAttribute("aria-busy", "true");
    element("message").textContent = "Loading activity…";
    try {
      const db = window.EB?.supabase;
      if (!db || !sessionCurrent(identity))
        throw new Error("Admin authorization required. Sign in again.");
      await data.authorize(db);
      const prepared = await data.prepare(db, activeFilters);
      const result = await data.query(db, prepared, { page, size });
      if (result.error || typeof result.count !== "number")
        throw new Error("Activity refresh failed. Retry.");
      const profiles = await data.profilesFor(db, result.data || []);
      if (request !== sequence || !sessionCurrent(identity)) return;
      total = result.count;
      const lastPage = Math.max(1, Math.ceil(total / size));
      if (page > lastPage) {
        page = lastPage;
        void load();
        return;
      }
      render(result.data || [], profiles);
      element("message").textContent = "";
      element("new").hidden = true;
      if (page === 1 && !isFiltered()) lastHead = result.data?.[0]?.id || "";
    } catch (error) {
      if (request !== sequence) return;
      list.replaceChildren(text("p", "Activity could not be loaded.", "activity-state"));
      element("message").textContent = error.message;
      const retry = text("button", "Retry", "account-action");
      retry.type = "button";
      retry.addEventListener("click", load);
      list.append(retry);
      total = 0;
    } finally {
      if (request === sequence) {
        loading = false;
        list.setAttribute("aria-busy", "false");
        pagination();
      }
    }
  }
  element("filters").addEventListener("submit", (event) => {
    event.preventDefault();
    activeFilters = filters();
    page = 1;
    void load();
  });
  element("date").addEventListener("change", () => {
    element("custom").hidden = element("date").value !== "custom";
  });
  element("reset").addEventListener("click", () => {
    element("filters").reset();
    element("custom").hidden = true;
    activeFilters = filters();
    page = 1;
    void load();
  });
  element("size").addEventListener("change", () => {
    size = Number(element("size").value);
    page = 1;
    void load();
  });
  element("prev").addEventListener("click", () => {
    if (!loading && page > 1) {
      page--;
      void load();
    }
  });
  element("next").addEventListener("click", () => {
    if (!loading && page * size < total) {
      page++;
      void load();
    }
  });
  element("refresh").addEventListener("click", () => {
    void load();
  });
  list.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-activity-id]");
    const log = button && records.get(button.dataset.activityId);
    const referenced = log && data.target(log);
    if (!referenced) return;
    button.disabled = true;
    try {
      const identity = window.EB.state.session.user.id;
      await data.authorize(window.EB.supabase);
      const result = await window.EB.supabase
        .from(referenced.table)
        .select("id")
        .eq("id", referenced.id)
        .maybeSingle();
      if (!sessionCurrent(identity)) throw new Error("Admin authorization required.");
      if (result.error) throw new Error("Could not verify this record. Retry.");
      if (!result.data) throw new Error("This record is no longer available.");
      if (referenced.type === "account") {
        const permission = log.action?.startsWith("Official permission ");
        location.assign(
          `/admin.html?view=users&account=${encodeURIComponent(referenced.id)}${permission ? "&permissions=1" : ""}`,
        );
      } else if (referenced.type === "zone") {
        location.assign(`/admin.html?view=zones&zone=${encodeURIComponent(referenced.id)}`);
      } else
        location.assign(
          `/official.html?activity=${referenced.type}&record=${encodeURIComponent(referenced.id)}`,
        );
    } catch (error) {
      element("message").textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
  element("export").addEventListener("click", async () => {
    if (exporting) return;
    exporting = true;
    element("export").disabled = true;
    const identity = window.EB?.state?.session?.user?.id;
    const captured = JSON.stringify(activeFilters);
    element("message").textContent = "Exporting filtered activity…";
    try {
      const result = await data.exportCsv(window.EB.supabase, activeFilters, {
        isCurrent: () => sessionCurrent(identity) && JSON.stringify(activeFilters) === captured,
      });
      const url = URL.createObjectURL(new Blob([result.csv], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "ecobarangay-activity.csv";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      element("message").textContent = `Exported ${result.count} authorized records.`;
    } catch (error) {
      element("message").textContent = `Export failed: ${error.message}`;
    } finally {
      exporting = false;
      element("export").disabled = false;
    }
  });
  function start() {
    if (!window.EB?.state?.ready) return;
    const identity = window.EB?.state?.session?.user?.id;
    if (started && identity === sessionId) return;
    started = true;
    sessionId = identity;
    activeFilters = filters();
    page = 1;
    list.replaceChildren();
    void load();
  }
  document.addEventListener("eb:ready", start);
  document.addEventListener("eb:data", () => {
    if (!started) return;
    if (!sessionCurrent(sessionId)) {
      sequence++;
      list.replaceChildren();
      records.clear();
      element("message").textContent = "Admin authorization required. Sign in again.";
      return;
    }
    if (page > 1 || isFiltered() || loading || exporting) element("new").hidden = false;
    else void load();
  });
  // Bounded fallback: system_logs is not yet in the hosted Realtime publication.
  const poll = setInterval(async () => {
    if (!started || document.hidden || loading || exporting || !sessionCurrent(sessionId)) return;
    try {
      await data.authorize(window.EB.supabase);
      const result = await window.EB.supabase
        .from("system_logs")
        .select("id")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(1);
      if (result.error || !sessionCurrent(sessionId)) return;
      const head = result.data?.[0]?.id || "";
      if (lastHead !== undefined && head !== lastHead) {
        if (page > 1 || isFiltered()) element("new").hidden = false;
        else void load();
      }
      lastHead = head;
    } catch {
      // Clear stale history after access verification fails; load exposes Retry.
      void load();
    }
  }, 30000);
  window.addEventListener(
    "pagehide",
    () => {
      clearInterval(poll);
      sequence++;
    },
    { once: true },
  );
  start();
})();
