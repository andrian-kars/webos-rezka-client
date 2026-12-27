# Roadmap

Features are modelled on [rezkatv-public](https://github.com/atlet99/rezkatv-public) (version 1.1.29). It is a reference for what to build; the code here is our own. Every site page named below was checked on hdrezka-home.tv in December 2026.

Each step is one release and is done when it has tests, both languages and a check on the TV.

| Step | Feature | Size | Status |
| --- | --- | --- | --- |
| 0 | Up-to-date packages | Small | Done |
| 1 | Genres and sorting | Small | Built in 0.3.0, works on the TV |
| 2 | Best of the year, and new rows on Home | Small | Built in 0.4.0, TV check left |
| 3 | Collections | Medium | Built in 0.5.0, works on the TV |
| 4 | Player settings | Medium | Built in 0.6.0, works on the TV except subtitles (check 0.7.2) |
| 5 | Settings screen | Medium | Built in 0.7.0, works on the TV |
| 6 | Better search | Medium | Built in 0.8.1, works on the TV with demo data; site check left |
| 7 | Series schedule and bookmark lists | Medium | Built in 0.9.0, site and TV check left |
| 8 | Comments | Medium | Built in 0.10.0, site and TV check left |
| 9 | Releases and updates | Medium | Built in 0.11.0; the repository is still private |
| 10 | Older TVs | Large | Built in 0.12.1; works in Chrome 68 and 79 on GitHub, not tried on an older TV |
| 11 | Full lists, no Russian titles | Medium | Built in 0.13.0, site and TV check left |
| 12 | A finer TV layout | Medium | Built in 0.14.0, TV check left |
| 13 | No Russian text | Medium | Built in 0.15.0, TV check left |

## Steps

### 1. Genres and sorting

Films, Series, Cartoons and Anime get a genre list and four orders: Recently added, Popular, Watching now and Coming soon. The site serves these as `/films/action/` and `?filter=popular|watching|soon`.

### 2. Best of the year, and new rows on Home

A Best mode with genre and year (`/films/best/action/2024/`), and Home rows for Watching now and Coming soon.

### 3. Collections

A menu entry with the site's themed lists, such as Netflix series or Disney films (`/collections/`, 36 per page). Opening one shows its titles in the usual grid.

### 4. Player settings

Playback speed, seek step, subtitle size and position, and a switch for automatic next episode. Speed needs a check on the TV first, as some webOS versions handle it poorly.

### 5. Settings screen

One place for language, default quality, clock, cards per row and the mirror, with a check of which mirrors respond. It takes over the language and mirror controls now on the profile page.

### 6. Better search

Suggestions while typing, and filters by type, genre and year. The site's search has no filters, so the app filters the results it has loaded.

### 7. Series schedule and bookmark lists

New episodes of bookmarked series in one place, and creating, renaming and deleting bookmark lists. The site's home page lists a week of new episodes, so one screen needs only a few requests.

### 8. Comments

Comments on film and series pages, hidden until opened because they can contain spoilers.

### 9. Releases and updates

Build and test on GitHub, publish the IPK with each release, tell the user in the app when a new version exists, and offer the app through Homebrew Channel. The repository must be public for the last two.

### 10. Older TVs

A second IPK for webOS 5 to 23, from the same source: older browsers (Chrome 68 and later) and an older Node.js (8 and later). webOS 3 and 4 would need a separate app, so they are not planned.

### 11. Full lists, no Russian titles

Each row on Home opens in full, lists hold up to 1000 titles, and a person's page shows all their titles at once. Russian and Soviet titles are left out, except from the viewer's own bookmarks and Continue watching. A list says when it has ended, and when several pages in a row had only hidden titles it offers to look further.

Posters had ratings looked up one title at a time, and Best was put in IMDb's order, from 0.13.0 to 0.14.0. Both were taken out, as they cost a request for each poster and could get the viewer's address blocked.

### 12. A finer TV layout

The menu shows only icons while you browse and opens over the page when it has the focus or the pointer; Right from it goes back to where you were. The poster in focus comes forward and tints the backdrop, which the title's page does too. A rating that comes with a list is coloured by score. A title without a poster gets a card of its own colour with its name and year, posters fade in as they load, and a title too long for its card scrolls while it has the focus. On Home the row in focus always stops at the same place, and each row shows part of its next poster. The player says when the film or episode ends. On older TVs the backdrop is off until it is turned on in Settings.

### 13. No Russian text

Countries, genres, dates and episode numbers are translated by the app itself (`src/data/site-terms.json`). A title's official name and IMDb number come from Wikidata, a whole page of titles at a time, and the original poster by that number. Everything else is machine translated. All of it is kept on the TV, and none of it costs a request to the site.

The site's own Ukrainian side (`/ua/`) was tried in December 2026: only a title's own name and the page's labels are Ukrainian there, while lists and descriptions stay in Russian.

## Already here

Search, bookmarks, watched episodes, Continue watching, voiceovers, subtitles, quality selection, release schedule, Ukrainian and English, and Magic Remote support.

## Left out on purpose

- **Ignoring TLS errors and faking the host name:** they would let someone on the network read the account password.
- **Debug console:** webOS already has remote inspection for developers.
- **HDR:** the site's 4K files are 8-bit SDR, so there is nothing to play.
