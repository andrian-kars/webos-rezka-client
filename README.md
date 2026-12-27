<p align="center">
  <img src="webos/large-icon.png" width="130" height="130" alt="Rezka Client">
</p>

<h1 align="center">Rezka Client for webOS TV</h1>

<p align="center">
  An unofficial HDRezka app for LG TVs. It runs on the TV alone: no computer or home server is needed.
</p>

<p align="center">
  <a href="https://github.com/andrian-kars/webos-rezka-client/releases/latest">Download the IPK</a>
  ·
  <a href="docs/ROADMAP.md">Roadmap</a>
  ·
  <a href="LICENSE">MIT License</a>
</p>

> This project is not affiliated with HDRezka or LG Electronics. It contains and distributes no films, series, posters, subtitles or accounts. You are responsible for checking that your use is legal where you live.

## Features

- Catalog by genre and order, the site's collections, search with suggestions and filters, and film and series pages with trailers, ratings, franchises and release schedules.
- The best films of all time by IMDb rating, as an order in Popular and Films. The list costs the site nothing; it is asked only for the film you open.
- Cast and directors, each with all their titles on one screen.
- No Russian or Soviet titles outside your own bookmarks and Continue watching.
- New episodes from the last week, of your own series or of all, and bookmark lists that you can create, rename and delete.
- Comments on film and series pages, closed until you open them, with spoilers hidden.
- Voiceover, season and episode selection before playback starts. The Ukrainian voiceovers and the original are listed; the others only for a title without a Ukrainian one.
- Quality up to 4K where the site and your account provide it. The site's files are SDR.
- Playback that goes on from where you stopped, also after the TV closed the app behind another one.
- A picture of any moment as you move along the timeline, where the site has them.
- A button for the next episode during the credits, and the time the film or episode ends.
- Subtitles with adjustable size and position, playback speed, screen formats, accelerating seek and automatic next episode.
- A TV layout: a menu of icons that opens when you reach it, a soft backdrop from the poster in focus, one bright mark for what has the focus, long titles that scroll, and Home rows that always stop at the same place.
- Control with arrows, OK and Back, or the Magic Remote pointer.
- Settings for language, mirror, default quality, cards per row, the backdrop and a clock.
- A notice when a new version is published.
- Everything in Ukrainian or English, although the site is in Russian: official titles where they are known, machine translation for the rest, and original posters instead of ones with Russian lettering where they can be found. Settings can turn this off.
- Works as a guest. Signing in adds bookmarks, watched episodes, Continue watching and Premium qualities.

## Screenshots

| Home | Search |
| --- | --- |
| ![Home](screenshots/home.png) | ![Search](screenshots/search.png) |

| Series page | Player |
| --- | --- |
| ![Series page](screenshots/details.png) | ![Player](screenshots/player.png) |

The screenshots show local demo data, from before the interface was translated.

## Install

