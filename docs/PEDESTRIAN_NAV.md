# Harbor City pedestrian navigation

Run `npm run bake:nav` after changing the map, street layout or pedestrian navigation code. Commit the generated `public/pedestrians.json` with the change. The build serves this data as a static asset. `npm run verify:spatial` rebuilds it in memory and rejects any difference, including stale input hashes.

Open `agent-captures/nav.svg` in a browser and zoom in to inspect the bake. Green marks the largest connected region. Warm colours mark other regions. White marks crossing corridors including both dry approaches. Hover over a sidewalk for its region number. The SVG is a local diagnostic and stays out of Git.

## Coverage

The half-metre grid follows sidewalks, dry verges, street corners, bridge shoulders and the path around the Lighthouse runway. It excludes open water, roads outside crossings, buildings and solid street furniture. Use `pedestrianCrossings(city)` for the complete ordered crossing list, including the mid-block and bridge approach strips. These are navigation data only. Road paint and moving pedestrians are separate work.

Spatial validation requires one region to contain at least 95% of mainland cells and reach every land-linked district. Each district must contain a cell centre in that region. Lighthouse counts because it has a causeway. Smugglers’ Cay and Rocky Island have no land connection and carry the `isolatedIsland` flag. Remove that flag when adding a permanent walking route.

A broken crossing fails validation. The debug map rings the first cell of each disconnected region in pink. Amber dots mark cells with at most one exit. Hover over a ring for its region size. Run `npm run test:scenarios -- pedestrians` to check both shoulders on each canal bridge and verify that road cells stay within crossing bounds.

## Using the provider

Load the asset once with `loadPedestrianNav(import.meta.env.BASE_URL + 'pedestrians.json')`. Use `nearestWalkable` for endpoints outside the grid. Select a goal with `randomReachablePoint` and pass the two positions to `requestPath`. Advance the returned generator once per simulation tick until `done` is true. Its final value is a list of cell-centre turns or null for an unreachable trip. Query `crossingAt` along segments for the one-based crossing index. Regenerate indices with each bake.

The bake stores horizontal runs of cells with matching region, crossing, neighbour mask and height. Searches use these links directly. A long-distance lookup table and a population scheduler remain future optimizations.
