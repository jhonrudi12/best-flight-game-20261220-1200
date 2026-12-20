// data.js — everything the hangar, campaign and contract board are made
// of: six aircraft, paints, upgrades, sixteen missions in four chapters,
// achievements, codex pages and the radio voices of the archipelago.
// Pure data plus small builders; the simulation lives in flight.js and
// the mission engine in main.js.

import { PLACES } from './world.js';

// --------------------------------------------------------------- aircraft
// Speeds in m/s. `style` drives the procedural 3D model in render.js:
// wing position, engines, floats, jet intake, tanker belly and so on.
export const AIRCRAFT = [
  {
    id: 'sparrow', name: 'Sparrow Trainer', role: 'Trainer · forgiving',
    desc: 'The archipelago’s school plane. Slow, honest, and very hard to stall. Every Ember pilot starts here.',
    price: 0, maxSpeed: 62, cruise: 46, stall: 17, climb: 7.5, turn: 1.0, accel: 9,
    fuel: 100, armour: 60, capacity: 0, floats: false, hover: false, retractGear: false,
    style: { span: 11, length: 8.2, wingY: 1.15, wingZ: 0.4, twin: false, jet: false, biplane: false, tail: 'conventional' },
  },
  {
    id: 'albatross', name: 'Albatross Floatplane', role: 'Floatplane · water landings',
    desc: 'Twin floats, a big radial heart and a hull that shrugs off swell. If it floats, the Albatross can land on it.',
    price: 300, maxSpeed: 70, cruise: 53, stall: 19, climb: 8.5, turn: 0.92, accel: 10,
    fuel: 120, armour: 70, capacity: 1, floats: true, hover: false, retractGear: false,
    style: { span: 13.5, length: 10.4, wingY: 1.5, wingZ: 0.6, twin: false, jet: false, biplane: false, tail: 'conventional' },
  },
  {
    id: 'kestrel', name: 'Kestrel Autogyro', role: 'Rescue · slow-flight specialist',
    desc: 'A spinning rotor on top and a pusher prop behind. The Kestrel can hang almost still over a raft in a gale — rescue work was invented for it.',
    price: 650, maxSpeed: 56, cruise: 40, stall: 8, climb: 6.5, turn: 1.25, accel: 8,
    fuel: 90, armour: 55, capacity: 1, floats: false, hover: true, retractGear: false,
    style: { span: 9.5, length: 7.6, wingY: 2.2, wingZ: -0.4, twin: false, jet: false, biplane: false, tail: 'twin-boom', rotor: true },
  },
  {
    id: 'pelican', name: 'Pelican Cargo Twin', role: 'Freight · sling loads',
    desc: 'Two engines, a cargo hook and a hold that swallows generators whole. Heavy, steady, and beloved by every island storekeeper.',
    price: 950, maxSpeed: 84, cruise: 66, stall: 24, climb: 9, turn: 0.78, accel: 11,
    fuel: 170, armour: 95, capacity: 3, floats: false, hover: false, retractGear: true,
    style: { span: 17, length: 13.5, wingY: 1.7, wingZ: 0.8, twin: true, jet: false, biplane: false, tail: 'twin-fin' },
  },
  {
    id: 'tanker', name: 'Ember Tanker', role: 'Firefighting · scoop & drop',
    desc: 'A converted patrol plane with a 6,000-litre belly tank. Skim the sea to fill, then paint the fire line white. The islands’ guardian in fire season.',
    price: 1400, maxSpeed: 88, cruise: 68, stall: 25, climb: 8, turn: 0.74, accel: 10,
    fuel: 190, armour: 110, capacity: 4, floats: true, hover: false, retractGear: true,
    style: { span: 19, length: 15, wingY: 1.9, wingZ: 0.9, twin: true, jet: false, biplane: false, tail: 'twin-fin', bellyTank: true },
  },
  {
    id: 'dart', name: 'Dart Jet', role: 'Jet · survey & courier',
    desc: 'A little swept-wing jet for volcano surveys and storm couriers. Fast enough to outrun weather, thirsty enough to respect it.',
    price: 2200, maxSpeed: 148, cruise: 112, stall: 38, climb: 22, turn: 0.85, accel: 20,
    fuel: 150, armour: 65, capacity: 1, floats: false, hover: false, retractGear: true,
    style: { span: 10.5, length: 12.5, wingY: 0.4, wingZ: -1.2, twin: false, jet: true, biplane: false, tail: 't-tail', swept: true },
  },
];