1. Turn on Developer Mode on the TV and connect to it with [webOS Dev Manager](https://github.com/webosbrew/dev-manager-desktop) or the webOS CLI.
2. Download an IPK from [Releases](https://github.com/andrian-kars/webos-rezka-client/releases), or build it as described below. For webOS 24 and newer take the file that ends in `_all.ipk`; for webOS 5 to 23, `_webos5-23.ipk`.
3. Install it with webOS Dev Manager, or from the command line:

```sh
ares-install --device <DEVICE_NAME> io.github.andriankars.rezkaclient_<VERSION>_all.ipk
ares-launch --device <DEVICE_NAME> io.github.andriankars.rezkaclient
```

On a TV that has [Homebrew Channel](https://www.webosbrew.org/), you can instead add this repository in its settings, and it installs and updates the app:

```text
https://github.com/andrian-kars/webos-rezka-client/releases/latest/download/homebrew.json
```

To sign in with the computer's keyboard instead of the remote, run `npm run tv:signin <DEVICE_NAME>` in this repository (Node.js 22 or newer and the webOS CLI). The password goes only to the app on the TV.

Versions before 0.2.0 used another app ID, so the TV treats this as a new app: remove the old one and sign in again.

## Development

You need Node.js 20.19 or newer. The TV runs the service on an older Node.js, so code in `service/` must stay compatible with Node.js 16. The build for older TVs adds what Node.js 8 lacks: see `service/older-tv.cjs`, `src/older-tv.ts` and `scripts/older-css.mjs`.

```sh
npm ci
npm ci --ignore-scripts --omit=dev --prefix service
npm run dev
```

Open `http://127.0.0.1:5173`. It shows demo data only (login `demo@example.test`, password `demo-only`), and nothing is sent to the site. The first run needs Google Chrome, which makes a test video.

The site blocks the address behind automated requests, so nothing here contacts it unless asked: `npm run dev:live` does, and the tests cannot.

The app is React with Zustand stores. `src/app` has the frame of the screens and the routing, `src/features` one folder per feature, and `src/focus` moves the focus: the page marks its rows, lists and grids with `data-focus`, as described in `src/focus/groups.ts`.

| Command | What it does |
| --- | --- |
| `npm test` | Unit tests |
| `npm run lint` | ESLint and Prettier; `npm run format` formats the code |
| `npm run test:e2e` | Browser tests against the demo service, several at a time |
| `npx playwright test request-budget` | Counts what each action asks the site for, against a fake site, and fails if it is more than it should be. Part of `test:e2e`; `npm test` has a quick one for a whole episode |
| `npm run build` | Type check and build |
| `npm run package:ipk` | Build the IPK for webOS 24 and newer into `artifacts/` |
| `npm run package:older` | Build the IPK for webOS 5 to 23 into `artifacts/` |

### Releases

GitHub builds and tests every push to `main`. To publish a version, set it in `package.json`, `service/package.json` and `webos/appinfo.json` (and the two lock files), commit, and push a tag with the same number:

```sh
git tag v0.11.0
git push origin v0.11.0
```

The tag's build makes a release with the IPK and the files for Homebrew Channel.

## Privacy and security

- The password is held in memory only while signing in.
- Session cookies and watch positions stay on the TV, in the app's own storage, or in `.state/` during development.
- There is no telemetry, analytics or server of ours. Once a day the app asks GitHub for its latest version; Settings can turn that off.
- The IMDb list comes from a public file on GitHub that is made from IMDb's data, at most once a week and only when you open it.
- To translate, the app sends the site's titles, descriptions, names and comments that are on the screen to Google Translate, and titles with their years to Wikidata, and loads original posters from metahub.space. They see your IP address, but not your account or what you type. With "Translate from Russian" off in Settings none of them is contacted.
- The app contacts the chosen HDRezka mirror over HTTPS and the media and subtitle hosts it names. YouTube is loaded only when you open a trailer.
- Redirects, TLS, response sizes and subtitle addresses are checked, and private addresses are blocked.

## Limits

- The app never asks the site for a title's rating on its own, as that would take a request for each poster. Posters and the parts of a franchise show a rating only where the page already has one; a title's page shows all of them.
- A title's country comes from its card. Search suggestions and New episodes have no cards, so a Russian title can slip into them.
- Not every title has a known official name or original poster. Then the name is a machine translation, which can be literal, and the poster stays the site's. The translation service has no guarantee either: without it the site's own text is shown.
- The site has no public API, so changes to its pages or bot protection can break the app until it is updated.
- The site does not mark the credits, so the app takes them to be the last 5% of a film or episode, at most three minutes.
- Watch positions in seconds stay on one TV. Other devices only see what HDRezka itself stores: the current title and episode.
- The app is installed through Developer Mode and is not in the LG Content Store.

## Credits and license

Maintained by [andrian-kars](https://github.com/andrian-kars) and based on [webos-rezka-client](https://github.com/TMichaelan/webos-rezka-client) by TMichaelan. Released under the [MIT License](LICENSE); third-party notices are in [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt) and `webos/licenses/`.
