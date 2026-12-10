/** Sigil Copy: entry point. Settings, socket, chat buttons, Journal Directory button, API. */
import { Manager, MOD, SOCKET } from "./manager.js";
import { DrawApp, WatchApp } from "./draw-app.js";
import { SetupApp } from "./setup-app.js";

Hooks.once("init", () => {
  for (const key of ["sigils", "results"]) {
    game.settings.register(MOD, key, {
      scope: "world", config: false, type: Object, default: {},
      onChange: () => foundry.applications.instances.get("sigil-copy-setup")?.refreshSoft?.()
    });
  }
});

Hooks.once("ready", () => {
  Manager.ui = {
    openDraw: (id) => DrawApp.open(id),
    result: (msg) => DrawApp.active.get(msg.sigilId)?.onResult(msg),
    live: (msg) => WatchApp.active.get(`${msg.sigilId}:${msg.userId}`)?.onLive(msg),
    hello: (msg) => { if (msg.target === game.user.id) DrawApp.active.get(msg.sigilId)?.sendLive(); }
  };
  game.socket.on(SOCKET, (msg) => Manager.onMessage(msg));

  // Buttons in chat messages (works for old messages too).
  document.addEventListener("click", (ev) => {
    const s = ev.target.closest?.(".sigil-copy-start");
    if (s) { ev.preventDefault(); return Manager.start(s.dataset.sigil); }
    const w = ev.target.closest?.(".sigil-copy-watch");
    if (w) { ev.preventDefault(); WatchApp.open(w.dataset.sigil, w.dataset.user); }
  }, true);

  const mod = game.modules.get(MOD);
  if (mod) mod.api = { start: (id) => Manager.start(id), openSetup: () => SetupApp.open(), manager: Manager };
});

Hooks.on("renderJournalDirectory", (app, html) => {
  if (!game.user.isGM) return;
  const el = html instanceof HTMLElement ? html : html?.[0];
  if (!el || el.querySelector(".sc-dir-btn")) return;
  const btn = document.createElement("button");
  btn.type = "button"; btn.className = "sc-dir-btn";
  btn.innerHTML = '<i class="fa-solid fa-pen-nib"></i> Sigil Copy';
  btn.addEventListener("click", (e) => { e.preventDefault(); SetupApp.open(); });
  (el.querySelector(".header-actions") ?? el.querySelector(".directory-header") ?? el.querySelector("header"))?.append(btn);
});