export const PAINTS = [
  { id: 'rescue', name: 'Rescue Orange', body: [244, 112, 48], trim: [250, 246, 238], accent: [32, 64, 96] },
  { id: 'saffron', name: 'Saffron Mail', body: [246, 190, 56], trim: [120, 52, 40], accent: [250, 246, 238] },
  { id: 'lagoon', name: 'Lagoon Teal', body: [36, 160, 166], trim: [250, 246, 238], accent: [244, 112, 48] },
  { id: 'crimson', name: 'Ember Crimson', body: [186, 44, 52], trim: [250, 240, 220], accent: [40, 40, 52] },
  { id: 'navy', name: 'Harbour Navy', body: [38, 66, 118], trim: [214, 228, 244], accent: [246, 190, 56] },
  { id: 'pearl', name: 'Pearl & Pine', body: [238, 240, 236], trim: [44, 110, 76], accent: [186, 44, 52] },
];

export const UPGRADES = [
  { id: 'engine', name: 'Engine tuning', desc: '+8% thrust and climb per level', costs: [250, 550, 1100] },
  { id: 'armour', name: 'Airframe armour', desc: '+25 hull strength per level', costs: [200, 450, 900] },
  { id: 'tank', name: 'Long-range tanks', desc: '+30% fuel per level', costs: [200, 500, 1000] },
  { id: 'avionics', name: 'Survey avionics', desc: 'Wider photo & rescue capture, calmer stall warning', costs: [300, 650, 1200] },
];

// ---------------------------------------------------------------- chapters
export const CHAPTERS = [
  { name: 'Chapter I — First Wings', blurb: 'Mail, lighthouses and your first water landing.' },
  { name: 'Chapter II — Rescue & Freight', blurb: 'Rafts in the swell, medevacs and sling loads.' },
  { name: 'Chapter III — Fire & Ember', blurb: 'Wildfires, the volcano’s throat and a night ILS.' },
  { name: 'Chapter IV — The Ember Season', blurb: 'Races, fire fronts and the grand tour home.' },
];

// Objective builders keep the mission table readable.
// t: takeoff | ring | goto | drop | scoop | fire | rescue | photo |
//    land | waterland | formation | survey
const ring = (x, z, y, label) => ({ t: 'ring', x, z, y, r: 95, label });
const goto = (x, z, y, label, r = 420) => ({ t: 'goto', x, z, y, r, label });
const photo = (x, z, y, label) => ({ t: 'photo', x, z, y, r: 1500, label });
const land = (runway, label) => ({ t: 'land', runway, label });
const P = PLACES;

