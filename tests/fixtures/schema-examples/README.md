# Schema example sheets

`white-blue.otheme.json` is a copy of `examples/white-blue/white-blue.otheme.json` from the schema repository,
<https://github.com/Open-Theming-Schema/schema>, on `main` at commit `adb79d62e82b65341f9741b43216dd62b3c54f91`, under
that repository's MIT licence. The role list in [`roles/`](../../../roles/) names the commit it is taken from in its own README. The reader test reads it as a smoke test, and `tests/resolve.test.mjs` builds every
target from it: it gives few optional roles, so it shows fallbacks and the shared defaults at work.

`expected/white-blue/` holds the generator's snapshots of the `qt`, `steam`, `lightdm`, `trilium`,
`lmms`, `firefox`, `vscode`, `tilix`, `base16`, `cinnamon` and `gtk` targets built from it.
`tests/snapshot.test.mjs` fails on any difference from them. They change only on purpose: when a change is
meant to change the output, run `node tests/update-snapshots.mjs`, read the diff, and commit the new snapshots
with the change. They are built from the MIT templates and the MIT sheet, and are under the MIT licence too, except
`expected/white-blue/cinnamon/`: each `cinnamon.css` there holds Cinnamon's stripped stock sheet, so the files
of that folder are under Cinnamon's licence, the GNU General Public License version 2 or later, and
`expected/white-blue/gtk/`: the four files in `White Blue/shared/base/` there hold GTK's stripped stock sheets, so the
files of that folder are under GTK's licence, the GNU Lesser General Public License version 2.1 or later, as the
target's output licence states.
