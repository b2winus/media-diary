# Changelog

## 0.4.1

- Changing the interface language now also renames the ribbon icon everywhere it appears: on hover, in its right-click menu, and in the ribbon settings. The icon keeps a language-neutral ID, so its place in your ribbon stays put.
- The views command is now "Create or refresh". Running it again, or changing the language, rewrites Media Diary's five views and column names in the current language and renames the file to match. Views, formulas, and properties you added yourself are kept.
- Year in review finds a recap made in the other language, updates its title and file name, and keeps your own text.
- Daily notes keep using a Media Diary section made in the other language instead of starting a second one.
- When you switch languages, type folders that already exist under the old language's name (for example 영화 or Movies) keep being used for new notes.
- Restored the GitHub release workflow and `.gitignore`, which were missing from the repository.

## 0.4.0

- New command: Create Media Diary views (Bases). Makes a base with five views: This year, Top rated, Want to, In progress, and a gallery by type.
- New command: Create year in review. Recap note with counts by type, average rating, best of the year, five-star titles, rating and monthly charts, top genres, revisits, and one-line reviews. Running it again refreshes only the generated part.
- Daily notes (off by default): saving a rating with a date adds or updates a line in that day's daily note, using Obsidian's Daily notes folder, format, and template.
- Notes now keep `last_watched`, the latest viewing date, for sorting. Older notes get it the first time you create the views.

## 0.2.4

- Fixed album search returning nothing. The default store was Korea, and the Korean iTunes store doesn't sell music, so every album search came back empty. Album search now uses the US store by default; existing settings move there automatically. Korean artists and songs are still found when you search in Korean.
- Albums can now be found by song title and artist name as well as album title. Song matches show the song (♪) in the results and create a note for the album it's on.
- The music store setting is now a list of stores that sell music: US, Japan, UK, Canada, Australia.
- Album details fill in the label and release date from the album itself.

## 0.2.3

- Rating window: the stars no longer shift sideways while you move over them. The value beside them now reads "4.5 / 5" in a fixed-width space.

## 0.2.2

- Fixed the out-of-date `package-lock.json` so `npm ci` and the build verification succeed.
- The lint tools moved to `tools/lint` with their own install, so the plugin build only installs what it needs.

## 0.2.1

- Code fixes from the Obsidian plugin review: no callbacks return values where none are expected, one unnecessary type assertion removed, and safer handling of TMDB IDs.
- Added lint checks matching the community plugin review.

## 0.2.0

- Rating window: new fields for words to keep (a favorite line, quote, or lyric, with its source) and a free memo. They go into the note's Quotes (Lyrics & lines for albums) and Memo sections, and stack up each time you add more.
- New command: Add a quote or memo to the current note.
- Ratings are also saved as stars (`stars: ★★★★½`) next to the numeric `my_rating`, and the window shows the stars as you choose.
- Default templates gain Quotes and Memo sections. Older notes get the sections added at the end when needed.
- Ctrl/Cmd + Enter saves the rating window.

## 0.1.1

- Interface language setting (English, Korean, or follow Obsidian) now applies right away, including command names and the ribbon icon. No restart needed.
- The 'Follow Obsidian' option shows which language it currently means.

## 0.1.0

- First release: search movies and series (TMDB), anime, webtoons, and manga (AniList), and albums (Apple Music) and create diary notes.
- Korean, English, and original titles saved together; Korean works listed first when searching in Korean.
- Rating window: 5 stars in half steps, status, one-line review, viewing date log.
- Editable templates for video, comics, and music; empty lines are left out.
- Fill an existing note's properties without touching your rating or review.
- Korean and English interface.