export const MISSIONS = [
  {
    id: 'm01', chapter: 0, title: 'Dawn Mail Run', aircraft: 'sparrow', time: 'dawn', weather: 'calm',
    brief: 'The mail boat is fog-bound, so the post flies. Take off from Saffron Field, thread the dawn rings over Brineholm, drop the mail sack on the harbour target, then land at Ternwick.',
    debrief: 'Every letter delivered before breakfast. Port Saffron sends its thanks — and a crate of saffron buns.',
    reward: 220, par: 300,
    start: { x: -3720, z: 2150, y: 24, heading: 90, speed: 0, ground: true },
    objectives: [
      { t: 'takeoff', label: 'Take off from Saffron Field (Shift / W for throttle)' },
      ring(-1900, 1750, 320, 'Fly through the dawn ring'),
      ring(-300, 1200, 360, 'Thread the Brineholm approach ring'),
      { t: 'drop', x: P.brineholm.x, z: P.brineholm.z, y: 60, r: 260, label: 'Drop the mail sack on Brineholm harbour (B)' },
      ring(1700, 1750, 380, 'Climb through the Ternwick ring'),
      land('ternwick', 'Land at Ternwick Strip and roll to a stop'),
    ],
  },
  {
    id: 'm02', chapter: 0, title: 'The Lighthouse Keeper', aircraft: 'sparrow', time: 'day', weather: 'breezy',
    brief: 'Old Tomas at Gullrest Light needs lamp oil and company. Circle the lighthouse for a photograph, then put down on the grass strip beside the village.',
    debrief: 'Tomas waves from the gallery as you climb away. The lamp will burn bright tonight.',
    reward: 240, par: 300,
    start: { x: -3720, z: 2150, y: 24, heading: 90, speed: 0, ground: true },
    objectives: [
      { t: 'takeoff', label: 'Take off from Saffron Field' },
      ring(-2300, 2950, 340, 'Fly the coastal ring toward Gullrest'),
      photo(-1620, 3850, 90, 'Photograph Gullrest Light (fly toward it, within range)'),
      ring(-1500, 3600, 260, 'Thread the village ring'),
      land('gullrest', 'Land on Gullrest grass strip'),
    ],
  },
  {
    id: 'm03', chapter: 0, title: 'Harbour Circuit', aircraft: 'sparrow', time: 'golden', weather: 'calm',
    brief: 'The regatta crowd wants a show. Fly the harbour circuit — five rings over the fleet at golden hour — and bring her home to Saffron Field.',
    debrief: 'The fleet sounds its horns as you taxi in. Somewhere in the crowd, a kid decides to become a pilot.',
    reward: 260, par: 240,
    start: { x: -3720, z: 2150, y: 24, heading: 90, speed: 0, ground: true },
    objectives: [
      { t: 'takeoff', label: 'Take off into the golden hour' },
      ring(-4200, 900, 300, 'Ring 1 — over the harbour mouth'),
      ring(-4900, 1700, 340, 'Ring 2 — past the breakwater'),
      ring(-4300, 2600, 300, 'Ring 3 — over Kelpbank road'),
      ring(-3300, 2900, 360, 'Ring 4 — the south turn'),
      ring(-2600, 2150, 320, 'Ring 5 — downwind for home'),
      land('saffron', 'Land at Saffron Field'),
    ],
  },
  {
    id: 'm04', chapter: 0, title: 'Floatplane Baptism', aircraft: 'albatross', time: 'day', weather: 'breezy',
    brief: 'Your first water work. Lift off the harbour, hop to Kelpbank lagoon, touch down on the water, then come home and alight beside the fleet. Gentle hands — the sea grades landings too.',
    debrief: 'Two smooth alightings and only one wet boot. You are a floatplane pilot now.',
    reward: 320, par: 360,
    start: { x: -4700, z: 1250, y: 2, heading: 120, speed: 0, ground: true, water: true },
    objectives: [
      { t: 'takeoff', label: 'Take off from the harbour water' },
      ring(-5100, 2300, 300, 'Climb through the Kelpbank ring'),
      { t: 'waterland', x: -5450, z: 3150, r: 700, label: 'Alight on Kelpbank lagoon and slow to taxi speed' },
      { t: 'takeoff', label: 'Take off from the lagoon' },
      ring(-4900, 2100, 320, 'Thread the homeward ring'),
      { t: 'waterland', x: -4650, z: 1300, r: 750, label: 'Alight in Port Saffron harbour' },
    ],
  },
  {
    id: 'm05', chapter: 1, title: 'Raft in the Swell', aircraft: 'kestrel', time: 'day', weather: 'gusty',
    brief: 'A fishing boat is down off Widow’s Tooth and two crew are in a raft, flares lit. The Kestrel can hang almost still: slow right down over the raft, hold position while the winch works, then carry them home to Saffron Field.',
    debrief: 'Two cold, grinning fishermen wrapped in blankets. The harbour bar owes you a round, pilot.',
    reward: 420, par: 360,
    start: { x: -3200, z: 1500, y: 420, heading: 55, speed: 42, ground: false },
    objectives: [
      ring(-2600, 300, 430, 'Race to the Widow’s Tooth ring'),
      { t: 'rescue', x: -2450, z: -450, y: 26, r: 150, hold: 4, label: 'Hover slow & low over the raft — hold position for the winch' },
      ring(-2900, 700, 400, 'Climb away through the return ring'),
      land('saffron', 'Land at Saffron Field with your passengers'),
    ],
  },
  {
    id: 'm06', chapter: 1, title: 'Medevac at Dusk', aircraft: 'albatross', time: 'dusk', weather: 'breezy',
    brief: 'A Gullrest child needs the Ternwick hospital before full dark. Land on the grass strip to embark her, then fly the dusk leg and land under the Ternwick lights.',
    debrief: 'The ambulance was waiting on the apron. She will be fine — and she waved at the aeroplane.',
    reward: 460, par: 420,
    start: { x: -2400, z: 2600, y: 480, heading: 200, speed: 52, ground: false },
    objectives: [
      ring(-1700, 3200, 340, 'Descend through the Gullrest ring'),
      land('gullrest', 'Land at Gullrest to embark your patient'),
      { t: 'takeoff', label: 'Take off into the dusk' },
      ring(200, 3300, 520, 'Climb through the nightfall ring'),
      ring(1900, 2700, 460, 'Thread the Ternwick approach ring'),
      land('ternwick', 'Land at Ternwick under the lights'),
    ],
  },
  {
    id: 'm07', chapter: 1, title: 'Sling Load to Cinder', aircraft: 'pelican', time: 'day', weather: 'breezy',
    brief: 'Cinder Cay’s generator died and Sister Lumen’s weather station needs batteries. Two sling-load drops, then land on the gravel at Cinder Cay for tea and a signature.',
    debrief: 'Lights on at Cinder Cay, weather station humming. The Pelican earns her keep again.',
    reward: 520, par: 480,
    start: { x: -3720, z: 2150, y: 24, heading: 90, speed: 0, ground: true },
    objectives: [
      { t: 'takeoff', label: 'Take off heavy from Saffron Field' },
      ring(-800, 1500, 620, 'Climb through the eastbound ring'),
      { t: 'drop', x: P.sisterLumen.x, z: P.sisterLumen.z, y: 80, r: 300, label: 'Drop the battery crate at Sister Lumen (B)' },
      ring(4800, 500, 560, 'Thread the Cinder approach ring'),
      { t: 'drop', x: 3850, z: -620, y: 70, r: 300, label: 'Drop the generator at Cinder Cay camp (B)' },
      land('cinder', 'Land on Cinder Cay gravel'),
    ],
  },
  {
    id: 'm08', chapter: 1, title: 'Storm Courier', aircraft: 'pelican', time: 'storm', weather: 'storm',
    brief: 'The serum cannot wait for the front to pass. Punch through the storm rings — mind the gusts and the rain — and put down at Ternwick whatever the sky throws at you.',
    debrief: 'Rain hammering the apron, serum delivered dry. The storm moves on; so do you.',
    reward: 600, par: 420,
    start: { x: -3720, z: 2150, y: 24, heading: 90, speed: 0, ground: true },
    objectives: [
      { t: 'takeoff', label: 'Take off into the front' },
      ring(-1500, 1600, 700, 'Storm ring 1 — hold her steady'),
      ring(300, 1200, 760, 'Storm ring 2 — over Brineholm'),
      ring(1800, 1900, 680, 'Storm ring 3 — the last of the rain'),
      land('ternwick', 'Land at Ternwick in the wet'),
    ],
  },
  {
    id: 'm09', chapter: 2, title: 'First Smoke', aircraft: 'tanker', time: 'day', weather: 'breezy',
    brief: 'Fire on the Ternwick pine ridge. Skim the sea low and steady to scoop the tank full, then drop on the flames. Two good drops should knock it down.',
    debrief: 'Steam, not smoke, rises from the ridge. The pines will live another season.',
    reward: 700, par: 480,
    start: { x: 2100, z: 1500, y: 460, heading: 60, speed: 66, ground: false },
    objectives: [
      { t: 'scoop', label: 'Scoop: skim the sea low (under 40 m) and steady to fill the tank' },
      { t: 'fire', x: 3450, z: 2050, y: 120, r: 340, label: 'Drop water on the pine-ridge fire (B)' },
      { t: 'scoop', label: 'Scoop again off the Ternwick roadstead' },
      { t: 'fire', x: 3450, z: 2050, y: 120, r: 340, label: 'Second drop — finish the fire (B)' },
      land('ternwick', 'Land at Ternwick, tank empty, job done'),
    ],
  },
  {
    id: 'm10', chapter: 2, title: 'Volcano Survey', aircraft: 'dart', time: 'golden', weather: 'calm',
    brief: 'The institute wants fresh photographs of Emberfall’s crater and the ashfall coast. Fly the survey points — point the nose at each target in range — then land at Cinder Cay.',
    debrief: 'Crater lake glowing in the last light, every frame sharp. The institute will name a fumarole after you.',
    reward: 760, par: 420,
    start: { x: -900, z: -600, y: 1150, heading: 30, speed: 95, ground: false },
    objectives: [
      photo(P.volcano.x, P.volcano.z, 820, 'Photograph the crater of Mount Emberfall'),
      ring(1500, -3400, 1050, 'Thread the ashfall ring'),
      photo(-1500, -4300, 260, 'Photograph Ashfall Minor'),
      ring(2900, -1900, 900, 'Thread the Tidepool ring'),
      photo(P.cinderCay.x, P.cinderCay.z, 60, 'Photograph Cinder Cay camp'),
      land('cinder', 'Land at Cinder Cay'),
    ],
  },
  {
    id: 'm11', chapter: 2, title: 'Night ILS', aircraft: 'pelican', time: 'night', weather: 'calm',
    brief: 'A night freight run home. Follow the lit approach rings down the glidepath to Saffron Field — watch the PAPI lights beside the threshold: two white, two red, and you are on the slope.',
    debrief: 'Greased it on under the stars. The night crew applauds with their torches.',
    reward: 700, par: 360,
    start: { x: 600, z: 2350, y: 780, heading: 270, speed: 68, ground: false },
    objectives: [
      ring(-900, 2250, 640, 'Intercept the approach — ring 1'),
      ring(-2100, 2180, 430, 'Down the glidepath — ring 2'),
      ring(-2950, 2150, 240, 'Short final — ring 3, PAPI in sight'),
      land('saffron', 'Land at Saffron Field by the lights'),
    ],
  },
  {
    id: 'm12', chapter: 2, title: 'Formation Photo Flight', aircraft: 'sparrow', time: 'golden', weather: 'calm',
    brief: 'The calendar shoot: form up on the lead Albatross over the harbour and hold station while the photographer works. Stay close — within a wingspan or two — until the circuit is done.',
    debrief: 'Cover shot secured: two aeroplanes, one volcano, all the gold in the world.',
    reward: 720, par: 360,
    start: { x: -4300, z: 700, y: 430, heading: 120, speed: 48, ground: false },
    objectives: [
      { t: 'formation', hold: 26, label: 'Form up on the lead aircraft and hold station' },
      photo(P.volcano.x, P.volcano.z, 820, 'Photograph Emberfall over the lead’s wing'),
      land('saffron', 'Break formation and land at Saffron Field'),
    ],
  },
  {
    id: 'm13', chapter: 3, title: 'Race the Mail Plane', aircraft: 'dart', time: 'day', weather: 'breezy',
    brief: 'Rival pilot “Red” Rook claims the Palmreach run is hers. Beat her through the race rings to Palmreach — first aeroplane down on the lagoon wins the route.',
    debrief: 'Rook shakes your hand on the jetty, grinning. “Rematch at dawn, Ember pilot.”',
    reward: 900, par: 360,
    start: { x: 1500, z: 600, y: 620, heading: 350, speed: 92, ground: false },
    objectives: [
      ring(1200, -900, 700, 'Race ring 1 — past Brineholm'),
      ring(1500, -2600, 760, 'Race ring 2 — Emberfall’s shoulder'),
      ring(1100, -4200, 640, 'Race ring 3 — the ashfall coast'),
      ring(950, -5200, 420, 'Final ring — Palmreach lagoon'),
      { t: 'waterland', x: 700, z: -5650, r: 800, label: 'Alight on Palmreach lagoon to claim the route' },
    ],
  },
  {
    id: 'm14', chapter: 3, title: 'Wildfire Front', aircraft: 'tanker', time: 'golden', weather: 'gusty',
    brief: 'Three fires, one tanker, a rising wind. Knock down the Saffron terraces, the Palmreach grove and the Cinder scrub before dark. Scoop wherever the sea is kind.',
    debrief: 'Three columns of steam in the last light. The archipelago sleeps safe tonight.',
    reward: 1100, par: 720,
    start: { x: -2600, z: 900, y: 520, heading: 80, speed: 68, ground: false },
    objectives: [
      { t: 'scoop', label: 'Scoop off Port Saffron roadstead' },
      { t: 'fire', x: -3050, z: 1150, y: 110, r: 340, label: 'Drop on the Saffron olive terraces (B)' },
      { t: 'scoop', label: 'Scoop again — long leg north' },
      { t: 'fire', x: 900, z: -5050, y: 110, r: 340, label: 'Drop on the Palmreach grove fire (B)' },
      { t: 'scoop', label: 'Scoop off the Tidepool Islets' },
      { t: 'fire', x: 4300, z: -900, y: 110, r: 340, label: 'Drop on the Cinder Cay scrub fire (B)' },
      land('cinder', 'Land at Cinder Cay before dark'),
    ],
  },
  {
    id: 'm15', chapter: 3, title: 'Rescue in the Dark', aircraft: 'kestrel', time: 'night', weather: 'gusty',
    brief: 'A yacht is aground off Far Lantern, crew in the water, lighthouse beam sweeping. Find the flare, winch them up in the dark, and bring them home to Ternwick.',
    debrief: 'Wet, shivering, alive. The Far Lantern keeper logs it as “the night the Kestrel came”.',
    reward: 1050, par: 600,
    start: { x: 3600, z: 1200, y: 560, heading: 60, speed: 44, ground: false },
    objectives: [
      ring(4800, -600, 580, 'Night ring — Sister Lumen abeam'),
      { t: 'rescue', x: 5650, z: -2900, y: 26, r: 160, hold: 5, label: 'Hover over the flare — winch the crew up' },
      ring(4300, -200, 620, 'Climb through the homeward ring'),
      land('ternwick', 'Land at Ternwick with your survivors'),
    ],
  },
  {
    id: 'm16', chapter: 3, title: 'The Grand Ember Tour', aircraft: 'albatross', time: 'golden', weather: 'breezy',
    brief: 'The season’s last light and every island on the route: lighthouse, harbour, volcano, lagoon. Drop the festival crate at Brineholm, photograph the crater, alight at Palmreach, then race the sunset home to Saffron Field.',
    debrief: 'The whole archipelago in one golden circuit. They will tell this one in the harbour bar for years.',
    reward: 1500, par: 900,
    start: { x: -3720, z: 2150, y: 24, heading: 90, speed: 0, ground: true },
    objectives: [
      { t: 'takeoff', label: 'Take off into the last light of the season' },
      photo(-1620, 3850, 90, 'Photograph Gullrest Light'),
      { t: 'drop', x: P.brineholm.x, z: P.brineholm.z, y: 60, r: 280, label: 'Drop the festival crate at Brineholm (B)' },
      photo(P.volcano.x, P.volcano.z, 820, 'Photograph Emberfall’s crater'),
      { t: 'waterland', x: 700, z: -5650, r: 800, label: 'Alight on Palmreach lagoon' },
      { t: 'takeoff', label: 'Take off for the sunset leg home' },
      ring(-1600, -2600, 700, 'Thread the Mistral ring'),
      land('saffron', 'Land at Saffron Field as the lamps come on'),
    ],
  },
];

