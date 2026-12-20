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

## A target reads schema roles only

A target does not read a style's own tokens or the tokens of a `vendor` group. A test fails if one does. A
target that reads a style's own token fails for every other sheet.

## How a role is resolved

A role is looked up in this order:

1. The sheet's own value.
2. The role's fallback, as the schema's role list states it, followed until a value is found.
3. The generator's shared default, in `templates/defaults.json`.

If none gives a value, the build stops with an error that names the template, the line and the placeholder.

There is one set of defaults for every target, so two targets cannot disagree about a missing size. The
defaults cover sizes, text sizes and font lists. No colour has a default: a colour the sheet does not give and
that has no fallback is left out, and a line that needs it is written with the optional form `{{ path? }}`.

## A program's stock sheet is an input, not a file kept here

Some themes are a program's own stock sheet with rules laid over it. Such a target names the stock sheet in its
manifest under `needs`, and the generator is given the path when it runs.

- This repository holds only its own templates.
- The output of such a target is a changed copy of the stock sheet and keeps that sheet's licence. The manifest
  states it in `outputLicense`.
- The theme follows the installed version of the program.

Turned down: keeping copies of stock sheets here, because the repository would mix licences and the copies go
stale. Writing those themes from nothing, because each is thousands of rules.

This is decided but not built yet. A target with a non-empty `needs` is refused for now.

## A target is proven once, then kept as a snapshot

When a theme is moved here from a style's own build, the first step shows that the generator writes the same
files as that build, byte for byte, for that style's sheet. The result and the commit compared against are
recorded in the pull request. After that the output is kept as a snapshot under `tests/fixtures/`. A test fails
when the output changes, and the change is accepted on purpose by updating the snapshot in the same pull
request, where the difference shows in review.

The byte for byte comparison is not kept as a test, because it would forbid every later change to a template,
such as rewriting a comment or using a new role.

## Variables a theme declares are named after roles

Where a target declares CSS variables of its own, they are named `--theme-<role path with dashes>`, for
example `--theme-surface-default`. Where the program dictates the variable names a theme must set, the target
keeps the program's names and sets them from roles.

## Licences

The engine is under MPL-2.0. The templates are under MIT, because their text ends up inside the themes the
generator writes. The starting templates were the Halon style's own themes; their author contributed that text
under MIT. Halon's sheet, used here as a test fixture, stays under Halon's licence, and its folder says so.
Third-party files, such as fonts, icons and a program's stock sheet, are not copied into this repository.

## Order of targets

Done: `qt`, `steam`, `lightdm`, `trilium`, `lmms`, `firefox`, `vscode`, `tilix` (a terminal colour scheme),
`base16` (written from the base16 styling guidelines, as Halon has no base16 port to prove it against).
Next: the two targets that need a stock sheet (Cinnamon and GTK). The
simple targets came first so the stock sheet input is designed after the engine has seen more targets.
