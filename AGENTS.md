# Working on these connectors

This repo holds four connectors for the Tapestry iOS app by The Iconfactory. Each connector's source is a folder under `connectors/`; `scripts/build.sh` zips each folder into a `.tapestry` file in `dist/`.

## Ground rules

- **One connector per task.** Only change files in the `connectors/<name>/` folder the task is about. Changes to `scripts/`, `.github/` or another connector need to be asked for.
- **Never commit `.tapestry` files.** They're build output (`dist/` is ignored). To pick up a `.tapestry` file someone hands you, unzip it over the matching source folder and review the diff.
- **Run `scripts/build.sh <name>` after every change.** It must finish without errors.
- **Releasing a change:** increase the integer `version` in `plugin-config.json`, and add release notes to the connector's section of the root `README.md` (and to its own `README.md` if it keeps a changelog).

## Tapestry's JavaScript environment

`plugin.js` runs inside Tapestry, not in Node or a browser. There is no `require`, `import` or DOM, and Tapestry's `fetch` is its own, not the browser's (for example `await fetch(url).text()` or `.json()`). Use the globals Tapestry provides, as the existing code does: `Item`, `Identity`, `getItem`, `setItem`, plus `sendRequest`, `processResults` and `processError` where a connector uses the callback style. Before changing a connector, read its `plugin.js` and match the style it already uses; don't convert between styles unless asked.

- API reference: https://github.com/TheIconfactory/Tapestry/blob/main/Documentation/API.md
- Getting started: https://github.com/TheIconfactory/Tapestry/blob/main/Documentation/GettingStarted.md

Storage written with `setItem` is limited to about 100,000 characters per connector, so keep caches small and prune them.

`node --check` (run by the build script) only catches syntax errors. Behaviour has to be tested on a device: install the built `.tapestry` file from `dist/`, or from the `connectors` artifact on the GitHub Actions run.

## Connectors

| Folder | Output file | Source of posts | Archive layout |
|---|---|---|---|
| `fxtwitter` | `fxtwitter.tapestry` | FxTwitter API (`api.fxtwitter.com`) | files inside a folder named after the connector `id` |
| `narro` | `Narro.tapestry` | Narro RSS feed, enriched via FxTwitter | flat |
| `nitter` | `nitter.tapestry` | Nitter / XCancel RSS feeds | flat |
| `trumps-truth` | `TrumpsTruth.tapestry` | trumpstruth.org RSS feed | flat |

The output names and layouts are set in `scripts/build.sh` and match the files already published. Don't change them, or existing download links and installs break.
