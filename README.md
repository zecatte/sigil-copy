# Sigil Copy (Foundry v13/v14)

The Keeper sets a reference drawing. Chosen players copy it freehand with mouse, pen or touch, untimed. Their sketch is scored against the reference, ignoring size and position. At or above the Keeper's match percentage it plays a sound for everyone and opens a journal for the player who passed.

Keeper: Journal Directory > **Sigil Copy**. Per test you set image, players, match %, tries (0 = unlimited), forgiveness 1-5, reference stays visible or fades after N seconds, whether others can watch, what players see after a try (hint words / percentage / pass-fail), the reward journal (drop it on the field), whether other players may open it manually, and the sound.

Drawing time limit (optional): auto-submits at zero; retries get the same time or a separate retry time.

Starting a test: **Send link** (whispered chat button), **Open for them** (opens on their screens), or **Tile macro** (makes a world macro for a Monk's Active Tiles "Run macro" action, run as player). **Try it** is a Keeper test: scored, nothing recorded, no effects. **Results** shows every sketch with its score and lets you reset a player. **Test pass** plays the sound and opens the journal on your screen only.

The Keeper must be online while players draw: the Keeper's client scores the sketch and saves the result. Nothing is stored in the module folder; config and results are world settings.

Scoring: the reference is thinned to a skeleton, the sketch is treated as lines, both are scaled to the same size and centred, then each is checked for how closely it follows the other. Test with `node tests-score.mjs`.
