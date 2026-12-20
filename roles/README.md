# Role lists

The generator carries the schema's list of roles for each schema version it reads. It uses the list to know
which roles are core, which are optional, and which role an optional role falls back to (spec section 3.3).

| File | Copied from |
| --- | --- |
| `0.1.json` | `schema/0.1/roles.json` in the schema repository, <https://github.com/Open-Theming-Schema/schema>, on `main` at commit `01b1febada18f75175fb2fb6d4ca41ce8b6bcc65`. |

The files are unchanged copies, under the schema repository's MIT licence.

To read a new schema version, copy its `roles.json` here as `<version>.json`, add the version to
`SCHEMA_VERSIONS` in [`src/sheet.mjs`](../src/sheet.mjs), and record the commit above. A test fails, naming the
missing file, when a version the generator reads has no role list.
