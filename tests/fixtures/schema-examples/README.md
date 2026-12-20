# Schema example sheets

`white-blue.otheme.json` is a copy of `examples/white-blue/white-blue.otheme.json` from the schema repository,
<https://github.com/Open-Theming-Schema/schema>, on `main` at commit `01b1febada18f75175fb2fb6d4ca41ce8b6bcc65`, under
that repository's MIT licence. The role list in [`roles/`](../../../roles/) is taken from the same commit. The reader test reads it as a smoke test, and `tests/resolve.test.mjs` builds every
target from it: it gives few optional roles, so it shows fallbacks and the shared defaults at work.

`expected/white-blue/` holds the generator's snapshots of the `qt`, `steam`, `lightdm`, `trilium` and
`lmms` targets built from it.
`tests/snapshot.test.mjs` fails on any difference from them. They change only on purpose: when a change is
meant to change the output, run `node tests/update-snapshots.mjs`, read the diff, and commit the new snapshots
with the change. They are built from the MIT templates and the MIT sheet, and are under the MIT licence too.
