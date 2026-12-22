# Open Theming Schema generator

Turns a token sheet written to the [Open Theming Schema](https://github.com/Open-Theming-Schema/schema) into
themes for desktop toolkits and programs.

**Status: first working version.** It reads sheets written to schema 0.1 and has eleven targets, `qt`,
`steam`, `lightdm`, `trilium`, `lmms`, `firefox`, `vscode`, `tilix`, `base16`, `cinnamon` and `gtk`. Parts of the template language are marked PROVISIONAL below: they work, and they may change.

It is one implementation of the schema, not a part of it. A program can read token sheets without this
generator.

## How it works

A style supplies only its sheet. The generator owns the shape of each target: a target is a folder of
templates, written in the target's own language, that say how that kind of theme is built from the schema's
roles. Building a target fills the sheet's values into its templates.

A template cannot run code. It can insert a token, pass it through a fixed set of filters, and keep or drop a
block by scheme. Templates name roles by path and hold no value that the sheet has a role for.

## Running it

It needs Node 24 or later and nothing else: no packages to install.

```sh
node bin/otheme.mjs build --sheet my-style.otheme.json --target qt --out build/qt
```

Or, after `npm link`, `otheme build ...`. The options:

| Option | Meaning |
| --- | --- |
| `--sheet <file>` | The token sheet to read. |
| `--target <name or folder>` | A target under [`templates/`](templates/), such as `qt` or `lightdm`, or the path to a target folder. |
| `--scheme <light, dark or all>` | The scheme to write. `all`, the default, writes every scheme the sheet has. |
| `--out <dir>` | The folder to write into. |
| `--release <file>` | A release file: the style's author, description and licence, and values for single targets, such as an add-on id and a version. See Release files. Without it, each target writes generic values. |
| `--check` | Write nothing. Fail if a file in `--out` differs from what would be written, or is missing. |
| `--explain` | Also list each token the target used and where its value came from: the sheet, a fallback (naming the role it came from), the shared default, or absent. PROVISIONAL: the name and the format. |

The generator renders every file in memory before it writes any. An error, such as an unknown token path,
writes nothing.

### Reading a sheet

The reader follows the schema's spec: a sheet is one self-contained resolver file, and its schema version is the
text at `sets.base.$extensions["org.open-theming-schema"].schema`. A sheet of a version the generator does not
read is refused, with a message that says so. For each scheme, the reader takes the sources in
`resolutionOrder`, merges them token by token, gives each token the `$type` of its nearest group, resolves every
`{group.token}` alias (an alias to a token of another type, a missing target or a cycle is an error), and checks
each value against its type. An alias to an optional role the sheet leaves out resolves as that role does when
a template asks for it (see below).

Every token is then available by its dotted path: the schema's roles (`surface.default`), the reserved vendor
group (`vendor.<program>.<token>`), and a style's own extra tokens.

### Roles a sheet leaves out

A sheet must give every core role. It may leave out an optional role. The generator carries the schema's role
list for each version it reads, in [`roles/`](roles/), so it knows which roles are optional and which role each
one falls back to. When a template asks for a role, or an alias in the sheet names one, the value comes from the
first of these that has one:

1. The sheet's own value.
2. The role's fallback chain, as the schema's spec says (section 3.3): `surface.selected` falls back to
   `surface.navigation-hover`, `accent.visited` to `accent.default`, and so on until the sheet has a value.
   A chain always ends at a core role.
3. The generator's shared default, in [`templates/defaults.json`](templates/defaults.json).

If none has a value, the build fails: for a template, with the usual `unknown token path` error; for an alias,
with an error that names the alias and the role. A cycle through fallbacks, such as `accent.default` aliasing
`accent.visited` in a sheet that leaves `accent.visited` out, is reported as an alias cycle.

The shared defaults are for optional roles with no fallback, such as the metrics and the font sizes. The
generator owns the shape of its targets, so it holds one set of defaults, used by every target, and two targets
cannot disagree about the default row height. The file has a default for each such role that a template uses,
and no other. Its values are those of the Halon example in the schema repository. A default may only be given
for an optional role with no fallback, and never for a colour.

The colour groups with no fallback (`shell`, `syntax`, `chart`) get no default: the generator does not invent
colours. The `terminal` roles each have a fallback, so every sheet gives all sixteen. A template that can do without one marks the path optional, `{{ syntax.type? }}`, and the
line that holds it is left out when the sheet has no value (see Placeholders).

`--explain` shows, for each token a build used, which of these gave its value.

### Release files

Facts about a style's release, such as an add-on id or a version, are not colours or metrics, so they are not
roles and the sheet does not hold them. A style states them in a release file beside its sheet, such as
`halon.release.json`, and passes it with `--release`. Only the generator reads it.

```json
{
  "author": "The Halon authors",
  "description": "Slate and blue, one accent, hairline structure.",
  "license": "GPL-3.0-or-later",
  "targets": {
    "firefox": { "id": "halon@halon.theme", "version": "1.0.3" },
    "vscode": { "publisher": "halon", "name": "halon-theme", "version": "1.0.0" }
  }
}
```

The general part, `author`, `description` and `license`, is for every target. `targets` holds one part per
target, named by the target, with the keys that target reads: for `firefox` the add-on `id` and `version`,
for `vscode` the `publisher`, `name` and `version`. Every key is optional and every value is a string. An
unknown key, a part for a target that does not exist, or a key a target does not read is an error, whichever
target is being built.

A value the release file does not give takes the target's generic value, stated in its manifest. Some have
none, such as Firefox's add-on id and VS Code's publisher: without one, the line that would hold it is left
out. A build without `--release` writes the generic values only.

## How a target is laid out

```
templates/<name>/
  target.json        the manifest
  ...                the templates it names
```

`target.json` has these fields, and no others:

| Field | Meaning |
| --- | --- |
| `name` | The target's name. |
| `description` | What the target writes. |
| `outputLicense` | The licence of the files the target writes, as an SPDX identifier. |
| `needs` | External inputs the target needs beyond the sheet, such as icon files. Optional. PROVISIONAL: no target needs one yet, so a target that lists any is refused. |
| `release` | The release values the target reads, each with its generic value: `author`, `description` and `license` from the general part, and under `target` the keys of the target's own part. A generic value is a template, which can hold `{{ $style }}`, or `null` for none. Optional. PROVISIONAL. |
| `vendor` | The tokens of the target's own vendor sub-group that a style can set, each by its key, with the token's path `vendor.<target name>.<key>`. Each is written as an optional role is in the schema's role list: `$type`, `fallback` (a schema role of the same type) and `description`, all three required. Optional. |
| `files` | The files to write, in order. |

Each entry of `files` has:

| Field | Meaning |
| --- | --- |
| `template` | The template's path inside the target folder, or a list of paths. A list is joined as is, with nothing between the parts, so a part carries its own trailing blank line where one is wanted. |
| `output` | The output path, relative to `--out`. It is itself a template, so it can hold `{{ $style }}`, `{{ $scheme }}`, filters and scheme blocks. |
| `per` | `"scheme"` (the default): the file is written once for each scheme being built. `"build"`: the file is written once, whatever schemes are being built. PROVISIONAL. |
| `schemes` | For a file written per scheme, the schemes it is written for, such as `["dark"]`; the others being built write nothing. Optional. PROVISIONAL. |
| `with` | Schemes that must all be being built for the file to be written, such as `["light"]`. Optional. PROVISIONAL. |

In a `"build"` file there is no current scheme: a plain token placeholder reads the sheet's default scheme, and
the `light-dark` filter reads both.

Template files start with their licence in comment placeholders, which write nothing:

```
{{! SPDX-FileCopyrightText: Open Theming Schema contributors }}
{{! SPDX-License-Identifier: MIT }}
```

## Placeholders

| Form | Writes |
| --- | --- |
| `{{ path }}` | The token at that path, in its default text form. |
| `{{ path \| filter \| filter ... }}` | The token passed through filters, left to right. |
| `{{ $style }}` | The sheet's `name`. PROVISIONAL. |
| `{{ $scheme }}` | The scheme being written: `light` or `dark`. An error in a `"build"` file. PROVISIONAL. |
| `{{#scheme dark}} ... {{/scheme}}` | The text between, only when writing that scheme. A block for a scheme the sheet does not have is left out. Blocks do not nest. An error in a `"build"` file. PROVISIONAL. |
| `{{! text }}` | Nothing. A line that holds only comments is dropped with its line break. PROVISIONAL. |
| `{{ path? }}`, `{{ path? \| filter ... }}` | The token, as above. When the sheet has no value for it (after fallbacks and defaults), the whole output line that holds it is left out. Only a token path or a release value can be optional. PROVISIONAL. |
| `{{ $release.<key> }}`, `{{ $release.target.<key> }}` | A value of the release file's general part, or of the current target's part, or else the target's generic value. The target's manifest must declare the key. With `?`, as `{{ $release.target.id? }}`, the line is left out when there is no value; without it, no value is an error. PROVISIONAL. |

The default text form of each type:

| Type | Form | Example |
| --- | --- | --- |
| color | `#rrggbb` when opaque, `rgba(r, g, b, a.aa)` when translucent | `#2563eb`, `rgba(37, 99, 235, 0.15)` |
| dimension | number and unit | `32px` |
| duration | number and unit | `120ms` |
| number | the number | `1.55` |
| fontFamily | the names joined by `, `, a name with a space in double quotes | `"Noto Sans", sans-serif` |

Colour channels are written as whole bytes, rounded from the sheet's `components`.

## Filters

| Filter | Takes | Gives |
| --- | --- | --- |
| `hex [<opacity>]` | colour | `#rrggbb`, or `#rrggbbaa` when translucent. The optional opacity multiplies the alpha, such as `#2563ebd9` from `hex 0.85`. The argument is PROVISIONAL. |
| `rgba` | colour | `rgba(r, g, b, a.aa)`, always. |
| `rgba <opacity>` | colour | The same, with the alpha multiplied by the opacity, such as `rgba 0.85`. The argument is PROVISIONAL. |
| `value` | dimension, duration or number | The number without its unit. |
| `at <opacity> over <path>` | colour | The colour drawn at that opacity over the opaque colour at `<path>`, as an opaque colour. The colour's own alpha is multiplied in. The result is a colour, so more filters can follow. |
| `rgba-byte [<opacity>]` | colour | `rgba(r, g, b, A)` with the alpha a whole number from 0 to 255, as Qt style sheets read it, such as `rgba(37, 99, 235, 153)` from `rgba-byte 0.6`. The optional opacity multiplies the alpha. PROVISIONAL. |
| `argb [<opacity>]` | colour | `#aarrggbb`, alpha first and always present, as Qt colour scheme files want it. The optional opacity multiplies the alpha. PROVISIONAL. |
| `in <scheme>` | anything | The token read in the named scheme, such as `in dark`, whatever scheme is being written, so one file can hold both schemes without CSS `light-dark()`. It must be the first filter, and cannot be used with `light-dark`. PROVISIONAL. |
| `alpha` | colour | The colour's alpha to two places, such as `0.20`. PROVISIONAL. |
| `upper` | anything | The value's text in upper case, such as `#2563EB` from `hex \| upper`. PROVISIONAL. |
| `dashed` | anything | The value's text with each run of white space made one hyphen, for a file or folder name, such as `White-Blue` from `White Blue`. PROVISIONAL. |
| `uri` | anything | The value's text, percent-encoded for use inside a URL, such as `%232563eb` from `hex \| uri` in a `data:` URI. PROVISIONAL. |
| `json` | anything | The value's text escaped for use inside a JSON string, such as `Say \"Hi\"` from a style named `Say "Hi"`. The same text is valid inside a YAML double-quoted string. PROVISIONAL. |
| `light-dark` | anything | The value in the light scheme and in the dark one, as CSS `light-dark(light, dark)`, or the value alone when both are the same. It must be the last filter: the filters before it run once per scheme. PROVISIONAL. |

An opacity is a number from 0 to 1. The `at` filter takes the colours at the precision a written colour has
(whole bytes, alpha to two places), so its result equals blending the written colours.

An unknown path, an unknown filter, a filter given the wrong type or wrong arguments, and an unclosed block are
errors. Each names the template, the line and the placeholder, such as
`qt/style.qss:12: unknown filter nope, in {{ accent.default | nope }}`.

A target's templates read schema roles and the vendor tokens its manifest declares, and nothing else. A
declared vendor token is read by its path, `{{ vendor.trilium.badge-execute }}`, and resolved as an optional
role is: the sheet's value, else its fallback, resolved the normal way (the sheet, the role's own fallback, the
shared default). A sheet's value of another type than the declared one is an error. `--explain` lists it as
`sheet`, or as `fallback <role>`, naming the role the value came from. Building a target fails when a
template reads a token that is neither, such as a style's own token or another program's vendor token, or
names a vendor token as the background of `at ... over`, which takes a schema role.

