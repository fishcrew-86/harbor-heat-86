import { curfewLight, inCurfew } from './data/curfew';
import { createCoastGuardVisuals } from './render/coastGuardVisuals';
import { createHeatLadderVisuals } from './render/heatLadderVisuals';
import { ROOM_SLIDE } from './data/hideoutCatalog';
import { coolerPowered, powerLimit, ventBusy } from './modes/coolerPower';
import { createDockDressing } from './render/dockDressing';
import { createDeadDrop } from './render/deadDrop';
import { StreetOrderMeshes } from './render/streetOrders';
import { createCyberBenchRig } from './render/cyberBenchRig';
import { createWirePanelRig } from './render/wirePanelRig';
import { createTrialGates } from './render/trialGates';
import { skipHidden } from './render/hiddenWalk';
import { createTrialHud } from './render/trialHud';
import { createCanvasHud, createCanvasPractice, createCanvasRig } from './render/canvasRig';
import { LockPickView } from './render/lockPickView';
import { createFishingHud, createFishingRig } from './render/fishingRig';
import { lookOfCar } from './data/carPaint';
import { PaintCamera } from './render/paintCamera';
import { createRouletteRig } from './render/rouletteRig';
import { TaxiMeshes } from './render/taxi';
import { PedestrianMeshes } from './render/pedestrianMeshes';
import { WitnessMarkers } from './render/witnessMarkers';
import { FriendTags } from './render/friendTags';
import { CrewChatHud } from './render/crewChatHud';
import { createPopulation } from './sim/pedestrians';
import { TRAFFIC_KINDS, TrafficFleet, trafficCount } from './sim/traffic';
import { TrafficMeshes } from './render/trafficMeshes';
import { trafficCabin } from './render/trafficDrivers';
import { loadVehicleModel } from './render/vehicleModels';
import { pedestrianCrossings } from './data/streetLayout';
import * as THREE from 'three';
import type { AgentState, DebugAngleId, DebugTargetId, PlayerInput, Vec3, VehicleArchetypeId } from './data/types';
import { CameraRig } from './render/cameraRig';
import { easeObjectFade, OCCLUDER_ALPHA } from './render/occlusionFade';
import {
  addOccludedSilhouette,
  createAgentRig,
  poseAsPassenger,
  poseAtHelm,
  poseOnStool,
  createItemRig,
  createVehicleRig,
  dressGuard,
  syncAgentRig,
  itemHold,
  syncItemRig,
  syncVehicleRig,
  type AgentRig,
  type ItemRig,
  type VehicleRig,
  moveVehicleParts,
} from './render/entityMeshes';
import { castShadows } from './render/interiorCuller';
import { sitInCar } from './render/carCrew';
import { CABIN_RANGE } from './render/roadVehicles';
import { createRemotePeerVisual, updateRemotePeerVisual, type RemotePeerVisual } from './render/remotePeerRig';
import { dressForRole } from './render/policeUniform';
import { FRONT_SAFE_CASH } from './render/laundromatInterior';
import { cashInFrontSafe } from './modes/frontSafe';
import { getSeatSpecs } from './sim/passengerSeats';
import { standIn, type Ride } from './sim/rideAlong';
import { dressCrew, lightForCabin } from './render/crewMeshes';
import { VEHICLE_ARCHETYPES } from './data/vehicleConfig';
import { GameHUD } from './render/hud';
import { PlacementPreviewRenderer } from './render/placementPreviewMesh';
import { FeedbackFx } from './render/feedbackFx';
import { GunFx } from './render/gunFx';
import { isGun } from './data/gunConfig';
import { FpsGun } from './render/fpsGun';
import { dropGuidebook, FpsGuidebook, holdGuidebook } from './render/guidebookHold';
import { showsFpsGun } from './render/fpsGunView';
import { HoldRing } from './render/holdRing';
import { CriticalHud } from './render/criticalHud';
import { cuffingOfficers, kneelBeside, wristsBehind } from './sim/critical';
import { maskHoldView, MaskUpFx } from './render/maskUpFx';
import { handsBusy } from './sim/maskUp';
import { LOOK_SENS_X, LOOK_SENS_Y, PITCH_LIMIT } from './sim/agentPhysics';
import { revsAtSpeed, type RunningEngine } from './audio/engineSound';
import type { NoisyCar } from './audio/carNoiseSound';
import { RadioDisplay } from './render/radioDisplay';
import { ABOARD, radioFrom } from './audio/radioNearby';
import { bindAudioUnlock, createCarNoiseAudio, createDrillVoice, createEngineAudio, createRadioPlayer, createRimAudio, createTrafficAudio, playGameSfx, setMasterVolume } from './audio/sfxPlayer';
import { CivilianSounds } from './audio/civilianSounds';
import { RimSparks } from './render/rimSparks';
import { flatCount } from './sim/flatTyres';
import { setHeadlights } from './render/tunnelLight';
import { cullTunnels } from './render/tunnelMeshes';
import { Footsteps, localWalker, peerWalker } from './audio/footsteps';
import { buildCityScene } from './render/sceneBuilder';
import { BotBodyMeshes } from './render/botBodyMeshes';
import { LimpRigs } from './render/limpRigs';
import { removeRig } from './render/disposeRig';
import { createTillCard } from './render/apexPawnArt';
import { createChopLift } from './render/chopLiftMesh';
import { TowCables } from './render/towCables';
import { createDoorMeshes } from './render/doorMeshes';
import { lampLitWalls } from './render/exteriorArt';
import { createLabStationFx } from './render/labStationFx';
import { createElevatorMeshes } from './render/elevatorMeshes';
import { GlassFx } from './render/glassFx';
import { StoreHeistFx } from './render/storeHeistFx';
import { CctvFx } from './render/cctvFx';
import { createVaultHeistFx } from './render/vaultHeistFx';
import { createInteriorLightPool } from './render/interiorLightPool';
import { createPostFx, createSkyDome, createTimeOfDayLighting, drawCityFirst, sampleHarborLighting } from './render/atmosphere';
import { createHarborEnvironment } from './render/goldenHour';
import {
  QUALITY_PRESETS,
  getWebGLRendererString,
  loadSavedQuality,
  resolveInitialQuality,
  saveQuality,
  type QualityPresetId,
} from './render/graphicsQuality';
import { createNearDetail } from './render/nearDetail';
import { townHours } from './sim/simClock';
import { createEmptyPlayerInput } from './sim/botAI';
import { settleBody } from './sim/sprungBody';
import { sameLevel, tunnelCover } from './sim/belowGround';
import { FREIGHT_JOBS } from './data/economyConfig';
import { HARBOR_CITY } from './data/harborCity';
import { careerProfileForBay, handOverCareer, hasSavedCareer, markEphemeralCareer } from './modes/economy';
import { SavedSession } from './sim/savedSession';
import { loadSettings, MOUSE_SPEED, saveSettings } from './modes/settings';
import { readTexts, startWelcomeTexts, stopTexts } from './sim/welcomeTexts';
import { LoadoutPictures } from './render/loadoutPictures';
import { InventoryScreen } from './render/inventory';
import { reloadAndTake, type BayTab } from './net/bayTabs';
import type { CrewLink } from './net/crewLink';
import { JoinScreen } from './render/joinScreen';
import { PauseMenu, type SettingRow } from './render/pauseMenu';
import { applyInterfaceScale, INTERFACE_SIZES } from './render/interfaceScale';
import { setMenuFeel } from './render/menuFeel';
import { TextToast } from './render/textToast';
import { UpdateNotice } from './render/updateNotice';
import { GameSimulation } from './sim/simulation';
import { createCameraCollisionWorld } from './render/cameraCollision';
import { buildThinOccluders } from './render/cameraThinProps';
import { AgentHarness } from './harness/agentHarness';
import { testTunnelCity } from './harness/testTunnel';
import { runCommand, type CommandResponse, type HarnessCommand } from './harness/commands';
import { PoseInterpolator } from './render/poseInterpolation';
import { buildCanvasAtlases } from './render/canvasAtlas';
import { packCity } from './render/cityPack';
import { prizeShown } from './render/prizeModels';
import { uploadPictures } from './render/pictureSheets';
import { batchStaticMeshes, collectAtlasTextures, freezeStaticSubtree } from './render/staticBatcher';
import { crewMarkers } from './render/crewMarkers';
import { ownMarkers } from './render/ownMarkers';
import { BustHud } from './render/bustHud';
import { QuickCabMesh } from './render/bustMeshes';
import { GpsMinimap } from './render/gpsMinimap';
import { ScannerHud } from './render/scannerHud';
import { ScannerRigs } from './render/scannerRig';
import { CashGiftPromptUI } from './render/cashGiftPrompt';
import { createCrackerBoard } from './render/crackerBoard';
import { shouldShowCornerMinimap } from './render/hudMinimal';
import { createShaderWarmup, setAsyncShaderPrewarmer } from './render/shaderWarmup';
import { shareShadowMaterials } from './render/shadowMaterials';
import { ThroughOpenings } from './render/throughOpenings';
import { gallerySightLines } from './render/galleryShell';
import { createShadowSync, shouldUpdateShadowMap } from './render/shadowSync';

export { receiveCareer } from './modes/economy';

export type HudPanelId = 'pause' | 'settings' | 'controls' | 'phone' | 'screen' | 'map' | 'debug' | 'chat' | 'calls';

declare global {
  interface Window {
    __HARBOR_HEAT_DEBUG__?: {
      setVerificationView: (target: DebugTargetId | null, angle?: DebugAngleId) => void;
      /** Capture hook: free camera pose [x,y,z,lookX,lookY,lookZ] or null to release */
      setFreePose: (pose: number[] | null) => void;
      /** Set the in-game clock (and so the lighting) to an hour (0-24); null leaves the clock running as is */
      setHour: (hour: number | null) => void;
      setHudVisible: (visible: boolean) => void;
      resetWorld: () => void;
      setHeat: (heat: number) => void;
      toggleMap: (open: boolean) => void;
      teleportLocalCar: (x: number, y: number, z: number, yaw?: number) => void;
      getSpatialReport: () => unknown;
      /** Test hook: the render camera's world position and look direction [x,y,z,dx,dy,dz] */
      getCameraPose: () => number[];
      getStateSummary: () => unknown;
      renderNow: () => void;
      /** Freeze real-time sim stepping (rendering continues) — for deterministic captures */
      setPaused: (paused: boolean) => void;
      /** Run an agent-harness command (see src/game/harness/commands.ts) against the live sim */
      runCommand: (cmd: HarnessCommand) => CommandResponse;
      /** Open exactly one HUD panel (or close all with null) */
      openPanel: (panel: HudPanelId | null) => void;
      /** Graphics quality preset hook */
      setQuality: (id: QualityPresetId) => void;
      getQuality: () => QualityPresetId;
      /** Smoothness probe: per-frame timing and rendered motion since the last call (oldest first), then cleared */
      takeFrameStats: () => FrameStat[];
      /** Opt-in per-phase frame profiler (zero overhead when inactive) */
      startFrameProfile: () => void;
      takeFrameProfile: () => FramePhaseStat[];
      /** Read/toggle renderer.shadowMap.autoUpdate for exact shadow-pass cost A/B measurement */
      setShadowAutoUpdate: (enabled: boolean) => void;
      /** Read-only per-subsystem draw-call and triangle breakdown of the current visible scene */
      getRenderBreakdown: () => {
        rendererCalls: number;
        rendererTriangles: number;
        geometries: number;
        textures: number;
        groups: { group: string; draws: number; instances: number; triangles: number; shadowDraws: number; shadowTriangles: number }[];
      };
      /** Opt-in sub-phase CPU profiler for sim.step() and syncSceneMeshes() */
      startCpuHotspots: () => void;
      takeCpuHotspots: () => { frames: number; sim: Record<string, number>; sync: Record<string, number> };
      /** Resolves once the initial parallel shader warmup has completed */
      whenShadersReady?: () => Promise<void>;
    };
  }
}

/** One rendered frame, as recorded by the smoothness probe. */
export interface FrameStat {
  /** Wall-clock time since the previous frame (ms) */
  dtMs: number;
  /** Fixed 60 Hz sim steps run before this frame */
  steps: number;
  /** Main-thread time spent on this frame: sim steps, scene sync and render submission (ms) */
  cpuMs: number;
  /** Draw calls and triangles submitted this frame (all passes, shadows included) */
  calls: number;
  triangles: number;
  /** Rendered position of the local vehicle (or agent) and of the camera */
  subject: [number, number, number];
  cam: [number, number, number];
}

export interface FramePhaseStat {
  dtMs: number;
  steps: number;
  totalCpuMs: number;
  simStepMs: number;
  syncSceneMs: number;
  camTrafficMs: number;
  audioMs: number;
  hudFxMs: number;
  lightingCullMs: number;
  renderMs: number;
  calls: number;
  triangles: number;
}

const bayFromUrl = (params: URLSearchParams) => (params.has('bay') ? Number(params.get('bay')) : undefined);

/**
 * The save this address plays on. Harbor City is the game's one map (#176). Careers live on the 'north-exchange' save it
 * used as a preview, so preview progress carries over; careers from the old town aren't loaded.
 */
export const careerProfile = (params: URLSearchParams) => careerProfileForBay('north-exchange', bayFromUrl(params), HARBOR_CITY.garageBays);

/**
 * With a `join` screen up, the player only enters the town (and friends only see them) once they press Start.
 * `bay` tells the game when another tab takes over its save (#574). A crew server settles that itself.
 */
