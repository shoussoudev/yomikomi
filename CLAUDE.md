# Yomikomi: notes for whoever works on this

## Rules from the owner
- **Stay within free plans.** Public repo, GitHub Pages from `main` (no build step), standard GitHub Actions runners only. Never add a paid service. Warn the owner before anything gets close to a free limit. The Claude API is the one accepted cost.
- Build the APK only when a version is ready to try (manual workflow), never on each push.
- **Never commit** games, saves, game scripts or their translations, or API keys. Prepared scripts stay on the player's device. Fonts, word statistics and levels may be shared.
- Non-commercial only: the Snes9x licence requires it.

## Decisions
- Pilot: Retroid Pocket 2S (640x480, 4:3), game らんま1/2 朱猫団的秘宝. Second test game: something simple such as Dragon Quest.
- R2 = step by step (furigana, words, translation). L2 = everything. Right stick = earlier dialogue. All can be changed.
- Panel at the bottom by default; the picture slides up so the text box stays visible. Top or automatic in settings.
- Dialogue is saved while playing. Help is prepared ahead while the player keeps using it (asked within the last 10 text boxes), because waiting at each line felt slow; settings: often / always / never. Answers are streamed and shown as they arrive. English, French or both.
- Review mode: play without help while dialogue is recorded, then read the whole scene (V / L3, or the menu) and translate it in one go. Scenes split after 2 minutes without new text. Shown as a flat script without the game's boxes (pictures only for lines not translated yet); translations start hidden, a line opens to its translation and words.
- Choosing a game opens its page (Play first, then prepare, review, words, notes); nothing runs until Play. The same page is the menu while playing. The demo starts directly.
- Backups (`.yomikomi`, gzipped JSON) leave out games and the API key; the Android version should read the same file.
- Haiku invents kanji compounds from kana (real case: はかばね read as 墓骸 instead of 墓場 + ね). `js/dict.js` checks every word against JMdict; a failed check triggers one more request with dictionary candidates; words still failing get a red ?. "Read again" uses Sonnet 5.6.
- Known games (`js/games.js`): the text is read from the player's own ROM in the browser, following the pointer the game keeps in memory, so no picture is sent and nothing is misread. Only the alphabet and addresses are stored in the repo, never text. Ranma: plain one-byte text at 0xA0000-0xAA800, FC new line, FD/FE new speech, FF end, F7 + 1 byte = hero's name, current address at RAM 0x502. Battles and menus are not covered yet and fall back to the picture.
- Prepare the whole game: all speeches in batches of 10, saved as `<game>:script`; answers must contain exactly the game's text. `js/prepare.js` keeps it going without the player: longer and longer waits on connection trouble (gives up after 20 minutes without any success), halves batches whose answer is too long, asks up to two more times for changed lines, then keeps the game's text with the translation only. Width and punctuation may differ (the game writes ＨＰ, Claude HP). If it stops, the page says why.
- Quality check of the first full Ranma preparation (30 Dec 2026, all 1,811 lines): text exact everywhere; 13% had sentences cut at spaces with empty translations, F7 codes other than 1A were wrongly shown as 乱馬 (now ○○), readings of proper names were guessed (朱猫団 = あかねこだん), over half had a needless note, and in a read sample roughly 1 line in 20 had a wrong meaning. So: script requests return only words, translation and note per speech; `names` and facts live in the game's profile; `tidy` repairs readings and word marks, also in old answers; `whole` and `good` decide what is asked again; answers carry `v: 2` and the model `m`. Optional: redo everything with Sonnet (`game.best`).
- Jiten: its server refuses calls from our page (only a few listed sites) and forbids relaying or bulk copying, so `tools/jiten/fetch.mjs` reads a short chosen list, slowly, once, through the `Jiten levels` workflow (runs when `tools/jiten/games.json` changes, only fetches new games). Keep the list small (Jiten allows 50 games a day) and the credit visible (CC BY-SA 4.0). The score counts the kanji words among a game's 1,000 most used words. Ranma is not on Jiten: length and share of known words come from its own text, no invented level.
- Menus: chosen look A, like the games' own menus: DotGothic16, double square frame, ▶ pointer, no rounded corners. Dialogue, furigana, translations and explanations stay in Zen Kaku Gothic New: small kanji are hard to read in pixels.
- Android app (`android/`): a small Java wrapper without libraries. It shows the same page from the app's own files (`https://yomikomi.app.internal`, served in `MainActivity.serve`), sends buttons to `yomiPad`, opens and saves files (`YomikomiApp` in the page), needs WebView 103+. Built only by the `Android app` workflow, when the owner starts it (Actions > Android app > Run workflow), never by a push; it tests the APK on an emulator (640x480), puts screenshots on the branch `app-check`, and keeps the APK 30 days on the run's page. `android/test.jks` is a public test key so that test versions install over each other; use a private one before sharing the app with others.
- Look: dialogue-box logo (よ and ▼ in `icon.svg`) in Famicom colours: cream, burgundy, gold, black. Not close to Nintendo's own logos. WaniKani word colours: known (Guru+) = plain and no furigana (setting `rubyKnown`), learning (Apprentice) = gold line, new = dotted burgundy line.
- Model: Claude Haiku 5.5, one request per text box (reading and translation together).

## Order of work
1. Browser version (done) 2. Ranma's exact text from the player's own file (done) 3. WaniKani colours and known-word score (done), Jiten level (done) 4. APK, then offline mode (ML Kit, JMdict, learned fonts) 5. GBA 6. PS1, starting with ぼくのなつやすみ 7. Companion mode 8. Later: flashcards, shared directory of levels.

- GBA targets: MOTHER 1+2, then MOTHER 3. MOTHER (Famicom) and MOTHER 2 (Super Famicom) can already be tried with the current emulators. Check: mostly-kana text, and どせいさん's handwriting-style font.
- PS1 needs: different default shortcuts (PS1 games use L2/R2; try L3/R3), disc images not loaded whole into memory, text detection for see-through and coloured boxes, the owner's own BIOS file for some games.
- PS1 games in order: ぼくのなつやすみ, then ファイナルファンタジーIX (Jiten: average, about 294,000 characters, four discs so disc changing is needed). Japanese FF9 scripts exist online for a prepared script the player imports; never put one in this repo.
- Companion mode: the owner plays in a separate emulator and Yomikomi reads the screen on a button press (Android screen capture permission); help on the Thor's lower screen. This is the route for PS2 (ぼくらのかぞく, Steamboy, SkyGunner). Do not build a PS2 emulator into Yomikomi; the 2S is too weak for PS2.

## Publishing
- For every published change, raise the version in both `version.txt` and `VERSION` in `js/app.js` (a test compares them). Open pages then offer an update button, because browsers keep old files for a while.

## Structure
- `js/core.js` emulator layer (libretro cores in `cores/`), `js/detect.js` finds finished text boxes, `js/translate.js` the Claude request and furigana, `js/dict.js` word check, `js/prepare.js` the long preparation, `js/games.js` exact text of known games, `js/wanikani.js` read-only progress sync, `js/jiten.js` levels and common words of known games (`data/`), `js/store.js` browser storage, `js/app.js` everything on screen.
- `tools/demo/` builds the demo game; `tests/` has a core test and a browser test with a fake Claude answer.
