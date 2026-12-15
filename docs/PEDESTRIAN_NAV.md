# Harbor City pedestrian navigation

`public/pedestrians.json` is generated and not committed. `npm run dev`, `build`, `look`, `record` and `test:scenarios` bake it when it is missing or its stored hash no longer matches the map, street layout and bake code; otherwise they reuse it. A running dev server does not re-bake, so restart it after a map change. The build serves this data as a static asset. `npm run verify:spatial` always bakes and fails on connectivity or crossing problems.

Run `npm run bake:nav` to bake it by hand and draw the debug map. If you run a script directly with `tsx`, run `npm run ensure:nav` first. When you add an import to the bake code, add that file to the list in `navHash`.

Open `agent-captures/nav.svg` in a browser and zoom in to inspect the bake. Green marks the largest connected region. Warm colours mark other regions. White marks crossing corridors including both dry approaches. Hover over a sidewalk for its region number. The SVG is a local diagnostic and stays out of Git.

## Coverage

The half-metre grid follows sidewalks, dry verges, street corners, bridge shoulders and the path around the Lighthouse runway. It excludes open water, roads outside crossings, buildings and solid street furniture. Use `pedestrianCrossings(city)` for the complete ordered crossing list, including the mid-block and bridge approach strips. These are navigation data only. Road paint and moving pedestrians are separate work.

Spatial validation requires one region to contain at least 95% of mainland cells and reach every land-linked district. Each district must contain a cell centre in that region. Lighthouse counts because it has a causeway. Smugglers’ Cay and Rocky Island have no land connection and carry the `isolatedIsland` flag. Remove that flag when adding a permanent walking route.

A broken crossing fails validation. The debug map rings the first cell of each disconnected region in pink. Amber dots mark cells with at most one exit. Hover over a ring for its region size. Run `npm run test:scenarios -- pedestrians` to check both shoulders on each canal bridge and verify that road cells stay within crossing bounds.

## Using the provider

Load the asset once with `loadPedestrianNav(import.meta.env.BASE_URL + 'pedestrians.json')`. Use `nearestWalkable` for endpoints outside the grid. Select a goal with `randomReachablePoint` and pass the two positions to `requestPath`. Advance the returned generator once per simulation tick until `done` is true. Its final value is a list of cell-centre turns or null for an unreachable trip. Query `crossingAt` along segments for the one-based crossing index. Regenerate indices with each bake.

The bake stores horizontal runs of cells with matching region, crossing, neighbour mask and height. Searches use these links directly. A long-distance lookup table and a population scheduler remain future optimizations.