## Targets

| Target | Writes |
| --- | --- |
| [`qt`](templates/qt/) | Per scheme: a Qt style sheet to load over the Fusion style, colour schemes for qt5ct and qt6ct (`colors/qt5ct/`, `colors/qt6ct/`), and the indicator images the style sheet names (`assets/<scheme>/`). |
| [`steam`](templates/steam/) | A theme for the Steam client's Millennium loader: `libraryroot.custom.css`, `friends.custom.css` and `webkit.css`, each holding both schemes as `light-dark()` pairs, and `scheme-light.css` and `scheme-dark.css`, which pin one. |
| [`lightdm`](templates/lightdm/) | A login screen theme for [web-greeter](https://github.com/JezerM/web-greeter), a LightDM greeter that draws with a web engine: a theme folder holding `index.yml`, `index.html`, `greeter.js`, `style.css` and `tokens.css`, which holds both schemes. |
| [`firefox`](templates/firefox/) | A theme for Firefox: a static theme add-on, `manifest.json` and its `icon.svg`, holding both schemes, and `userChrome.css`, an optional sheet for the profile's `chrome/` folder that sets the sizes a theme add-on cannot. |
| [`lmms`](templates/lmms/) | A theme for the [LMMS](https://lmms.io) digital audio workstation: per scheme, a folder holding `style.css`, to choose as the theme directory in LMMS's settings. |
| [`vscode`](templates/vscode/) | A colour theme extension for [VS Code](https://code.visualstudio.com): `package.json`, the extension's manifest, and per scheme `themes/<scheme>-color-theme.json`, with the workbench, syntax and integrated terminal colours. |
| [`tilix`](templates/tilix/) | A colour scheme for the [Tilix](https://github.com/gnunn1/tilix) terminal: per scheme, `<style name>.json` (`<style name>-Dark.json` for the dark scheme), to put in `~/.config/tilix/schemes/`. |
| [`base16`](templates/base16/) | A [base16](https://github.com/tinted-theming/home) colour scheme, for [Stylix](https://github.com/nix-community/stylix) and the other tools that build themes from one: per scheme, `<style name>.yaml` (`<style name>-Dark.yaml` for the dark scheme). |
| [`cinnamon`](templates/cinnamon/) | A theme for the [Cinnamon](https://github.com/linuxmint/cinnamon) desktop, made from Cinnamon 6.8.6's sheet: per scheme, `cinnamon/` in a theme folder, `<style name>/` (`<style name>-Dark/` for the dark scheme), with `cinnamon.css` and the fourteen images it names, to put in `~/.themes/`. The folder's `index.theme` is the `gtk` target's. Its output is under GPL-2.0-or-later: see below. |
| [`gtk`](templates/gtk/) | A theme for [GTK](https://gitlab.gnome.org/GNOME/gtk) 3, GTK 4 and libadwaita, made from the theme sheets of GTK 3.24.52 and GTK 4.22.4: per scheme, a theme folder, `<style name>/` (`<style name>-Dark/` for the dark scheme), holding `index.theme`, `gtk-3.0/` and `gtk-4.0/` (each with `gtk.css`, and `gtk-dark.css` where there is a dark scheme), and `shared/`, the files they import. Each folder stands alone. To put in `~/.themes/`, beside the `cinnamon` target's output. Its output is under LGPL-2.1-or-later: see below. |
| [`trilium`](templates/trilium/) | A theme for [Trilium Notes](https://github.com/TriliumNext/Trilium) on its `next` theme base: one style sheet, `<style name>.css`, holding both schemes, to paste into a CSS code note labelled `#appThemeBase=next` and `#appTheme=<style name>`. |

Where a target makes a file or folder name from the style's name, the name goes through the `dashed` filter,
so each run of white space becomes a hyphen: a style named `White Blue` gives `White-Blue.qss` and the theme
folders `White-Blue/` and `White-Blue-Dark/`. Inside the files the name keeps its spaces, except in
`index.theme`'s `GtkTheme` and `MetacityTheme`, which name the folder.

Every target but `base16` started as the build of the Halon style: its templates are Halon's build for that program, with
every value Halon took from its sheet turned into a placeholder. Their comments have since been rewritten to say
what each rule does, and the CSS variables are named after the schema's roles. Halon is licensed GPL-3.0-or-later; its copyright holder agreed to publish this text as templates under the MIT licence.
The stripped stock sheets in the `cinnamon` and `gtk` targets are not Halon's text but Cinnamon's and GTK's, and keep
their programs' licences.

In the `qt` target, fields, buttons, combo boxes and spin boxes are outlined in `border.default`; only check boxes,
radio buttons and the slider handle use `border.control`.

The `steam` target declares one CSS variable per role it uses, named `--theme-` and the role path with dots as
dashes, such as `--theme-surface-default` or `--theme-text-on-navigation-hover`, and `--theme-color-scheme`,
which `scheme-light.css` and `scheme-dark.css` set to pin one scheme.

The `lightdm` target names its variables the same way, and adds `--theme-select-arrow`, the select's arrow as
an image in the accent colour. The web engine of some greeter builds is too old for CSS `light-dark()`, so
`tokens.css` states each scheme in a block of its own: the light scheme on `:root`, the dark scheme in a
`prefers-color-scheme` media query, and both again on a `data-scheme` attribute that the greeter's scheme button
sets. The page's icons are inline SVG, so the theme needs no font or image file. The user's picture or initials
are drawn in a square with the default corner radius, `metrics.radius.default`. The greeter keeps the scheme
button's choice in `localStorage` under the key `greeter-scheme`.

The `trilium` target sets the variables Trilium defines for a theme, under Trilium's own names, from variables
named after the roles the same way, and writes rules by selector where Trilium has no variable. The dark scheme
is a `prefers-color-scheme` media query, the one on which Trilium's `next` base changes scheme. The "execute"
badge reads `vendor.trilium.badge-execute`, and `accent.visited` when the sheet has none. The target's manifest
lists the vendor tokens a style can set for Trilium, under `vendor`. A card under the
pointer and a text note's toolbar button with its dropdown open take the hover fill and `text.on-navigation-hover`.

The `lmms` target is a Qt style sheet that also sets the colours LMMS exposes as `qproperty-*` declarations on
its own widgets: the piano roll and song editor grids, the clips, the meters and the knobs. Piano keys are
objects rather than surfaces, so white keys read the light scheme's colours and black keys the dark scheme's
in both schemes. The four kinds of clip read `syntax.string`, `syntax.number`, `accent.visited` and
`syntax.type`; a sheet with no syntax colours leaves those lines out, and LMMS draws those clips in its own
colours. The theme carries no images: LMMS takes each image from its default theme. A theme that recolours
LMMS's images would need LMMS's stock images as an input, which waits on `needs`.

The `firefox` target writes a static theme add-on: its manifest's `theme` key is the light scheme and its
`dark_theme` key the dark one, and Firefox picks between them by its own appearance setting. A theme add-on can
set colours only, so the sizes are in `userChrome.css`, which names no colour and declares the sizes it uses as
`--theme-` variables. Using it needs `toolkit.legacyUserProfileCustomizations.stylesheets` set to `true`.
The manifest's `version` and `description` and the add-on id (`browser_specific_settings.gecko.id`) come from
the release file. Without one, the version is `1.0`, the description is made from the style's name, and there is
no add-on id: Firefox gives an add-on loaded for testing one of its own, and addons.mozilla.org gives one when it
signs it.

The `vscode` target writes a folder to put in VS Code's extensions folder. Its themes use `hex`, the only
forms VS Code reads, and translucent colours are a role with an opacity, `hex 0.12`. A selected row in lists,
the suggestion widget and the command palette is `surface.selected` with `text.on-selected`; the status bar
while debugging and the purple of charts read `accent.visited`. The syntax colours read `syntax.type`,
`syntax.string` and `syntax.number`; a sheet without them leaves those lines out, so VS Code colours that code in
the editor's text colour (keywords, comments and names still take the accent, tertiary and heading text). The
integrated terminal's sixteen ANSI colours are the `terminal` roles, which every sheet gives through their
fallbacks. The manifest's `name`, `version`, `publisher`, `description` and `license` come from the release file.
Without one, the `name` is `color-theme`, the `version` `1.0.0`, the description is made from the style's name,
and there is no publisher or licence: VS Code loads a folder without a publisher, and the marketplace needs one.

The `tilix` target writes one colour scheme per scheme, its colours in upper-case hex. The terminal is a
content surface: the body text on `surface.default`, the cursor and the selection `accent.default` behind
`text.on-fill`, and the badge `accent.visited`. Its sixteen palette colours are the `terminal` roles. Tilix needs
all sixteen, and every sheet gives them: a role the sheet leaves out takes its fallback (a bright colour its
normal colour, a normal colour a text, status or accent role), so the file is always valid JSON with sixteen
colours.

The `base16` target writes one scheme per scheme in the tinted-theming common scheme format (`system`,
`name`, `author`, `description`, `variant` and a `palette` of sixteen colours), as the
[builder spec](https://github.com/tinted-theming/home/blob/main/builder.md) version 0.11.2 and the
[styling guidelines](https://github.com/tinted-theming/home/blob/main/styling.md) version 0.4.2 describe it. The
colours are lower-case hex with a leading `#`, which the spec allows. This target is a first version: Halon has
no base16 port, so it was not moved from a style's build and is not proven against any build. Each slot reads
the role whose use matches the slot's use in the styling guidelines. The six hues are the `terminal` colours,
and every role it reads is core or falls back to one, so every sheet gives a complete scheme. Each colour is
drawn at full opacity over `surface.default` (`at 1 over surface.default`), so a translucent role is written as
the opaque colour it shows on the default surface and every slot is `#rrggbb`. A translucent `surface.default`
cannot be drawn over itself, and the build stops with an error.

| Slot | Guideline use | Role |
| --- | --- | --- |
| `base00` | Default background | `surface.default` |
| `base01` | Lighter background: status bars, the current line | `surface.secondary` |
| `base02` | Selection background | `surface.selected` |
| `base03` | Comments, invisibles | `text.tertiary` |
| `base04` | Dark foreground: status bars | `text.secondary` |
| `base05` | Default foreground | `text.body` |
| `base06` | Light foreground | `text.heading` |
| `base07` | Lightest foreground | `text.heading` |
| `base08` | Red: variables, deleted lines | `terminal.red` |
| `base09` | Orange: numbers, constants | `status.warning` |
| `base0A` | Yellow: classes, search matches | `terminal.yellow` |
| `base0B` | Green: strings, inserted lines | `terminal.green` |
| `base0C` | Cyan: escapes, regular expressions | `terminal.cyan` |
| `base0D` | Blue: functions, headings | `terminal.blue` |
| `base0E` | Magenta: keywords, changed lines | `terminal.magenta` |
| `base0F` | Dark red or brown: deprecated code | `terminal.red` |

The schema has no text stronger than the heading text and no dark red or brown, so `base07` repeats `base06`
and `base0F` repeats `base08`. The orange is the warning fill. `base00` to `base07` may not run in order of
brightness, for example where a style's secondary surface is darker than its default surface. For a sheet
without `terminal` colours, the yellow falls back to `status.warning`, so the orange and the yellow are the
same colour. The `author` is the release file's, or else `The authors of <style name>`; the
`description` is a literal around the style's and the scheme's names. The file has no `slug`, which is
optional: a builder makes one from the name.

The `cinnamon` target writes a whole Cinnamon theme. Cinnamon uses a theme's sheet in place of its own, so
a widget the theme does not style would be drawn with no style at all. Each `cinnamon.css` therefore starts
with Cinnamon's own stock sheet with its paint taken out, kept in the target as
[`stock/cinnamon-6.8.6.css`](templates/cinnamon/stock/): its selectors and geometry stay, and every colour,
shadow and gradient is gone, so a widget the style does not reach keeps Cinnamon's shape and takes no stock
colour. The style's own rules follow it. The manifest joins the three parts, a banner, the stripped sheet and
the rules, with its list form of `template`. The stripped sheet is Cinnamon's text, under Cinnamon's licence,
GPL-2.0-or-later, so every theme this target writes is under that licence too, which its `outputLicense`
states. The panel, tooltips, notifications and OSDs read the `shell` roles, which are optional with no
default: a sheet without them leaves those lines out, and those surfaces take no colour. The images are the
stock sheet's own file names (`checkbox.svg`, `toggle-on.svg`, `close.svg` and so on), so the stock rules that
name them draw the style's images. The theme folder's `index.theme` is written by the `gtk` target; built
into the same folder, the two targets write no file in common and give a whole theme.

The `gtk` target writes a whole GTK theme the same way. GTK uses a named theme's sheet in place of its own,
so each scheme's entry files (`gtk-3.0/gtk.css` and `gtk-4.0/gtk.css`) import, first, GTK's own theme sheet with
its paint taken out, kept in the target as [`stock/`](templates/gtk/stock/): GTK 3.24.52's Adwaita sheets and
GTK 4.22.4's Default sheets, light and dark, written to `shared/base/` as `adwaita3-<scheme>.css` and
`default4-<scheme>.css` after a banner. The base sheets are GTK's text, under GTK's licence,
LGPL-2.1-or-later, and the target's `outputLicense` states it for everything it writes. After the base, the
entry files import the scheme's colours (`shared/_tokens-<scheme>.css`), the widget rules
(`shared/_components.css`), the indicator glyphs of checks and radios (`shared/_icons-<scheme>.css` and the
images in `shared/icons/`, drawn in `text.on-fill`), and per toolkit `shared/_gtk3-metrics.css` (GTK 3's style
properties and focus ring width) or `shared/_adwaita-map.css` (libadwaita's named colours, each set from a
role) and `shared/_gtk4-focus.css` (GTK 4's focus ring width). GTK has no variables, so the colours are GTK
named colours, one per role, named `theme-` and the role path with dashes, such as `@theme-surface-default`,
which the rules and the libadwaita map read; GTK's own named colours (`theme_bg_color`, `wm_title` and so
on) are set from them in `_components.css`. GTK 3 CSS cannot look up a size, so the sizes that are roles are
written into the rules as values. `gtk-dark.css`, which GTK loads when an application or the desktop asks
for a dark theme, imports the dark scheme's files. Each theme folder stands alone: it holds its own copy of
every file its entry files import, and imports nothing from another folder. The dark folder holds the dark
scheme's files only. The light folder holds `gtk-dark.css` and the dark scheme's files only when the dark
scheme is being built, so a build of the light scheme alone, or of a sheet with no dark scheme, is a whole
theme that names no file it does not hold. The optional `shell` and `syntax` colours are left out when the sheet has none; no
rule reads them. The sizes particular to one widget (scroll bar, progress bar, switch and slider handles,
paddings, shadow offsets), the opacities of disabled and dimmed widgets and the alpha of tinted fills and of
libadwaita's shades are literals in the templates.

The Steam templates name Steam's classes by the content hashes of one Steam client build. When Steam rebuilds
its client, those hashes move and the templates need updating.

## Stripped stock sheets

A target that starts from a program's own sheet keeps a stripped copy of it in its folder, one per version
of the program it supports, under the program's licence. The copy is made by a maintainers' tool, not by the
engine, and is re-made when the program changes its sheet:

```sh
node tools/strip-stock-css.mjs --rules templates/cinnamon/stock/strip.json --version 6.8.6 \
  --out templates/cinnamon/stock/cinnamon-6.8.6.css <path to Cinnamon's share/cinnamon/theme/cinnamon.css>
```

GTK keeps its theme sheets in its library's resources, not as files. The `gtk` target's sheets were made from
the four that Halon extracted from GTK 3.24.52 and GTK 4.22.4, which equal byte for byte the resources
`/org/gtk/libgtk/theme/Adwaita/gtk-contained.css` and `gtk-contained-dark.css` of GTK 3.24.52 (and that
version's `gtk/theme/Adwaita/` files in GTK's repository) and `/org/gtk/libgtk/theme/Default/Default-light.css`
and `Default-dark.css` of GTK 4.22.4. `--file` names the resource in the header:

```sh
node tools/strip-stock-css.mjs --rules templates/gtk/stock/strip.json --version 4.22.4 \
  --file "resource /org/gtk/libgtk/theme/Default/Default-light.css" \
  --out templates/gtk/stock/gtk-4.22.4-light.css <path to the extracted Default-light.css>
```

The rules file names the program, the file and its licence, and lists what to strip, in this order: whether
comments go (`comments`), the at-rules removed whole (`atRules`, such as GTK's `@define-color`), the
properties removed whole (`remove`), how the `background` shorthand keeps only its image (`background`, with
the image functions it keeps in `images` and, for GTK, the functions that paint in `painted`), the
declarations that name an image the target does not ship (`dropUrls`), the shorthands kept without their
colour literals (`colourless`), and the border shorthands reduced to their width (`borders`). The tool fails,
listing the values, when a colour literal survives in a declaration's value. It writes the stripped sheet
after a header of template comments, which name the program, its version and its licence and write nothing.
A new version gets a new file; the manifest names the one it uses.

## Tests

```sh
npm test
```

runs `node --test`. The tests cover the reader, each filter, the error cases, the command, fallbacks and
defaults, a build of each target from a sheet that gives only the core roles, the stock sheet tool, and
snapshots.

The snapshot tests build every target from two fixture sheets, the Halon style's
([`tests/fixtures/halon/`](tests/fixtures/halon/)) and the schema's white-blue example
([`tests/fixtures/schema-examples/`](tests/fixtures/schema-examples/)), and fail on any difference from the
files kept under each fixture's `expected/` folder. The targets that read release values are also built from
the Halon sheet with its release file, `halon.release.json`, into `expected-release/`. When a change is meant to change what a target writes,
rewrite the snapshots with

```sh
node tests/update-snapshots.mjs
```

and read their diff before committing it with the change.

## How this is built

The decisions behind the design, with what was turned down, are in [docs/decisions.md](docs/decisions.md).

This project is written with the help of AI coding tools, under the direction of its maintainer, and is checked
by tests. Commits say so in an `Assisted-by:` trailer.

## Licence

The generator is under the [Mozilla Public License 2.0](LICENSE). The templates in [`templates/`](templates/),
whose text ends up inside the themes the generator writes, are under the [MIT licence](templates/LICENSE), so a
generated theme carries no conditions from this project. The exception is the stripped stock sheets, such as
[`templates/cinnamon/stock/`](templates/cinnamon/stock/) and [`templates/gtk/stock/`](templates/gtk/stock/): each is a program's own sheet, changed, and stays
under that program's licence, as the `NOTICE` beside it says, and so does every theme built from it. The tool
in [`tools/`](tools/) is under the MPL-2.0 with the engine. The role lists in [`roles/`](roles/) are copies
from the schema repository, under its MIT licence. The files in `tests/fixtures/` are test data under
their own licences; each folder's README names it.