// ------------------------------------------------------------ achievements
export const ACHIEVEMENTS = [
  { id: 'first-flight', name: 'First Wings', desc: 'Complete your first mission' },
  { id: 'greased', name: 'Greased It', desc: 'Land with a touchdown softer than 60 ft/min' },
  { id: 'water-baby', name: 'Water Baby', desc: 'Alight on water three times' },
  { id: 'lifesaver', name: 'Lifesaver', desc: 'Winch a survivor from the sea' },
  { id: 'firefighter', name: 'Firefighter', desc: 'Douse a wildfire with a water drop' },
  { id: 'night-owl', name: 'Night Owl', desc: 'Complete a mission at night' },
  { id: 'storm-rider', name: 'Storm Rider', desc: 'Complete a mission in a storm' },
  { id: 'ring-master', name: 'Ring Master', desc: 'Fly through 25 rings' },
  { id: 'formation', name: 'Wingman', desc: 'Hold formation for a full photo circuit' },
  { id: 'collector', name: 'Hangar Keeper', desc: 'Own four aircraft' },
  { id: 'three-stars', name: 'Golden Pilot', desc: 'Earn three stars on any mission' },
  { id: 'contractor', name: 'Contractor', desc: 'Complete five contract-board jobs' },
  { id: 'endless-20', name: 'Endless Skies', desc: 'Clear 20 rings in Endless Rings' },
  { id: 'tourist', name: 'Grand Tourist', desc: 'Complete The Grand Ember Tour' },
];

