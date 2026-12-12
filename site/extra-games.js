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
    // Our own web version, built from the mod files (port by Jerry).
    id: 'fnf-bikini-horrors-web',
    title: 'FNF Bikini Horrors V4 (Full Mod)',
    cat: 'Music & FNF',
    src: 'local',
    url: 'projects/bikini-horrors/',
    img: 'site/assets/thumbs/fnf-bikini-horrors-v4.jpg',
  },
  {
    // Frickbears 3 (with the 4 Layers Down update), web port by Reeyuki.
    // The game is about 1.7 GB, too big for this site, so it plays from Jerry's copy (J3rry121/frickbears3port),
    // which loads its big files from GitHub raw so it works where Reeyuki's page or jsDelivr is blocked.
    id: 'frickbears-3',
    title: 'Frickbears 3',
    cat: 'Horror',
    src: 'embed',
    url: 'https://j3rry121.github.io/frickbears3port/',
    img: 'site/assets/thumbs/frickbears-3.jpg',
  },
];

// GAME OF THE YEAR: the big featured box on the Home page. Put game ids here; with more than one,
// the box slides between them (arrows on each side, dots underneath).
window.GAME_OF_THE_YEAR = ['fnf-bikini-horrors-web', 'frickbears-3'];

// Old game ids that now point to another game, so old links, favorites and recents keep working.
window.GAME_ALIASES = { 'fnf-bikini-horrors-v4': 'fnf-bikini-horrors-web' };
