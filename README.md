# Yomikomi 読み込み

Play old Japanese NES and SNES games, and get help reading them: furigana, then words, then the full translation.
A personal, non-commercial project. The name means "loading", and contains 読み, "reading".

This is the browser version, used to test on a computer. An Android version for the Retroid Pocket 2S comes later and reuses everything except the emulator.

- **Play:** open the site, choose your own game file. It stays in your browser. No games are included, apart from a small demo made for this project.
- **Translate:** add your own Claude API key in Settings. It stays in your browser and is sent only to Claude.

## For development
`npm start`, then open http://localhost:8137. `npm test` checks both emulators. See `CLAUDE.md` for the structure and rules.