// ------------------------------------------------------------------- codex
export const CODEX = [
  {
    title: 'The Archipelago', body: [
      'Fourteen islands around one restless volcano. Port Saffron in the west is home: mail, freight and rescue all fly from Saffron Field.',
      'Ternwick keeps the hospital, Gullrest the lighthouse, Cinder Cay the weather station. Brineholm smells of fish and diesel. Palmreach is where pilots go to be forgiven.',
      'Mount Emberfall smokes on calm days and glows after dark. The institute swears it is only thinking about erupting.',
    ],
  },
  {
    title: 'Flying the Ember Way', body: [
      'Throttle with W/S or Shift/Ctrl. Arrow keys pitch and roll; A/D works the rudder. F cycles flaps, G raises the gear, C changes camera.',
      'Slow flight is honest flight: below stall speed the nose drops and the horn complains. Flaps buy you margin on approach.',
      'Landings are judged on sink rate, alignment and where you touch. Two white PAPI lights and two red means you are on the glidepath.',
    ],
  },
  {
    title: 'Rescue Work', body: [
      'The Kestrel autogyro can hang at walking pace. Over a raft, slow below 30 knots, stay low, and hold position while the winch does its work.',
      'Watch the swell and the gusts. A steady hover is a kindness; a swinging one is a story nobody wants.',
    ],
  },
  {
    title: 'Fire Season', body: [
      'The Ember Tanker scoops on the step: low over open water, steady speed, tank fills in seconds. Heavy with water she climbs like a tired lift — plan the turn early.',
      'Drop early and low for a tight line, high for a wide one. Steam means you are winning.',
    ],
  },
  {
    title: 'Weather', body: [
      'Sea breezes build by afternoon, fronts roll in from the north-west, and the volcano makes its own turbulence on the lee side.',
      'Rain on the windscreen, gusts on the wing, fog in the harbour mouth — the archipelago grades airmanship, not bravado.',
    ],
  },
  {
    title: 'The Company', body: [
      'Ember Air Rescue & Freight: one hangar, six aeroplanes, and a kettle that is always on. Coins from contracts buy aircraft, paint and upgrades.',
      'Stars are earned for speed, softness and keeping the paint unbent. The contract board always has work for a pilot who wants it.',
    ],
  },
];

