// Sigil Copy: the player's drawing window and the read-only watcher window.
import { Manager, MOD, SOCKET, esc } from "./manager.js";
const { ApplicationV2 } = foundry.applications.api;
const SIZE = 600;
const route = (p) => (foundry.utils.getRoute ? foundry.utils.getRoute(p) : p);

/** Paint strokes onto a canvas of logical size 600x600 (works at any display size). */
export function paintStrokes(cv, strokes, ink = "#2a1a10") {
  const ctx = cv.getContext("2d");
  const k = cv.width / SIZE;
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.fillStyle = "#efe3c4";
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.strokeStyle = ink; ctx.fillStyle = ink;
  ctx.lineWidth = 7; ctx.lineCap = "round"; ctx.lineJoin = "round";
  for (const st of strokes) {
    if (st.length === 1) { ctx.beginPath(); ctx.arc(st[0][0], st[0][1], 3.5, 0, 6.2832); ctx.fill(); continue; }
    ctx.beginPath(); ctx.moveTo(st[0][0], st[0][1]);
    for (let i = 1; i < st.length; i++) ctx.lineTo(st[i][0], st[i][1]);
    ctx.stroke();
  }
}

export class DrawApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ["sigil-copy"], window: { title: "Sigil Copy", icon: "fa-solid fa-pen-nib", resizable: true },
    position: { width: 880, height: 620 }
  };
  static active = new Map();
  static announced = new Set();

  static open(sigilId) {
    const ex = foundry.applications.instances.get(`sigil-copy-draw-${sigilId}`);
    if (ex) return ex.render({ force: true });
    return new DrawApp(sigilId).render({ force: true });
  }

  constructor(sigilId) {
    super({ id: `sigil-copy-draw-${sigilId}` });
    this.sigilId = sigilId;
    this.cfg = Manager.sigils()[sigilId];
    this.strokes = []; this.history = []; this.tool = "pen"; this.cur = null; this.busy = false; this.over = false;
    DrawApp.active.set(sigilId, this);
  }
  get title() { return `Sigil Copy: ${this.cfg?.name ?? ""}`; }

  async _renderHTML() { if (!this.root) this.build(); return this.root; }
  _replaceHTML(result, content) { content.replaceChildren(result); }

  build() {
    const cfg = this.cfg;
    const root = (this.root = document.createElement("div"));
    root.className = "sc-wrap";
    root.innerHTML = `
      <div class="sc-ref"><div class="sc-h">Reference</div>
        <div class="sc-ref-box"><img class="sc-ref-img" alt="reference"><div class="sc-ref-gone">The reference has faded from memory.</div></div>
        <div class="sc-count"></div></div>
      <div class="sc-pad"><div class="sc-h">Your copy</div>
        <canvas class="sc-canvas" width="${SIZE}" height="${SIZE}"></canvas>
        <div class="sc-tools">
          <button type="button" data-a="pen" class="sc-tool sc-on"><i class="fa-solid fa-pen"></i> Pen</button>
          <button type="button" data-a="eraser" class="sc-tool"${cfg.eraser === false ? " hidden" : ""}><i class="fa-solid fa-eraser"></i> Eraser</button>
          <button type="button" data-a="undo"><i class="fa-solid fa-rotate-left"></i> Undo</button>
          <button type="button" data-a="clear"><i class="fa-solid fa-trash"></i> Clear</button>
          <button type="button" data-a="again" hidden><i class="fa-solid fa-pen"></i> Try again</button>
          <button type="button" data-a="submit" class="sc-primary"><i class="fa-solid fa-check"></i> Submit</button>
        </div>
        <div class="sc-timer"></div><div class="sc-status"></div></div>`;
    this.$ = (s) => root.querySelector(s);
    this.cv = this.$(".sc-canvas");
    this.$(".sc-ref-img").src = route(cfg.image);
    root.addEventListener("click", (e) => {
      const a = e.target.closest("[data-a]")?.dataset.a;
      if (a === "undo") { if (this.history.length) { this.strokes = this.history.pop(); this.paint(); this.markDirty(); } }
      else if (a === "clear") this.confirmClear();
      else if (a === "pen" || (a === "eraser" && this.cfg.eraser !== false)) this.setTool(a);
      else if (a === "submit") this.submit();
      else if (a === "again") this.newAttempt();
    });
    const cv = this.cv;
    const pt = (e) => { const r = cv.getBoundingClientRect(); return [Math.round((e.clientX - r.left) * SIZE / r.width), Math.round((e.clientY - r.top) * SIZE / r.height)]; };
    cv.addEventListener("pointerdown", (e) => {
      if (this.over || this.busy || (e.pointerType === "mouse" && e.button !== 0)) return;
      try { cv.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
      this.snapshot();
      this.dragging = true;
      const p = pt(e);
      if (this.tool === "eraser") this.erase(p);
      else { this.cur = [p]; this.strokes.push(this.cur); }
      this.paint(); e.preventDefault();
    });
    cv.addEventListener("pointermove", (e) => {
      if (!this.dragging) return;
      const co = e.getCoalescedEvents?.();
      for (const ev of co?.length ? co : [e]) {
        const p = pt(ev);
        if (this.tool === "eraser") { this.erase(p); continue; }
        const l = this.cur[this.cur.length - 1];
        const d = Math.hypot(p[0] - l[0], p[1] - l[1]);
        if (d < 2) continue;
        const n = Math.ceil(d / 4);
        for (let k = 1; k <= n; k++) this.cur.push([Math.round(l[0] + (p[0] - l[0]) * k / n), Math.round(l[1] + (p[1] - l[1]) * k / n)]);
      }
      this.paint(); this.markDirty(); e.preventDefault();
    });
    const end = () => { if (this.dragging) { this.dragging = false; this.cur = null; this.markDirty(); } };
    cv.addEventListener("pointerup", end);
    cv.addEventListener("pointercancel", end);
    this.paint();
    const rec = Manager.record(this.sigilId, game.user.id);
    if (rec.passed && !game.user.isGM) { this.over = true; this.say("You have already copied this sigil.", "ok"); }
    else if (!game.user.isGM && cfg.maxTries > 0 && rec.tries >= cfg.maxTries) { this.over = true; this.say("No tries left.", "bad"); }
    else this.say(this.triesText());
    this.startRefTimer();
    if (!this.over) this.startSketchTimer(this.cfg.timeLimit);
    this.announce();
  }

  triesText(extra) {
    const rec = Manager.record(this.sigilId, game.user.id);
    const c = this.cfg;
    if (game.user.isGM) return "Keeper test: nothing is recorded and no pass effects fire.";
    return `Tries used: ${extra ?? rec.tries}${c.maxTries > 0 ? ` of ${c.maxTries}` : " (unlimited)"}.`;
  }
  say(text, cls = "") { const s = this.$(".sc-status"); s.textContent = text; s.className = `sc-status ${cls}`; }
  paint() { paintStrokes(this.cv, this.strokes); }

  async confirmClear() {
    if (!this.strokes.length || this.over || this.busy) return;
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: "Clear the board" }, content: "<p>Really erase the whole sketch? This cannot be undone.</p>",
      yes: { label: "Erase it all" }, no: { label: "Keep drawing", default: true }
    });
    if (!ok) return;
    this.history = []; this.strokes = []; this.paint(); this.markDirty();
  }

  /** Save the current sketch so Undo can step back to it (Clear empties this history). */
  snapshot() { this.history.push(this.strokes.map((st) => st.map((p) => [p[0], p[1]]))); if (this.history.length > 40) this.history.shift(); }

  setTool(t) {
    this.tool = t;
    this.root.querySelectorAll(".sc-tool").forEach((b) => b.classList.toggle("sc-on", b.dataset.a === t));
    this.cv.classList.toggle("sc-erasing", t === "eraser");
  }

  /** Remove the parts of strokes within the eraser radius, splitting strokes where needed. */
  erase(p, r = 16) {
    const out = [];
    for (const st of this.strokes) {
      let piece = [];
      for (const q of st) {
        if (Math.hypot(q[0] - p[0], q[1] - p[1]) <= r) { if (piece.length) out.push(piece); piece = []; }
        else piece.push(q);
      }
      if (piece.length) out.push(piece);
    }
    this.strokes = out;
    this.markDirty();
  }

  startRefTimer() {
    clearInterval(this.timer);
    const box = this.$(".sc-ref-box"), cnt = this.$(".sc-count");
    box.classList.remove("sc-hidden");
    if (this.cfg.refMode !== "timed") { cnt.textContent = ""; return; }
    const end = Date.now() + Math.max(1, Number(this.cfg.refSeconds) || 10) * 1000;
    const tick = () => {
      const left = (end - Date.now()) / 1000;
      if (left <= 0) { clearInterval(this.timer); box.classList.add("sc-hidden"); cnt.textContent = "Reference hidden."; return; }
      cnt.textContent = `The reference fades in ${Math.ceil(left)} s`;
    };
    tick();
    this.timer = setInterval(tick, 250);
  }

  /** Count down the time allowed to draw; at zero the sketch is submitted automatically. 0 = no limit. */
  startSketchTimer(seconds) {
    clearInterval(this.sketchTimer);
    const el = this.$(".sc-timer");
    seconds = Number(seconds) || 0;
    if (seconds <= 0) { el.textContent = ""; return; }
    const end = Date.now() + seconds * 1000;
    const tick = () => {
      const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      el.textContent = `Time left: ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
      el.classList.toggle("sc-low", left <= 10);
      if (left <= 0) { clearInterval(this.sketchTimer); this.dragging = false; this.cur = null; this.submit(true); }
    };
    tick();
    if (end > Date.now()) this.sketchTimer = setInterval(tick, 250);
  }
  stopSketchTimer() { clearInterval(this.sketchTimer); this.$(".sc-timer").textContent = ""; }
  retrySeconds() { return Number(this.cfg.retryTime) > 0 ? this.cfg.retryTime : this.cfg.timeLimit; }

  newAttempt() {
    this.strokes = []; this.history = []; this.over = false; this.busy = false;
    this.$("[data-a=again]").hidden = true; this.$("[data-a=submit]").hidden = false;
    this.paint(); this.markDirty(); this.startRefTimer(); this.startSketchTimer(this.retrySeconds()); this.say(this.triesText());
  }

  submit(auto = false) {
    if (this.over || this.busy) return;
    if (!this.strokes.length && !auto) return this.say("Draw something first.", "bad");
    this.busy = true;
    this.stopSketchTimer();
    this.say(auto ? "Time is up. The Keeper studies your copy…" : "The Keeper studies your copy…");
    if (!Manager.request("submit", { sigilId: this.sigilId, strokes: this.strokes })) {
      this.busy = false; this.say(this.triesText()); this.startSketchTimer(this.retrySeconds());
    }
  }

  onResult(msg) {
    this.busy = false;
    this.stopSketchTimer();
    if (msg.error) { this.say(msg.error, "bad"); if (msg.exhausted || /already|No tries/.test(msg.error)) this.over = true; return; }
    const text = Manager.describe(this.cfg, msg.score, msg.passed);
    if (msg.passed) { this.over = true; this.say(`${text}${msg.test ? " (Keeper test, nothing recorded.)" : ""}`, "ok"); return; }
    if (msg.exhausted) { this.over = true; this.say(`${text} No tries left.`, "bad"); return; }
    // Not a match yet: the sketch stays on the canvas so the player can keep drawing, then submit again.
    this.say(`${text} Keep drawing, or Clear to start over. ${this.triesText(msg.tries)}`, "warn");
    this.startSketchTimer(this.retrySeconds());
  }

  // ----- live view for watchers -----
  markDirty() {
    if (!this.cfg.spectate || this.liveTimer) return;
    this.liveTimer = setTimeout(() => { this.liveTimer = null; this.sendLive(); }, 350);
  }
  sendLive(done = false) {
    if (!this.cfg.spectate) return;
    game.socket.emit(SOCKET, { type: "live", sigilId: this.sigilId, userId: game.user.id, strokes: this.strokes, done });
  }
  announce() {
    const key = `${this.sigilId}:${game.user.id}`;
    if (!this.cfg.spectate || game.user.isGM || DrawApp.announced.has(key)) return;
    DrawApp.announced.add(key);
    ChatMessage.create({ speaker: { alias: "The Sigil" },
      content: `<div class="sigil-copy-card"><p><b>${esc(game.user.character?.name ?? game.user.name)}</b> sets to copying <b>${esc(this.cfg.name)}</b>.</p>` +
        `<button type="button" class="sigil-copy-watch" data-sigil="${this.sigilId}" data-user="${game.user.id}"><i class="fa-solid fa-eye"></i> Watch</button></div>` });
  }

  async _onClose(options) {
    clearInterval(this.timer); clearInterval(this.sketchTimer); clearTimeout(this.liveTimer);
    this.sendLive(true);
    DrawApp.active.delete(this.sigilId);
    return super._onClose?.(options);
  }
}

export class WatchApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ["sigil-copy"], window: { title: "Watching", icon: "fa-solid fa-eye", resizable: true },
    position: { width: 560, height: 640 }
  };
  static active = new Map();

  static open(sigilId, userId) {
    const id = `sigil-copy-watch-${sigilId}-${userId}`;
    const ex = foundry.applications.instances.get(id);
    if (ex) return ex.render({ force: true });
    return new WatchApp(sigilId, userId, id).render({ force: true });
  }
  constructor(sigilId, userId, id) {
    super({ id });
    this.sigilId = sigilId; this.userId = userId; this.strokes = [];
    this.cfg = Manager.sigils()[sigilId];
    WatchApp.active.set(`${sigilId}:${userId}`, this);
  }
  get title() { const u = game.users.get(this.userId); return `Watching ${u?.character?.name ?? u?.name ?? ""}: ${this.cfg?.name ?? ""}`; }
  async _renderHTML() {
    if (!this.root) {
      const root = (this.root = document.createElement("div"));
      root.className = "sc-wrap sc-watch";
      root.innerHTML = `<div class="sc-pad"><canvas class="sc-canvas" width="${SIZE}" height="${SIZE}"></canvas><div class="sc-status">Waiting for strokes…</div></div>`;
      this.cv = root.querySelector("canvas");
      paintStrokes(this.cv, []);
      game.socket.emit(SOCKET, { type: "hello", sigilId: this.sigilId, target: this.userId, from: game.user.id });
    }
    return this.root;
  }
  _replaceHTML(result, content) { content.replaceChildren(result); }
  onLive(msg) {
    this.strokes = msg.strokes ?? [];
    paintStrokes(this.cv, this.strokes);
    this.root.querySelector(".sc-status").textContent = msg.done ? "They have stopped drawing." : "Live.";
  }
  async _onClose(options) { WatchApp.active.delete(`${this.sigilId}:${this.userId}`); return super._onClose?.(options); }
}
