# Jerry's School Projects

A paper-notebook themed game site (inspired by the Fundamental Paper Education vibe) that runs on GitHub Pages.

- `index.html` is the whole site (Home, Projects, Profile, Settings). The address bar stays on the home link; `play.html` only redirects old links.
- Games in `projects/` load straight from this site. Games from the
  [Offline-HTML-Games-Pack](https://github.com/J3rry121/Offline-HTML-Games-Pack) repo download on demand and are cached after the first play.
- **Background picture:** put it at `site/assets/background.jpg` (see `site/assets/README.md`). A logo can go at `site/assets/logo.png`.
- **Project list:** `site/games.js` is built by `site/tools/make_game_list.py`. Hand-added entries go in `site/extra-games.js`.
- **Banner pictures** (the rotating slideshow on Home) are listed in `index.html` (`HERO_IMAGES`) and live in `site/assets/`.
- **Sidebar:** add a page by adding a line to the `SIDEBAR` list at the top of `site/app.js`.
- **Profiles:** saved in this browser (name, icon or photo, stats, own favorites/recents/settings), with a sign-in screen, optional password, and backup/load.
- **Settings:** projects per row, background on/off, theme and pen color, less motion, open in new tab, private mode, home page sections, reset.

Based on a fork of 3kh0.github.io. See `LICENSE.md`.
