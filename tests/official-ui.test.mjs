import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../public/official-ui.js", import.meta.url), "utf8");
const html = readFileSync(new URL("../public/official.html", import.meta.url), "utf8");
for (const id of [
  "official-quick-action",
  "official-quick-menu",
  "official-command-dialog",
  "official-command-trigger",
]) {
  assert.ok(html.includes(`id="${id}"`), `${id} is mounted`);
}

const nodes = new Map();
const documentListeners = new Map();
const windowListeners = new Map();
const document = {
  activeElement: null,
  getElementById(id) {
    if (nodes.has(id)) return nodes.get(id);
    return nodes.get("official-command-results").children.find((child) => child.id === id) || null;
  },
  createElement: () => new Element(),
  querySelectorAll: () => [],
  addEventListener(name, callback) {
    documentListeners.set(name, callback);
  },
};
class Element {
  constructor(id = "") {
    this.id = id;
    this.hidden = false;
    this.open = false;
    this.value = "";
    this.children = [];
    this.listeners = new Map();
    this.attributes = new Map();
    this.classes = new Set();
    this.classList = {
      toggle: (name, enabled) => (enabled ? this.classes.add(name) : this.classes.delete(name)),
    };
  }
  addEventListener(name, callback) {
    this.listeners.set(name, callback);
  }
  dispatch(name, event = {}) {
    this.listeners.get(name)?.({ key: "", target: this, preventDefault() {}, ...event });
  }
  setAttribute(name, value) {
    this.attributes.set(name, value);
  }
  removeAttribute(name) {
    this.attributes.delete(name);
  }
  replaceChildren(...children) {
    this.children = children;
  }
  append(...children) {
    this.children.push(...children);
  }
  querySelector(selector) {
    return selector === "button" ? this.children[0] : null;
  }
  querySelectorAll(selector) {
    return selector === '[role="option"]'
      ? this.children.filter((child) => child.attributes.get("role") === "option")
      : [];
  }
  contains(target) {
    return this === target || this.children.some((child) => child.contains(target));
  }
  focus() {
    document.activeElement = this;
  }
  scrollIntoView() {}
  showModal() {
    this.open = true;
  }
  close() {
    this.open = false;
    this.dispatch("close");
  }
}
for (const id of [
  "official-quick-action",
  "official-quick-menu",
  "official-command-trigger",
  "official-command-dialog",
  "official-command-input",
  "official-command-results",
  "official-live-status",
  "official-live-label",
  "rf-search",
  "ann-title",
])
  nodes.set(id, new Element(id));
const grants = new Set(["reports.view", "cctv.view"]);
const navigation = [];
const screenGrants = {
  "a-reports": ["reports.view", "reports.manage"],
  "a-compliance": ["compliance.view", "compliance.manage"],
  "a-schedule": ["schedules.view", "schedules.manage"],
  "a-announce": ["announcements.view", "announcements.manage"],
  "a-cctv": ["cctv.view"],
  "a-residents": ["residents.view"],
};
const window = {
  EB: {
    state: { session: { user: { id: "official-1" } }, role: "official" },
    hasOfficialPermission: (permission) => grants.has(permission),
  },
  officialCanOpen: (target) =>
    !screenGrants[target] || screenGrants[target].some((permission) => grants.has(permission)),
  gotoAdmin: (target) => navigation.push(target),
  setTimeout: (callback) => callback(),
  addEventListener(name, callback) {
    windowListeners.set(name, callback);
  },
};
const navigator = { onLine: true };
runInNewContext(source, { document, window, navigator });
const ui = window.EcoBarangayOfficialUI;
assert.deepEqual(
  Array.from(ui.availableSections(), (item) => item.label),
  ["Dashboard", "Reports", "CCTV Monitor"],
);
assert.equal(ui.availableActions().length, 0);
assert.equal(nodes.get("official-quick-action").hidden, true);

grants.add("reports.manage");
grants.add("announcements.manage");
documentListeners.get("eb:permissions")();
assert.deepEqual(
  Array.from(ui.availableActions(), (item) => item.label),
  ["Review Reports", "Create Announcement"],
);
assert.equal(nodes.get("official-quick-action").hidden, false);
nodes.get("official-quick-action").dispatch("click");
assert.equal(nodes.get("official-quick-menu").hidden, false);
nodes.get("official-quick-menu").children[0].dispatch("click");
assert.equal(navigation.at(-1), "a-reports");
assert.equal(nodes.get("official-quick-menu").hidden, true);

windowListeners.get("keydown")({ ctrlKey: true, metaKey: false, key: "k", preventDefault() {} });
assert.equal(nodes.get("official-command-dialog").open, true);
const input = nodes.get("official-command-input");
input.value = "announcement";
input.dispatch("input");
assert.deepEqual(
  nodes.get("official-command-results").children.map((option) => option.children[0].textContent),
  ["Announcements", "Create Announcement"],
);
nodes.get("official-command-dialog").dispatch("keydown", { key: "ArrowDown" });
nodes.get("official-command-dialog").dispatch("keydown", { key: "Enter" });
assert.equal(navigation.at(-1), "a-announce");
assert.equal(nodes.get("official-command-dialog").open, false);
windowListeners.get("keydown")({ ctrlKey: true, metaKey: false, key: "k", preventDefault() {} });
nodes.get("official-command-dialog").dispatch("keydown", { key: "Escape" });
assert.equal(nodes.get("official-command-dialog").open, false);

grants.clear();
documentListeners.get("eb:permissions")();
assert.equal(nodes.get("official-quick-action").hidden, true);
assert.deepEqual(
  Array.from(ui.availableSections(), (item) => item.label),
  ["Dashboard"],
);
navigator.onLine = false;
windowListeners.get("offline")();
assert.equal(nodes.get("official-live-label").textContent, "EcoBarangay · Offline");
