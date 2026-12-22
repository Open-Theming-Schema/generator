# Decisions

Decisions about how the generator is built, with the reason for each and what was turned down. The rules a
sheet must follow are in the schema's specification, not here. How to use the generator is in the
[README](../README.md).

## A target is a folder of text templates

A target is one program the generator can theme. It is a folder with a manifest, `target.json`, and templates
written in the target's own language with placeholders for roles. The generator supplies a small fixed set of
filters. A template cannot run code.

- A template reads like the file it produces, so a theme author can read and change one.
- A target written by someone else is data. Using it runs nobody's code.
- Which role each widget takes is written in one place for each target.

Turned down: a target as a script, because using one means running its code and each target then does things
its own way. Plain Mustache, because it has no functions, so every worked-out value would be computed elsewhere
and handed in under a made-up name.

A new filter is added when a target cannot be written without it. Filters marked PROVISIONAL in the README are
still open to change.

## The engine is JavaScript on Node, with no dependencies

The engine reads a sheet and a target folder and writes the theme files. Templates and targets do not depend on
this choice, so the engine can be rewritten later without touching them.

Turned down: Rust, because nothing would be shared with the schema's own tests, which are JavaScript. Nix alone,
because the generator would then work only for people who use Nix.

## The generator owns the shape of a target

A template holds more than values. It also says how a widget is built: that a selected navigation row is a
raised card, that a scroll bar is a thin rounded thumb. That is the shape. Each target has one shape, held in
this repository. A style supplies only its sheet.

- One sheet gives every target.
- A difference that a second style needs is first looked at as a missing role in the schema.
- A style that needs a shape of its own ships its own target folder and points the generator at it. A target is
  only a folder, so nothing more had to be built for that.

Turned down: each style bringing its own templates, because nothing would be shared. Overrides of parts of a
template, because they are a second mechanism to keep stable and they break quietly when a template changes.

## A target reads schema roles and the vendor tokens its manifest declares

A target reads schema roles, and the vendor tokens of its own program that its manifest declares, in the
`vendor` field of `target.json`. Each declared token has a schema role as its fallback, in the form the schema
uses for an optional role: a `$type`, a `fallback` and a `description`. The engine resolves it as it resolves
an optional role. It refuses a template that reads any other token, such as a style's own token or another
program's vendor token, a fallback that is not a schema role of the same type, and a sheet's value of another
type than the declared one. Tests check each of these.

Turned down: an "or else" form in templates, because the fallback would be repeated at each use, and the
tokens a style can set would be listed nowhere. A token file of the target's that the sheet overrides,
because it is a second fallback mechanism beside the schema's.

## Release facts are kept in a release file beside the sheet

Facts about a style's release, such as its author, an add-on id or a version, are not colours or metrics, so
they are not schema roles. A style keeps them in a release file beside its sheet, read by the generator only.
The sheet and the schema do not change. A target's manifest names the release values it reads and their
generic values, used when the release file gives none.

Turned down: the facts as metadata in the sheet. A command-line option per value.

## How a role is resolved

A role is looked up in this order:

1. The sheet's own value.
2. The role's fallback, as the schema's role list states it, followed until a value is found.
3. The generator's shared default, in `templates/defaults.json`.

If none gives a value, the build stops with an error that names the template, the line and the placeholder.

An alias in the sheet to a role the sheet leaves out is resolved in the same order, so a template and an
alias always get the same value for a role.

There is one set of defaults for every target, so two targets cannot disagree about a missing size. The
defaults cover sizes, text sizes and font lists. No colour has a default: a colour the sheet does not give and
that has no fallback is left out, and a line that needs it is written with the optional form `{{ path? }}`.

## A program's stripped stock sheet is kept in its target

Some themes are a program's own stock sheet with rules laid over it. Such a target keeps the stock sheet in its
folder, stripped of its paint (colours, shadows, gradients), with its selectors and geometry left. There is
one stripped sheet per version of the program the target supports, named after the version, and the manifest
names it as the first part of the output. Each stays under the program's own licence, stated in its header
and in a notice file beside it, and the target's `outputLicense` is that licence.

A maintainers' tool outside the targets, `tools/strip-stock-css.mjs`, makes the stripped sheet from the
program's file, with a list of what to strip kept beside the target. It is re-run when the program changes
its sheet. The engine does no stripping, and a target still runs no code.

- Nobody building a theme has to find a stock file, and the engine stays small.
- The built theme carries the stock sheet's text either way, so its licence is the same as it would be with
  the sheet given as an input.
- The stripped sheet is a changed copy of the whole file, its selectors and geometry values unchanged, so it
  keeps the upstream licence. Its placeholder-free text is a template part like any other.

Turned down: the stock sheet as an input to the engine, with a stripping step built in, so each user would
build against the version they have installed; it is the largest addition the engine would have had. No
stripping, because the stock colours then show wherever the style's rules do not reach.

## A target is proven once, then kept as a snapshot

When a theme is moved here from a style's own build, the first step shows that the generator writes the same
files as that build, byte for byte, for that style's sheet. The result and the commit compared against are
recorded in the pull request. After that the output is kept as a snapshot under `tests/fixtures/`. A test fails
when the output changes, and the change is accepted on purpose by updating the snapshot in the same pull
request, where the difference shows in review.

The byte for byte comparison is not kept as a test, because it would forbid every later change to a template,
such as rewriting a comment or using a new role.

## The generator keeps a style's themes alike

A style's themes for different programs are kept from drifting apart by the generator itself: every value comes
from the one sheet, which role each widget takes is written once in each target's templates, and the snapshot
tests fail when the output changes. Whether a theme looks right is something the tests cannot tell, so
screenshots of each target are the visual check. Turned down: a ban on literal values and a separate table of
which role each widget takes, as measures of their own, because the generator already does what they would.

## Variables a theme declares are named after roles

Where a target declares CSS variables of its own, they are named `--theme-<role path with dashes>`, for
example `--theme-surface-default`. Where the program dictates the variable names a theme must set, the target
keeps the program's names and sets them from roles.

## A theme folder stands alone

Where a target writes a theme folder per scheme, as `gtk` and `cinnamon` do, each folder holds its own copy of
the files it uses and imports nothing from another folder. A dark variant, the dark folder and files such as
`gtk-dark.css` that import dark files, is written only when the dark scheme is being built, so a build of one
scheme is a whole theme.

## Licences

The engine is under MPL-2.0. The templates are under MIT, because their text ends up inside the themes the
generator writes. The starting templates were the Halon style's own themes; their author contributed that text
under MIT. The exception is the stripped stock sheets: each is a program's own text and stays under the
program's licence, as its notice file says, and so do the themes built from it. Halon's sheet, used here as a
test fixture, stays under Halon's licence, and its folder says so. No other third-party file, such as a font
or an icon, is copied into this repository.

## Order of targets

Done: `qt`, `steam`, `lightdm`, `trilium`, `lmms`, `firefox`, `vscode`, `tilix` (a terminal colour scheme),
`base16` (a first version, written from the base16 styling guidelines, as Halon has no base16 port to prove it
against; its six hues are the `terminal` colours),
`cinnamon` (the first target with a stripped stock sheet), `gtk` (the other target that starts from stock
sheets; it reuses the stripping tool with a list of its own). The targets this order planned are all done.
The simple targets came first so the way stock sheets are handled was settled after the engine had seen more
targets.
