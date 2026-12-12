// Sigil Copy: the Keeper's window: list of tests, edit form, results with the players' sketches.
import { Manager, MOD, esc, newSigil } from "./manager.js";
import { paintStrokes } from "./draw-app.js";
const { ApplicationV2 } = foundry.applications.api;
const FP = () => foundry.applications.apps.FilePicker.implementation;
const route = (p) => (foundry.utils.getRoute ? foundry.utils.getRoute(p) : p);
const nameOf = (u) => (u.character?.name ? `${u.character.name} (${u.name})` : u.name);

export class SetupApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "sigil-copy-setup", classes: ["sigil-copy", "sc-setup"],
    window: { title: "Sigil Copy", icon: "fa-solid fa-pen-nib", resizable: true }, position: { width: 700, height: 720 }
  };
  static open() { return foundry.applications.instances.get("sigil-copy-setup")?.render({ force: true }) ?? new SetupApp().render({ force: true }); }
  view = "list"; sel = null; draft = null;

  /** Re-draw after a settings change, unless the Keeper is in the middle of editing a form. */
  refreshSoft() { if (this.rendered && this.view !== "edit") this.render(); }

  async _renderHTML() {
    const root = document.createElement("div");
    root.className = "sc-setup-body";
    root.innerHTML = this.view === "edit" ? this.editHtml() : this.view === "results" ? this.resultsHtml() : this.listHtml();
    root.addEventListener("click", (e) => this.onClick(e));
    root.addEventListener("dragover", (e) => { if (e.target.closest("[name=journal]")) e.preventDefault(); });
    root.addEventListener("drop", (e) => this.onDrop(e));
    this.root = root;
    return root;
  }
  _replaceHTML(result, content) { content.replaceChildren(result); }
  _onRender() {
    if (this.view !== "results") return;
    const res = Manager.results()[this.sel] ?? {};
    for (const cv of this.root.querySelectorAll("canvas[data-u]")) {
      const sub = res[cv.dataset.u]?.subs?.[Number(cv.dataset.i)];
      if (sub) paintStrokes(cv, sub.strokes);
    }
  }

  // ---------- views ----------
  listHtml() {
    const sig = Object.values(Manager.sigils());
    const rows = sig.map((s) => `
      <div class="sc-row" data-id="${s.id}">
        <img src="${esc(route(s.image))}" alt="">
        <div class="sc-row-main"><b>${esc(s.name)}</b>
          <div class="sc-dim">Match ${s.threshold}% · ${s.maxTries > 0 ? s.maxTries + " tries" : "unlimited tries"} · ${s.players.length} player(s)</div>
          <div class="sc-btns">
            <button type="button" data-a="send" title="Whisper a start link to the chosen players">Send link</button>
            <button type="button" data-a="openfor" title="Open the drawing window on their screens now">Open for them</button>
            <button type="button" data-a="try" title="Try it yourself; nothing is recorded">Try it</button>
            <button type="button" data-a="results">Results</button>
            <button type="button" data-a="macro" title="Make a macro for a tile (Run macro, as player)">Tile macro</button>
            <button type="button" data-a="fx" title="Play the pass sound and open the journal here">Test pass</button>
            <button type="button" data-a="edit">Edit</button>
            <button type="button" data-a="del" class="sc-danger">Delete</button>
          </div></div></div>`).join("");
    return `<p class="sc-dim">Each test: a reference image, the players who get it, and what a pass does. Players need the Keeper online while they draw.</p>
      ${rows || "<p><i>No sigil tests yet.</i></p>"}
      <div class="sc-btns"><button type="button" data-a="new" class="sc-primary"><i class="fa-solid fa-plus"></i> New sigil test</button></div>`;
  }

  editHtml() {
    const d = this.draft;
    const opt = (v, cur, label) => `<option value="${v}"${String(cur) === String(v) ? " selected" : ""}>${label}</option>`;
    const players = Manager.playerUsers().map((u) =>
      `<label class="sc-chk"><input type="checkbox" name="players" value="${u.id}"${d.players.includes(u.id) ? " checked" : ""}> ${esc(nameOf(u))}</label>`).join("");
    return `<form class="sc-form">
      <label>Name <input name="name" value="${esc(d.name)}"></label>
      <label>Reference image <span class="sc-inline"><input name="image" value="${esc(d.image)}" placeholder="assets/…"><button type="button" data-a="pickimg">Browse</button></span></label>
      ${d.image ? `<img class="sc-prev" src="${esc(route(d.image))}" alt="">` : ""}
      <fieldset><legend>Players</legend>${players || "<i>No player users.</i>"}</fieldset>
      <div class="sc-grid">
        <label>Match needed (%) <input type="number" name="threshold" min="1" max="100" value="${d.threshold}"></label>
        <label>Tries (0 = unlimited) <input type="number" name="maxTries" min="0" value="${d.maxTries}"></label>
        <label>Forgiveness <select name="forgiveness">${[1, 2, 3, 4, 5].map((n) => opt(n, d.forgiveness, `${n}${n === 1 ? " (strict)" : n === 5 ? " (loose)" : ""}`)).join("")}</select></label>
        <label>Players see <select name="showScore">${opt("band", d.showScore, "Hint words")}${opt("percent", d.showScore, "Percentage")}${opt("none", d.showScore, "Pass/fail only")}</select></label>
        <label>Reference <select name="refMode">${opt("always", d.refMode, "Stays visible")}${opt("timed", d.refMode, "Disappears after…")}</select></label>
        <label>…seconds <input type="number" name="refSeconds" min="1" value="${d.refSeconds}"></label>
        <label>Drawing time limit, seconds (0 = none; auto-submits at zero) <input type="number" name="timeLimit" min="0" value="${d.timeLimit ?? 0}"></label>
        <label>Time for each retry, seconds (0 = same as above) <input type="number" name="retryTime" min="0" value="${d.retryTime ?? 0}"></label>
      </div>
      <label class="sc-chk"><input type="checkbox" name="eraser"${d.eraser !== false ? " checked" : ""}> Players get the Eraser tool</label>
      <label class="sc-chk"><input type="checkbox" name="spectate"${d.spectate ? " checked" : ""}> Other players can watch the drawing</label>
      <fieldset><legend>On a pass</legend>
        <label>Journal (drop a journal or page here, or paste its UUID) <input name="journal" value="${esc(d.journal)}" placeholder="JournalEntry.…"></label>
        <label class="sc-chk"><input type="checkbox" name="othersOpen"${d.othersOpen ? " checked" : ""}> Other players may also open it manually (it auto-opens only for the player who passed)</label>
        <label>Sound (plays for everyone) <span class="sc-inline"><input name="sound" value="${esc(d.sound)}" placeholder="assets/…"><button type="button" data-a="picksnd">Browse</button></span></label>
        <label>Volume <input type="number" name="volume" min="0" max="1" step="0.1" value="${d.volume}"></label>
      </fieldset>
      <div class="sc-btns"><button type="button" data-a="save" class="sc-primary">Save</button><button type="button" data-a="cancel">Cancel</button></div>
    </form>`;
  }

  resultsHtml() {
    const cfg = Manager.sigils()[this.sel];
    if (!cfg) return "<p>Gone.</p>";
    const res = Manager.results()[cfg.id] ?? {};
    const body = cfg.players.map((uid) => {
      const u = game.users.get(uid);
      if (!u) return "";
      const r = res[uid] ?? { tries: 0, best: 0, passed: false, subs: [] };
      const thumbs = r.subs.map((s, i) => `<figure><canvas width="150" height="150" data-u="${uid}" data-i="${i}"></canvas><figcaption>${s.score}% · ${new Date(s.t).toLocaleTimeString()}</figcaption></figure>`).join("");
      return `<div class="sc-res"><div class="sc-res-head"><b>${esc(nameOf(u))}</b>
        <span>${r.passed ? "PASSED" : "not passed"} · tries ${r.tries} · best ${r.best}%</span>
        <button type="button" data-a="resetu" data-u="${uid}" class="sc-danger">Reset</button></div>
        <div class="sc-thumbs">${thumbs || "<i>No sketches yet.</i>"}</div></div>`;
    }).join("");
    return `<div class="sc-btns"><button type="button" data-a="back">← Back</button></div>
      <h3>${esc(cfg.name)}: results (match ${cfg.threshold}%)</h3>${body || "<i>No players chosen.</i>"}`;
  }

  // ---------- actions ----------
  readForm() {
    const f = this.root.querySelector("form");
    if (!f) return;
    const g = (n) => f.elements[n];
    const d = this.draft;
    d.name = g("name").value.trim() || "Sigil";
    d.image = g("image").value.trim();
    d.players = [...f.querySelectorAll("[name=players]:checked")].map((c) => c.value);
    d.threshold = Math.min(100, Math.max(1, Number(g("threshold").value) || 80));
    d.maxTries = Math.max(0, Math.floor(Number(g("maxTries").value) || 0));
    d.forgiveness = Number(g("forgiveness").value) || 3;
    d.showScore = g("showScore").value;
    d.refMode = g("refMode").value;
    d.refSeconds = Math.max(1, Number(g("refSeconds").value) || 10);
    d.timeLimit = Math.max(0, Math.floor(Number(g("timeLimit").value) || 0));
    d.retryTime = Math.max(0, Math.floor(Number(g("retryTime").value) || 0));
    d.spectate = g("spectate").checked;
    d.eraser = g("eraser").checked;
    d.journal = g("journal").value.trim();
    d.othersOpen = g("othersOpen").checked;
    d.sound = g("sound").value.trim();
    d.volume = Math.min(1, Math.max(0, Number(g("volume").value) || 0.8));
  }

  pick(type, field) {
    this.readForm();
    new (FP())({ type, current: this.draft[field], callback: (path) => { this.draft[field] = path; this.render(); } }).render({ force: true });
  }

  onDrop(e) {
    const t = e.target.closest("[name=journal]");
    if (!t) return;
    e.preventDefault();
    try {
      const data = JSON.parse(e.dataTransfer.getData("text/plain"));
      if (data.uuid) t.value = data.uuid;
      else if (data.type && data.id) t.value = `${data.type}.${data.id}`;
    } catch { /* not a Foundry drag */ }
  }

  async onClick(e) {
    const btn = e.target.closest("[data-a]");
    if (!btn) return;
    const a = btn.dataset.a;
    const id = btn.closest("[data-id]")?.dataset.id;
    if (a === "new") { this.draft = newSigil(); this.view = "edit"; return this.render(); }
    if (a === "edit") { this.draft = foundry.utils.mergeObject(newSigil(), Manager.sigils()[id]); this.view = "edit"; return this.render(); }
    if (a === "cancel" || a === "back") { this.view = "list"; return this.render(); }
    if (a === "pickimg") return this.pick("image", "image");
    if (a === "picksnd") return this.pick("audio", "sound");
    if (a === "save") {
      this.readForm();
      if (!this.draft.image) return ui.notifications.warn("Choose a reference image.");
      const all = Manager.sigils();
      all[this.draft.id] = this.draft;
      await game.settings.set(MOD, "sigils", all);
      Manager.refCache.clear();
      this.view = "list";
      return this.render();
    }
    if (a === "send") return Manager.sendLink(id);
    if (a === "openfor") return Manager.openFor(id);
    if (a === "try") return Manager.start(id);
    if (a === "macro") return Manager.makeTileMacro(id);
    if (a === "fx") return Manager.testEffects(id);
    if (a === "results") { this.sel = id; this.view = "results"; return this.render(); }
    if (a === "del") {
      const ok = await foundry.applications.api.DialogV2.confirm({ window: { title: "Delete sigil test" }, content: "<p>Delete this test and all its results?</p>" });
      if (!ok) return;
      const all = Manager.sigils(); delete all[id];
      const res = Manager.results(); delete res[id];
      await game.settings.set(MOD, "sigils", all);
      await game.settings.set(MOD, "results", res);
      return this.render();
    }
    if (a === "resetu") {
      const res = Manager.results();
      if (res[this.sel]) delete res[this.sel][btn.dataset.u];
      await game.settings.set(MOD, "results", res);
      return this.render();
    }
  }
}
