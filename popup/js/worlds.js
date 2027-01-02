/* World definitions for Charly's Pop-Up Boek
 * Flagship v1 world: De Boerderij (12 discoverable animals + interactive props + Charly)
 * Shelf preview worlds: De Savanne, De Oceaan, Het Bos (ready for expansion!) */
'use strict';

const POPUP_WORLDS = [
  {
    id: 'boerderij',
    playable: true,
    title: 'De Boerderij',
    coverGradient: 'linear-gradient(155deg, #7cc257 0%, #4e8d44 100%)',
    coverMainImg: 'img/w_koe.webp',
    coverSubImg: 'img/w_schuur.webp',
    totalDiscoverable: 12,
    // Standees positioned in % across the open book spread (x: 0..100, y: 0..100 where larger y = closer to viewer)
    props: [
      { id: 'molen', kind: 'windmill', x: 14, y: 26, w: 15, label: 'Molen', soundText: 'Woesj!', sfx: 'windmill' },
      { id: 'schuur', kind: 'prop', img: 'img/w_schuur.webp', x: 34, y: 25, w: 19, label: 'Schuur', word: 'schuur', soundText: 'Krak!', sfx: 'barn' },
      { id: 'boom1', kind: 'prop', img: 'img/w_boom.webp', x: 84, y: 27, w: 18, label: 'Boom', word: 'boom', soundText: 'Ritsel!', sfx: 'rustle' },
      { id: 'boom2', kind: 'prop', img: 'img/w_boom.webp', x: 64, y: 22, w: 13, label: 'Boom', word: 'boom', soundText: 'Ritsel!', sfx: 'rustle' },
      { id: 'tractor', kind: 'prop', img: 'img/w_tractor.webp', x: 20, y: 46, w: 13, label: 'Tractor', word: 'tractor', soundText: 'Toet toet!', sfx: 'tractor' },
      { id: 'vlinder', kind: 'prop', img: 'img/w_vlinder.webp', x: 56, y: 36, w: 7.5, label: 'Vlinder', word: 'vlinder', soundText: 'Fladder!', sfx: 'chime', extraClass: 'flutter-idle' },
    ],
    animals: [
      { id: 'koe', name: 'Koe', word: 'koe', soundText: 'Boe!', sfx: 'cow', img: 'img/w_koe.webp', x: 13, y: 69, w: 14.5 },
      { id: 'paard', name: 'Paard', word: 'paard', soundText: 'Hinnik!', sfx: 'horse', img: 'img/w_paard.webp', x: 29, y: 55, w: 13.5 },
      { id: 'schaap', name: 'Schaap', word: 'schaap', soundText: 'Bèèè!', sfx: 'sheep', kind: 'sheep', img: 'img/sheep_body.webp', x: 43, y: 44, w: 11.5 },
      { id: 'big', name: 'Big', word: 'big', soundText: 'Knor knor!', sfx: 'pig', img: 'img/w_big.webp', x: 28, y: 82, w: 11 },
      { id: 'kat', name: 'Kat', word: 'kat', soundText: 'Miauw!', sfx: 'cat', img: 'img/w_kat.webp', x: 42, y: 66, w: 9.5 },
      { id: 'kip', name: 'Kip', word: 'kip', soundText: 'Tok tok!', sfx: 'chicken', img: 'img/w_kip.webp', x: 55, y: 54, w: 9.5 },
      { id: 'geit', name: 'Geit', word: 'geit', soundText: 'Mèèè!', sfx: 'goat', img: 'img/w_geit.webp', x: 67, y: 41, w: 11 },
      { id: 'ezel', name: 'Ezel', word: 'ezel', soundText: 'I-aa!', sfx: 'donkey', img: 'img/w_ezel.webp', x: 76, y: 56, w: 12.5 },
      { id: 'eend', name: 'Eend', word: 'eend', soundText: 'Kwak kwak!', sfx: 'duck', img: 'img/w_eend.webp', x: 68, y: 74, w: 10.5, extraClass: 'float-idle' },
      { id: 'kikker', name: 'Kikker', word: 'kikker', soundText: 'Kwaak!', sfx: 'frog', img: 'img/w_kikker.webp', x: 82, y: 80, w: 9.2, extraClass: 'float-idle' },
      { id: 'konijn', name: 'Konijn', word: 'konijn', soundText: 'Kiekeboe!', sfx: 'bunny', kind: 'peekaboo', img: 'img/w_konijn.webp', x: 91, y: 64, w: 11.5 },
      { id: 'uil', name: 'Uil', word: 'uil', soundText: 'Oehoe!', sfx: 'owl', img: 'img/w_uil.webp', x: 86, y: 31, w: 8.8 },
    ],
    charly: { x: 47.5, y: 82, w: 15.5 },
  },
  {
    id: 'savanne',
    playable: false,
    title: 'De Savanne',
    coverGradient: 'linear-gradient(155deg, #f3b552 0%, #d47c34 100%)',
    coverMainImg: 'img/w_olifant.webp',
    coverSubImg: 'img/w_giraf.webp',
    totalDiscoverable: 10,
  },
  {
    id: 'oceaan',
    playable: false,
    title: 'De Oceaan',
    coverGradient: 'linear-gradient(155deg, #56b7e6 0%, #2a78b5 100%)',
    coverMainImg: 'img/w_walvis.webp',
    coverSubImg: 'img/w_dolfijn.webp',
    totalDiscoverable: 10,
  },
  {
    id: 'bos',
    playable: false,
    title: 'Het Bos',
    coverGradient: 'linear-gradient(155deg, #689f63 0%, #3b6b49 100%)',
    coverMainImg: 'img/w_vos.webp',
    coverSubImg: 'img/w_uil.webp',
    totalDiscoverable: 10,
  },
];
