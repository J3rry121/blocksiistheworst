// Games added by hand (web ports and embeds from other sites).
// To add one, copy a block below and change it:
//   id    - short name with no spaces (used in the link)
//   title - the name shown on the card
//   cat   - category (an existing one like "Music & FNF", or a new one)
//   src   - "embed" for a game on another website
//   url   - the game's embed link
//   img   - optional picture for the card (put it in site/assets/thumbs/)
window.EXTRA_GAMES = [
  {
    id: 'fnf-bikini-horrors-v4',
    title: 'FNF Bikini Horrors V4',
    cat: 'Music & FNF',
    src: 'embed',
    url: 'https://gamaverse.com/embed/fnf-bikini-horrors-v4/',
    img: 'site/assets/thumbs/fnf-bikini-horrors-v4.jpg',
  },
  {
    // Our own web version, built from the mod files (beta: song-specific effects still being added).
    id: 'fnf-bikini-horrors-web',
    title: 'FNF Bikini Horrors (Full Mod, Beta)',
    cat: 'Music & FNF',
    src: 'local',
    url: 'projects/bikini-horrors/',
    img: 'site/assets/thumbs/fnf-bikini-horrors-v4.jpg',
  },
];

// GAME OF THE YEAR: the big featured game on the Home page. Put any game's id here.
window.GAME_OF_THE_YEAR = 'fnf-bikini-horrors-v4';