// ------------------------------------------------------------- radio voices
export const RADIO = {
  start: [
    'Saffron Tower: Ember flight, wind calm, cleared as filed. Good hunting.',
    'Saffron Tower: The kettle is on for your return. Fly safe.',
    'Harbourmaster: Fleet’s watching, pilot. Make it pretty.',
  ],
  objective: [
    'Tower: Nice work. Next mark is on your scope.',
    'Ops: Copy that. The islands thank you.',
    'Tower: Textbook. Keep her coming.',
  ],
  warn: [
    'Tower: Mind your altitude out there.',
    'Ops: Weather building to the north-west.',
    'Tower: Traffic is a flock of gulls, same as always.',
  ],
  land: [
    'Tower: Welcome home, Ember flight.',
    'Ground crew: Chocks in. Kettle’s on.',
  ],
  rescue: [
    'Coastguard: Survivor aboard — outstanding flying.',
    'Ops: The harbour bar owes you a round.',
  ],
  fire: [
    'Fire crew: Direct hit! Steam everywhere!',
    'Ops: That ridge will live. Fine drop.',
  ],
};

// Contract board templates: {from}/{to} are place names filled by the
// generator in main.js. kind maps to a one-objective job.
export const CONTRACT_TEMPLATES = [
  { kind: 'drop', title: 'Freight drop — {to}', desc: 'Drop a supply crate on the target at {to}.', reward: [180, 340] },
  { kind: 'photo', title: 'Survey photo — {to}', desc: 'Photograph {to} for the institute chart.', reward: [160, 300] },
  { kind: 'rescue', title: 'Search & rescue — off {to}', desc: 'A flare was sighted off {to}. Winch the survivor up.', reward: [260, 460] },
  { kind: 'rings', title: 'Ring run — {to} circuit', desc: 'Fly the marked rings around {to} against the clock.', reward: [200, 380] },
  { kind: 'land', title: 'Passenger hop — {to}', desc: 'Carry a passenger and land at {to}.', reward: [190, 360] },
  { kind: 'fire', title: 'Spot fire — {to}', desc: 'Scoop and douse a spot fire near {to}.', reward: [300, 520] },
];

export const PILOT_RANKS = [
  { stars: 0, title: 'Hangar Hand' },
  { stars: 3, title: 'Mail Pilot' },
  { stars: 8, title: 'Island Hopper' },
  { stars: 14, title: 'Rescue Pilot' },
  { stars: 22, title: 'Fire Season Veteran' },
  { stars: 32, title: 'Ember Captain' },
  { stars: 44, title: 'Legend of the Archipelago' },
];
