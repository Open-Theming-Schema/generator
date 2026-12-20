# Schema example sheets

`white-blue.otheme.json` is a copy of `examples/white-blue/white-blue.otheme.json` from the schema repository,
<https://github.com/Open-Theming-Schema/schema>, on the branch `worktree-row-text` of pull request <https://github.com/Open-Theming-Schema/schema/pull/10>, at commit `d3165b301903ede064c6189f42b22e8e72406495` (not merged yet: once it is, record the commit on `main` here), under that
repository's MIT licence. The reader test reads it as a smoke test, and `tests/resolve.test.mjs` builds every
target from it: it gives few optional roles, so it shows fallbacks and the shared defaults at work.

`expected/white-blue/` holds the generator's snapshots of the `qt` and `steam` targets built from it.
`tests/snapshot.test.mjs` fails on any difference from them. They change only on purpose: when a change is
meant to change the output, run `node tests/update-snapshots.mjs`, read the diff, and commit the new snapshots
with the change. They are built from the MIT templates and the MIT sheet, and are under the MIT licence too.
