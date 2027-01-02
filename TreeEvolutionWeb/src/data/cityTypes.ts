// New Hope City (web only, Phase D, user 2026-12-13: "an actual Tokyo kind of city", big): typed and validated
// cityTuning.json. The city is its own scene; its coordinates sit around Origin, far from the forest and the map.
import raw from './cityTuning.json';

export type MainBuildingId = 'konbini' | 'ramen' | 'hunter';

export interface MainBuildingTuning {
  Id: MainBuildingId;
  Name: string;
  Kind: string;
  Block: [number, number]; // block column, row
  Width: number; // m along the street it faces
  Depth: number;
  Height: number;
  Color: string;
  SignColor: string;
  SignText: string;
}

export interface CityTuning {
  Origin: [number, number];
  SpeedMultiplier: number; // × the human's speed in the city
  ArriveOffset: number; // m from the city gate you appear at, towards the city
  HumanRadius: number; // m: the human is pushed out of buildings by this much
  Grid: {
    BlocksX: number;
    BlocksZ: number;
    BlockSize: number; // m, a block including its sidewalk
    StreetWidth: number;
    AvenueWidth: number;
    Avenues: number[]; // road gaps (0 = the outer edge) that are wide avenues, both ways
    Sidewalk: number;
    SidewalkHeight: number;
    AlleyWidth: number;
    LotMin: number;
    LotMax: number;
    LotGap: number;
  };
  Heights: {
    CentreMin: number;
    CentreMax: number;
    EdgeMin: number;
    EdgeMax: number;
    ShopChance: number; // a lot that is a low shop instead
    ShopMin: number;
    ShopMax: number;
    FloorHeight: number;
    WindowSpacing: number;
  };
  Gate: { OutFromEdge: number; TriggerRadius: number; RearmDistance: number; Color: string };
  MainBuildings: MainBuildingTuning[];
  Neon: {
    Colors: string[];
    Words: string[];
    VerticalChance: number;
    ShopSignChance: number;
    MaxSigns: number;
    DayBrightness: number;
    NightBrightness: number;
  };
  Street: { LampSpacing: number; LampHeight: number; VendingChance: number };
  Look: {
    Asphalt: string;
    Sidewalk: string;
    Marking: string;
    Lamp: string;
    Vending: string[];
    Facades: string[];
    DaySky: string;
    NightSky: string;
    FogNear: number;
    FogFar: number;
    DayLight: number;
    NightLight: number;
    WindowDay: number;
    WindowNight: number;
    LitWindows: number;
  };
  Signs: {
    StandOff: number; // m a vertical banner stands off its facade
    FaceGap: number; // m flat signs sit off the facade
    Vertical: { Width: number; Height: number; MinBuilding: number; CornerInset: number; LowestTop: number; TopSpread: number; RoofGap: number };
    Shop: { Height: number; Y: number; MaxWidth: number; Fill: number };
    Main: { Height: number; Fill: number; TopGap: number; AboveShop: number };
  };
  Props: {
    MainDoorOut: number; // m in front of a main building's face, where its door trigger is
    Curb: number; // m lamps stand in from the block edge
    VendingOut: number;
    VendingSpan: [number, number]; // where along a front a vending machine may stand (0..1)
    LampPole: number;
    LampHead: [number, number, number];
    VendingSize: [number, number, number]; // w, h, d
    DoorSize: [number, number];
    DoorInset: number;
  };
  Markings: { Y: number; ZebraStripe: number; ZebraGap: number; ZebraDepth: number; DashLength: number; DashGap: number; DashWidth: number };
  Render: {
    GroundMargin: number; // m of road beyond the city edge
    WindowCells: number; // windows per texture repeat, each way
    WindowCellPx: number;
    WindowRect: [number, number, number, number]; // x, y, w, h of a window inside its cell (0..1)
    LampGlow: [number, number]; // lamp colour × (a + b × night)
    DoorGlow: [number, number];
    SunOffset: [number, number, number];
  };
  /** Phase D step 2: a main building's glowing door loads its room. */
  Doors: { TriggerRadius: number; RearmDistance: number; ArriveOut: number };
  Rooms: {
    Origin: [number, number]; // every room is its own scene centred here
    ExitTrigger: number;
    ExitRearm: number;
    ArriveIn: number; // m in from the entrance wall you appear at
    WallInset: number; // the human stays this far from the walls
    DoorSize: [number, number];
    Light: number;
    Ambient: number;
    LampDrop: number; // m below the ceiling
    LampRange: number; // × the room's longest side
    TrimHeight: number;
    TrimAboveDoor: number;
    Background: number; // × the wall colour, behind the open door frame
    List: RoomTuning[];
  };
  Konbini: {
    ShelfRows: number;
    ShelfSize: [number, number, number];
    ShelfGap: number;
    ShelfColors: string[];
    Counter: [number, number, number];
    FridgeWall: [number, number, number];
    Fridge: string;
    Shelf: string;
    ShelfShiftZ: number;
    Goods: { First: number; Step: number; Height: number; Bands: number };
    CounterFromWall: number;
    CounterFromDoor: number;
  };
  Ramen: {
    Bar: [number, number, number];
    BarFromBack: number;
    Stools: number;
    StoolRadius: number;
    StoolHeight: number;
    Kitchen: [number, number, number];
    Lanterns: number;
    Lantern: string;
    Wood: string;
    KitchenColor: string;
    StoolColor: string;
    StoolGap: number;
    LanternSize: number;
    LanternLength: number;
    LanternDrop: number;
  };
  Hunter: {
    Desk: [number, number, number];
    DeskFromBack: number;
    Ring: [number, number, number];
    RingCentre: [number, number];
    RingPosts: number;
    Ropes: number;
    Rope: string;
    Mat: string;
    Dummies: number;
    DummySpot: [number, number];
    DummySpacing: number;
    DummySize: [number, number];
    Dummy: string;
    Banner: string;
    DeskColor: string;
    PostColor: string;
    PostHeight: number;
    RopeThickness: number;
    ArmSpan: number;
    ArmThickness: number;
    ArmAt: number;
    BannerSize: [number, number, number];
    BannerBelowCeiling: number;
  };
  /** Phase D step 3: pedestrians walking loops on the sidewalk round their block. */
  Crowd: {
    Count: number; // walkers by day
    NightShare: number; // × Count at full night
    Speed: [number, number]; // m/s, min / max
    Lane: [number, number]; // m in from the block edge (the sidewalk), min / max
    BodyRadius: number; // shoulders
    WaistRadius: number;
    LegRadius: [number, number]; // hips, feet (both legs as one column)
    ClockwiseShare: number;
    BodyHeight: number; // torso, standing on the legs
    LegHeight: number;
    HeadRadius: number;
    Bob: number; // m up and down per step
    StepHz: number;
    Clothes: string[];
    Skin: string[];
    Legs: string;
  };
  BannerSeconds: number;
}

