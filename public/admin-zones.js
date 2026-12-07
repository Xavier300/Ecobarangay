(function () {
  const element = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const button = (text, action, className = "zones-button") => {
    const node = element("button", text, className);
    node.type = "button";
    node.addEventListener("click", action);
    return node;
  };
  const badge = (active) =>
    element("span", active ? "Active" : "Inactive", `zones-badge${active ? "" : " inactive"}`);
  window.EBAdminZones = function ({ fetchData, viewResidents }) {
    const table = document.getElementById("area-list");
    const details = document.getElementById("zones-details");
    const confirm = document.getElementById("zones-confirm");
    const layout = document.getElementById("zones-layout");
    const notice = document.getElementById("zones-error");
    const refreshButton = document.getElementById("zones-refresh");
    const media = matchMedia("(max-width:1100px)");
    let data,
      zones = [],
      selected,
      target,
      busy = false,
      loading,
      queued = false,
      opener,
      toastTimer;
    function toast(message, error = false) {
      const node = document.getElementById("zones-toast");
      node.className = `zones-toast${error ? " error" : ""}`;
      node.textContent = message;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        node.textContent = "";
      }, 7000);
    }
    function render() {
      zones = window.EBZonesData.model(data);
      const configured = zones.filter((zone) =>
        window.EBZonesData.permanentZones.includes(zone.name),
      );
      const integrity = document.getElementById("zones-integrity");
      const warnings = window.EBZonesData.integrity(data.areas);
      integrity.hidden = !warnings.length;
      integrity.textContent = warnings.join(" ");
      for (const [id, value] of [
        ["total", configured.length],
        ["active", configured.filter((zone) => zone.active).length],
        ["inactive", configured.filter((zone) => !zone.active).length],
      ]) {
        const node = document.getElementById(`zones-${id}`);
        node.classList.remove("zones-skeleton");
        node.removeAttribute("aria-label");
        node.textContent = value;
      }
      table.replaceChildren();
      if (!zones.length) {
        table.append(
          element("div", "No zones configured. Contact your system administrator.", "zones-state"),
        );
        closeDetails();
        return;
      }
      const grid = element("table");
      const head = element("thead"),
        headings = element("tr");
      for (const title of [
        "Zone",
        "Status",
        "Active Residents",
        "Upcoming Collections",
        "Pending Reports",
        "Actions",
      ]) {
        const th = element("th", title);
        th.scope = "col";
        headings.append(th);
      }
      head.append(headings);
      grid.append(head);
      const body = element("tbody");
      for (const zone of zones) {
        const row = element("tr");
        row.dataset.zone = zone.name;
        row.classList.toggle("selected", selected === zone.name);
        const status = element("td");
        status.append(badge(zone.active));
        const reports = element("td", "Unavailable", "zones-unavailable");
        reports.title = "Reports do not have a verified incident-zone relationship.";
        const actions = element("td"),
          group = element("div", undefined, "zones-actions");
        const view = button("View Details", () => openDetails(zone.name, view));
        view.setAttribute("aria-label", `View details for ${zone.name}`);
        const toggle = button(
          zone.active ? "Deactivate" : "Activate",
          () => requestChange(zone.name),
          `zones-button${zone.active ? " danger" : ""}`,
        );
        toggle.disabled = busy;
        if (!window.EBZonesData.permanentZones.includes(zone.name)) toggle.disabled = true;
        toggle.setAttribute(
          "aria-label",
          `${zone.active ? "Deactivate" : "Activate"} ${zone.name}`,
        );
        group.append(view, toggle);
        actions.append(group);
        const residents = element("td"),
          collections = element("td");
        const residentCount = button(
          String(zone.residents),
          () => {
            closeDetails();
            viewResidents(zone.name, "Active");
          },
          "zones-count-button",
        );
        residentCount.setAttribute(
          "aria-label",
          `View ${zone.residents} active residents in ${zone.name}`,
        );
        residents.append(residentCount);
        const collectionCount = button(
          String(zone.upcoming.length),
          () => openDetails(zone.name, collectionCount),
          "zones-count-button",
        );
        collectionCount.setAttribute(
          "aria-label",
          `View ${zone.upcoming.length} upcoming collections in ${zone.name}`,
        );
        collections.append(collectionCount);
        row.append(element("td", zone.name), status, residents, collections, reports, actions);
        [...row.children].forEach((cell, index) => {
          cell.dataset.label = [
            "Zone",
            "Status",
            "Active Residents",
            "Upcoming Collections",
            "Pending Reports",
            "Actions",
          ][index];
        });
        body.append(row);
      }
      grid.append(body);
      table.append(grid);
      if (selected) renderDetails();
    }
    function renderDetails() {
      const zone = zones.find((item) => item.name === selected);
      if (!zone) {
        closeDetails();
        return;
      }
      document.getElementById("zones-details-title").textContent = zone.name;
      const content = document.getElementById("zones-details-content");
      content.replaceChildren();
      const section = (title) => {
        const node = element("section");
        node.append(element("h4", title));
        content.append(node);
        return node;
      };
      const info = section("Zone Information");
      info.append(badge(zone.active), element("p", "No zone description recorded."));
      const residents = section("Resident Accounts");
      const counts = element("div", undefined, "zones-resident-stats");
      for (const [count, label] of [
        [zone.registered, "Registered residents"],
        [zone.residents, "Active residents"],
        [zone.disabled, "Disabled residents"],
      ]) {
        const box = element("div");
        box.append(element("strong", count), element("span", label));
        counts.append(box);
      }
      residents.append(
        counts,
        button("View List", () => {
          closeDetails();
          viewResidents(zone.name);
        }),
      );
      if (zone.otherStatus)
        residents.append(
          element("p", `${zone.otherStatus} registered accounts have another or missing status.`),
        );
      const collections = section("Upcoming Collections");
      if (!zone.upcoming.length)
        collections.append(element("p", "No future collections with a confirmed schedule."));
      for (const schedule of zone.upcoming) {
        const card = element("div", undefined, "zones-collection");
        card.append(
          element(
            "strong",
            schedule.nextDate.toLocaleDateString("en-PH", {
              timeZone: "Asia/Manila",
              weekday: "short",
              month: "short",
              day: "numeric",
              year: "numeric",
            }),
          ),
        );
        card.append(
          element(
            "p",
            `${schedule.nextDate.toLocaleTimeString("en-PH", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" })}${schedule.time_end ? ` – ${formatTime(schedule.time_end)}` : ""} · Philippine time`,
          ),
        );
        if (window.EBActivityData.validId(schedule.id)) {
          const link = element("a", "View Schedule", "zones-button");
          link.href = `/official.html?activity=schedule&record=${schedule.id}&source=zones`;
          link.addEventListener("click", async (event) => {
            event.preventDefault();
            try {
              const identity = await window.EBActivityData.authorize(window.EB.supabase);
              const result = await window.EB.supabase
                .from("schedules")
                .select("id")
                .eq("id", schedule.id)
                .maybeSingle();
              if (result.error)
                throw new Error("Could not verify this schedule. Refresh and retry.");
              if (!result.data)
                throw new Error("This record is no longer available. Refresh the zones.");
              if (
                window.EB.state.role !== "admin" ||
                window.EB.state.session?.user?.id !== identity
              )
                throw new Error("An active Admin session is required.");
              location.assign(link.href);
            } catch (error) {
              toast(error.message || "Could not open this schedule.", true);
            }
          });
          card.append(link);
        }
        card.append(
          element("p", `Collector: ${schedule.collectorName}`),
          element("p", `Waste: ${schedule.waste_type || "Not specified"}`),
          element("small", `Status: ${schedule.status}`),
        );
        collections.append(card);
      }
      collections.append(
        element(
          "p",
          "Recurring routes show their next occurrence. Past dated collections, completed routes, and schedules without a valid date/time are excluded.",
        ),
      );
      const reports = section("Recent Illegal Dumping Reports");
      reports.append(
        element(
          "p",
          "Unavailable: reports have no verified incident-zone field. A resident’s account zone does not establish the incident location.",
        ),
      );
      section("Recent Zone Activity").append(
        element(
          "p",
          "Unavailable: zone activation/deactivation has no existing trusted audit trigger or recorded zone events. Historical system logs are preserved; backend logging requires approval.",
        ),
      );
    }
    function formatTime(value) {
      if (!/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value)) return "Time unavailable";
      return new Date(`2000-01-01T${value}+08:00`).toLocaleTimeString("en-PH", {
        timeZone: "Asia/Manila",
        hour: "numeric",
        minute: "2-digit",
      });
    }
    function openDetails(name, trigger) {
      selected = name;
      opener = trigger;
      render();
      layout.classList.add("has-details");
      if (details.open) details.close();
      if (media.matches) details.showModal();
      else details.show();
      document.getElementById("zones-details-close").focus({ preventScroll: true });
    }
    function closeDetails() {
      selected = undefined;
      if (details.open) details.close();
      layout.classList.remove("has-details");
      // Rendering replaces rows, so restore focus by zone rather than a detached node.
      const name = opener?.getAttribute("aria-label");
      if (data && zones.length) render();
      [...table.querySelectorAll("button")]
        .find((node) => node.getAttribute("aria-label") === name)
        ?.focus();
    }
    details.addEventListener("cancel", (event) => {
      event.preventDefault();
      closeDetails();
    });
    document.getElementById("zones-details-close").addEventListener("click", closeDetails);
    media.addEventListener("change", () => {
      if (selected) {
        details.close();
        if (media.matches) details.showModal();
        else details.show();
      }
    });
    function requestChange(name) {
      if (busy) return;
      const zone = zones.find((item) => item.name === name);
      if (!zone) return;
      if (!window.EBZonesData.permanentZones.includes(name)) {
        toast("This legacy zone needs a separately approved catalog review.", true);
        return;
      }
      target = { name, active: !zone.active, ids: zone.records.map((item) => item.id) };
      document.getElementById("zones-confirm-title").textContent =
        `${zone.active ? "Deactivate" : "Activate"} ${name}?`;
      document.getElementById("zones-confirm-description").textContent = zone.active
        ? `${name} has ${zone.registered} registered Resident accounts and ${zone.upcoming.length} upcoming collections. Deactivation will not cancel these schedules or change resident accounts, assignments, reports or historical records. Existing collections may require review. Web/mobile zone choices filter inactive zones when their catalog query succeeds; fallback lists and backend registration do not guarantee inactive-zone blocking.`
        : `Activating ${name} makes it available in active zone choices again. Existing records remain unchanged.`;
      document.getElementById("zones-confirm-error").textContent = "";
      document.getElementById("zones-confirm-save").textContent = zone.active
        ? "Confirm Deactivation"
        : "Activate Zone";
      confirm.showModal();
      document.getElementById("zones-confirm-cancel").focus();
    }
    document.getElementById("zones-confirm-cancel").addEventListener("click", () => {
      if (!busy) confirm.close();
    });
    confirm.addEventListener("cancel", (event) => {
      if (busy) event.preventDefault();
    });
    document.getElementById("zones-confirm-save").addEventListener("click", async () => {
      if (busy || !target) return;
      busy = true;
      const save = document.getElementById("zones-confirm-save");
      save.disabled = true;
      document.getElementById("zones-confirm-cancel").disabled = true;
      try {
        if (
          window.EB?.state?.role !== "admin" ||
          !window.EB.state.session ||
          window.EB.state.profile?.status === "Disabled"
        )
          throw new Error("An active Admin session is required.");
        const identity = await window.EBActivityData.authorize(window.EB.supabase);
        if (window.EB.state.role !== "admin" || window.EB.state.session?.user?.id !== identity)
          throw new Error("An active Admin session is required.");
        const { data: updated, error } = await window.EB.supabase
          .from("service_areas")
          .update({ active: target.active })
          .in("id", target.ids)
          .select("id,zone,active");
        if (error) throw new Error(error.message);
        if (!updated?.length || updated.length !== target.ids.length)
          throw new Error(
            "The zone could not be fully updated. Check your access and refresh the data.",
          );
        const message = `${target.name} ${target.active ? "activated" : "deactivated"}.`;
        confirm.close();
        toast(message);
        await refresh();
        void window.EB.refreshLiveData();
      } catch (error) {
        document.getElementById("zones-confirm-error").textContent =
          error.message || "Could not update this zone.";
        toast(error.message || "Could not update this zone.", true);
      } finally {
        busy = false;
        save.disabled = false;
        document.getElementById("zones-confirm-cancel").disabled = false;
        if (data) render();
      }
    });
    async function refresh() {
      if (loading) {
        queued = true;
        return loading;
      }
      refreshButton.disabled = true;
      refreshButton.textContent = "Refreshing…";
      loading = (async () => {
        do {
          queued = false;
          try {
            data = await fetchData();
            notice.hidden = true;
            render();
            document.getElementById("zones-updated").textContent =
              `Updated ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
          } catch (error) {
            notice.hidden = false;
            document.getElementById("zones-error-message").textContent =
              `${error.message || "Could not load zones."}${data ? " Showing previously loaded data." : ""}`;
            if (!data) {
              for (const id of ["total", "active", "inactive"]) {
                const node = document.getElementById(`zones-${id}`);
                node.classList.remove("zones-skeleton");
                node.setAttribute("aria-label", "Unavailable");
              }
              table.replaceChildren(
                element(
                  "div",
                  "Zone data could not be loaded. Use Retry to try again.",
                  "zones-state",
                ),
              );
            }
          }
        } while (queued);
      })();
      try {
        await loading;
      } finally {
        loading = undefined;
        refreshButton.disabled = false;
        refreshButton.textContent = "Refresh";
      }
    }
    refreshButton.addEventListener("click", () => {
      void refresh();
    });
    document.getElementById("zones-retry").addEventListener("click", () => {
      void refresh();
    });
    // Fallback while service_areas is absent from the hosted Realtime publication.
    const interval = setInterval(() => {
      if (!document.hidden && !document.querySelector('[data-admin-view="zones"]').hidden)
        void refresh();
    }, 30000);
    window.addEventListener(
      "pagehide",
      () => {
        clearInterval(interval);
        clearTimeout(toastTimer);
      },
      { once: true },
    );
    return {
      refresh,
      openRecord(id) {
        const zone = zones.find((item) => item.records.some((record) => record.id === id));
        if (!zone) return false;
        openDetails(zone.name, document.getElementById("zones-refresh"));
        return true;
      },
    };
  };
})();
