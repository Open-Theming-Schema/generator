# Halon fixtures

The Halon style's token sheet, and the generator's snapshots of the `qt`, `steam`, `lightdm`, `trilium`,
`lmms`, `firefox`, `vscode`, `tilix`, `base16`, `cinnamon` and `gtk` targets built from it. `tests/snapshot.test.mjs` builds each target from the sheet and fails on any difference from the files under
`expected/`.

## Where the files come from

`halon.otheme.json` is a copy of `halon/halon.otheme.json` from the Halon style, at commit
`c7495f76479f3cb01db509f935d64f24a48590b3`. It is unchanged, but for one thing: it also states the optional roles `surface.selected` and `accent.visited`, exactly
as the schema repository's Halon example does (`surface.selected` is `{surface.navigation-hover}` in the light
scheme and `{border.default}` in the dark scheme; `accent.visited` is `{badge-experimental}`). The role list the
generator checks it against equals the schema repository's `main` at commit `01b1feb`. Halon has since stated the
same two roles in its own sheet: the file equals `halon/halon.otheme.json` at Halon commits `61933b1` and
`8e820cd` byte for byte.

The `qt` and `steam` files under `expected/` equalled the Halon style's own build at Halon commit `c7495f7`
(generator pull request #1), apart from the banner line that names the build. The `lightdm` and `trilium` templates,
before their comments and variable names were made neutral, wrote Halon's `lightdm/` theme files and its
`trilium/halon.css` byte for byte at Halon commit `61933b1`. The `trilium` template was later brought up to
Halon's redrawn Trilium port: before its comments and variable names were made neutral, it wrote Halon's
`trilium/halon.css` byte for byte at Halon commit `8e820cd`. The `lmms` template, before its comments were
made neutral, wrote Halon's `lmms/Halon/style.css` and `lmms/Halon-Light/style.css` byte for byte at Halon
commit `8e820cd319165613833046d5653dc5b6b55c4c68`. The generator names the folders after its own `qt`
target, so Halon's dark `Halon/` is `Halon-Dark/` here and Halon's `Halon-Light/` is `Halon/`. The `firefox` template, before its comments,
variable names and add-on details were made neutral, wrote Halon's `firefox/manifest.json`, `firefox/icon.svg`
and `firefox/userChrome.css` byte for byte at Halon commit `8e820cd319165613833046d5653dc5b6b55c4c68`. The
snapshot's manifest differs from Halon's in its version, its description and the add-on id it leaves out. The `vscode` template, before its comments and
manifest details were made neutral, wrote Halon's `vscode/package.json` and
`vscode/themes/halon-light-color-theme.json` and `halon-dark-color-theme.json` byte for byte at Halon commit
`8e820cd319165613833046d5653dc5b6b55c4c68`. The snapshot's themes differ from Halon's in their banner
comment, and are named `themes/light-color-theme.json` and `themes/dark-color-theme.json`; its manifest differs
in its name, its description, the publisher it leaves out and those two paths. The `tilix` template, before its comments were
made neutral, wrote Halon's `tilix/Halon.json` and `tilix/Halon-Dark.json` byte for byte at Halon commit
`8e820cd319165613833046d5653dc5b6b55c4c68`. The snapshot differs from Halon's only in each file's `comment`.
The `cinnamon` template, before its comments and banner were made neutral (and with Halon's own `index.theme`
lines and its four GTK entry files of the dark theme in a proof-only copy), wrote every file Halon commits
for Cinnamon byte for byte: `gtk/Halon/cinnamon/` and `gtk/Halon-Dark/cinnamon/` (`cinnamon.css` and fourteen
images each), `gtk/Halon/index.theme`, and `gtk/Halon-Dark/index.theme` and `gtk-3.0/` and `gtk-4.0/` entry
files, at Halon commit `f05e1edd41d6f80ea8dc7bba5651b8375fd81f32`, whose sheet equals `halon.otheme.json` byte
for byte. The snapshot differs from Halon's files in the banner and comments of `cinnamon.css`; `index.theme`
and the GTK entry files are now the `gtk` target's.
The `gtk` template, before its comments, banners and colour names were made neutral (and with Halon's own
`index.theme` lines and the token files' aliases in a proof-only copy), wrote all 28 files Halon commits for
GTK byte for byte, at the same Halon commit `f05e1edd41d6f80ea8dc7bba5651b8375fd81f32`: in `gtk/Halon/`,
`index.theme`, `gtk-3.0/` and `gtk-4.0/` (`gtk.css` and `gtk-dark.css` each) and `shared/` (`_tokens-*.css`,
`_icons-*.css`, `_components.css`, `_adwaita-map.css`, `_gtk3-metrics.css`, `_gtk4-focus.css`, the six
glyphs in `icons/` and the four stripped sheets in `base/`), and in `gtk/Halon-Dark/`, `index.theme` and the
four entry files. The snapshot differs from Halon's files in their banners and comments, in `index.theme` as
for Cinnamon (a comment made from the style's name and no icon theme, cursor theme or button layout), in the
colour names, which are `theme-` and the role path (`@theme-accent-default` for Halon's `@accent`,
`@theme-accent-visited` for `@badge-experimental`, `@theme-surface-selected` for `@row-selected`), in the token
files, which write each colour's value where Halon's alias another colour and add `theme-status-info`, and in
each base sheet's banner. The rules, the colour values and the imports are Halon's. When each theme folder was made to stand alone (generator issue #24), the `gtk` and `cinnamon` output was
compared again with every file Halon commits for GTK and Cinnamon at the same Halon commit `f05e1ed`. Of the
58 files written that Halon also has, 52 are unchanged from the earlier snapshots, so they differ from Halon's
only as said above. The four entry files of `Halon-Dark/` import `../shared/` where Halon's import
`../../Halon/shared/`; with that and the comments set aside they equal Halon's. Both `cinnamon.css` no longer
set `background-image: url("corner-ripple.png")` on `.ripple-box`, an image no build writes. `Halon-Dark/`
also holds its own `shared/` (eleven files, each equal to the same file in `Halon/shared/`), which Halon does
not have.
Halon has no base16 port, so the `base16` snapshots were not compared against a Halon build: they are the
generator's own output for this sheet, built from the sheet at the commit named above.
`halon.release.json` is a release file for the Halon style, used to build the targets that read release values
into `expected-release/`. Its Firefox add-on id and version are those of Halon's `firefox/manifest.json`, and
its VS Code publisher, name and version those of Halon's `vscode/package.json`, at Halon commit
`1b714e03c8258f9c390b98ab61eebb6011c532db`. Its description is that of Halon's `vscode/package.json`; its
licence is Halon's, GPL-3.0-or-later, and its author a test value.
The files are now the generator's snapshots, and they change only on purpose: when a change to a template or to the engine is meant to change the output, run

```sh
node tests/update-snapshots.mjs
```

read the diff, and commit the new snapshots with the change.

The `steam` target does not write Halon's `steam/skin.json`: it describes the Halon theme package (its author,
its version, its screenshots), not the theme.

## Licence

These files are under Halon's licence, the GNU General Public License version 3, not under this repository's
licence. They are test data and are not part of the generator.

The `cinnamon` snapshots also hold Cinnamon's stripped stock sheet, Cinnamon's own text under the GNU General
Public License version 2 or later, at the start of each `cinnamon.css`. The `gtk` snapshots hold GTK's stripped
stock sheets, GTK's own text under the GNU Lesser General Public License version 2.1 or later, in
`shared/base/`.