export interface RoomTuning {
  Id: MainBuildingId;
  Width: number;
  Depth: number;
  Height: number;
  Floor: string;
  Wall: string;
  Trim: string;
  LightColor: string;
  Bright: number; // × Rooms.Light and Rooms.Ambient (a big hall needs more)
}

export function validateCityTuning(t: CityTuning): CityTuning {
  const fail = (m: string): never => {
    throw new Error(`cityTuning.json: ${m}`);
  };
  const g = t.Grid;
  if (!(g.BlocksX >= 2 && g.BlocksZ >= 2)) fail('the city needs at least 2 × 2 blocks');
  if (!(g.BlockSize > 2 * g.Sidewalk + g.AlleyWidth + 2)) fail('BlockSize too small for its sidewalks and alley');
  if (!(g.LotMax >= g.LotMin && g.LotMin > 2 * g.LotGap)) fail('LotMin / LotMax / LotGap');
  for (const a of g.Avenues) if (a < 0 || a > Math.max(g.BlocksX, g.BlocksZ)) fail(`avenue gap ${a} outside the grid`);
  if (!(t.Gate.RearmDistance > t.Gate.TriggerRadius && t.ArriveOffset > t.Gate.TriggerRadius)) fail('Gate distances');
  for (const m of t.MainBuildings) {
    if (m.Block[0] < 0 || m.Block[0] >= g.BlocksX || m.Block[1] < 0 || m.Block[1] >= g.BlocksZ) fail(`${m.Id}: block outside the grid`);
    const inner = g.BlockSize - 2 * g.Sidewalk;
    if (m.Width > inner || m.Depth > inner) fail(`${m.Id}: does not fit in a block`);
  }
  const ids = new Set(t.MainBuildings.map((m) => m.Id));
  if (ids.size !== t.MainBuildings.length) fail('main building ids must be unique');
  if (!t.Neon.Colors.length || !t.Neon.Words.length || !t.Look.Facades.length) fail('neon colours / words and facades must not be empty');
  if (!t.Look.Vending.length) fail('Look.Vending must not be empty');
  if (!(t.Props.MainDoorOut > 0 && t.Props.MainDoorOut < g.Sidewalk + g.StreetWidth / 2)) fail('Props.MainDoorOut must stay on the sidewalk side of the street');
  const [s0, s1] = t.Props.VendingSpan;
  if (!(s0 >= 0 && s1 <= 1 && s0 < s1)) fail('Props.VendingSpan');
  const wr = t.Render.WindowRect;
  if (!(wr[0] + wr[2] <= 1 && wr[1] + wr[3] <= 1)) fail('Render.WindowRect must fit in its cell');
  if (!(t.Markings.ZebraStripe > 0 && t.Markings.DashLength > 0)) fail('Markings sizes');
  const D = t.Doors;
  if (!(D.RearmDistance > D.TriggerRadius && D.ArriveOut > D.TriggerRadius)) fail('Doors distances');
  const R = t.Rooms;
  if (!(R.ExitRearm > R.ExitTrigger && R.ArriveIn > R.ExitTrigger + R.WallInset)) fail('Rooms exit distances');
  for (const m of t.MainBuildings) {
    const room = R.List.find((q) => q.Id === m.Id);
    if (!room) fail(`${m.Id}: no room in Rooms.List`);
    else if (!(room.Depth > 2 * R.ArriveIn && room.Width > R.DoorSize[0] + 2 * R.WallInset)) fail(`${m.Id}: room too small`);
  }
  const h = t.Hunter;
  const hunterRoom = R.List.find((q) => q.Id === 'hunter');
  if (hunterRoom && Math.abs(h.RingCentre[0]) + h.Ring[0] / 2 > hunterRoom.Width / 2) fail('Hunter.Ring does not fit the hall');
  if (!t.Konbini.ShelfColors.length) fail('Konbini.ShelfColors must not be empty');
  const C = t.Crowd;
  if (!(C.Count >= 0 && C.NightShare >= 0 && C.NightShare <= 1)) fail('Crowd.Count / NightShare');
  if (!(C.Speed[0] > 0 && C.Speed[1] >= C.Speed[0])) fail('Crowd.Speed');
  if (!(C.Lane[0] > 0 && C.Lane[1] >= C.Lane[0] && C.Lane[1] < g.Sidewalk)) fail('Crowd.Lane must stay on the sidewalk');
  if (!C.Clothes.length || !C.Skin.length) fail('Crowd colours must not be empty');
  return t;
}

export const CITY: CityTuning = validateCityTuning(raw as CityTuning);
