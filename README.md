<p align="center">
  <img src="assets/banner.svg" alt="bikeberlin: a cyclist rides past tenement houses in Prenzlauer Berg while a yellow train crosses the elevated railway" width="100%">
</p>

<h1><img src="assets/icon.svg" alt="" width="36" height="36" align="top"> bikeberlin</h1>

Ride a bike through Berlin, right in your browser.

### [▶ Ride now](https://rio-sternberg.github.io/bikeberlin/)

Works best in Chrome on a computer with a decent graphics card. The first start loads for a moment.

**Status:** early, but you can ride through everything inside the S-Bahn ring and up to Wisbyer Straße, with traffic, trams, people on the pavements, sound, and day, evening and night. The city loads in squares as you ride. The banner is a drawing; this is the game:

![Riding along the tram tracks on Kastanienallee, with autumn trees, parked cars and old tenement houses](assets/ride.jpg)

## What is real and what is made up

- **From open data:** building shapes and heights, streets, tram tracks, bike lanes, the position, species and size of the trees, and which shops stand where, with their real names
- **Invented:** façade details, what the shop fronts look like, cars, who walks where. Shop data can be out of date

## Plan

- Better cars and landmarks
- Sounds recorded in Berlin itself (so far they are field recordings from France)
- Smoother on slower computers

## Data sources

- [3D building models (LoD2)](https://gdi.berlin.de/geonetwork/srv/api/records/3c7c49af-00a4-3bcd-bc00-20e7f0f1b7bf), Geoportal Berlin, dl-de/zero-2-0
- Tree inventory (Baumbestand Berlin), Geoportal Berlin, dl-de/zero-2-0
- Cycling infrastructure (Radverkehrsanlagen), Geoportal Berlin, dl-de/zero-2-0
- District borders (ALKIS Ortsteile), Geoportal Berlin, dl-de/zero-2-0
- [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, ODbL 1.0

## Inspiration

Inspired by [Ride a bike through New York](https://bikenyc.netlify.app/). This is an independent project with its own code, not affiliated with it.

## Run it

```bash
npm install
npm run dev
```

The city squares are already in `public/city`. `npm run data` downloads the open data again (about 700 MB) and rebuilds them.

**Controls:** W ride, A/D steer, S brake (hold at a standstill to roll back), Shift faster, T e-boost up to 60 km/h, E bell, C camera (five views, mouse wheel for distance), M map (zoom, drag, click to ride from there), N afternoon/evening/night, V sound on/off, H hide help, Esc pause, drag to look around.

The flight over the city that plays while the game loads is filmed in the game itself: `node scripts/build_intro.mjs`.

Needs a browser with WebGPU. Sources and licences are in [CREDITS.md](CREDITS.md).
