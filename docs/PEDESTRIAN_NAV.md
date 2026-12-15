# Harbor City pedestrian navigation

Run `npm run bake:nav` after changing the map, street layout or pedestrian navigation code. Commit the generated `public/pedestrians.json` with the change. The build serves this data as a static asset. `npm run verify:spatial` rebuilds it in memory and rejects any difference, including stale input hashes.

Open `agent-captures/nav.svg` in a browser and zoom in to inspect the bake. Green marks the largest connected region. Warm colours mark other regions. White marks crossing corridors including both dry approaches. Hover over a sidewalk for its region number. The SVG is a local diagnostic and stays out of Git.

## Coverage

The half-metre grid covers generated sidewalk runs and crossing corridors. It excludes water, road surfaces outside crossings, buildings and solid street furniture. Separate regions produce a warning while the map is under development. A broken crossing fails validation. Expect gaps where the map has no authored pedestrian connection, including bridges, plazas and passages.

## Using the provider

Load the asset once with `loadPedestrianNav(import.meta.env.BASE_URL + 'pedestrians.json')`. Use `nearestWalkable` for endpoints outside the grid. Select a goal with `randomReachablePoint` and pass the two positions to `requestPath`. Advance the returned generator once per simulation tick until `done` is true. Its final value is a list of cell-centre turns or null for an unreachable trip. Query `crossingAt` along segments for the one-based crossing index. Regenerate indices with each bake.

The bake stores horizontal runs of cells with matching region, crossing, neighbour mask and height. Searches use these links directly. A long-distance lookup table and a population scheduler remain future optimizations.
