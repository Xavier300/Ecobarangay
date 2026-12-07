/* Shared selection controls; the record renderers supply only the current view. */
(() => {
  const sections = {
    reports: { permission: "reports.manage", label: "reports", mount: "rep-bulk" },
    schedules: { permission: "schedules.manage", label: "schedule groups", mount: "sch-bulk" },
    compliance: { permission: "compliance.manage", label: "compliance forms", mount: "comp-bulk" },
    announcements: {
      permission: "announcements.manage",
      label: "announcements",
      mount: "ann-bulk",
    },
  };
  const states = new Map();
  let pending = null;
  let saving = false;
  let actor = null;
  let returnFocus = null;
  const allowed = (kind) =>
    !!window.EB?.state?.session && !!window.EB?.hasOfficialPermission(sections[kind]?.permission);
  const getState = (kind) => {
    if (!states.has(kind)) states.set(kind, { selected: new Set(), visible: new Map() });
    return states.get(kind);
  };
  function reconcileActor() {
    const next = window.EB?.state?.session?.user?.id || null;
    if (next !== actor) {
      states.clear();
      if (!saving) {
        pending = null;
        document.getElementById("bulk-delete-dialog")?.close();
      }
      actor = next;
    }
  }
  function paint(kind) {
    const state = getState(kind);
    const mount = document.getElementById(sections[kind].mount);
    if (!mount || !mount.childElementCount) return;
    const can = allowed(kind);
    mount.hidden = !can;
    const ids = [...state.visible.keys()];
    const count = state.selected.size;
    mount.querySelector("[data-bulk-count]").textContent = `${count} selected`;
    const all = mount.querySelector("[data-bulk-all]");
    all.checked = !!ids.length && ids.every((id) => state.selected.has(id));
    all.indeterminate = count > 0 && !all.checked;
    all.disabled = saving || !can || !ids.length;
    mount.querySelector("[data-bulk-delete]").disabled = saving || !can || !count;
    mount.querySelector("[data-bulk-clear]").disabled = saving || !count;
    document.querySelectorAll(`[data-bulk-kind="${kind}"]`).forEach((input) => {
      input.checked = state.selected.has(input.value);
      input.disabled = saving || !can || !state.visible.has(input.value);
    });
    document.querySelectorAll(`[data-bulk-column="${kind}"]`).forEach((node) => {
      node.hidden = !can;
    });
  }
  function sync(kind, records) {
    reconcileActor();
    const state = getState(kind);
    state.visible = new Map(records.map((record) => [String(record.id), record]));
    // Never keep selections hidden by pagination, filters or changing eligibility.
    for (const id of state.selected)
      if (!allowed(kind) || !state.visible.has(id)) state.selected.delete(id);
    const mount = document.getElementById(sections[kind].mount);
    if (mount && !mount.childElementCount) {
      mount.className = "official-bulk-toolbar";
      mount.innerHTML = `<label><input type="checkbox" data-bulk-all="${kind}"> Select all in this view</label><span data-bulk-count aria-live="polite"></span><button type="button" class="a-btn" data-bulk-clear="${kind}">Clear selection</button><button type="button" class="a-btn red" data-bulk-delete="${kind}">Delete selected</button><small>Select up to 100 eligible records. Changing the page or filters clears hidden selections.</small><p data-bulk-message role="status"></p>`;
    }
    paint(kind);
  }
  function checkbox(kind, id, eligible = true) {
    if (!allowed(kind)) return "";
    // IDs originate from the database or the existing schedule-group metadata.
    const safe = String(id).replace(
      /[&<>"']/g,
      (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char],
    );
    return `<input type="checkbox" class="official-bulk-checkbox" data-bulk-kind="${kind}" value="${safe}" aria-label="Select ${sections[kind].label}${kind === 'reports' ? '' : ' ' + safe}" ${getState(kind).selected.has(String(id)) ? "checked" : ""} ${!eligible || saving ? "disabled" : ""} title="${eligible ? "Select for deletion" : "This record is protected and cannot be selected"}">`;
  }
  function message(kind, text) {
    const node = document
      .getElementById(sections[kind].mount)
      ?.querySelector("[data-bulk-message]");
    if (node) node.textContent = text;
  }
  function open(kind, trigger) {
    reconcileActor();
    if (saving || !allowed(kind)) return;
    const state = getState(kind);
    if (!state.selected.size) return;
    if (state.selected.size > 100) {
      message(kind, "Select no more than 100 records at a time.");
      return;
    }
    pending = { kind, ids: [...state.selected], actor };
    returnFocus = trigger;
    const dialog = document.getElementById("bulk-delete-dialog");
    document.getElementById("bulk-delete-summary").textContent =
      `Delete ${pending.ids.length} selected ${sections[kind].label}? This cannot be undone.`;
    document.getElementById("bulk-delete-detail").textContent =
      kind === "schedules"
        ? "All weekday rows in each selected schedule group will be removed. Existing declarations remain, but their schedule link and collector route access may change. The permanent Zone 1–6 catalog and resident zone assignments are not changed."
        : kind === "reports"
          ? "Pending reports are excluded. Existing archived report review history is retained."
          : kind === "compliance"
            ? "Forms with recorded collection measurements are protected and cannot be deleted."
            : "Selected announcements will be removed from resident and collector views.";
    const list = document.getElementById("bulk-delete-list");
    list.replaceChildren();
    pending.ids.forEach((id) => {
      const item = document.createElement("li");
      item.textContent = state.visible.get(id)?.label || id;
      list.append(item);
    });
    document.getElementById("bulk-delete-error").textContent = "";
    dialog.showModal();
    document.getElementById("bulk-delete-cancel").focus();
  }
  async function submit(event) {
    event.preventDefault();
    if (saving || !pending) return;
    const { kind, ids, actor: originalActor } = pending;
    const state = getState(kind);
    const error = document.getElementById("bulk-delete-error");
    if (
      !allowed(kind) ||
      originalActor !== window.EB?.state?.session?.user?.id ||
      ids.some((id) => !state.visible.has(id))
    ) {
      error.textContent = "Access or selected records changed. Close this dialog and select again.";
      return;
    }
    saving = true;
    document.getElementById("bulk-delete-submit").disabled = true;
    document.getElementById("bulk-delete-cancel").disabled = true;
    Object.keys(sections).forEach(paint);
    try {
      const selection =
        kind === "schedules" ? ids.map((id) => ({ id, name: state.visible.get(id).name })) : ids;
      await window.EB.deleteOfficialRecords(kind, selection);
      ids.forEach((id) => state.selected.delete(id));
      message(kind, `Deleted ${ids.length} selected ${sections[kind].label}.`);
      pending = null;
      document.getElementById("bulk-delete-dialog").close();
    } catch (cause) {
      // A network failure can occur after commit. Reload and do not assert success.
      try {
        await window.EB.hydrateAll();
      } catch (_) {
        /* Keep uncertainty explicit below. */
      }
      error.textContent = `${cause.message || "Deletion could not be confirmed."} The list has been refreshed where possible. Review it before retrying.`;
      message(kind, error.textContent);
    } finally {
      saving = false;
      document.getElementById("bulk-delete-submit").disabled = false;
      document.getElementById("bulk-delete-cancel").disabled = false;
      Object.keys(sections).forEach(paint);
    }
  }
  document.addEventListener("change", (event) => {
    const input = event.target;
    const kind = input.dataset?.bulkKind || input.dataset?.bulkAll;
    if (!sections[kind] || saving || !allowed(kind)) return;
    const state = getState(kind);
    if (input.dataset.bulkAll) {
      if (!input.checked) state.selected.clear();
      else [...state.visible.keys()].slice(0, 100).forEach((id) => state.selected.add(id));
    } else if (state.visible.has(input.value)) {
      if (input.checked && state.selected.size < 100) state.selected.add(input.value);
      else state.selected.delete(input.value);
    }
    message(kind, "");
    paint(kind);
  });
  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-bulk-delete], [data-bulk-clear]");
    if (!button || saving) return;
    if (button.dataset.bulkDelete) open(button.dataset.bulkDelete, button);
    else {
      getState(button.dataset.bulkClear).selected.clear();
      paint(button.dataset.bulkClear);
    }
  });
  document.addEventListener("DOMContentLoaded", () => {
    const dialog = document.getElementById("bulk-delete-dialog");
    document.getElementById("bulk-delete-form").addEventListener("submit", submit);
    document.getElementById("bulk-delete-cancel").addEventListener("click", () => {
      if (!saving) dialog.close();
    });
    dialog.addEventListener("cancel", (event) => {
      if (saving) event.preventDefault();
    });
    dialog.addEventListener("close", () => {
      pending = null;
      returnFocus?.focus();
    });
  });
  document.addEventListener("eb:permissions", () => {
    reconcileActor();
    Object.keys(sections).forEach((kind) => {
      if (!allowed(kind)) getState(kind).selected.clear();
      paint(kind);
    });
  });
  window.EBBulk = { sync, checkbox };
})();
