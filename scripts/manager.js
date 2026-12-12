// Sigil Copy: shared logic. Config and results are world settings. Players never write them: a player's client sends
// the strokes to the active Keeper's client, which scores them itself (so a player cannot just claim a pass), saves the
// result, grants journal access and tells everyone. The Keeper must therefore be online while the test is running.
import { inkPointsFromGray, scoreStrokes, bandFor } from "./score.js";

export const MOD = "sigil-copy";
export const SOCKET = `module.${MOD}`;
export const esc = (s) => foundry.utils.escapeHTML(String(s ?? ""));
const route = (p) => (foundry.utils.getRoute ? foundry.utils.getRoute(p) : p);

/** Settings of a new sigil test. */
export const newSigil = () => ({
  id: foundry.utils.randomID(), name: "New sigil", image: "",
  threshold: 80, maxTries: 0, forgiveness: 3, players: [],
  refMode: "always", refSeconds: 10, timeLimit: 0, retryTime: 0, spectate: true, eraser: true, showScore: "band",
  journal: "", sound: "", volume: 0.8, othersOpen: false
});

export class Manager {
  /** Window openers, filled in by main.js (avoids circular imports). */
  static ui = {};
  static refCache = new Map();

  static sigils() { return foundry.utils.deepClone(game.settings.get(MOD, "sigils") ?? {}); }
  static results() { return foundry.utils.deepClone(game.settings.get(MOD, "results") ?? {}); }
  static record(sigilId, userId) { return this.results()[sigilId]?.[userId] ?? { tries: 0, best: 0, passed: false, subs: [] }; }
  static playerUsers() { return game.users.filter((u) => !u.isGM); }

  /** Open the drawing window for this user (players must be on the test's list; the Keeper can always test). */
  static start(sigilId) {
    const cfg = this.sigils()[sigilId];
    if (!cfg) return ui.notifications.warn("That sigil test no longer exists.");
    if (!game.user.isGM && !cfg.players.includes(game.user.id)) return ui.notifications.info("This test is not set for you.");
    if (!game.user.isGM && this.record(sigilId, game.user.id).passed) return ui.notifications.info("You have already copied this sigil.");
    this.ui.openDraw(sigilId);
  }

  /** Whisper a start link to the chosen players. */
  static async sendLink(sigilId) {
    const cfg = this.sigils()[sigilId];
    if (!cfg?.players.length) return ui.notifications.warn("Choose players for this test first.");
    await ChatMessage.create({
      speaker: { alias: "The Keeper" }, whisper: cfg.players,
      content: `<div class="sigil-copy-card"><p>A sigil lies before you: <b>${esc(cfg.name)}</b>. Copy it as best you can.</p>` +
        `<button type="button" class="sigil-copy-start" data-sigil="${cfg.id}"><i class="fa-solid fa-pen-nib"></i> Begin the copy</button></div>`
    });
  }

  /** Open the drawing window straight away on the chosen players' screens. */
  static openFor(sigilId) {
    const cfg = this.sigils()[sigilId];
    if (!cfg?.players.length) return ui.notifications.warn("Choose players for this test first.");
    game.socket.emit(SOCKET, { type: "open", sigilId, users: cfg.players });
  }