export function mountHarborHeatGame(container: HTMLElement, join?: JoinScreen, crew?: CrewLink, bay?: BayTab): () => void {
  const params = new URLSearchParams(window.location.search);
  const roomId = params.get('room') || 'harbor-heat-01';
  const wsUrl = params.get('ws') || undefined;
  const showDebug = params.get('debug') === '1';

  // 1. Initialize Simulation
  const preferredBay = crew ? crew.bayIndex : bayFromUrl(params);
  const profile = crew ? careerProfileForBay('north-exchange', preferredBay, HARBOR_CITY.garageBays) : careerProfile(params);
  const newcomer = join !== undefined && !hasSavedCareer(profile);
  // captures only: ?testtunnel=1 on the dev server adds the scenarios' test tunnel (#643)
  const testCity = import.meta.env.DEV && params.get('testtunnel') === '1' ? testTunnelCity() : undefined;
  const sim = new GameSimulation(roomId, crew ?? wsUrl, testCity, profile, preferredBay);
  if (newcomer) startWelcomeTexts(sim.career);
  const session = new SavedSession(sim);
  session.start();
  if (!join) session.entered();
  fetch(new URL('pedestrians.json', document.baseURI))
    .then((response) => {
      if (!response.ok) throw new Error(String(response.status));
      return response.json();
    })
    .then((data) => {
      const crossings = pedestrianCrossings(sim.city);
      sim.population = createPopulation(data, crossings);
      const count = trafficCount(params);
      if (count && !disposed) {
        fleet = new TrafficFleet(data.lanes, crossings, count);
        traffic = new TrafficMeshes(count, loadVehicleModel, trafficCabin);
        traffic.root.visible = false;
        scene.add(traffic.root);
        // the car models join the meshes as they load: wait for them, so their shaders are compiled too
        const meshes = traffic;
        void Promise.allSettled(TRAFFIC_KINDS.map(loadVehicleModel)).then(() => shaderWarmup.warmupSubtree(meshes.root)).then(() => {
          if (disposed) return;
          trafficReady = true;
          syncTraffic();
        });
      }
      // Solo patrols still need junctions when civilian density is zero.
      if (!crew && !wsUrl && !params.has('room') && !sim.traffic && !disposed)
        sim.patrolFleet = new TrafficFleet(data.lanes, crossings, 0);
    })
    .catch((error) => console.error('Could not load pedestrian population', error));

  // 2. Three.js WebGL Renderer with warm golden-hour harbor atmosphere
  const keepBuffer = params.has('paused') || Boolean(navigator.webdriver);
  const renderer = new THREE.WebGLRenderer({
    antialias: false,
    preserveDrawingBuffer: keepBuffer,
    powerPreference: 'high-performance',
  });
  const gpuRenderer = getWebGLRendererString(renderer);
  const initialQuality = resolveInitialQuality({
    query: params.get('quality'),
    saved: loadSavedQuality(),
    rendererString: gpuRenderer,
    isAutomated: Boolean(navigator.webdriver),
  });
  let activeQuality: QualityPresetId = initialQuality.id;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, QUALITY_PRESETS[activeQuality].maxDpr));
  renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.shadowMap.type = QUALITY_PRESETS[activeQuality].shadowMapType === 'basic' ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;
  const shadowSync = createShadowSync();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMappingExposure = sampleHarborLighting(townHours(sim.townClock)).exposure;
  container.appendChild(renderer.domElement);
  // counted per frame (all passes together) by the smoothness probe; reset at the start of each frame
  renderer.info.autoReset = false;

  const scene = new THREE.Scene();
  skipHidden(scene);
  const environment = createHarborEnvironment(renderer);
  scene.environment = environment.texture;
  const syncDeadDrop = createDeadDrop(scene, sim.city);
  const streetOrderMeshes = new StreetOrderMeshes(scene, sim.city);
  const paintCamera = new PaintCamera(sim.city.buildings, () => sim.props.bodies);
  const paintedCar = () => { const paint = sim.paintShop.view(); return paint && { car: sim.vehicles.find((v) => v.id === paint.carId), part: paint.part }; };
  const fishingRig = createFishingRig(scene, sim.city.waterY);
  const fishingHud = createFishingHud(container);
  const rouletteRig = createRouletteRig(scene, sim.roulette);
  const trialGates = createTrialGates(scene, sim.city);
  const trialHud = createTrialHud(container);
  const canvasRig = createCanvasRig(scene, sim.canvases);
  const lockView = new LockPickView(scene, sim.locks);
  const wireRig = createWirePanelRig(scene, sim.wires);
  const benchRig = createCyberBenchRig(scene, sim.benchHands, (id, volume) => playGameSfx(id, volume));
  const canvasHud = createCanvasHud(container, sim.canvases);
  const canvasPractice = params.has('canvas') ? createCanvasPractice(canvasRig, sim.canvases, scene) : null;
  let traffic: TrafficMeshes | undefined;
  let trafficReady = false;
  let fleet: TrafficFleet | undefined;
  // In a shared town one game runs the traffic and the others show it (#764): every game has a fleet
  const syncTraffic = () => {
    if (traffic && fleet) sim.traffic = fleet;
  };
  let trafficAudio: ReturnType<typeof createTrafficAudio>;
  let engineAudio: ReturnType<typeof createEngineAudio>;
  let carNoises: ReturnType<typeof createCarNoiseAudio>;
  let radio: ReturnType<typeof createRadioPlayer>;
  const silenceTraffic = () => trafficAudio?.stop();
  let rimAudio: ReturnType<typeof createRimAudio>;
  const silenceEngines = () => {
    engineAudio?.stop();
    rimAudio?.stop();
    carNoises?.stop();
  };
  document.addEventListener('visibilitychange', silenceTraffic);
  document.addEventListener('visibilitychange', silenceEngines); // no frames run while hidden
  // Phones often drop a hidden page without another word, so hiding it saves too
  const saveSession = () => session.leave();
  const saveWhenHidden = () => {
    if (document.hidden) session.leave();
  };
  window.addEventListener('pagehide', saveSession);
  document.addEventListener('visibilitychange', saveWhenHidden);
  const sayGoodbye = () => sim.roomSync.sendLeave();
  window.addEventListener('pagehide', sayGoodbye);
  const silenceRadio = () => radio?.silence();
  document.addEventListener('visibilitychange', silenceRadio);
  let disposed = false;
  const skyDome = createSkyDome();
  scene.add(skyDome);
  const lighting = createTimeOfDayLighting(scene, renderer, skyDome);
  // Lighting always follows the in-game day clock, so the HUD clock and the sky never disagree.
  // ?hour=19.5 (captures/debug) sets that clock to the hour instead of pinning the sky separately.
  const setClockHour = (hour: number) => {
    if (!Number.isFinite(hour)) return;
    sim.townTime.detached = true; // or friends' time would undo it
    const frac = ((((hour - 6) % 24) + 24) % 24) / 24;
    sim.townClock.timeSec = frac * sim.townClock.dayLengthSec;
    sim.career.dayTimeSec = frac * sim.career.dayLengthSec;
  };
  if (params.get('hour') !== null) setClockHour(Number(params.get('hour')));
  const updateLighting = () => {
    const focus = sim.getLocalAgent().pos;
    if (sim.city.tunnels && cityScene.tunnels) {
      setHeadlights(sim.vehicles, cameraRig.camera.position);
      cullTunnels(cityScene.tunnels, sim.city.tunnels, cameraRig.camera.position);
    }
    lighting.update(townHours(sim.townClock), new THREE.Vector3(focus.x, 0, focus.z), sim.city.tunnels && tunnelCover(sim.city.tunnels, cameraRig.camera.position));
    environment.follow();
  };

  // 3. Build Two-Zone Bay Map from declarative CityConfig
  const cityScene = buildCityScene(sim.city);
  const heatLadder = createHeatLadderVisuals();
  scene.add(heatLadder.group);
  const roomPanels = new Map<string, { panel: THREE.Object3D; closed: number }>();
  cityScene.root.traverse(panel => {
    if (panel.userData.secretDoor) roomPanels.set(panel.userData.secretDoor, { panel, closed: panel.position.x });
  });
  /** The laundromat's takings on the desk and in the safe, hidden after a Front Raid seized them (#517) */
  const frontSafeCash: THREE.Object3D[] = [];
  cityScene.root.traverse((o) => { if (o.name === FRONT_SAFE_CASH) frontSafeCash.push(o); });
  const glassFx = new GlassFx(scene, cityScene.root, sim.city);
  glassFx.optimizeStaticPanes(cityScene.root);
  // Merge the static city into a few hundred batches (?batch=0 skips it, for A/B checks). Every handle the
  // game animates at runtime (beacons, animated billboard screens, bridge barricades) stays a separate object.
  if (params.get('batch') !== '0') {
    const keepHandles = [
      roomPanels,
      cityScene.secretBeacons,
      cityScene.billboardScreens,
      cityScene.bridgeHandles,
      cityScene.hideoutBooms,
      cityScene.tunnels,
      glassFx.panes,
    ];
    const sharedAtlases = buildCanvasAtlases(collectAtlasTextures(cityScene.root, keepHandles));
    const stats = batchStaticMeshes(cityScene.root, keepHandles, {
      skipSubtrees: cityScene.interiorGroups,
      sharedAtlases,
      mergeSmallCellsBelowVerts: 36_000,
    });
    for (const ig of cityScene.interiorGroups) {
      batchStaticMeshes(ig, frontSafeCash, { sharedAtlases, singleCell: true });
    }
    // then join what is left by surface, whatever its colour or glow (?pack=0 skips it, for A/B checks)
    const packStats = params.get('pack') === '0' ? null : [
      packCity(cityScene.root, keepHandles, { skip: [...cityScene.interiorGroups, ...cityScene.comeAndGo] }),
      ...cityScene.interiorGroups.map((ig) => packCity(ig, keepHandles, { singleCell: true })),
    ];
    uploadPictures(renderer);
    const freezeStats = freezeStaticSubtree(cityScene.root, [
      ...[...roomPanels.values()].map((r) => r.panel),
      ...cityScene.secretBeacons,
      ...cityScene.dynamicRoots,
      ...cityScene.hideoutBooms,
      ...[...cityScene.bridgeHandles.values()].map((h) => h.barricadeGroup),
    ]);
    if (params.get('debug') === '1') console.info('[staticBatcher]', stats, '[cityPack]', packStats, '[freeze]', freezeStats);
  }
  drawCityFirst(cityScene.root);
  const nearDetail = createNearDetail(cityScene.root);
  // after the static batches (its doors move), before the light pool (which takes its lights)
  const lifts = createElevatorMeshes(sim.elevators.states);
  cityScene.root.add(lifts.root);
  // Interior point lights and hangar spotlights are drawn through a fixed pool of the nearest ones (#130; ?lightpool=0 for A/B checks)
  const initialPreset = QUALITY_PRESETS[activeQuality];
  const interiorLights =
    params.get('lightpool') === '0'
      ? null
      : createInteriorLightPool(cityScene.root, initialPreset.pointLights, undefined, undefined, initialPreset.spotLights);
  const viewMtx = new THREE.Matrix4();
  const view = new THREE.Frustum();
  const lightRooms = () => {
    const cam = cameraRig.camera;
    cam.updateMatrixWorld();
    interiorLights?.update(cam.position, view.setFromProjectionMatrix(viewMtx.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)));
  };
  scene.add(cityScene.root);
  const docks = createDockDressing(sim.city);
  scene.add(docks.group);
  const coastGuard = createCoastGuardVisuals(sim.city);
  scene.add(coastGuard.group);
  const doorMeshes = createDoorMeshes(sim.doors, lampLitWalls(sim.city));
  scene.add(doorMeshes.root);
  const chopLift = createChopLift(sim.city);
  scene.add(chopLift.root);
  const tillCard = createTillCard(sim.city);
  scene.add(tillCard.root);
  const labFx = createLabStationFx(sim.city);
  scene.add(labFx.root);
  const heistFx = new StoreHeistFx(sim.robbery.store, sim.doors, playGameSfx, createDrillVoice());
  scene.add(heistFx.root);
  const towCables = new TowCables(sim.towing, playGameSfx);
  scene.add(towCables.root);
  const cctvFx = new CctvFx(sim.cameras, playGameSfx);
  scene.add(cctvFx.root);
  const vaultFx = createVaultHeistFx(sim.vaults, sim.doors, playGameSfx, createDrillVoice, container);
  scene.add(vaultFx.root);
  const scopeRim = document.createElement('div');
  scopeRim.style.cssText = 'position:absolute;inset:0;pointer-events:none;display:none;background:radial-gradient(circle at center,transparent 0 41vmin,#050505 43vmin)';
  container.appendChild(scopeRim);
  sim.onElevator = (e) => {
    const me = sim.getLocalAgent().pos;
    const far = Math.hypot(e.pos.x - me.x, e.pos.z - me.z) + Math.abs(e.pos.y - me.y);
    if (far < 14) playGameSfx(e.kind === 'depart' ? 'elevator_ride' : 'elevator_chime', 1 - far / 16);
  };
  glassFx.register(doorMeshes.root);
  const crowd = new PedestrianMeshes(50 + 14); // the crowd, and the clerks and customers of the shops nearby
  const witnesses = new WitnessMarkers();
  scene.add(witnesses);
  const friendTags = new FriendTags();
  scene.add(friendTags);
  scene.add(crowd.root);
  const taxiMeshes = new TaxiMeshes();
  scene.add(taxiMeshes.traveler.root, taxiMeshes.vip.root);

  // 4. Camera Rig & Diegetic HUD
  const cameraRig = new CameraRig((container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight));
  // ?sight=0 draws what the gallery's walls hide too, for A/B checks
  if (params.get('sight') !== '0') new ThroughOpenings([gallerySightLines()]).attach(renderer, scene, cameraRig.camera);
  const postFx = createPostFx(renderer, scene, cameraRig.camera);
  // curfew patrols spawn and retire only where this camera can't see them (#435)
  const viewDir = new THREE.Vector3();
  sim.viewProbe = () => {
    const cam = cameraRig.camera;
    cam.getWorldDirection(viewDir);
    return { origin: { x: cam.position.x, y: cam.position.y, z: cam.position.z }, dir: { x: viewDir.x, y: viewDir.y, z: viewDir.z } };
  };
  const shaderWarmup = createShaderWarmup(renderer, scene, cameraRig.camera, () => postFx.getSceneRenderTarget());
  setAsyncShaderPrewarmer((obj) => shaderWarmup.warmupSubtree(obj));
  cameraRig.setCollisionWorld(createCameraCollisionWorld(sim.city, [...sim.staticColliders, ...sim.props.cameraBoxes], () => (sim.city.tunnels ? sim.vehicles.filter((v) => sameLevel(sim.city, v.pos, sim.getLocalAgent().pos)) : sim.vehicles), () => sim.career.blockedBridgeIds, () => sim.doorColliders, sim.props.bodies.filter((b) => b.asset === 'street_lamp').map((b) => b.rest)));
  // Locked crate reveal reel (#15)
  const crackerBoard = createCrackerBoard(sim.city);
  scene.add(crackerBoard.root);
  cameraRig.setThinOccluders(buildThinOccluders(sim.city), (id) => sim.props.isKnocked(id));
  const hud = new GameHUD(
    container,
    sim.city,
    {
      onToggleCamera: () => {
        const m = cameraRig.togglePlayMode();
        sim.sandbox.pushEvent(`Camera: ${m.toUpperCase()} VIEW`, 'info');
      },
      onProvokeChase: () => sim.provokeBotChase(),
      onSetDebugCamera: (target, angle) => cameraRig.setVerificationView(target, angle),
      onTaxi: action => sim.taxiAction(action),
      onTrial: (action, id) => { sim.dispatchCommand(sim.localPlayerId, { type: 'trial', payload: { action, id } }); },
      onGetaway: (action, id) => { sim.dispatchCommand(sim.localPlayerId, { type: 'getaway', payload: { action, id } }); },
      onFleet: order => { sim.dispatchCommand(sim.localPlayerId, { type: 'fleet', payload: order }); },
      onStreetOrder: (action, id) => { sim.dispatchCommand(sim.localPlayerId, { type: 'street_order', payload: { action, id } }); },
      onPhoneMap: (point) => {
        if (point) sim.setPinnedWaypoint(point);
        gps.toggleOverlay(true);
      },
      onAcceptFreight: index => sim.hideoutAcceptFreightJob(index),
      onCancelJob: kind => sim.cancelJob(kind),
      onTexts: action => (action === 'read' ? readTexts : stopTexts)(sim.career),
      onScreen: (action, key) => sim.screens.act(action, key),
    },
    showDebug
  );
  // [F] beside a friend with empty hands: give them cash (#778)
  const cashPrompt = new CashGiftPromptUI(hud.root, (a) => {
    if (a.kind === 'pick') sim.cashGifts.pick(a.step);
    else if (a.kind === 'dirty') sim.cashGifts.setDirty(a.dirty);
    else if (a.kind === 'give') sim.cashGifts.give();
    else sim.cashGifts.close();
    cashPrompt.update(sim.cashGifts.view());
  });
  // Corner GPS minimap with the road route to the pinned waypoint; [M] expands it to the full city (ADR-011)
  const gps = new GpsMinimap(container, sim.city, (point) => sim.pinOnMap(point), hud.gpsCorner);
  const scannerHud = new ScannerHud(hud.gpsCorner, gps.canvas);
  let scannerHeard = 0;
  // Crew chat [Enter] and quick calls [Y] (#760): the box has the keyboard while it is open
  const bustHud = new BustHud(container);
  const cabMesh = new QuickCabMesh(scene);
  const crewHud = new CrewChatHud(container, (text) => sim.crewChat.say(text), () => {
    if (!menuOpen() && !gps.open) grabMouse();
  });
  /** The ground where the camera looks, near enough to point at; else where the player is */
  const lookDir = new THREE.Vector3();
  const pingSpot = (): Vec3 => {
    const me = sim.getLocalVehicle()?.pos ?? sim.getLocalAgent().pos;
    const cam = cameraRig.camera;
    cam.getWorldDirection(lookDir);
    const t = lookDir.y < -0.01 ? (me.y - cam.position.y) / lookDir.y : -1;
    return t > 0 && t < 150 ? { x: cam.position.x + lookDir.x * t, y: me.y, z: cam.position.z + lookDir.z * t } : { x: me.x, y: me.y, z: me.z };
  };

  const applyQuality = (id: QualityPresetId, persist = false) => {
    activeQuality = id;
    if (persist) saveQuality(id);
    const preset = QUALITY_PRESETS[id];
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.maxDpr));
    renderer.setSize(w, h);
    cameraRig.camera.far = preset.drawDistance;
    cameraRig.camera.updateProjectionMatrix();
    postFx.setQuality(preset);
    lighting.applyQuality(preset);
    interiorLights?.setBudget(preset.pointLights, preset.spotLights);
    updateLighting();
    if (mounted) void shaderWarmup.warmupScene();
    if (paused) renderOnce();
  };

  const feedbackFx = new FeedbackFx(scene, container);
  postFx.addEffect(feedbackFx.speedPass);
  const rimSparks = new RimSparks();
  scene.add(rimSparks.mesh);
  const gunFx = new GunFx(scene, container, (radians) => cameraRig.kick(radians), (pos) => throughEarth(pos));
  // the gun and hands you see in first person, where your own body is hidden (#650)
  const fpsGun = new FpsGun();
  const fpsBook = new FpsGuidebook();
  scene.add(fpsGun.root, fpsBook.root);
  gunFx.localMuzzle = (out) => fpsGun.muzzle(out);
  let fpsGunSimSec = sim.elapsedSec;
  const updateFpsGun = (frameDt?: number) => {
    const dt = frameDt ?? Math.min(0.25, Math.max(0, sim.elapsedSec - fpsGunSimSec));
    fpsGunSimSec = sim.elapsedSec;
    const snap = { items: sim.items, shotEvents: sim.shotEvents };
    const me = sim.getLocalAgent();
    const heldId = me.vehicleId ? null : me.slots[me.activeSlot];
    const held = heldId ? snap.items.find((i) => i.id === heldId && isGun(i.kind) && i.holderId === me.id) ?? null : null;
    const pose = gunFx.gunPose(me, snap, sim.elapsedSec);
    const show = showsFpsGun({
      firstPerson: cameraRig.isFirstPersonInterior && cameraRig.hidesLocalBody, viewPose: Boolean(cameraRig.viewPose),
      carryingBulk: cameraRig.carryingBulk, freeCamera: Boolean(cameraRig.debugPreset || cameraRig.freePose), gunPose: pose,
    }, me);
    fpsGun.update({ camera: cameraRig.camera, show, agent: me, gun: held, shotEvents: sim.shotEvents, simSec: sim.elapsedSec, dt, bay: sim.career.bayIndex });
    const free = cameraRig.isFirstPersonInterior && cameraRig.hidesLocalBody && !cameraRig.viewPose && !cameraRig.debugPreset && !cameraRig.freePose && me.alive && !handsBusy(me);
    const manual = free && heldId !== null && sim.items.some((i) => i.id === heldId && i.kind === 'security_manual') && sim.screens.view()?.id !== 'security_manual';
    fpsBook.update({ camera: cameraRig.camera, show: manual, agent: me, bay: sim.career.bayIndex, simSec: sim.elapsedSec, dt });
    gunFx.followMuzzle();
    gunFx.sightsUp = fpsGun.onIronSights;
    gunFx.scopedUp = fpsGun.scoped;
  };
  let lockClock = 0;
  const leanToLock = (me: { yaw: number; pitch: number }, dt: number) => {
    if (!cameraRig.freePose && !cameraRig.debugPreset && lockView.lean(cameraRig.camera, me, dt)) cameraRig.hidesLocalBody = true;
  };
  const updateLock = (dt: number) => {
    if (sim.getLocalAgent().utilityBelt.lockpick) lockView.load();
    lockClock += dt;
    cameraRig.shiver(lockView.tremble, lockClock);
    cameraRig.camera.updateMatrixWorld();
    lockView.update(overlaysVisible && !menuOpen(), dt);
  };
  const maskUpFx = new MaskUpFx(scene);
  const holdRing = new HoldRing(container);
  const criticalHud = new CriticalHud(container);
  postFx.addEffect(maskUpFx.dark, maskUpFx.darkOverlay);
  const updateMaskUp = () => {
    const me = poses.agent(sim.getLocalAgent(), true);
    maskUpFx.update(me.maskUp, cameraRig.camera, cameraRig.isFirstPersonInterior && !me.vehicleId && !cameraRig.carryingBulk, sim.career.bayIndex);
    holdRing.update(!overlaysVisible ? null : maskHoldView(me.maskUp) ?? (menuOpen() ? null : sim.holdView() ?? sim.drillGauge()));
  };
  const placementPreviewMesh = new PlacementPreviewRenderer(scene);
  let overlaysVisible = true;
  bindAudioUnlock();
  const updateNotice = new UpdateNotice(hud.root, () => crew?.outdated ?? false);
  const textToast = new TextToast(hud.root, sim.city, () => playGameSfx('elevator_chime', 0.6, 0, true)); // a callout

  // The Esc menu (#563). Alone in town it stops the game; with friends around the shared town keeps going.
  let started = !join;
  const alone = () => sim.roomSync.peers.size === 0;
  const settings = loadSettings();
  const resizeInterface = () => {
    applyInterfaceScale(settings.interfaceSize);
    hud.fitMenus();
  };
  const applySettings = () => {
    setMasterVolume(settings.muted ? 0 : settings.volume);
    cameraRig.shakeIntensity = settings.screenShake;
    setMenuFeel({ sounds: settings.menuSounds, motion: settings.menuMotion, play: playGameSfx });
    resizeInterface();
  };
  const change = (edit: () => void) => {
    edit();
    applySettings();
    saveSettings(settings);
  };
  applySettings();
  const percent = (v: number) => `${Math.round(v * 100)}%`;
  const onOff = [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }];
  let fpsEma = 60;
  const settingRows: SettingRow[] = [
    { section: 'Sound', label: 'Sound', kind: 'choice', options: onOff, get: () => (settings.muted ? 'off' : 'on'), set: (v) => change(() => { settings.muted = v === 'off'; }) },
    { section: 'Sound', label: 'Volume', kind: 'range', min: 0, max: 1, step: 0.05, show: percent, get: () => settings.volume, set: (v) => change(() => { settings.volume = v; }) },
    { section: 'Sound', label: 'Menu sounds', kind: 'choice', options: onOff, get: () => (settings.menuSounds ? 'on' : 'off'), set: (v) => change(() => { settings.menuSounds = v === 'on'; }) },
    { section: 'Mouse', label: 'Speed', kind: 'range', min: -1, max: 1, step: 0.1, show: (v) => percent(MOUSE_SPEED.max ** v), get: () => Math.log(settings.mouseSpeed) / Math.log(MOUSE_SPEED.max), set: (v) => change(() => { settings.mouseSpeed = MOUSE_SPEED.max ** v; }) },
    { section: 'Mouse', label: 'Invert mouse up/down', note: 'Also flips the nose when you fly with the mouse', kind: 'choice', options: onOff, get: () => (settings.invertY ? 'on' : 'off'), set: (v) => change(() => { settings.invertY = v === 'on'; }) },
    { section: 'Camera', label: 'Screen shake', kind: 'range', min: 0, max: 1, step: 0.1, show: percent, get: () => settings.screenShake, set: (v) => change(() => { settings.screenShake = v; }) },
    { section: 'Picture', label: 'Graphics', get note() { return `${Math.round(fpsEma)} frames a second right now`; }, kind: 'choice', options: [{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }], get: () => activeQuality, set: (v) => applyQuality(v as QualityPresetId, true) },
    // steps, not a slider: the slider would change size under the mouse that drags it
    { section: 'Picture', label: 'Text and menus', kind: 'choice', options: INTERFACE_SIZES, get: () => String(settings.interfaceSize), set: (v) => change(() => { settings.interfaceSize = Number(v); }) },
    { section: 'Picture', label: 'Menu motion', note: 'Off: menus fade in and nothing slides or bounces', kind: 'choice', options: onOff, get: () => (settings.menuMotion ? 'on' : 'off'), set: (v) => change(() => { settings.menuMotion = v === 'on'; }) },
    { section: 'Picture', label: 'Full screen', kind: 'choice', options: onOff, get: () => (document.fullscreenElement ? 'on' : 'off'), set: (v) => { if ((v === 'on') !== Boolean(document.fullscreenElement)) toggleFullscreen(); } },
  ];
  const pauseMenu = new PauseMenu(container, {
    settings: settingRows,
    alone,
    using: () => {
      const v = sim.getLocalVehicle();
      const kind = v && VEHICLE_ARCHETYPES[v.archetype];
      return !kind ? 'foot' : kind.air ? 'plane' : kind.water ? 'boat' : 'car';
    },
    outdated: () => crew?.outdated ?? false,
    onResume: () => grabMouse(),
  });
  /** The game itself stands still: before Start, and in the menu when nobody else is in town */
  const held = () => paused || !started || (pauseMenu.isOpen && alone());
  const agentRigs = new Map<string, AgentRig>();
  const itemRigs = new Map<string, ItemRig>();
  const pictures = new LoadoutPictures(() => agentRigs.get(sim.getLocalAgent().id), itemRigs);
  const inventory = new InventoryScreen(container, sim, pictures, () => {
    inventory.toggle();
    if (!menuOpen() && !gps.open) grabMouse();
  });
  hud.screens.onTrunk = (host, trunk) => inventory.drawTrunk(host, trunk);
  const menuOpen = () => inventory.open || !started || pauseMenu.isOpen || hud.isAnyModalBlockingPointer();
  const openPauseMenu = (page?: 'controls') => {
    keys.clear();
    edgePress.clear();
    mouseLookX = mouseLookY = 0;
    pauseMenu.open(page);
    releaseMouse();
    updateCaptureHint();
  };

  const vehicleRigs = new Map<string, VehicleRig>();
  const scannerRigs = new ScannerRigs();
  const friendItemRigs = new Map<string, { rig: ItemRig; item: Parameters<typeof createItemRig>[0] }>();
  const botBodyMeshes = new BotBodyMeshes(scene);
  const limpRigs = new LimpRigs();
  const culledWorldItems = new Set<string>();
  const peerMeshes = new Map<string, RemotePeerVisual>();

  // 5. Keyboard + Mouse-Look Input Tracking
  const keys = new Set<string>();
  const edgePress = new Set<string>();
  let screenHadCursor = false;
  let mapHadCursor = false;
  const drivingKeys = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);
  let mouseLookX = 0;
  let mouseLookY = 0;
  /** Wheel notches since the last sim step: a reel's drag (#556) */
  let wheel = 0;
  /** a plane's virtual control stick, driven by the mouse (#255) */
  let flightStick = 0;
  let fireRequested = false;
  /** Right mouse held: aim on foot (only while the mouse is captured; otherwise right-drag looks around) */
  let aimHeld = false;
  /** The left button has been down since it fired: automatic guns keep going */
  let fireHeld = false;
  const pointerLocked = () => document.pointerLockElement === renderer.domElement;
  /** The game let go of the mouse itself, to open something; otherwise it was the player, with Esc */
  let releasedAt = -Infinity;
  const releaseMouse = () => {
    if (!pointerLocked()) return;
    releasedAt = performance.now();
    document.exitPointerLock();
  };
  /** Browsers refuse the mouse for about a second after Esc, so ask once more */
  const grabMouse = (again = true) => {
    void Promise.resolve(renderer.domElement.requestPointerLock?.()).catch(() => {
      if (again) setTimeout(() => { if (!disposed && !menuOpen() && !gps.open && !pointerLocked()) grabMouse(false); }, 1300);
    });
  };
  /** Keys typed into a form field belong to the field, not the game. */
  const typingInto = (t: EventTarget | null) =>
    t instanceof HTMLElement && (t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
  /**
   * Every key belongs to the game except Esc (releases the mouse, leaves full screen) and F5 (reload); F11 is handled below as the
   * game's own full screen. Browser-reserved combos (Ctrl+W/T/N) only reach the game in that full screen, through
   * Keyboard Lock; OS shortcuts (Alt+Tab, Win) never do (#138).
   */
  const keepFromBrowser = (e: KeyboardEvent) => {
    if (e.code === 'Escape' || e.code === 'F5') return;
    e.preventDefault();
  };
  /** F11: our own full screen, so Keyboard Lock can hand Ctrl+W, Alt, Tab and friends to the game (Chrome/Edge, #138). */
  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen?.();
      return;
    }
    void document.documentElement.requestFullscreen?.().then(() => {
      const kb = (navigator as Navigator & { keyboard?: { lock?: () => Promise<void> } }).keyboard;
      void kb?.lock?.().catch(() => {});
      if (!menuOpen()) grabMouse();
    }).catch(() => {});
  };
  const onFullscreenChange = () => {
    if (!document.fullscreenElement) (navigator as Navigator & { keyboard?: { unlock?: () => void } }).keyboard?.unlock?.();
    pauseMenu.refresh();
  };
  // Without a captured mouse there is no mouse-look: say how to get it (hidden in automated captures).
  const captureHint = document.createElement('div');
  captureHint.textContent = 'CLICK TO PLAY  \u00b7  F11 FULL SCREEN';
  captureHint.style.cssText = 'position:absolute;left:50%;top:58%;transform:translateX(-50%);padding:7px 14px;background:rgba(17,10,31,0.88);color:#fdf3e7;font:700 13px/1 sans-serif;letter-spacing:0.14em;border-left:5px solid #ffd23f;pointer-events:none;z-index:5;display:none';
  container.appendChild(captureHint);
  const showCaptureHint = !navigator.webdriver;
  const updateCaptureHint = () => {
    const show = showCaptureHint && !pointerLocked() && !gps.open && !menuOpen();
    captureHint.style.display = show ? 'block' : 'none';
  };

  // Tap Q for the suppressor, hold for the Quick Bar. Driving still shifts immediately.
  let qTimer: number | undefined;
  const cancelQuick = () => {
    window.clearTimeout(qTimer);
    qTimer = undefined;
    if (inventory.wheeling) inventory.toggle();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (!started) return; // the join screen has the keyboard
    if (pauseMenu.isOpen) {
      if (e.code !== 'F11') return pauseMenu.key(e);
      e.preventDefault();
      if (!e.repeat) toggleFullscreen();
      return;
    }
    if (typingInto(e.target)) return;
    const code = e.code;
    if (inventory.wheeling) {
      e.preventDefault();
      if (code === 'Escape' || code === 'Tab') cancelQuick();
      return;
    }
    if (code === 'KeyQ' && !sim.getLocalAgent().vehicleId && !menuOpen() && !gps.open) {
      e.preventDefault();
      if (!e.repeat && qTimer === undefined) qTimer = window.setTimeout(() => {
        qTimer = undefined;
        if (menuOpen() || gps.open || sim.getLocalAgent().vehicleId) return;
        fireRequested = fireHeld = aimHeld = false;
        inventory.showWheel();
      }, 200);
      return;
    }
    if (code === 'Tab' && (e.altKey || e.metaKey || e.ctrlKey)) return;
    if (inventory.open || (code === 'Tab' && !gps.open && !hud.isAnyModalBlockingPointer())) {
      e.preventDefault();
      if (e.repeat) return;
      if (code === 'Tab' || code === 'Escape') {
        keys.clear();
        edgePress.clear();
        fireHeld = aimHeld = false;
        if (inventory.open) inventory.toggle();
        else { releaseMouse(); inventory.toggle(); return; }
        grabMouse();
      } else if (code === 'KeyR') inventory.rotate();
      else if (code === 'KeyG') inventory.drop();
      return;
    }
    keepFromBrowser(e);
    if (code === 'F11') {
      if (!e.repeat) toggleFullscreen();
      return;
    }
    if (hud.phoneOpen && hud.phone.key(code, e.repeat)) {
      e.preventDefault();
      return;
    }
    if (code === 'KeyR' && inventory.inTrunkScreen) {
      e.preventDefault();
      if (!e.repeat) inventory.rotate();
      return;
    }
    if (hud.screens.isOpen && hud.screens.key(code, e.repeat)) {
      e.preventDefault();
      return;
    }
    if (cashPrompt.isOpen && cashPrompt.key(code, e.repeat)) {
      e.preventDefault();
      return;
    }
    if (code === 'KeyM') {
      e.preventDefault();
      if (e.repeat) return;
      if (!gps.open) {
        releaseMouse();
        hud.togglePhone(false);
        sim.screens.close();
        gps.toggleOverlay(true);
      } else {
        gps.toggleOverlay(false);
        grabMouse();
      }
      return;
    }
    if (gps.open) {
      if (code === 'Escape') {
        e.preventDefault();
        gps.toggleOverlay(false);
        grabMouse();
      } else if (sim.getLocalVehicle() && drivingKeys.has(code)) {
        e.preventDefault();
        keys.add(code);
      }
      return;
    }
    // the quick-call row takes its number keys before the hand slots do
    const call = crewHud.callKey(code);
    if (call) {
      e.preventDefault();
      if (call !== 'close' && !e.repeat) sim.crewChat.ping(call, pingSpot());
      return;
    }
    if (!e.repeat && !hud.isAnyModalBlockingPointer() && (code === 'Enter' || code === 'NumpadEnter')) {
      e.preventDefault();
      keys.clear(); // nothing stays held while typing: a held W would drive off
      releaseMouse();
      crewHud.open();
      return;
    }
    if (code === 'KeyY' && !e.repeat && !hud.isAnyModalBlockingPointer()) crewHud.toggleCalls();
    if (!keys.has(code)) {
      edgePress.add(code);
      const inMenu = hud.isAnyModalBlockingPointer(); // these two act on the game behind it
      if (code === 'KeyC' && !inMenu) cameraRig.togglePlayMode();
      if (code === 'KeyH') {
        hud.togglePhone(false);
        sim.screens.close();
        hud.markControlTipSeen('help');
        openPauseMenu('controls');
        return;
      }
      if (code === 'KeyV' && showDebug) hud.toggleDebugBar();
      if (code === 'KeyP') hud.togglePhone();
      if (code === 'KeyB' && !inMenu) sim.hideoutTogglePlacementMode();
      if (code === 'BracketLeft' || code === 'BracketRight') sim.cyclePlacement(code === 'BracketRight' ? 1 : -1);
      if (code === 'Escape') {
        // Esc closes what is open first; with nothing open it is the menu
        if (sim.placementPreview?.active) {
          sim.hideoutCancelPlacement();
        } else {
          if (!e.repeat) openPauseMenu();
          return;
        }
      }
      // A menu needs the cursor: release the mouse while one is open; the next click into the game recaptures it.
      if (menuOpen()) releaseMouse();
    }
    keys.add(code);
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.code === 'KeyQ') {
      if (inventory.wheeling) {
        const choice = inventory.releaseWheel();
        if (choice >= 0) edgePress.add('Digit' + (choice + 1));
      } else if (qTimer !== undefined) {
        cancelQuick();
        if (!menuOpen() && !gps.open && !sim.getLocalAgent().vehicleId) edgePress.add('KeyQ');
      }
    }
    keys.delete(e.code);
    if (!typingInto(e.target)) keepFromBrowser(e); // e.g. a lone Alt release would focus the browser menu
  };
  // Alt-tab or a browser popup: drop held keys so nothing stays pressed (a stuck W drives off on its own).
  const onBlur = () => {
    cancelQuick();
    keys.clear();
    aimHeld = fireHeld = false;
  };
  const onMouseMove = (e: MouseEvent) => {
    if (inventory.wheeling) {
      const locked = pointerLocked();
      inventory.point(locked ? e.movementX : e.clientX, locked ? e.movementY : e.clientY, locked);
      return;
    }
    if (!started || pauseMenu.isOpen) return;
    if (pointerLocked() || (e.buttons & 2) !== 0) {
      const k = sim.tower.pose?.kind === 'scope' ? 0.22 : 1; // a telescope turns slowly
      mouseLookX += e.movementX * k * settings.mouseSpeed;
      mouseLookY += e.movementY * k * settings.mouseSpeed * (settings.invertY ? -1 : 1);
    }
  };
  const onMouseDown = (e: MouseEvent) => {
    if (e.target !== renderer.domElement || menuOpen()) return;
    if (e.button === 0) {
      // One click captures the mouse, on foot or driving, and it stays captured in and out of cars until Esc (#138).
      // Once captured, left-click fires on foot.
      if (!pointerLocked()) grabMouse();
      else if (!sim.getLocalVehicle()) fireRequested = fireHeld = true;
    } else if (e.button === 2 && pointerLocked()) {
      aimHeld = true;
    }
  };
  const onMouseUp = (e: MouseEvent) => {
    if (e.button === 2) aimHeld = false;
    if (e.button === 0) fireHeld = false;
  };
  const onWheel = (e: WheelEvent) => {
    // 100 px is one notch; a trackpad sends many small steps, some browsers count lines
    if (pointerLocked()) wheel -= Math.max(-1, Math.min(1, (e.deltaMode ? e.deltaY * 33 : e.deltaY) / 100));
  };
  // Right mouse is aim: never pop the browser's context menu over the game.
  const onContextMenu = (e: MouseEvent) => e.preventDefault();
  const onPointerLockChange = () => {
    if (inventory.wheeling) { cancelQuick(); return; }
    if (!pointerLocked()) {
      aimHeld = fireHeld = false;
      // Esc with the mouse captured never reaches the game as a key: losing the mouse is the only sign of it
      if (performance.now() - releasedAt > 1000 && document.hasFocus() && !menuOpen() && !gps.open) {
        if (sim.placementPreview?.active) sim.hideoutCancelPlacement();
        else if (cashPrompt.isOpen) {
          sim.cashGifts.close();
          cashPrompt.update(null);
        } else openPauseMenu();
      }
    } else if (menuOpen() || gps.open) {
      releaseMouse(); // granted late, when something had already opened
    }
    updateCaptureHint();
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('mousemove', onMouseMove);
  renderer.domElement.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  renderer.domElement.addEventListener('wheel', onWheel, { passive: true });
  renderer.domElement.addEventListener('contextmenu', onContextMenu);
  // the city's geometry is only kept on the graphics card, so if that restarts it has to be built again
  const onCardBack = () => window.location.reload();
  renderer.domElement.addEventListener('webglcontextrestored', onCardBack);
  document.addEventListener('pointerlockchange', onPointerLockChange);
  document.addEventListener('fullscreenchange', onFullscreenChange);
  window.addEventListener('blur', onBlur);

  const onResize = () => {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    renderer.setSize(w, h);
    postFx.setSize(w, h);
    cameraRig.setAspect(w / h);
    resizeInterface();
  };
  window.addEventListener('resize', onResize);

  const readInput = (): PlayerInput => {
    const inp = createEmptyPlayerInput();
    const modalBlocks = menuOpen() || gps.open;
    // you can also drive off from the auto shop's panel, which closes it
    const driving = (gps.open || sim.screens.open?.id === 'auto_bay') && sim.getLocalVehicle() !== null;
    if (!modalBlocks || driving) {
      // in a plane (#255) the up/down arrows and the mouse pitch the nose; W/S stay on the throttle
      const lv = sim.getLocalVehicle();
      const flying = Boolean(lv && VEHICLE_ARCHETYPES[lv.archetype].air);
      if (keys.has('KeyW') || (!flying && keys.has('ArrowUp'))) inp.throttle += 1;
      if (keys.has('KeyS') || (!flying && keys.has('ArrowDown'))) inp.throttle -= 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) inp.steer -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) inp.steer += 1;
      inp.handbrake = keys.has('Space');
      inp.horn = keys.has('KeyF');
      inp.winch = keys.has('KeyQ') ? 1 : keys.has('KeyZ') ? -1 : 0;
      if (flying) {
        // the mouse is a stick that springs back to centre
        flightStick = Math.max(-1, Math.min(1, flightStick - mouseLookY * 0.012));
        flightStick *= Math.exp(-2.5 / 60);
        const keysPitch = (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0);
        inp.flightPitch = keysPitch !== 0 ? keysPitch : flightStick;
      } else {
        flightStick = 0;
      }
    }
    if (!modalBlocks) {
      inp.strafe = inp.steer;
      inp.lookDeltaX = mouseLookX;
      inp.lookDeltaY = mouseLookY;
      inp.wheel = wheel;
      // Driving, the chase camera follows the car; hold Alt to swing it around with the mouse (#138)
      // A passenger has no wheel to hold, so their mouse always looks around (#238).
      cameraRig.setVehicleFreeLook(Boolean(sim.rideAlong.ride) || (Boolean(sim.getLocalVehicle()) && (keys.has('AltLeft') || keys.has('AltRight'))), mouseLookX, mouseLookY);
      // Shift sprints on foot; in a car it does nothing (no nitro, #135)
      inp.sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
      inp.shiftUp = edgePress.has('KeyQ');
      inp.shiftDown = edgePress.has('KeyZ');
      inp.enterExitVehicle = false;
      inp.interact = edgePress.has('KeyE');
      inp.interactHeld = keys.has('KeyE');
      inp.jam = !sim.getLocalAgent().vehicleId && keys.has('KeyJ');
      inp.drop = edgePress.has('KeyG');
      inp.give = !sim.getLocalAgent().vehicleId && edgePress.has('KeyF');
      inp.toggleMask = edgePress.has('KeyX');
      inp.maskHeld = keys.has('KeyX');
      const onFoot = !sim.getLocalAgent().vehicleId;
      // On foot: Space jumps, left-click fires, right-click (held) aims. In a car Space is the handbrake.
      inp.jump = onFoot && edgePress.has('Space');
      inp.aim = onFoot && aimHeld;
      inp.fireSidearm = onFoot && fireRequested;
      inp.fireHeld = onFoot && fireHeld;
      inp.toggleSuppressor = onFoot && edgePress.has('KeyQ');
      if (inp.fireSidearm || inp.fireHeld) {
        // Shots go where the crosshair (screen centre) points: send the camera ray.
        const cam = cameraRig.camera;
        const dir = cam.getWorldDirection(new THREE.Vector3());
        inp.aimOrigin = { x: cam.position.x, y: cam.position.y, z: cam.position.z };
        inp.aimDir = { x: dir.x, y: dir.y, z: dir.z };
      }
      inp.recover = edgePress.has('KeyR');
      inp.lockCar = edgePress.has('KeyK');
      if (edgePress.has('Digit1')) inp.selectSlot = 0;
      if (edgePress.has('Digit2')) inp.selectSlot = 1;
      if (edgePress.has('Digit3')) inp.selectSlot = 2;
    }
    // the dial works with the phone open too, whose Radio app shows the station
    inp.tuneRadio = Number(edgePress.has('Period')) - Number(edgePress.has('Comma'));
    mouseLookX = 0;
    mouseLookY = 0;
    wheel = 0;
    fireRequested = false;
    updateCaptureHint();
    edgePress.clear();
    return inp;
  };

  // Cars and people are drawn between their last two sim poses, so motion is even at any refresh rate.
  const poses = new PoseInterpolator();
  const civilianSounds = new CivilianSounds();
  /** The street is faint from a tunnel, and a tunnel from the street */
  const throughEarth = (pos: Vec3) => (sameLevel(sim.city, pos, cameraRig.camera.position) ? 1 : 0.2);
  const footsteps = new Footsteps(sim.city);
  const noInterp = params.get('interp') === '0';

  /** The friend's vehicle a passenger rides in, exactly as it's drawn, for the camera to follow (#238) */
  const rideView = () => {
    const { ride, car } = sim.rideAlong;
    const vis = ride && peerMeshes.get(ride.driverId);
    if (!car || !vis) return null;
    const { pos, yaw, pitch, roll } = vis.motion;
    return { ...car, pos, yaw, pitch, roll };
  };

  /** The engine the player drives or rides behind, and friends' (#238) */
  /** Vehicles running on burst tyres (#47) */
  let onRims: Parameters<RimSparks['update']>[0] = [];
  const crewEngines = (): RunningEngine[] => {
    const mine = sim.getLocalVehicle();
    const engines: RunningEngine[] = mine && !mine.disabled ? [{ id: mine.id, kind: mine.archetype, pos: mine.pos, vel: mine.vel, speed: mine.speed, revs: mine.rpm, own: true }] : [];
    for (const p of sim.roomSync.peers.values()) {
      const vis = p.inVehicle && peerMeshes.get(p.peerId);
      if (!vis) continue;
      const { pos, yaw } = vis.motion;
      engines.push({ id: p.peerId, kind: p.archetype, pos, vel: { x: Math.sin(yaw) * p.speed, y: 0, z: Math.cos(yaw) * p.speed }, speed: p.speed, revs: p.car?.revs ?? revsAtSpeed(p.archetype, p.speed), throttle: p.car?.throttle, own: sim.rideAlong.ride?.driverId === p.peerId });
    }
    return engines;
  };
  /** Their horns, tyres and crashes (#782), from the same cars as their engines */
  const crewCarNoises = (engines: RunningEngine[]): NoisyCar[] => engines.map(({ id, kind, pos, vel, own }) => {
    const mine = sim.getLocalVehicle();
    const noise = mine?.id === id ? sim.carNoise.news(mine) : sim.roomSync.peers.get(id)?.car;
    return { id, kind, pos, vel, own, skid: noise?.skid ?? 0, scrape: noise?.scrape ?? 0, horn: noise?.horn ?? false, bump: noise?.bump };
  });

  /** Everyone aboard shows in their seat (#238): drivers at the wheel or helm, and passengers wherever they ride */
  const seatCrews = (snap: ReturnType<typeof sim.getSnapshot>) => {
    cameraRig.riderSeat = sim.rideAlong.ride?.seat ?? null;
    const peers = new Map(snap.peers.map((p) => [p.peerId, p]));
    const ridden = (driverId: string): { rig: VehicleRig | undefined; kind: VehicleArchetypeId } | undefined => {
      const own = snap.localVehicle;
      if (driverId === sim.roomSync.peerId) return own ? { rig: vehicleRigs.get(own.id), kind: own.archetype } : undefined;
      const p = peers.get(driverId);
      return p?.inVehicle ? { rig: peerMeshes.get(driverId)?.vehicleRig, kind: p.archetype } : undefined;
    };
    const seat = (rig: AgentRig | undefined, who: { masked: boolean }, ride: Ride) => {
      const { rig: car, kind } = ridden(ride.driverId) ?? {};
      if (!rig || !car || !kind) return;
      const spec = getSeatSpecs(kind)[ride.seat];
      if (kind === 'boat') {
        if (spec) poseAsPassenger(rig, car, who, spec.localOffset);
      } else if (cabinShows(car)) sitInCar(rig, car, kind, ride.seat, who.masked);
    };
    for (const p of snap.peers) {
      const vis = peerMeshes.get(p.peerId);
      if (!vis) continue;
      const who = { masked: Boolean(p.masked) };
      if (p.inVehicle) {
        // a friend's vehicle runs its own animation too, which is also what keeps the sea out of a boat's cockpit
        moveVehicleParts(vis.vehicleRig, { ...standIn(p, vis.motion), winch: sim.friendTows.of(p.peerId, sim.props)?.winch }, sim.elapsedSec);
        vis.vehicleRig.setInside?.(cameraRig.insideVehicleId === `ride_${p.peerId}`);
        scannerRigs.update(vis.vehicleRig, Boolean(p.car?.scanner), sim.rideAlong.ride?.driverId === p.peerId && Boolean(sim.scanner.line(sim.city)), sim.elapsedSec, cameraRig.camera.position);
        if (p.archetype === 'boat') poseAtHelm(vis.agentRig, vis.vehicleRig, who, 0);
        else if (cabinShows(vis.vehicleRig)) sitInCar(vis.agentRig, vis.vehicleRig, p.archetype, 'driver', who.masked);
      } else if (p.riding) seat(vis.agentRig, who, p.riding);
      else {
        lightForCabin(vis.agentRig, false);
        if (p.roulette?.rail) poseOnStool(vis.agentRig, p.pos.y + 0.06);
      }
    }
    if (sim.rideAlong.ride && !cameraRig.hidesLocalBody) seat(agentRigs.get(snap.localAgent.id), snap.localAgent, sim.rideAlong.ride);
  };
  const cabinShows = (car: VehicleRig) => car.root.getWorldPosition(cabinAt).distanceTo(cameraRig.camera.position) < CABIN_RANGE;
  const cabinAt = new THREE.Vector3();

  /** Past every gun's range (gunConfig.ts) */
  const CREW_RANGE = 250;

  const SIREN_NEAR = 70;
  // inside the HUD, whose fonts and colours it uses
  const radioDisplay = new RadioDisplay(container.querySelector<HTMLElement>('.sr-hud') ?? container);
  /** The ears are the camera, and the walls those of the building you are in, unless the car is in there too */
  const radioEar = (car: Vec3) => {
    const axes = cameraRig.camera.matrixWorld.elements;
    const inside = sim.city.buildings.find((b) => b.id === sim.getLocalAgent().insideBuildingId);
    const walled = Boolean(inside) && (Math.abs(car.x - inside!.x) > inside!.width / 2 || Math.abs(car.z - inside!.z) > inside!.depth / 2);
    return { position: cameraRig.camera.position, rightX: axes[0], rightZ: axes[2], walled, through: throughEarth };
  };
  const updateRadio = () => {
    const quiet = held() || document.hidden;
    const now = quiet ? null : sim.carRadio.now();
    const outside = quiet || now ? null : sim.carRadio.outside();
    radio ??= createRadioPlayer();
    const ear = sim.getLocalAgent().pos;
    const siren = Boolean(now ?? outside) && sim.vehicles.some((v) => v.sirenActive && sameLevel(sim.city, v.pos, ear) && Math.hypot(v.pos.x - ear.x, v.pos.z - ear.z) < SIREN_NEAR);
    const ducked = hud.phoneOpen || siren;
    if (outside) radio?.update(outside, ducked, radioFrom(outside.pos, radioEar(outside.pos)), outside.from);
    else radio?.update(now, ducked, ABOARD, sim.getLocalVehicle()?.id ?? sim.rideAlong.ride?.driverId);
    radioDisplay.update(now, radio?.noSignal ?? false, overlaysVisible && !gps.open && !hud.isAnyModalBlockingPointer());
  };

  // Pre-allocated sets and cached snapshot reused across interpolated frames (zero GC churn)
  let cachedSnap: ReturnType<GameSimulation['getSnapshot']> | null = null;
  const activeVehIds = new Set<string>();
  const activeAgentIds = new Set<string>();
  const activeItemIds = new Set<string>();
  const bulkIds = new Set<string>();
  const activePeerIds = new Set<string>();
  let syncProf: Record<string, number> | null = null;
  let profFrameCount = 0;
  const syncSceneMeshes = (dt = 0, refreshSnap = true) => {
    const _p = syncProf;
    let _t0 = _p ? performance.now() : 0;
    const _m = (k: string) => {
      if (!_p) return;
      const now = performance.now();
      _p[k] = (_p[k] ?? 0) + (now - _t0);
      _t0 = now;
    };
    const snap = refreshSnap || !cachedSnap ? (cachedSnap = sim.getSnapshot()) : cachedSnap;
    _m('snapshot');
    if (frontSafeCash.length) {
      const laundromat = sim.city.frontBusinesses.find((f) => f.kind === 'laundromat');
      const shown = !laundromat || !sim.frontRaid.seized.get(laundromat.id) || cashInFrontSafe(snap.career, laundromat.id) > 0;
      for (const brick of frontSafeCash) brick.visible = shown;
    }
    syncDeadDrop(snap.career.order);
    streetOrderMeshes.update(snap);
    docks.update(snap.vehicles);
    for (const sound of civilianSounds.next(snap.civilianEvents, cameraRig.camera.position, throughEarth)) playGameSfx(sound.id, sound.volume);
    for (const id of sim.drainSfx()) playGameSfx(id, 0.75);
    for (const { power, side } of sim.nearMiss.drain()) playGameSfx('near_miss', power, side * 0.6);
    witnesses.visible = overlaysVisible;
    if (witnesses.visible) witnesses.update(sim.perception, snap.pedestrians, snap.agents, cameraRig.camera.position, sim.cameras.alerts);
    if (traffic && sim.traffic) traffic.root.visible = trafficReady;
    _m('witnesses');

    // Sync vehicles
    // the police chasing friends (#763) too, where their games have them
    const drawnVehicles = sim.friendCars.cars.length || sim.friendCruisers.cars.length || sim.friendTows.cars.length
      ? [...snap.vehicles, ...sim.friendCars.cars, ...sim.friendTows.cars, ...sim.friendCruisers.cars] : snap.vehicles;
    activeVehIds.clear();
    for (let i = 0; i < drawnVehicles.length; i++) activeVehIds.add(drawnVehicles[i].id);
    for (const [id, rig] of vehicleRigs) {
      if (!activeVehIds.has(id)) {
        removeRig(rig.root);
        vehicleRigs.delete(id);
      }
    }
    for (const v of drawnVehicles) {
      let rig = vehicleRigs.get(v.id);
      const paint = lookOfCar(v), inBooth = sim.paintShop.view()?.carId === v.id, coat = `${paint.color} ${paint.accentColor} ${paint.finish} ${inBooth}`;
      if (!rig || rig.root.userData.coat !== coat) { // new here, or resprayed (#949)
        if (rig) {
          easeObjectFade(rig.root, 1, 1); // solid again first: the next one shares its tyres and chrome
          removeRig(rig.root);
        }
        rig = createVehicleRig({ ...v, ...paint });
        rig.root.userData.coat = coat;
        scene.add(rig.root);
        vehicleRigs.set(v.id, rig);
      }
      const pose = poses.vehicle(v);
      syncVehicleRig(rig, pose, sim.elapsedSec);
      if (inBooth) { // light enough to choose by after dark
        const glow = 0.17 * sampleHarborLighting(townHours(sim.townClock)).night;
        for (const m of [rig.chassisMat, rig.stripeMat]) {
          m?.emissive.copy(m.color);
          if (m) m.emissiveIntensity = glow;
        }
      }
      if (sim.towing.role(v, snap.vehicles) === 'lifted' || sim.friendTows.lifts(v)) rig.smokeMesh.visible = false; // its engine is off, and it would hide the road from the truck
      rig.setInside?.(v.id === cameraRig.insideVehicleId);
      scannerRigs.update(rig, Boolean(v.scanner), v === sim.getLocalVehicle() && Boolean(snap.scannerLine), sim.elapsedSec, cameraRig.camera.position);
      rig.far?.(rig.root.position.distanceTo(cameraRig.camera.position) * Math.min(1, cameraRig.camera.fov / 60), !v.trunkOpen && Math.abs(rig.trunkPivot.rotation.x) < 0.02 && rig.rearDoors.every((d) => Math.abs(d.rotation.y) < 0.02) && v.impactFlash <= 0.1);
      const ghost = !inBooth && cameraRig.occludingVehicleIds.has(v.id) && v.id !== cameraRig.trunkShotVehicleId;
      easeObjectFade(rig.root, ghost ? OCCLUDER_ALPHA : 1);
    }

    taxiMeshes.update(snap, vehicleRigs, sim.elapsedSec);
    _m('vehicles');

    const makeAgentRig = (a: AgentState): AgentRig => {
      const rig = createAgentRig(a.suitColor, a.tieColor);
      if (a.storeCrew === 'guard') dressGuard(rig);
      else dressForRole(rig, { isPolice: a.isPolice || a.storeCrew === 'officer', isLocal: a.isLocal });
      return rig;
    };
    botBodyMeshes.update(snap.botBodies, sim.elapsedSec + (poses.alpha - 1) * FIXED_DT, poses.alpha, (id) => {
      const rig = agentRigs.get(id);
      agentRigs.delete(id);
      return rig;
    }, makeAgentRig);

    // Sync agents, and the officers on foot chasing friends (#768), where their games have them
    const others = [...sim.friendOfficers.people, ...sim.cameras.people];
    const drawnAgents = others.length ? [...snap.agents, ...others] : snap.agents;
    const cuffing = gunFx.holstered = cuffingOfficers(snap.critical, snap.peers, sim.friendOfficers.people);
    activeAgentIds.clear();
    for (let i = 0; i < drawnAgents.length; i++) activeAgentIds.add(drawnAgents[i].id);
    for (const [id, rig] of agentRigs) {
      if (!activeAgentIds.has(id)) {
        removeRig(rig.root);
        agentRigs.delete(id);
      }
    }
    bulkIds.clear();
    for (let i = 0; i < snap.items.length; i++) {
      const it = snap.items[i];
      if (it.category === 'bulk' && it.holderId) bulkIds.add(it.id);
    }
    for (const a of drawnAgents) {
      let rig = agentRigs.get(a.id);
      if (!rig) {
        if (!a.alive && !a.isLocal) continue; // their body has the rig
        rig = makeAgentRig(a);
        if (a.isLocal) {
          addOccludedSilhouette(rig);
          void dressCrew(rig, snap.career.bayIndex);
        }
        scene.add(rig.root);
        agentRigs.set(a.id, rig);
      }
      const held = a.slots[a.activeSlot];
      if (a.isLocal) cameraRig.carryingBulk = held !== null && bulkIds.has(held);
      const heldRig = held !== null && bulkIds.has(held) ? itemRigs.get(held) : undefined;
      const bulk = held !== null && bulkIds.has(held) && (heldRig ? itemHold(heldRig) : true);
      if (!a.vehicleId && !sim.rideAlong.ride) lightForCabin(rig, false);
      const lying = a.isLocal && snap.knockdown && !snap.knockdown.rise ? snap.knockdown.ragdoll : null;
      const limp = lying && snap.critical?.cuffs != null ? wristsBehind(lying) : lying;
      if (a.isLocal) limpRigs.before(rig, limp);
      let drawn = poses.agent(a, a.isLocal);
      const cuffed = cuffing.get(a.id);
      if (cuffed !== undefined) {
        const body = cuffed === null ? snap.knockdown?.ragdoll : peerMeshes.get(cuffed)?.fallen?.body;
        drawn = { ...drawn, vel: { x: 0, y: 0, z: 0 }, pose: 'cuffing', ...(body ? kneelBeside(body, drawn.pos) : {}) };
      }
      const towHook = a.isLocal && sim.towing.carrying(a, snap.vehicles) !== null;
      if (towHook) drawn = { ...drawn, slots: drawn.slots.map((s, i) => i === drawn.activeSlot ? 'tow_hook' : s) }; // held like any small thing
      syncAgentRig(rig, drawn, cameraRig.hidesLocalBody, bulk, towHook ? 'none' : gunFx.gunPose(a, snap, sim.elapsedSec), sim.elapsedSec);
      // the store around them is too far off to be drawn; within a rifle's reach they stay, as they can still be shot
      if (a.storeCrew && rig.root.position.distanceTo(cameraRig.camera.position) > CREW_RANGE && cityScene.inHiddenInterior(a.pos)) rig.root.visible = false;
      if (a.storeCrew) castShadows(rig.root, !cityScene.shadedIndoors(a.pos, cameraRig.camera.position));
      // Apply visible seated posture when using Inn / tower sit furniture (#713)
      if (a.isLocal && sim.tower.pose?.kind === 'sit' && !a.vehicleId && !cameraRig.hidesLocalBody) {
        rig.body.position.y = -0.38;
        rig.leftLeg.rotation.x = -Math.PI / 2;
        rig.rightLeg.rotation.x = -Math.PI / 2;
        (rig.leftLeg.userData.knee as THREE.Object3D | undefined)?.rotation.set(Math.PI / 2, 0, 0);
        (rig.rightLeg.userData.knee as THREE.Object3D | undefined)?.rotation.set(Math.PI / 2, 0, 0);
        rig.leftArm.rotation.x = -0.6;
        rig.rightArm.rotation.x = -0.6;
      }
      if (a.isLocal) limpRigs.after(rig, limp, a.pos, poses.alpha, dt || Math.min(0.25, Math.max(0, sim.elapsedSec - lastRenderSimSec)));
      if (a.isLocal) fishingRig.sync(rig, sim.fishing, dt || Math.min(0.25, Math.max(0, sim.elapsedSec - lastRenderSimSec)));
      // In the loading shot, once the load is in, the player steps out of the picture so the hold reads clearly.
      if (a.isLocal && cameraRig.isTrunkShot && !held) rig.root.visible = false;
      // the driver shows at the wheel, or at an open boat's helm (#233)
      const ridden = a.vehicleId && a.alive && !(a.isLocal && cameraRig.hidesLocalBody) ? snap.vehicles.find((v) => v.id === a.vehicleId) : undefined;
      const riddenRig = ridden && vehicleRigs.get(ridden.id);
      if (ridden && riddenRig) {
        if (VEHICLE_ARCHETYPES[ridden.archetype].water) poseAtHelm(rig, riddenRig, a, ridden.steerAngle);
        else if (cabinShows(riddenRig)) sitInCar(rig, riddenRig, ridden.archetype, 'driver', a.masked, ridden.steerAngle);
      }
    }

    // Sync physical items
    _m('agents');
    activeItemIds.clear();
    for (let i = 0; i < snap.items.length; i++) activeItemIds.add(snap.items[i].id);
    for (const [id, rig] of itemRigs) {
      if (!activeItemIds.has(id)) {
        removeRig(rig.root);
        itemRigs.delete(id);
        culledWorldItems.delete(id);
      }
    }
    const camPos = cameraRig.camera.position;
    for (const item of snap.items) {
      let rig = itemRigs.get(item.id);
      if (rig && (rig.prize ?? null) !== prizeShown(item)) { // a crate's prize has just got its name, or its model has loaded
        removeRig(rig.root);
        rig = undefined;
      }
      if (!rig) {
        const haul = snap.career.activeFreightJob; // the player's own pallets show what they carry
        rig = createItemRig({ ...item, freightCargo: haul && item.freightJobId === haul.id ? FREIGHT_JOBS[haul.offerIndex ?? 0]?.cargo : undefined });
        scene.add(rig.root);
        itemRigs.set(item.id, rig);
      }
      syncItemRig(rig, item, snap.items);
      if (item.holderId === null && item.inVehicleTrunkId === null) {
        const d = Math.hypot(item.pos.x - camPos.x, item.pos.y - camPos.y, item.pos.z - camPos.z);
        if (culledWorldItems.has(item.id)) {
          if (d <= 130) culledWorldItems.delete(item.id);
        } else if (d > 138) {
          culledWorldItems.add(item.id);
        }
        if (culledWorldItems.has(item.id)) rig.root.visible = false;
      } else {
        culledWorldItems.delete(item.id);
      }
      rig.syncCooler?.(coolerPowered(snap.career, item.placedHideoutItemId), dt);
      rig.syncVent?.(ventBusy(snap.career, item.placedHideoutItemId), dt);
      rig.syncBattery?.(item.placedHideoutItemId ? snap.career.powerUsed / powerLimit(snap.career) : 0, dt);
      rig.syncRats?.(snap.career.placedHideoutItems.find((p) => p.id === item.placedHideoutItemId)?.ratPen, dt);
      rig.syncLaptop?.(snap.laptop.near, dt);
      rig.syncStash?.(snap.screen?.id === 'cash_stash', dt);
      if (rig.syncDispatch && snap.localAgent.insideBuildingId === snap.career.activeHideoutId) rig.syncDispatch(snap.fleetRuns.map(r => `#${r.slot}  ${r.status}`));
      rig.syncKeys?.(snap.career.roadKey);
      rig.syncLocker?.(snap.screen?.id === 'tool_locker' && snap.screen.ref === item.placedHideoutItemId, dt);
    }
    // What friends placed in their Hideouts (#721): drawn where they put it, and nothing more
    const friendKinds = new Map(snap.friendPlaced.map((i) => [i.id, i.kind]));
    for (const [id, had] of friendItemRigs) {
      if (friendKinds.get(id) === had.item.kind) continue; // an id can come back as something else, from an older save
      removeRig(had.rig.root);
      friendItemRigs.delete(id);
    }
    for (const item of snap.friendPlaced) {
      let had = friendItemRigs.get(item.id);
      if (!had) {
        had = { rig: createItemRig(item), item };
        scene.add(had.rig.root);
        friendItemRigs.set(item.id, had);
        syncItemRig(had.rig, item, [item]);
      } else if (had.item !== item) {
        had.item = item; // their list changed: it may stand somewhere else now
        syncItemRig(had.rig, item, [item]);
      }
      had.rig.syncLaptop?.(false, dt); // its model stands open until told otherwise
      had.rig.root.visible = Math.hypot(item.pos.x - camPos.x, item.pos.y - camPos.y, item.pos.z - camPos.z) <= 130;
    }
    gunFx.placeHeldGuns(snap, sim.elapsedSec, itemRigs, agentRigs);
    for (const a of snap.agents) {
      const rig = agentRigs.get(a.id), heldId = a.vehicleId ? null : a.slots[a.activeSlot];
      if (!rig) continue;
      dropGuidebook(rig);
      const book = heldId === null ? undefined : snap.items.find((i) => i.id === heldId && i.kind === 'security_manual' && i.holderId === a.id);
      const bookRig = book && itemRigs.get(book.id);
      if (!bookRig) continue;
      bookRig.root.visible = rig.root.visible && !handsBusy(a) && !(a.isLocal && snap.knockdown);
      if (bookRig.root.visible) holdGuidebook(rig, bookRig.root, poses.agent(a, a.isLocal), sim.elapsedSec);
    }
    // Carry / trunk placement, pickup + load cues, payout popup, exhaust and tyre puffs
    // Cargo, carried loads and effects are placed from the same interpolated poses the rigs are drawn with,
    // so a carried pallet stays in the player's hands instead of trailing the body by a sim step.
    const drawnSnap = poses.alpha >= 1 ? snap : {
      ...snap,
      agents: snap.agents.map((a) => poses.agent(a, a.isLocal)),
      vehicles: snap.vehicles.map((v) => poses.vehicle(v)),
      localAgent: poses.agent(snap.localAgent, true),
      localVehicle: snap.localVehicle && poses.vehicle(snap.localVehicle),
    };
    doorMeshes.update(sim.doors, snap.localAgent.pos, camPos);
    _m('items');
    tillCard.update(sim.career.ownedFrontIds);
    chopLift.update(sim.chopLift, sim.chopBusySec, cameraRig.camera.position);
    lifts.update(snap.localAgent.pos);
    cameraRig.viewPose = sim.tower.pose?.kind ?? null;
    scopeRim.style.display = cameraRig.viewPose === 'scope' ? 'block' : 'none';
    labFx.update(sim.lab, sim.career, sim.elapsedSec, snap.localAgent.pos);
    glassFx.update(sim.glass, sim.elapsedSec, snap.localAgent.pos, camPos);
    heistFx.update(sim.elapsedSec, snap.localAgent);
    vaultFx.update(sim.elapsedSec, snap.localAgent, drawnSnap.agents);
    towCables.update(drawnSnap.vehicles, vehicleRigs, drawnSnap.agents, sim.towing.target(snap.localAgent, snap.vehicles), sim.elapsedSec, cameraRig.camera);
    feedbackFx.update(drawnSnap, sim.elapsedSec, itemRigs, vehicleRigs, camPos);
    // what you carry is put away while both hands are busy
    const inHand = snap.localAgent.slots[snap.localAgent.activeSlot];
    const inHandRig = inHand !== null && !bulkIds.has(inHand) && handsBusy(snap.localAgent) ? itemRigs.get(inHand) : undefined;
    if (inHandRig) inHandRig.root.visible = false;
    // Crosshair, shot tracers/flash/sparks/sound
    gunFx.update(snap, sim.elapsedSec, itemRigs, overlaysVisible && !snap.localAgent.vehicleId && !gps.open && !menuOpen() && !cameraRig.debugPreset && !cameraRig.freePose);

    // Sync remote multiplayer peers (#342)
    _m('doorsAndFx');
    activePeerIds.clear();
    for (let i = 0; i < snap.peers.length; i++) activePeerIds.add(snap.peers[i].peerId);
    for (const [id, vis] of peerMeshes) {
      if (!activePeerIds.has(id)) {
        removeRig(vis.root);
        peerMeshes.delete(id);
      }
    }
    const firing = gunFx.friendsFiring();
    for (const peer of snap.peers) {
      let vis = peerMeshes.get(peer.peerId);
      if (firing.has(peer.peerId)) vis?.hands.fired(sim.elapsedSec);
      if (!vis) {
        vis = createRemotePeerVisual(peer, (rig, bay) => {
          void dressCrew(rig, bay);
        });
        scene.add(vis.root);
        peerMeshes.set(peer.peerId, vis);
      } else {
        updateRemotePeerVisual(vis, peer, dt, sim.elapsedSec, sim.city);
      }
    }
    // yours, and friends' where their trucks are drawn this frame
    towCables.update(drawnSnap.vehicles, vehicleRigs, drawnSnap.agents, sim.towing.target(snap.localAgent, snap.vehicles), sim.elapsedSec, cameraRig.camera, snap.peers.flatMap((p) => {
      const tow = sim.friendTows.of(p.peerId, sim.props), vis = peerMeshes.get(p.peerId), left = sim.friendCars.cars.find((c) => c.ownerId === p.peerId);
      const truck = !vis ? undefined : p.inVehicle ? standIn(p, vis.motion) : left, rig = p.inVehicle ? vis?.vehicleRig : left && vehicleRigs.get(left.id);
      return tow && vis && truck && rig ? [{ id: `peer_${p.peerId}`, truck, rig, winch: tow.winch, load: tow.point, holder: { pos: vis.motion.pos, yaw: vis.motion.yaw } }] : [];
    }));
    const rolling: Parameters<RimSparks['update']>[0][number][] = drawnVehicles.map((v) => poses.vehicle(v));
    for (const p of snap.peers) {
      const vis = p.inVehicle && peerMeshes.get(p.peerId);
      if (vis) rolling.push({ ...standIn(p, vis.motion), grounded: true });
    }
    rimSparks.update(rolling, sim.elapsedSec, cameraRig.camera.position);
    onRims = rolling.filter((v) => v.flats && v.grounded);
    seatCrews(snap);
    gunFx.playFriendShots(sim.elapsedSec, cameraRig.camera, (id) => peerMeshes.get(id)?.hands.held ?? null);

    friendTags.visible = overlaysVisible;
    if (overlaysVisible) friendTags.update(snap.peers, (id) => peerMeshes.get(id)?.tagSpot, cameraRig.camera.position);
    // Footsteps (#593): yours, and friends' faded by distance
    const walkers = [localWalker(snap.localAgent, Boolean(sim.rideAlong.ride))];
    for (const p of snap.peers) {
      const vis = peerMeshes.get(p.peerId);
      if (vis) walkers.push(peerWalker(p, vis.motion));
    }
    footsteps.update(walkers, cameraRig.camera.position, playGameSfx);

    // Sync City Exit Bridge Status Light Gantries (Green = Open, Flashing Red = Blocked!)
    const curHour = townHours(sim.townClock);
    const watchLight = curfewLight(curHour);
    const nightAmt = curHour >= 21 || curHour < 5 ? 1 : curHour >= 18 ? (curHour - 18) / 3 : curHour < 7 ? 1 - (curHour - 5) / 2 : 0;
    cctvFx.update(sim.elapsedSec, sim.getLocalAgent(), nightAmt);
    coastGuard.update(sim.elapsedSec, inCurfew(curHour), nightAmt, sim.patrolClock, cameraRig.camera.position);
    heatLadder.update(sim.policeResponse.all, [sim.helicopter, ...sim.friendHelicopters.flying.values()], sim.elapsedSec, nightAmt, cameraRig.camera.position);
    for (const [bridgeId, handle] of cityScene.bridgeHandles) {
      handle.watchMat.emissiveIntensity = watchLight * 0.65;
      const blocked = snap.career.blockedBridgeIds.includes(bridgeId);
      handle.barricadeGroup.visible = blocked;
      if (blocked) {
        const pulse = Math.sin(sim.elapsedSec * 9) > 0 ? 1.6 : 0.45;
        handle.statusBarMat.color.setHex(0xef4444);
        handle.statusBarMat.emissive.setHex(0xef4444);
        handle.statusBarMat.emissiveIntensity = pulse;
      } else {
        handle.statusBarMat.color.setHex(0x22c55e);
        handle.statusBarMat.emissive.setHex(0x22c55e);
        handle.statusBarMat.emissiveIntensity = 1.05;
      }
    }

    for (const [id, { panel, closed }] of roomPanels) {
      panel.position.x = closed + (id === sim.roomDoor.home ? sim.roomDoor.open * ROOM_SLIDE : 0);
    }
    cityScene.updateProps(sim.props.bodies);
    placementPreviewMesh.update(sim.placementPreview);
    cityScene.updateLitter(snap.collectedLitterIds);
    const activeArmBin = snap.vehicles.find((v) => v.garbageArmBinId)?.garbageArmBinId;
    cityScene.updateGarbageBins(snap.collectedBinIds, activeArmBin);

    cityScene.secretBeacons.forEach((b, i) => {
      b.visible = sim.stashWaiting(sim.city.secretTriggers[i].id);
      b.scale.setScalar(1 + Math.sin(sim.elapsedSec * 3.5) * 0.08);
    });

    trialGates.sync(snap.trial, cameraRig.camera.position, dt);
    trialHud.sync(snap.trial, overlaysVisible && !gps.open && !hud.isAnyModalBlockingPointer());
    criticalHud.update(overlaysVisible && !gps.open ? snap.critical : null, snap.peers.length > 0);
    inventory.sync();
    canvasHud.sync(overlaysVisible && !gps.open && !hud.isAnyModalBlockingPointer());
    fishingHud.sync(sim.fishing, overlaysVisible && !gps.open && !hud.isAnyModalBlockingPointer());
    const insideBuilding = snap.localAgent.insideBuildingId
      ? sim.city.buildings.find((b) => b.id === snap.localAgent.insideBuildingId) ?? null
      : null;
    gps.trackInterior(insideBuilding, snap.localAgent.pos);
    gps.setFound(snap.career.foundShortcutIds ?? []);
    const insideHideout = Boolean(insideBuilding?.interior?.role === 'hideout');
    const showCornerMap = shouldShowCornerMinimap({
      overlaysVisible,
      insideHideout,
      fleetScreenOpen: snap.screen?.id === 'fleet_screen',
      placementActive: Boolean(sim.placementPreview?.active),
      fullMapOpen: gps.open,
    });
    gps.canvas.hidden = !showCornerMap;
    const call = snap.scannerLine;
    scannerHud.update(snap.scannerOn && showCornerMap, call);
    if (call && call.n !== scannerHeard && !held()) playGameSfx(call.urgent ? 'scanner_urgent' : 'scanner_call', 0.8);
    scannerHeard = call?.n ?? scannerHeard;
    if (showCornerMap || gps.open) {
      gps.crewPings = sim.crewChat.pings;
      gps.jam = sim.jamZone;
      gps.patrols = sim.scannedPatrols;
      gps.draw(snap.localVehicle?.pos ?? snap.localAgent.pos, snap.localVehicle?.yaw ?? snap.localAgent.yaw,
        snap.career.pinnedWaypoint, snap.career.blockedBridgeIds, sim.perception.zones,
        snap.screen?.id === 'fleet_screen' ? snap.dispatch.vans : null, crewMarkers(snap.peers, snap.career.pinnedWaypoint),
        Boolean(snap.localVehicle && VEHICLE_ARCHETYPES[snap.localVehicle.archetype]?.air && !snap.localVehicle.grounded),
        ownMarkers(sim.city, snap), !snap.localVehicle);
    }
    cityScene.updateNodeRings(snap.career.pinnedWaypoint, snap.localAgent.pos, snap.vehicles);
    cityScene.updateHideoutBooms(snap.vehicles, sim.elapsedSec);

    hud.setMapOpen(gps.open);
    hud.cashDisplayHold = feedbackFx.pendingCash(sim.elapsedSec);
    hud.deliveryBeat = feedbackFx.deliveryBeat(sim.elapsedSec);
    hud.update(snap);
    bustHud.update(snap, overlaysVisible && !gps.open);
    cabMesh.update(snap.quickCab);
    // behind a menu or the map its keys would still give
    if ((menuOpen() || gps.open) && !sim.cashGifts.prompt?.staged) sim.cashGifts.close();
    cashPrompt.update(sim.cashGifts.view());
    crackerBoard.update(sim.lockedCrates.showing(), sim.elapsedSec, snap.localAgent.pos, sim.lockedCrates.ready(snap.localAgent));
    crewHud.update(dt, sim.crewChat.lines, sim.crewChat.pings, cameraRig.camera, snap.localVehicle?.pos ?? snap.localAgent.pos, overlaysVisible && !gps.open);
    textToast.update(snap, sim.elapsedSec, hud.phoneOpen);
    if (started) updateNotice.update(dt, pauseMenu.isOpen);
    pauseMenu.update();
    // An item screen needs the cursor; closing it gives the mouse back to the game
    // (so do the phone and the controls)
    if (hud.isAnyModalBlockingPointer() !== screenHadCursor) {
      screenHadCursor = hud.isAnyModalBlockingPointer();
      if (screenHadCursor) {
        gps.toggleOverlay(false);
        releaseMouse();
      } else if (!menuOpen() && !gps.open) grabMouse();
    }
    // so does the big map, also when it's closed with its own button
    if (gps.open !== mapHadCursor) {
      mapHadCursor = gps.open;
      if (!gps.open && !menuOpen() && !pointerLocked()) renderer.domElement.requestPointerLock?.();
    }
  };

  // Paused/harness renders: catch the camera up on the sim time that passed since the last render (in
  // 60 Hz steps), so captures and recordings show the settled framing a player would see, not a lagging lens.
  let lastRenderSimSec = sim.elapsedSec;
  // The on-foot camera keeps the pinned job objective (e.g. a pallet pickup) in view beside the player.
  const camFocus = new THREE.Vector3();
  const updateCameraFocus = (dt: number) => {
    const wp = sim.career.pinnedWaypoint;
    cameraRig.focusPoint = wp ? camFocus.set(wp.x, 0, wp.z) : null;
    cameraRig.waterPoint = fishingRig.watch;
    cameraRig.showingCatch = fishingRig.showing;
    const table = rouletteRig.sync({ career: sim.career, peers: sim.roomSync.peers, me: sim.getLocalAgent(), simSec: sim.elapsedSec, camera: cameraRig.camera, dt });
    canvasPractice?.sync(sim.getLocalAgent(), dt);
    cameraRig.closeUp = canvasRig.sync(cameraRig.camera, dt) ?? table ?? wireRig.sync(cameraRig.camera, dt, sim.getLocalAgent().utilityBelt.cutters) ?? benchRig.sync(cameraRig.camera, dt, sim.benchNear, sim.career)
      ?? paintCamera.sync(paintedCar(), dt);
  };
  // Cull against the final camera for this frame, including debug camera jumps.
  const updateStreetLife = () => {
    const { camera } = cameraRig, people = (cachedSnap ?? sim.getSnapshot()).pedestrians;
    crowd.update(people, camera.position, sim.elapsedSec + (poses.alpha - 1) * FIXED_DT, poses.alpha, camera);
    cityScene.updateBillboards(sim.elapsedSec, camera);
    if (traffic?.root.visible && sim.traffic)
      traffic.update(sim.traffic.cars, poses.alpha, sim.elapsedSec, townHours(sim.townClock), camera);
  };
  const renderOnce = () => {
    poses.alpha = 1;
    renderer.info.reset();
    syncSceneMeshes();
    const camSteps = Math.max(1, Math.min(180, Math.round((sim.elapsedSec - lastRenderSimSec) * 60)));
    lastRenderSimSec = sim.elapsedSec;
    updateCameraFocus(camSteps / 60);
    for (let i = 1; i < camSteps; i++) cameraRig.update(sim.tower.seated(sim.getLocalAgent()), sim.getLocalVehicle() ?? rideView(), sim.vehicles[0], 1 / 60);
    cameraRig.update(sim.tower.seated(sim.getLocalAgent()), sim.getLocalVehicle() ?? rideView(), sim.vehicles[0], 1 / 60);
    leanToLock(sim.getLocalAgent(), 1 / 60);
    updateStreetLife();
    skyDome.position.copy(cameraRig.camera.position);
    hud.updateObjectiveMarker(cameraRig.camera);
    feedbackFx.updateOverlay(cameraRig.camera, sim.elapsedSec, cameraRig.insideVehicleId !== null);
    updateMaskUp();
    updateLighting();
    cityScene.updateInteriors(cameraRig.camera.position, QUALITY_PRESETS[activeQuality].interiorCullDistance);
    lightRooms();
    nearDetail(cameraRig.camera.position);
    updateFpsGun();
    updateLock(0);
    if (shouldUpdateShadowMap(shadowSync, 1, lighting.sun.target.position.x, lighting.sun.target.position.z, true)) {
      renderer.shadowMap.needsUpdate = true;
    }
    postFx.render();
  };

  // Smoothness probe ring buffer (a few numbers per frame), read through takeFrameStats().
  const frameStats: FrameStat[] = [];
  const recordFrameStat = (dtMs: number, steps: number, cpuMs: number) => {
    const localVeh = sim.getLocalVehicle();
    const rig = localVeh ? vehicleRigs.get(localVeh.id) : agentRigs.get(sim.getLocalAgent().id);
    const p = rig?.root.position;
    const c = cameraRig.camera.position;
    frameStats.push({ dtMs, steps, cpuMs, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, subject: p ? [p.x, p.y, p.z] : [0, 0, 0], cam: [c.x, c.y, c.z] });
    if (frameStats.length > 1200) frameStats.shift();
  };

  // Opt-in per-phase profiler (zero overhead unless startFrameProfile() is called)
  let profilingFrames = false;
  const phaseStats: FramePhaseStat[] = [];
  window.__HARBOR_HEAT_DEBUG__ = {
    takeFrameStats: () => frameStats.splice(0, frameStats.length),
    startCpuHotspots: () => {
      profFrameCount = 0;
      sim.stepProfile = {};
      syncProf = {};
    },
    takeCpuHotspots: () => {
      const simOut = sim.stepProfile ?? {};
      const syncOut = syncProf ?? {};
      sim.stepProfile = null;
      syncProf = null;
      const n = Math.max(1, profFrameCount);
      for (const k of Object.keys(simOut)) simOut[k] = Number((simOut[k] / n).toFixed(3));
      for (const k of Object.keys(syncOut)) syncOut[k] = Number((syncOut[k] / n).toFixed(3));
      return { frames: profFrameCount, sim: simOut, sync: syncOut };
    },
    startFrameProfile: () => {
      phaseStats.length = 0;
      profilingFrames = true;
    },
    takeFrameProfile: () => {
      profilingFrames = false;
      return phaseStats.splice(0, phaseStats.length);
    },
    setShadowAutoUpdate: (enabled) => {
      renderer.shadowMap.autoUpdate = enabled;
      if (enabled) renderer.shadowMap.needsUpdate = true;
    },
    getRenderBreakdown: () => {
      const cam = cameraRig.camera;
      cam.updateMatrixWorld();
      const projView = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      const frustum = new THREE.Frustum().setFromProjectionMatrix(projView);
      const worldSphere = new THREE.Sphere();
      const buckets = new Map<string, { group: string; draws: number; instances: number; triangles: number; shadowDraws: number; shadowTriangles: number }>();
      const labelOf = (o: THREE.Object3D): string => {
        let cur: THREE.Object3D | null = o;
        while (cur && cur !== scene) {
          if (cur.name && cur.name !== 'near-block') return cur.name;
          cur = cur.parent;
        }
        const m = o as THREE.Mesh;
        const mat = Array.isArray(m.material) ? 'multi' : (m.material?.name || m.material?.type || 'nomat');
        const g = m.geometry?.type || 'nogeo';
        const isInst = (m as unknown as THREE.InstancedMesh).isInstancedMesh ? 'inst' : 'mesh';
        return `${isInst}:${g}:${mat}`;
      };
      const triCount = (g: THREE.BufferGeometry): number => {
        const idx = g.index;
        const count = idx ? idx.count : (g.attributes.position?.count ?? 0);
        return Math.floor(count / 3);
      };
      const visit = (o: THREE.Object3D): void => {
        if (!o.visible) return;
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh && mesh.geometry) {
          const inst = (mesh as unknown as THREE.InstancedMesh).isInstancedMesh ? (mesh as unknown as THREE.InstancedMesh) : null;
          const copies = inst ? inst.count : mesh.geometry instanceof THREE.InstancedBufferGeometry ? mesh.geometry.instanceCount : 1;
          if (copies > 0) {
            let inView = true;
            if (mesh.frustumCulled && !inst) {
              if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
              if (mesh.geometry.boundingSphere) {
                worldSphere.copy(mesh.geometry.boundingSphere).applyMatrix4(mesh.matrixWorld);
                inView = frustum.intersectsSphere(worldSphere);
              }
            }
            const tris = triCount(mesh.geometry) * copies;
            const key = labelOf(mesh);
            let b = buckets.get(key);
            if (!b) buckets.set(key, (b = { group: key, draws: 0, instances: 0, triangles: 0, shadowDraws: 0, shadowTriangles: 0 }));
            if (inView) {
              b.draws += 1;
              b.instances += copies;
              b.triangles += tris;
            }
            if (mesh.castShadow) {
              b.shadowDraws += 1;
              b.shadowTriangles += tris;
            }
          }
        }
        for (const c of o.children) visit(c);
      };
      visit(scene);
      const groups = [...buckets.values()]
        .filter((g) => g.draws > 0 || g.shadowDraws > 0)
        .sort((a, b) => b.draws - a.draws || b.triangles - a.triangles);
      return {
        rendererCalls: renderer.info.render.calls,
        rendererTriangles: renderer.info.render.triangles,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        groups,
      };
    },
    setVerificationView: (target, angle = 'approach') => {
      cameraRig.setVerificationView(target, angle);
      renderOnce();
    },
    setHour: (hour) => {
      if (hour !== null) setClockHour(hour);
      renderOnce();
    },
    setFreePose: (pose) => {
      cameraRig.freePose = pose ? { pos: new THREE.Vector3(pose[0], pose[1], pose[2]), lookAt: new THREE.Vector3(pose[3], pose[4], pose[5]) } : null;
      renderOnce();
    },
    setHudVisible: (visible) => {
      hud.setVisible(visible);
      feedbackFx.setVisible(visible);
      overlaysVisible = visible;
      gunFx.setVisible(visible);
      if (!visible) {
        holdRing.update(null);
        criticalHud.update(null, false);
      }
      if (!visible) gps.toggleOverlay(false);
      renderOnce();
    },
    resetWorld: () => {
      sim.resetWorld();
      session.attach();
      renderOnce();
    },
    setHeat: (heat) => {
      sim.career.heat = 0;
      sim.addHeat(heat);
      renderOnce();
    },
    toggleMap: (open) => {
      gps.toggleOverlay(open);
      renderOnce();
    },
    teleportLocalCar: (x, y, z, yaw = Math.PI) => {
      const v = sim.getLocalVehicle() ?? sim.vehicles[0];
      if (v) {
        v.pos = { x, y, z };
        v.vel = { x: 0, y: 0, z: 0 };
        v.yaw = yaw;
        settleBody(v);
        renderOnce();
      }
    },
    getSpatialReport: () => sim.spatialReport,
    getCameraPose: () => {
      const cam = cameraRig.camera;
      const d = cam.getWorldDirection(new THREE.Vector3());
      return [cam.position.x, cam.position.y, cam.position.z, d.x, d.y, d.z];
    },
    getStateSummary: () => {
      const s = sim.getSnapshot();
      return {
        title: s.hud.title,
        spatialPassed: sim.spatialReport.passed,
        vehicles: s.vehicles.length,
        agents: s.agents.length,
        pedestrians: s.pedestrians.length,
        walking: s.pedestrians.filter((p) => p.speed > 0).length,
        traffic: sim.traffic?.cars.map(({ id, lane, speed, trips }) => ({ id, lane, speed, trips })),
        items: s.items.length,
        district: s.currentDistrict,
        heat: s.career.heat,
        blockedBridges: s.career.blockedBridgeIds,
        police: s.vehicles.filter((v) => v.archetype === 'police').map(({ id, pos, yaw }) => ({ id, x: pos.x, z: pos.z, yaw })),
      };
    },
    renderNow: renderOnce,
    setPaused: (p) => {
      paused = p;
      renderOnce();
    },
    runCommand: (cmd) => {
      agentHarness ??= new AgentHarness({ sim });
      const res = runCommand(agentHarness, cmd);
      renderOnce();
      return res;
    },
    openPanel: (panel) => {
      if (panel === 'pause' || panel === 'settings' || panel === 'controls') pauseMenu.open(panel === 'pause' ? 'home' : panel);
      else pauseMenu.close();
      hud.togglePhone(panel === 'phone');
      if (panel !== 'screen') sim.screens.close();
      gps.toggleOverlay(panel === 'map');
      if (hud.isDebugBarOpen() !== (panel === 'debug')) hud.toggleDebugBar();
      if (panel === 'chat') crewHud.open();
      else crewHud.close();
      crewHud.toggleCalls(panel === 'calls');
      renderOnce();
    },
    setQuality: (id) => applyQuality(id, false),
    getQuality: () => activeQuality,
    whenShadersReady: () => initialWarmup,
  };

  const urlTarget = params.get('verifyTarget') as DebugTargetId | null;
  const urlAngle = (params.get('verifyAngle') as DebugAngleId | null) || 'approach';
  if (params.get('hideHud') === '1') {
    hud.setVisible(false);
    feedbackFx.setVisible(false);
    overlaysVisible = false;
    gunFx.setVisible(false);
  }
  if (urlTarget) cameraRig.setVerificationView(urlTarget, urlAngle);

  let rafId = 0;
  let mounted = false;
  let paused = params.get('paused') === '1';
  let agentHarness: AgentHarness | null = null;
  let lastTime = 0;
  let accumulator = 0;
  const FIXED_DT = 1 / 60;

  const frame = (now: number) => {
    rafId = requestAnimationFrame(frame);
    const rawDtMs = lastTime ? now - lastTime : 16.67;
    const frameDt = Math.min(0.05, Math.max(0, rawDtMs / 1000));
    lastTime = now;
    fpsEma = fpsEma * 0.9 + (1000 / Math.max(1, rawDtMs)) * 0.1;
      const prof = profilingFrames;
    const cpuStart = performance.now();
    renderer.info.reset();
    accumulator += frameDt;
    syncTraffic();
    sim.townTime.pause(started && pauseMenu.isOpen && alone());
    if (held()) {
      accumulator = 0;
      if (!paused) sim.roomSync.connect(); // the game's own steps do this otherwise
    }
    let steps = 0;
    while (accumulator >= FIXED_DT) {
      poses.capture([...sim.vehicles, ...sim.friendCruisers.cars], [...sim.agents, ...sim.friendOfficers.people, ...sim.cameras.people]);
      sim.step(readInput(), FIXED_DT);
      accumulator -= FIXED_DT;
      steps++;
    }
    const tSim = prof ? performance.now() : 0;
    // ?interp=0 draws raw sim poses (A/B checks of frame smoothness)
    poses.alpha = held() || noInterp ? 1 : accumulator / FIXED_DT;
    syncSceneMeshes(frameDt, steps > 0 || held());
    if (syncProf) profFrameCount++;
    const tSync = prof ? performance.now() : 0;
    updateCameraFocus(frameDt);
    // Mouse movement since the last 60 Hz sim step is previewed on the camera right away, so looking around
    // stays smooth on high-refresh screens (the sim applies the same delta on its next step).
    const me = poses.agent(sim.getLocalAgent(), true);
    const simVeh = sim.getLocalVehicle();
    const localVeh = simVeh ? poses.vehicle(simVeh) : rideView();
    const viewAgent =
      !localVeh && !sim.knockdown.down && sim.fishing.line?.phase !== 'fight' && !sim.roulette.seat && !sim.canvases.active && (!sim.locks.active || aimHeld) && !sim.wires.box && !sim.benchHands.bench && (mouseLookX !== 0 || mouseLookY !== 0) && !(hud.phoneOpen || hud.screens.isOpen)
        ? { ...me, yaw: me.yaw - mouseLookX * LOOK_SENS_X, pitch: Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, me.pitch - mouseLookY * LOOK_SENS_Y)) }
        : me;
    cameraRig.knockedDown = sim.knockdown.down;
    cameraRig.towed = simVeh ? sim.towing.trailing(simVeh, sim.vehicles) : null;
    cameraRig.update(sim.tower.seated(viewAgent), localVeh, sim.vehicles[0] && poses.vehicle(sim.vehicles[0]), frameDt);
    leanToLock(viewAgent, frameDt);
    updateStreetLife();
    const tCam = prof ? performance.now() : 0;
    const { camera } = cameraRig;
    camera.updateMatrixWorld();
    const axes = camera.matrixWorld.elements;
    if (!held() && !document.hidden) {
      engineAudio ??= createEngineAudio();
      const engines = crewEngines(), ear = { position: camera.position, rightX: axes[0], rightZ: axes[2] };
      engineAudio?.update(engines, ear, cameraRig.playMode === 'driver');
      carNoises ??= createCarNoiseAudio();
      carNoises?.update(crewCarNoises(engines), ear);
      rimAudio ??= createRimAudio();
      rimAudio?.update(onRims.map((v) => ({ id: v.id, pos: v.pos, speed: v.speed, flats: flatCount(v) })), ear);
    } else silenceEngines();
    if (sim.traffic && !held() && !document.hidden) {
      trafficAudio ??= createTrafficAudio();
      trafficAudio?.update(sim.traffic.cars.filter((c) => c.health !== 0), { position: camera.position, rightX: axes[0], rightZ: axes[2], through: throughEarth });
    } else silenceTraffic();
    updateRadio();
    const tAudio = prof ? performance.now() : 0;
    skyDome.position.copy(cameraRig.camera.position);
    hud.updateObjectiveMarker(cameraRig.camera);
    feedbackFx.updateOverlay(cameraRig.camera, sim.elapsedSec, cameraRig.insideVehicleId !== null);
    updateMaskUp();
    updateFpsGun(frameDt);
    updateLock(frameDt);
    const tHud = prof ? performance.now() : 0;
    updateLighting();
    cityScene.updateInteriors(cameraRig.camera.position, QUALITY_PRESETS[activeQuality].interiorCullDistance);
    lightRooms();
    nearDetail(cameraRig.camera.position);
    const tLight = prof ? performance.now() : 0;
    if (shouldUpdateShadowMap(shadowSync, steps, lighting.sun.target.position.x, lighting.sun.target.position.z, false)) {
      renderer.shadowMap.needsUpdate = true;
    }
    postFx.render();
    const tEnd = performance.now();
    if (prof) {
      phaseStats.push({
        dtMs: rawDtMs,
        steps,
        totalCpuMs: tEnd - cpuStart,
        simStepMs: tSim - cpuStart,
        syncSceneMs: tSync - tSim,
        camTrafficMs: tCam - tSync,
        audioMs: tAudio - tCam,
        hudFxMs: tHud - tAudio,
        lightingCullMs: tLight - tHud,
        renderMs: tEnd - tLight,
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
      });
    }
    recordFrameStat(rawDtMs, steps, tEnd - cpuStart);
  };

  applyQuality(activeQuality, false);
  syncSceneMeshes(0);
  updateCameraFocus(0);
  cameraRig.update(sim.getLocalAgent(), sim.getLocalVehicle(), sim.vehicles[0], 1 / 60);
  updateLighting();
  cityScene.updateInteriors(cameraRig.camera.position, QUALITY_PRESETS[activeQuality].interiorCullDistance);
  lightRooms();
  shareShadowMaterials(scene);
  const initialWarmup = shaderWarmup.warmupScene();
  mounted = true;

  const open = () => {
    renderOnce();
    lastTime = 0;
    rafId = requestAnimationFrame(frame);
    join?.ready((name) => {
      sim.setPlayerName(name);
      started = true;
      session.entered();
      grabMouse();
    });
  };
  let warmupVeil: HTMLDivElement | null = null;
  if (join && !navigator.webdriver) {
    // the join screen covers the town meanwhile; a failed warm-up only costs a few stutters
    void initialWarmup.catch(() => {}).then(() => disposed || open());
  } else if (!params.has('paused') && !navigator.webdriver) {
    warmupVeil = document.createElement('div');
    warmupVeil.style.cssText =
      'position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:rgba(12,8,24,0.92);color:#fdf3e7;font:700 14px/1.2 monospace;letter-spacing:0.18em;z-index:40;pointer-events:none';
    const label = document.createElement('div');
    label.textContent = "WARMING SHADERS · HARBOR CITY '86";
    const bar = document.createElement('div');
    bar.style.cssText = 'width:220px;height:4px;background:rgba(255,210,63,0.22);overflow:hidden';
    const fill = document.createElement('div');
    fill.style.cssText = 'width:100%;height:100%;background:#ffd23f';
    bar.appendChild(fill);
    warmupVeil.append(label, bar);
    container.appendChild(warmupVeil);
    void initialWarmup.then(() => {
      if (disposed) return;
      warmupVeil?.remove();
      warmupVeil = null;
      open();
    });
  } else open();

  const dispose = () => {
    cancelAnimationFrame(rafId);
    warmupVeil?.remove();
    setAsyncShaderPrewarmer(null);
    shaderWarmup.dispose();
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('mousemove', onMouseMove);
    renderer.domElement.removeEventListener('mousedown', onMouseDown);
    renderer.domElement.removeEventListener('wheel', onWheel);
    window.removeEventListener('mouseup', onMouseUp);
    renderer.domElement.removeEventListener('contextmenu', onContextMenu);
    renderer.domElement.removeEventListener('webglcontextrestored', onCardBack);
    document.removeEventListener('pointerlockchange', onPointerLockChange);
    document.removeEventListener('fullscreenchange', onFullscreenChange);
    window.removeEventListener('blur', onBlur);
    captureHint.remove();
    cancelQuick();
    inventory.dispose();
    pauseMenu.dispose();
    window.removeEventListener('resize', onResize);
    sim.dispose();
    fishingRig.dispose();
    fishingHud.dispose();
    rouletteRig.dispose();
    trialGates.dispose();
    trialHud.dispose();
    canvasRig.dispose();
    lockView.dispose();
    wireRig.dispose();
    benchRig.dispose();
    canvasHud.dispose();
    taxiMeshes.dispose();
    crowd.dispose();
    witnesses.dispose();
    friendTags.dispose();
    heatLadder.dispose();
    glassFx.dispose();
    disposed = true;
    traffic?.dispose();
    document.removeEventListener('visibilitychange', silenceTraffic);
    document.removeEventListener('visibilitychange', silenceEngines);
    window.removeEventListener('pagehide', saveSession);
    document.removeEventListener('visibilitychange', saveWhenHidden);
    window.removeEventListener('pagehide', sayGoodbye);
    document.removeEventListener('visibilitychange', silenceRadio);
    silenceRadio();
    silenceTraffic();
    silenceEngines();
    postFx.dispose();
    environment.dispose();
    renderer.dispose();
    container.innerHTML = '';
  };
  bay?.whenMoved((save) => {
    const saved = save ? handOverCareer(sim.career) : null;
    markEphemeralCareer(sim.career);
    setMasterVolume(0);
    dispose();
    join?.close();
    void new JoinScreen(document.body).ask('moved').then(reloadAndTake);
    return saved;
  });
  return dispose;
}
