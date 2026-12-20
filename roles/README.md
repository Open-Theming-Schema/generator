# Role lists

The generator carries the schema's list of roles for each schema version it reads. It uses the list to know
which roles are core, which are optional, and which role an optional role falls back to (spec section 3.3).

| File | Copied from |
| --- | --- |
| `0.1.json` | `schema/0.1/roles.json` in the schema repository, <https://github.com/Open-Theming-Schema/schema>, on the branch `worktree-row-text` of pull request <https://github.com/Open-Theming-Schema/schema/pull/10>, at commit `d3165b301903ede064c6189f42b22e8e72406495`. That pull request is not merged yet: once it is, record the commit on `main` here. |

The files are unchanged copies, under the schema repository's MIT licence.

To read a new schema version, copy its `roles.json` here as `<version>.json`, add the version to
`SCHEMA_VERSIONS` in [`src/sheet.mjs`](../src/sheet.mjs), and record the commit above. A test fails, naming the
missing file, when a version the generator reads has no role list.
