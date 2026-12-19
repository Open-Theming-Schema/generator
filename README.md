# Open Theming Schema generator

Turns a token sheet written to the [Open Theming Schema](https://github.com/Open-Theming-Schema/schema) into
themes for desktop toolkits and programs.

**Status: not started.** This repository holds no working code yet.

## What it will do

- Read any token sheet that follows the schema: colours, and the metrics a sheet may carry.
- Write a restyled theme for the programs where a palette is not enough, such as GTK, Qt and icon themes.
- Write a base16 scheme from the same sheet, so that [Stylix](https://github.com/nix-community/stylix) and other
  base16 tools can theme every program this generator has no port for.

It is one implementation of the schema, not a part of it. A program can read token sheets without this
generator.

## How this is built

This project is written with the help of AI coding tools, under the direction of its maintainer, and is checked
by tests. Commits say so in an `Assisted-by:` trailer.

## Licence

The generator is under the [Mozilla Public License 2.0](LICENSE). The templates in [`templates/`](templates/),
whose text ends up inside the themes the generator writes, are under the [MIT licence](templates/LICENSE), so a
generated theme carries no conditions from this project.
