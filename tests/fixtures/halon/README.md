# Halon fixtures

The acceptance test for the `qt` and `steam` targets. It builds both targets from Halon's token sheet and
compares the result with the files Halon's own build scripts wrote.

## Where the files come from

All files are copies from the Halon repository, <https://github.com/x-tech-laboratories/Halon>, at commit
`c7495f76479f3cb01db509f935d64f24a48590b3`. They are unchanged, but for one thing: `halon.otheme.json` also
states the optional roles `surface.selected` and `accent.visited`, exactly as the schema repository's Halon
example does (`surface.selected` is `{surface.navigation-hover}` in the light scheme and `{border.default}` in the
dark scheme; `accent.visited` is `{badge-experimental}`). Halon's own sheet gains the same two roles in a change
of its own. No build of Halon's reads them, so the expected files are the same.

| Here | In Halon |
| --- | --- |
| `halon.otheme.json` | `halon/halon.otheme.json` |
| `expected/qt/Halon.qss`, `expected/qt/Halon-Dark.qss` | `halon/qt/`, written by `halon/scripts/build-qt.mjs` |
| `expected/qt/colors/` | `halon/qt/colors/`, written by the same script |
| `expected/qt/assets/` | `halon/qt/assets/`, written by the same script |
| `expected/steam/*.css` | `halon/steam/`, written by `halon/scripts/build-steam.mjs` |

Halon's `steam/skin.json` is not here: it describes the Halon theme package (its author, its version, its
screenshots), not the theme, so the `steam` target does not write it.

These files are under Halon's licence, the GNU General Public License version 3, not under this repository's
licence. They are test data and are not part of the generator.

## Lines that differ on purpose

`exceptions.json` lists, for each file, the lines the test does not compare. Each is a banner line that names
Halon's own build script and source files. The generator writes the name of its target there instead. Every
other line of every file must be equal, byte for byte.

When Halon's build changes, copy the new files here, update the commit above, and run `npm test`.
