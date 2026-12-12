# Jerry's School Projects (Jerry's Unblocked School Game Website)

A paper-notebook themed game site (inspired by the Fundamental Paper Education vibe) that runs on GitHub Pages.

- `index.html` is the game list, `play.html` runs a game.
- Games in `projects/` load straight from this site. Games from the
  [Offline-HTML-Games-Pack](https://github.com/J3rry121/Offline-HTML-Games-Pack) repo download on demand and are cached after the first play.
- **Background picture:** put it at `site/assets/background.jpg` (see `site/assets/README.md`). A logo can go at `site/assets/logo.png`.
- Game list lives in `site/games.js`. `site/tools/make_game_list.py` rebuilds it from both repos.
- **Banner pictures** (the rotating slideshow on Home) are listed in `index.html` (`HERO_IMAGES`) and live in `site/assets/`.
- **Sidebar:** Home, Games, Settings. Add a page by adding a line to the `SIDEBAR` list at the top of `site/app.js`.
- **Profiles:** the Profile page makes profiles saved in this browser (name, icon or photo, stats, own favorites/recents/settings). Save backup / Load backup moves a profile to another computer. Optional password (salted hash) with a lock screen, Lock now, and auto-lock.
- **Settings:** tab disguise, panic key (default `~`) and where it sends you, games per row, background on/off, clear favorites/recents, open in about:blank (or always), ask before closing the tab, custom tab disguise, chalkboard (dark) theme, pen color, less motion, open in new tab, private mode, home page sections, reset settings.
- The old homepage is kept at `classic.html`.

---

# 3kh0.github.io

![GitHub issues](https://img.shields.io/github/issues/3kh0/3kh0.github.io?logo=github&style=flat-square) 
![GitHub pull requests](https://img.shields.io/github/issues-pr/3kh0/3kh0.github.io?label=Pull%20requests&logo=github&style=flat-square) 
![GitHub](https://img.shields.io/github/license/3kh0/3kh0.github.io?label=Licence&logo=github&style=flat-square) 
![GitHub repo size](https://img.shields.io/github/repo-size/3kh0/3kh0.github.io?label=Repo%20size&logo=github&style=flat-square)

This repo hosts my website. It is a revamp to the old one that can be found [here](https://github.com/3kh0/website-v1). Take a look around!

You can view the actual site with this link: [3kh0.github.io](https://3kh0.github.io)


## Cloning

You can clone this repo with this handy URL:
```
https://github.com/3kh0/3kh0.github.io.git
```
or, [download the repo](https://github.com/3kh0/3kh0.github.io/archive/refs/heads/main.zip)

## Contributing

There are many ways to can help this project!

- Give this repo a nice little :star:!
- You can checkout the [issues](https://github.com/3kh0/3kh0.github.io/issues) tab and look for the `help wanted` label or take a look in the [pull request](https://github.com/3kh0/3kh0.github.io/pulls) tab to see if you can add your own review! 
- If you have a game that you can add, please take a look at the guide on how to do that: [Click here](https://github.com/3kh0/3kh0.github.io/wiki/Guide:-Adding-games)

## Structure

`index.html`: Main page<br>
`comments.html`: Comments page<br>
`404.html`: 404 page<br>
`/projects`: Where all of the projects are hosted<br>
`/dump`: Mostly just random pages that dont fit anywhere else<br>
`/css`: CSS files<br>
`/js`: JS files<br>
`/img`: Photo assets<br>
`/.github`: Files for GitHub<br>

## License

© Echo, 2022. Unauthorized use and/or duplication of this material without permission from Echo is strictly prohibited. Excerpts and links may be used, provided that clear credit is given with a link to the original content.

This code is licensed under the [Apache-2.0 License](https://github.com/3kh0/3kh0.github.io/blob/main/LICENSE.md). I ask you that you do not copy the code in the repo what-so-ever, I take time to build this and I do not need another person just yoinking all of my games for there site. If you have any questions please open a issue!
