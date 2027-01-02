/* World & Spread definitions for Charly's Pop-Up Boek (v2 — True 3D Pop-Up Overhaul)
 * De Boerderij has 3 lush illustrated spreads with 4 HUGE, BOLD hero animals per spread (12 total),
 * layered scenery (hills, barn, windmill, oak trees, wooden fences, bushes), and live 2D Charly!
 * Coordinates are in book-spread 3D units:
 *   x: -5.4 (far left) .. +5.4 (far right), 0 = center spine
 *   z: -3.2 (back edge near sky) .. +3.2 (front edge near viewer)
 *   h: upright height in 3D world units (hero animals are BIG: 1.9 - 2.6 units tall!) */
'use strict';

const POPUP_WORLDS = [
  {
    id: 'boerderij',
    playable: true,
    title: 'De Boerderij',
    coverGradient: 'linear-gradient(155deg, #7cc257 0%, #46843d 100%)',
    coverMainImg: 'img/w_koe.webp',
    coverSubImg: 'img/w_schuur.webp',
    totalDiscoverable: 12,
    spreads: [
      {
        id: 'barn',
        title: 'Bij de Rode Schuur',
        groundImg: 'img/spread_barn.webp',
        charly: { x: 0.45, z: 2.05, h: 2.35 },
        props: [
          { id: 'schuur', kind: 'prop', img: 'img/w_schuur.webp', x: -2.45, z: -2.15, h: 3.15, label: 'Schuur', word: 'schuur', soundText: 'Krak!', sfx: 'barn' },
          { id: 'boom_b1', kind: 'prop', img: 'img/w_boom.webp', x: 3.65, z: -2.25, h: 3.05, label: 'Boom', word: 'boom', soundText: 'Ritsel!', sfx: 'rustle' },
          { id: 'hek_b1', kind: 'prop', img: 'img/w_hek.webp', x: 1.35, z: -2.35, h: 1.45, label: 'Hek', soundText: 'Klop!', sfx: 'barn' },
          { id: 'tractor', kind: 'prop', img: 'img/w_tractor.webp', x: -4.15, z: -0.65, h: 1.95, label: 'Tractor', word: 'tractor', soundText: 'Toet toet!', sfx: 'tractor' },
        ],
        animals: [
          { id: 'koe', name: 'Koe', word: 'koe', soundText: 'Boe!', sfx: 'cow', img: 'img/w_koe.webp', x: -2.15, z: 0.35, h: 2.55, anim: 'rock' },
          { id: 'paard', name: 'Paard', word: 'paard', soundText: 'Hinnik!', sfx: 'horse', img: 'img/w_paard.webp', x: 2.65, z: -0.25, h: 2.65, anim: 'rear' },
          { id: 'big', name: 'Big', word: 'big', soundText: 'Knor knor!', sfx: 'pig', img: 'img/w_big.webp', x: -3.25, z: 2.05, h: 1.95, anim: 'bounce' },
          { id: 'kat', name: 'Kat', word: 'kat', soundText: 'Miauw!', sfx: 'cat', img: 'img/w_kat.webp', x: 3.55, z: 1.85, h: 1.85, anim: 'hop' },
        ],
      },
      {
        id: 'meadow',
        title: 'In de Bloemwei',
        groundImg: 'img/spread_meadow.webp',
        charly: { x: -0.55, z: 2.05, h: 2.35 },
        props: [
          { id: 'molen', kind: 'windmill', x: -3.45, z: -2.1, h: 3.35, label: 'Molen', soundText: 'Woesj!', sfx: 'windmill' },
          { id: 'boom_m1', kind: 'prop', img: 'img/w_boom.webp', x: 3.75, z: -2.05, h: 3.15, label: 'Appelboom', word: 'boom', soundText: 'Plop!', sfx: 'rustle' },
          { id: 'hek_m1', kind: 'prop', img: 'img/w_hek.webp', x: 0.25, z: -2.35, h: 1.4, label: 'Hek', soundText: 'Klop!', sfx: 'barn' },
          { id: 'vlinder', kind: 'butterfly', img: 'img/w_vlinder.webp', x: -0.35, z: -0.95, h: 1.05, label: 'Vlinder', word: 'vlinder', soundText: 'Fladder!', sfx: 'chime' },
        ],
        animals: [
          { id: 'schaap', name: 'Schaap', word: 'schaap', soundText: 'Bèèè!', sfx: 'sheep', kind: 'sheep', img: 'img/sheep_body.webp', x: -2.75, z: 0.55, h: 2.25, anim: 'bounce' },
          { id: 'geit', name: 'Geit', word: 'geit', soundText: 'Mèèè!', sfx: 'goat', img: 'img/w_geit.webp', x: 1.55, z: -0.45, h: 2.25, anim: 'hop' },
          { id: 'ezel', name: 'Ezel', word: 'ezel', soundText: 'I-aa!', sfx: 'donkey', img: 'img/w_ezel.webp', x: 3.45, z: 0.9, h: 2.45, anim: 'rock' },
          { id: 'kip', name: 'Kip', word: 'kip', soundText: 'Tok tok!', sfx: 'chicken', img: 'img/w_kip.webp', x: -3.55, z: 2.05, h: 1.85, anim: 'hop' },
        ],
      },
      {
        id: 'pond',
        title: 'Bij de Eendenvijver',
        groundImg: 'img/spread_pond.webp',
        charly: { x: -2.65, z: 1.65, h: 2.35 },
        props: [
          { id: 'boom_p1', kind: 'prop', img: 'img/w_boom.webp', x: 3.85, z: -2.15, h: 3.3, label: 'Eikenboom', word: 'boom', soundText: 'Ritsel!', sfx: 'rustle' },
          { id: 'boom_p2', kind: 'prop', img: 'img/w_boom.webp', x: -3.95, z: -2.15, h: 2.7, label: 'Boom', word: 'boom', soundText: 'Ritsel!', sfx: 'rustle' },
          { id: 'tulp_p1', kind: 'prop', img: 'img/w_tulp.webp', x: -4.3, z: 0.65, h: 1.45, label: 'Bloemen', soundText: 'Lente!', sfx: 'chime' },
        ],
        animals: [
          { id: 'eend', name: 'Eend', word: 'eend', soundText: 'Kwak kwak!', sfx: 'duck', img: 'img/w_eend.webp', x: 0.65, z: 0.45, h: 2.15, anim: 'glide' },
          { id: 'kikker', name: 'Kikker', word: 'kikker', soundText: 'Kwaak!', sfx: 'frog', img: 'img/w_kikker.webp', x: 2.65, z: 1.8, h: 1.85, anim: 'leap' },
          { id: 'konijn', name: 'Konijn', word: 'konijn', soundText: 'Kiekeboe!', sfx: 'bunny', kind: 'peekaboo', img: 'img/w_konijn.webp', x: -2.45, z: -0.95, h: 1.95, anim: 'peek' },
          { id: 'uil', name: 'Uil', word: 'uil', soundText: 'Oehoe!', sfx: 'owl', img: 'img/w_uil.webp', x: 3.75, z: -1.25, h: 1.75, yOffset: 1.3, anim: 'owl' },
        ],
      },
    ],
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