  /** Create a world macro a tile (Monk's Active Tiles "Run macro", run as player) can call. */
  static async makeTileMacro(sigilId) {
    const cfg = this.sigils()[sigilId];
    if (!cfg) return;
    const name = `Sigil: ${cfg.name}`;
    let m = game.macros.find((x) => x.name === name);
    if (!m) m = await Macro.create({ name, type: "script", img: "icons/svg/aura.svg",
      command: `game.modules.get("${MOD}").api.start("${cfg.id}");`, ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER } });
    ui.notifications.info(`Macro "${name}" ready. In the tile: Run macro, run as the player.`);
    return m;
  }

  // ---------- messaging ----------
  static request(type, payload) {
    const msg = { type, userId: game.user.id, ...payload };
    if (game.user.isActiveGM) { this.onMessage(msg); return true; }
    if (!game.users.activeGM) { ui.notifications.warn("The Keeper must be online to judge the sketch."); return false; }
    game.socket.emit(SOCKET, msg);
    return true;
  }
  static emitAll(msg) { game.socket.emit(SOCKET, msg); this.onMessage(msg); }

  static onMessage(msg) {
    switch (msg?.type) {
      case "submit": if (game.user.isActiveGM) this.judge(msg); break;
      case "result": if (msg.to === game.user.id) this.ui.result(msg); break;
      case "pass": this.onPass(msg); break;
      case "live": this.ui.live(msg); break;
      case "hello": this.ui.hello(msg); break;
      case "open": if (msg.users?.includes(game.user.id)) this.start(msg.sigilId); break;
    }
  }

  // ---------- judging (active Keeper only) ----------
  static cleanStrokes(strokes) {
    const out = [];
    let total = 0;
    for (const st of Array.isArray(strokes) ? strokes.slice(0, 600) : []) {
      if (!Array.isArray(st)) continue;
      const pts = [];
      for (const p of st) {
        if (!Array.isArray(p) || total > 8000) break;
        const x = Number(p[0]), y = Number(p[1]);
        if (Number.isFinite(x) && Number.isFinite(y)) { pts.push([Math.round(x), Math.round(y)]); total++; }
      }
      if (pts.length) out.push(pts);
    }
    return out;
  }

  static async reference(cfg) {
    const key = cfg.image;
    if (this.refCache.has(key)) return this.refCache.get(key);
    const img = new Image();
    img.src = route(cfg.image);
    await img.decode();
    const k = Math.min(1, 192 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(8, Math.round(img.naturalWidth * k)), h = Math.max(8, Math.round(img.naturalHeight * k));
    const cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data;
    let clear = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] < 128) clear++;
    const transparent = clear / (w * h) > 0.05;
    const gray = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const a = d[i * 4 + 3] / 255;
      gray[i] = transparent ? (a >= 0.5 ? 0 : 255)
        : Math.round((0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]) * a + 255 * (1 - a));
    }
    const pts = inkPointsFromGray(gray, w, h, transparent ? { inkIsDark: true } : {});
    if (!pts?.length) throw new Error("no ink found in reference image");
    const ref = { pts };
    this.refCache.set(key, ref);
    return ref;
  }

  static async judge(msg) {
    const cfg = this.sigils()[msg.sigilId];
    const user = game.users.get(msg.userId);
    const reply = (o) => this.emitAll({ type: "result", to: msg.userId, sigilId: msg.sigilId, ...o });
    if (!cfg || !user) return reply({ error: "This test no longer exists." });
    const isGM = user.isGM;
    if (!isGM && !cfg.players.includes(user.id)) return reply({ error: "This test is not set for you." });
    const all = this.results();
    const rec = all[cfg.id]?.[user.id] ?? { tries: 0, best: 0, passed: false, subs: [] };
    if (!isGM && rec.passed) return reply({ error: "You have already copied this sigil." });
    if (!isGM && cfg.maxTries > 0 && rec.tries >= cfg.maxTries) return reply({ error: "No tries left.", exhausted: true });
    let ref;
    try { ref = await this.reference(cfg); }
    catch (e) { console.error(`${MOD} | reference`, e); return reply({ error: "The reference image could not be read. Tell the Keeper." }); }
    const strokes = this.cleanStrokes(msg.strokes);
    const pct = Math.round(scoreStrokes(ref.pts, strokes, cfg.forgiveness).score * 100);
    const passed = pct >= cfg.threshold;
    if (isGM) return reply({ score: pct, passed, test: true, tries: 0, maxTries: 0 });
    rec.tries++;
    rec.best = Math.max(rec.best, pct);
    rec.passed = passed;
    rec.subs.push({ t: Date.now(), score: pct, strokes });
    rec.subs = rec.subs.slice(-12);
    (all[cfg.id] ??= {})[user.id] = rec;
    await game.settings.set(MOD, "results", all);
    reply({ score: pct, passed, tries: rec.tries, maxTries: cfg.maxTries, exhausted: !passed && cfg.maxTries > 0 && rec.tries >= cfg.maxTries });
    if (passed) await this.passEffects(cfg, user);
  }

  static async passEffects(cfg, user) {
    try {
      const doc = cfg.journal ? await fromUuid(cfg.journal) : null;
      if (doc) {
        const who = cfg.othersOpen ? this.playerUsers() : [user];
        const entry = doc.documentName === "JournalEntryPage" ? doc.parent : doc;
        for (const u of who) {
          if (entry.getUserLevel(u) < 2) await entry.update({ [`ownership.${u.id}`]: 2 });
          if (doc !== entry && doc.getUserLevel(u) < 2) await doc.update({ [`ownership.${u.id}`]: 2 });
        }
      }
    } catch (e) { console.error(`${MOD} | journal access`, e); ui.notifications.warn("Sigil Copy: could not share the reward journal. Check its UUID."); }
    await ChatMessage.create({ speaker: { alias: "The Sigil" },
      content: `<p><b>${esc(user.character?.name ?? user.name)}</b> has copied <b>${esc(cfg.name)}</b> true enough. Something answers.</p>` });
    this.emitAll({ type: "pass", sigilId: cfg.id, userId: user.id });
  }

  /** Every client: play the sound; the passing player's client opens the journal. */
  static async onPass(msg) {
    const cfg = this.sigils()[msg.sigilId];
    if (!cfg) return;
    if (cfg.sound) foundry.audio.AudioHelper.play({ src: cfg.sound, volume: cfg.volume ?? 0.8, loop: false }, false);
    if (msg.userId === game.user.id && cfg.journal) await this.openJournal(cfg.journal);
  }

  static async openJournal(uuid) {
    const doc = await fromUuid(uuid);
    if (!doc) return ui.notifications.warn("Sigil Copy: the reward journal was not found.");
    if (doc.documentName === "JournalEntryPage") doc.parent.sheet.render({ force: true, pageId: doc.id });
    else doc.sheet.render({ force: true });
  }

  /** Keeper preview of the pass effects, on this screen only. */
  static async testEffects(sigilId) {
    const cfg = this.sigils()[sigilId];
    if (cfg?.sound) foundry.audio.AudioHelper.play({ src: cfg.sound, volume: cfg.volume ?? 0.8, loop: false }, false);
    if (cfg?.journal) await this.openJournal(cfg.journal);
  }

  /** Words (or a number) a player sees after a try, per the test's score display setting. */
  static describe(cfg, pct, passed) {
    if (passed) return "It matches.";
    if (cfg.showScore === "percent") return `Match ${pct}%. The Keeper wants ${cfg.threshold}%.`;
    if (cfg.showScore === "none") return "Not a match.";
    return `${bandFor(pct, cfg.threshold)}.`;
  }
}
