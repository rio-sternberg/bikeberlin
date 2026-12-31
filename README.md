<p align="center">
  <img src="assets/banner.svg" alt="bikeberlin: a cyclist rides past tenement houses in Prenzlauer Berg while a yellow train crosses the elevated railway" width="100%">
</p>

<h1><img src="assets/icon.svg" alt="" width="36" height="36" align="top"> bikeberlin</h1>

Ride a bike through Berlin, right in your browser.

**Status:** early, but rideable. The first corner is U Eberswalder Straße in Prenzlauer Berg, with traffic, trams, the elevated U2, people on the pavements, sound, and day, evening and night. The banner is a drawing; this is the game:

![Stopping at a currywurst stand under the elevated railway on Schönhauser Allee, with people queuing](assets/ride.jpg)

## What is real and what is made up

- **From open data:** building shapes and heights, streets, tram tracks, bike lanes, the position, species and size of the trees, and what kind of shop stands where
- **Invented:** façade details, shop names, cars, who walks where, and the blocks on the horizon

## Plan

- Real buildings, streets, trees and bike lanes from open data
- A bike you can steer through the streets
- One street corner finished in full detail first, then the rest of the neighbourhood

## Data sources

- [3D building models (LoD2)](https://gdi.berlin.de/geonetwork/srv/api/records/3c7c49af-00a4-3bcd-bc00-20e7f0f1b7bf), Geoportal Berlin, dl-de/zero-2-0
- Tree inventory (Baumbestand Berlin), Geoportal Berlin, dl-de/zero-2-0
- Cycling infrastructure (Radverkehrsanlagen), Geoportal Berlin, dl-de/zero-2-0
- [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, ODbL 1.0

## Inspiration

Inspired by [Ride a bike through New York](https://bikenyc.netlify.app/). This is an independent project with its own code, not affiliated with it.

## Run it

```bash
npm install
npm run dev
```

**Controls:** W pedal, A/D steer, S brake (hold at a standstill to go backwards), Shift faster, E ring the bell, C change view, N afternoon/evening/night, M sound on/off, H hide help, drag to look around.

Needs a browser with WebGPU. Sources and licences are in [CREDITS.md](CREDITS.md).
