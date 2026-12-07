/* Shared portal command palette and connection status, plus Official shortcuts. */
(() => {
  const adminPortal = document.body?.classList.contains("admin-portal");
  const quickButton = document.getElementById("official-quick-action");
  const quickMenu = document.getElementById("official-quick-menu");
  const commandTrigger = document.getElementById("official-command-trigger");
  const commandDialog = document.getElementById("official-command-dialog");
  const commandInput = document.getElementById("official-command-input");
  const commandResults = document.getElementById("official-command-results");
  const liveStatus = document.getElementById("official-live-status");
  const liveLabel = document.getElementById("official-live-label");
  if (
    (!adminPortal && (!quickButton || !quickMenu)) ||
    !commandTrigger ||
    !commandDialog ||
    !commandInput ||
    !commandResults
  )
    return;
  document.querySelectorAll(".a-nav-item").forEach((item) => {
    item.tabIndex = 0;
    item.setAttribute("role", "button");
    item.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        item.click();
      }
    });
  });

  const sections = adminPortal ? [
    { label: "Dashboard", target: "dashboard", search: "home overview" },
    { label: "User Management", target: "users", search: "accounts residents officials collectors" },
    { label: "Zones", target: "zones", search: "barangay service areas" },
    { label: "Invitations", target: "invitations", search: "invite collector official" },
    { label: "Needs Attention", target: "attention", search: "issues alerts" },
    { label: "Activity Logs", target: "activity", search: "recent audit activity" },
  ] : [
    { label: "Dashboard", target: "a-overview", search: "home overview analytics statistics charts" },
    { label: "Reports", target: "a-reports", search: "resident illegal dumping review" },
    { label: "Compliance", target: "a-compliance", search: "household waste forms" },
    { label: "Schedules", target: "a-schedule", search: "collection routes" },
    { label: "Announcements", target: "a-announce", search: "publish notices" },
    { label: "CCTV Monitor", target: "a-cctv", search: "camera littering review" },
    { label: "Residents", target: "a-residents", search: "resident directory" },
  ];
  const actions = adminPortal ? [
    { label: "Find a user", target: "users", focus: "user-search", search: "search accounts" },
    { label: "Send invitation", target: "invitations", focus: "invite-email" },
  ] : [
    {
      label: "Review Reports",
      target: "a-reports",
      permission: "reports.manage",
      focus: "rf-search",
    },
    {
      label: "Create Announcement",
      target: "a-announce",
      permission: "announcements.manage",
      focus: "ann-title",
    },
    { label: "Manage Schedule", target: "a-schedule", permission: "schedules.manage" },
  ];
  let visibleCommands = [];
  let activeIndex = 0;
  let previousFocus = null;

  function signedIn() {
    return !!window.EB?.state?.session &&
      (adminPortal ? window.EB.state.role === "admin" : ["official", "admin"].includes(window.EB.state.role));
  }
  function canOpen(target) {
    if (adminPortal) return signedIn() && sections.some(item => item.target === target);
    return (
      signedIn() && typeof window.officialCanOpen === "function" && window.officialCanOpen(target)
    );
  }
  function hasPermission(permission) {
    return signedIn() && window.EB?.hasOfficialPermission?.(permission) === true;
  }
  function availableSections() {
    return sections.filter((item) => canOpen(item.target));
  }
  function availableActions() {
    return actions.filter((item) => canOpen(item.target) && (!item.permission || hasPermission(item.permission)));
  }
  function runItem(item) {
    if (!canOpen(item.target) || (item.permission && !hasPermission(item.permission))) return;
    closeQuickMenu();
    if (commandDialog.open) commandDialog.close();
    if (adminPortal) {
      previousFocus = null;
      const url = new URL("/admin.html", window.location.href);
      url.searchParams.set("view", item.target);
      if (item.focus) url.hash = item.focus;
      window.location.assign(url);
      return;
    }
    window.gotoAdmin(item.target);
    if (item.focus) window.setTimeout(() => document.getElementById(item.focus)?.focus(), 0);
  }

  function closeQuickMenu() {
    if (!quickMenu || !quickButton) return;
    quickMenu.hidden = true;
    quickButton.setAttribute("aria-expanded", "false");
  }
  function renderQuickActions() {
    if (!quickMenu || !quickButton) return;
    const allowed = availableActions();
    quickButton.hidden = allowed.length === 0;
    quickMenu.replaceChildren();
    if (!allowed.length) {
      closeQuickMenu();
      return;
    }
    for (const item of allowed) {
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("role", "menuitem");
      button.textContent = item.label;
      button.addEventListener("click", () => runItem(item));
      quickMenu.append(button);
    }
  }
  quickButton?.addEventListener("click", () => {
    renderQuickActions();
    if (quickButton.hidden) return;
    quickMenu.hidden = !quickMenu.hidden;
    quickButton.setAttribute("aria-expanded", String(!quickMenu.hidden));
    if (!quickMenu.hidden) quickMenu.querySelector("button")?.focus();
  });
  document.addEventListener("pointerdown", (event) => {
    if (
      quickMenu && quickButton && !quickMenu.hidden &&
      !quickMenu.contains(event.target) &&
      !quickButton.contains(event.target)
    )
      closeQuickMenu();
  });

  function highlight(index) {
    if (!visibleCommands.length) {
      commandInput.removeAttribute("aria-activedescendant");
      return;
    }
    activeIndex = (index + visibleCommands.length) % visibleCommands.length;
    commandResults.querySelectorAll('[role="option"]').forEach((option, optionIndex) => {
      option.classList.toggle("active", optionIndex === activeIndex);
      option.setAttribute("aria-selected", String(optionIndex === activeIndex));
    });
    const active = document.getElementById(`official-command-option-${activeIndex}`);
    commandInput.setAttribute("aria-activedescendant", active.id);
    active.scrollIntoView({ block: "nearest" });
  }
  function renderCommands() {
    const query = commandInput.value.trim().toLowerCase();
    visibleCommands = [
      ...availableSections().map((item) => ({ ...item, group: "Section" })),
      ...availableActions().map((item) => ({ ...item, group: "Action" })),
    ].filter((item) => `${item.label} ${item.search || ""}`.toLowerCase().includes(query));
    commandResults.replaceChildren();
    if (!visibleCommands.length) {
      const empty = document.createElement("div");
      empty.className = "official-command-empty";
      empty.textContent = "No available commands found.";
      commandResults.append(empty);
      commandInput.removeAttribute("aria-activedescendant");
      return;
    }
    visibleCommands.forEach((item, index) => {
      const option = document.createElement("button");
      option.type = "button";
      option.id = `official-command-option-${index}`;
      option.setAttribute("role", "option");
      option.setAttribute("aria-selected", "false");
      const title = document.createElement("span");
      title.textContent = item.label;
      const group = document.createElement("small");
      group.textContent = item.group;
      option.append(title, group);
      option.addEventListener("click", () => runItem(item));
      option.addEventListener("mouseenter", () => highlight(index));
      commandResults.append(option);
    });
    highlight(0);
  }
  function openCommandPalette() {
    if (!signedIn()) return;
    closeQuickMenu();
    previousFocus = document.activeElement;
    commandInput.value = "";
    renderCommands();
    if (!commandDialog.open) commandDialog.showModal();
    commandInput.setAttribute("aria-expanded", "true");
    commandInput.focus();
  }
  commandTrigger.addEventListener("click", openCommandPalette);
  commandInput.addEventListener("input", renderCommands);
  commandDialog.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      commandDialog.close();
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      highlight(activeIndex + 1);
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      highlight(activeIndex - 1);
    }
    if (event.key === "Enter" && visibleCommands[activeIndex]) {
      event.preventDefault();
      runItem(visibleCommands[activeIndex]);
    }
  });
  commandDialog.addEventListener("click", (event) => {
    if (event.target === commandDialog) commandDialog.close();
  });
  commandDialog.addEventListener("close", () => {
    commandInput.setAttribute("aria-expanded", "false");
    commandInput.removeAttribute("aria-activedescendant");
    previousFocus?.focus?.();
    previousFocus = null;
  });
  window.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      if (commandDialog.open) commandDialog.close();
      else openCommandPalette();
    } else if (event.key === "Escape" && quickMenu && !quickMenu.hidden) {
      closeQuickMenu();
      quickButton.focus();
    }
  });

  function updateNetworkStatus() {
    if (!liveStatus || !liveLabel) return;
    const online = navigator.onLine !== false;
    liveStatus.classList.toggle("offline", !online);
    liveLabel.textContent = online ? "EcoBarangay · Online" : "EcoBarangay · Offline";
  }
  window.addEventListener("online", updateNetworkStatus);
  window.addEventListener("offline", updateNetworkStatus);
  updateNetworkStatus();
  document.addEventListener("eb:permissions", () => {
    renderQuickActions();
    if (commandDialog.open) renderCommands();
  });
  document.addEventListener("eb:ready", renderQuickActions);
  renderQuickActions();

  if (!adminPortal) window.EcoBarangayOfficialUI = {
    availableSections,
    availableActions,
    renderQuickActions,
    openCommandPalette,
  };
})();
