/** English strings. To add a language, copy this file, translate the values and keep the keys. */
const en = {
  _name: 'English',
  _locale: 'en',
  title: 'Deep Space',
  tagline: 'Fly anywhere. Nothing is out of reach.',

  'start.continue': 'Continue', 'start.new': 'New game', 'start.load': 'Load code', 'start.fullscreen': 'Full screen', 'start.loading': 'Preparing the universe',
  'start.lastSave': 'Last flight: {date}, {place}', 'start.mouse': 'Best with a mouse and headphones.',
  'start.newConfirm': 'Start over? The current progress will be replaced: {visited}, {time} of flight.', 'start.newYes': 'Start over', 'cancel': 'Cancel', 'close': 'Close', 'back': 'Back', 'ok': 'OK',

  'prompt.click': 'Click to continue',

  'hud.speed': 'Speed', 'hud.limit': 'Limit', 'hud.target': 'Target', 'hud.distance': 'Distance', 'hud.altitude': 'Altitude', 'hud.eta': 'Warp {time}', 'hud.saved': 'Saved',
  'hud.intergalactic': 'Intergalactic space', 'hud.interstellar': 'Interstellar space', 'hud.near': 'Near {name}',
  'state.cruise': 'Cruise', 'state.warp': 'Warp', 'state.orbit': 'Orbit', 'state.tunnel': 'Wormhole passage', 'state.approach': 'Approaching orbit', 'state.halt': 'Stopping', 'state.autopilot': 'Autopilot, stop {n} of {total}', 'state.boost': 'Boost',
  'hint.cruise': 'Mouse: look around · W: thrust, the ship turns where you look · S: brake · F or left click: lock target · Space: warp · O: orbit · M: map · R: routes',
  'hint.target': 'Hold Space to warp · O: orbit · right click: release target',
  'hint.orbit': 'Mouse: look around · Wheel or ↑ ↓: altitude · Q E: inclination · W A S D: leave orbit',
  'hint.warp': 'Release Space to drop out of warp', 'hint.auto': 'G: autopilot off · W A S D: take control',
  'hint.route': 'G: autopilot along the route',

  'alert.warning': 'Approach boundary ahead', 'alert.intercept': 'Computer is holding the ship back', 'alert.lockout': 'Closest safe distance', 'alert.distance': '{d} to the boundary',

  'msg.noTarget': 'Aim at an object and press F or the left mouse button', 'msg.noOrbit': 'Nothing to orbit here. Choose a target first', 'msg.arrived': 'Arrived: {name}', 'msg.targetSet': 'Target: {name}', 'msg.targetOff': 'Target released',
  'msg.warpNeedsTarget': 'Choose a target for warp: aim and press F or the left mouse button', 'msg.noRoute': 'No route yet. Press R to build one', 'msg.autoOn': 'Autopilot on', 'msg.autoOff': 'Autopilot off. The route is kept', 'msg.routeDone': 'Route complete',
  'msg.discovered': 'Discovery: {name}', 'msg.discoveredHint': 'Added to the journal and the map', 'msg.newGalaxy': 'Entering {name}', 'msg.noFullscreen': 'The browser did not allow full screen. The game continues in the window',
  'msg.saveFailed': 'Progress could not be saved in this browser. Copy the save code to keep it', 'msg.copyCode': 'Copy code', 'msg.otherTab': 'The game is open in another tab. Only that tab is saving progress',
  'msg.wormhole': 'Passing through', 'msg.relocated': 'That place no longer exists. The ship was moved to the nearest suitable object', 'msg.loaded': 'Save loaded', 'msg.undo': 'Undo', 'msg.undone': 'Previous progress restored', 'msg.copied': 'Copied', 'msg.copyFail': 'Select the code and copy it with the keyboard',
  'msg.uiHidden': 'H brings the interface back', 'msg.category': 'New search category: {name}',
  'msg.photoTunnel': 'Photo mode does not work inside a wormhole', 'msg.photoSaved': 'Saved: {name}', 'msg.photoFailed': 'The picture could not be saved', 'msg.preset': 'Graphics: {name}', 'msg.targetReached': 'You are already here',
  'omen.nova': 'The star is unstable: its light keeps jumping', 'omen.impact': 'Two bodies are on a collision course', 'omen.aliens': 'Something is coming closer. It leaves no engine trace', 'omen.comet': 'A comet the size of a moon is entering the system',
  'event.nova': 'Star explosion', 'event.impact': 'Collision', 'event.aliens': 'Unknown visitors', 'event.pull': 'Faint pull', 'event.comet': 'Giant comet', 'msg.shields': 'Shields active', 'msg.shieldsOff': 'Shields lowered', 'msg.moveAway': 'The computer is taking the ship to a safe distance', 'msg.pull': 'A faint pull from something dark nearby',

  'menu.title': 'Paused', 'menu.resume': 'Resume', 'menu.saves': 'Saves', 'menu.graphics': 'Graphics', 'menu.sound': 'Sound', 'menu.controls': 'Controls', 'menu.language': 'Language', 'menu.journal': 'Journal', 'menu.exitFull': 'Leave full screen', 'menu.quit': 'Start screen',
  'save.title': 'Saves', 'save.now': 'Save now', 'save.auto': 'Progress is saved in this browser every minute.', 'save.code': 'Save code', 'save.codeAbout': 'All progress as text. Paste it on another computer to continue there.', 'save.short': 'Location code', 'save.shortAbout': 'Only this place, for sharing the view. Loading it does not change progress.',
  'save.copy': 'Copy', 'save.file': 'Save to a file', 'save.openFile': 'Open a file', 'save.load': 'Load code', 'save.paste': 'Paste a code here', 'save.check': 'Check', 'save.undo': 'Undo the last load', 'save.length': '{n} characters',
  'save.found': 'Save found', 'save.foundShort': 'Location found', 'save.date': 'Date', 'save.place': 'Place', 'save.discoveries': 'Discoveries', 'save.visited': 'Visited', 'save.playTime': 'Flight time',
  'save.confirm': 'Load it? The current progress will be backed up, and the load can be undone.', 'save.confirmShort': 'Move the ship there? Progress stays as it is.', 'save.yes': 'Load', 'save.yesShort': 'Go there',
  'err.empty': 'Paste a save code first.', 'err.prefix': 'This is not a Deep Space code. A code starts with DS.', 'err.version': 'This code was made by a newer version of the game.', 'err.chars': 'The code contains characters that do not belong there. Copy it again in full.',
  'err.tooLarge': 'The code is too large to be a save.', 'err.checksum': 'The code is damaged or incomplete. Copy it again in full.', 'err.corrupt': 'The code is damaged and cannot be read.', 'err.world': 'This save belongs to a different universe.', 'err.unchanged': 'Current progress is unchanged.',

  'gfx.preset': 'Preset', 'gfx.auto': 'Choose automatically', 'gfx.low': 'Low', 'gfx.medium': 'Medium', 'gfx.high': 'High', 'gfx.ultra': 'Ultra', 'gfx.dynamic': 'Dynamic resolution', 'gfx.bloom': 'Glow', 'gfx.fps': 'Show frame rate', 'gfx.grain': 'Film grain', 'gfx.applying': 'Applying',
  'snd.music': 'Music', 'snd.effects': 'Ship and signals', 'ctl.sensitivity': 'Mouse sensitivity', 'ctl.invert': 'Invert vertical axis',

  'keys.mouse': 'Mouse', 'keys.mouseDo': 'look around the ship', 'keys.ws': 'W / S', 'keys.wsDo': 'thrust, turning where you look / brake', 'keys.ad': 'A / D', 'keys.adDo': 'strafe', 'keys.qe': 'Q / E', 'keys.qeDo': 'roll', 'keys.wheel': 'Wheel or ↑ / ↓', 'keys.wheelDo': 'speed limit; altitude in orbit; zoom on the map',
  'keys.shift': 'Shift', 'keys.shiftDo': 'boost', 'keys.space': 'Space (hold)', 'keys.spaceDo': 'warp to target', 'keys.f': 'F or left mouse button', 'keys.rmb': 'Right mouse button', 'keys.rmbDo': 'release target', 'keys.fDo': 'lock target', 'keys.o': 'O', 'keys.oDo': 'hold orbit', 'keys.g': 'G', 'keys.gDo': 'route autopilot', 'keys.m': 'M', 'keys.mDo': '3D map',
  'keys.r': 'R', 'keys.rDo': 'route search', 'keys.j': 'J', 'keys.jDo': 'journal', 'keys.c': 'C', 'keys.cDo': 'photo mode', 'keys.v': 'V', 'keys.vDo': 'show or hide the ship in photo mode', 'keys.h': 'H', 'keys.hDo': 'clean screen', 'keys.enter': 'Enter', 'keys.enterDo': 'full screen', 'keys.esc': 'Esc', 'keys.escDo': 'leave full screen, release the cursor', 'keys.p': 'P', 'keys.pDo': 'menu',

  'photo.keys': 'Mouse: turn around the ship · Wheel or ↑ ↓: distance · Q E: tilt · V: ship · Space: save the picture · H: hide this line · C: back to the flight',
  'photo.tip': 'Pictures go to the browser’s downloads folder. To get them on the desktop, choose the desktop as the downloads folder once in the browser settings.', 'photo.title': 'Photo mode',
  'menu.ship': 'Ship', 'menu.world': 'Events', 'world.title': 'Events', 'world.disasters': 'Disasters', 'world.about': 'Now and then something happens around the ship. With disasters on, stars may explode and planets may collide. The ship is never harmed, but what is destroyed stays destroyed. Visitors and comets fly by either way.', 'menu.clean': 'Clean screen', 'ship.title': 'Ship model', 'ship.about': 'The models differ only in looks. They all fly the same.',
  'ship.explorer': 'Explorer', 'ship.streamlined': 'Streamlined', 'ship.industrial': 'Industrial', 'ship.fighter': 'Fighter',
  'ship.explorerAbout': 'Modules, radiators and antennas around a truss, with large engines.', 'ship.streamlinedAbout': 'A smooth hull with flowing lines and glowing seams.', 'ship.industrialAbout': 'A worn working hull with exposed pipes, tanks and beams.', 'ship.fighterAbout': 'A narrow predatory silhouette with swept wings.',

  'map.title': 'Map', 'map.scale.system': 'System', 'map.scale.local': '1,000 light-years', 'map.scale.galaxy': 'Galaxy', 'map.scale.universe': 'Neighboring galaxies', 'map.setTarget': 'Set as target', 'map.addStop': 'Add to route', 'map.you': 'You are here', 'map.visited': 'Visited', 'map.filters': 'Show', 'map.hint': 'Drag to rotate · Wheel or ↑ ↓ to zoom · Click an object to select it', 'map.fromHere': '{d} from here', 'map.warp': 'warp {t}',
  'filter.stars': 'Stars', 'filter.compact': 'Black holes and pulsars', 'filter.planets': 'Planets', 'filter.deep': 'Nebulae and clusters', 'filter.galaxies': 'Galaxies', 'filter.finds': 'Discoveries',

  'route.title': 'Routes', 'route.what': 'What to look for', 'route.skip': 'Skip visited', 'route.nearest': 'Nearest', 'route.short': 'Short tour', 'route.long': 'Long tour', 'route.use': 'Use', 'route.mine': 'Your route', 'route.empty': 'Pick what to look for, or add stops from the map.', 'route.start': 'Start autopilot', 'route.stop': 'Stop autopilot', 'route.clear': 'Clear', 'route.none': 'Nothing found within reach.', 'route.noneFinds': 'You have not discovered any yet.', 'route.up': 'Move up', 'route.down': 'Move down', 'route.remove': 'Remove', 'route.total': '{d}, about {t} by warp', 'route.current': 'Next stop', 'route.follow': 'Follow the markers yourself, or press G for the autopilot.', 'route.full': 'A route holds up to 10 stops',

  'journal.title': 'Journal', 'journal.finds': 'Discoveries', 'journal.visited': 'Visited', 'journal.events': 'Events', 'journal.emptyEvents': 'Nothing has happened around you yet.',
  'about.event.nova': 'The star collapsed and blew its shell across the system. The close planets are gone, the others are burnt.', 'about.event.impact': '{a} and {b} collided. What was left is covered in lava and circled by debris.', 'about.event.aliens': 'They passed by, paid no attention to the ship and left nothing behind.', 'about.event.comet': 'A nucleus of ice as large as a moon crossed the system and went back into the dark.', 'journal.emptyFinds': 'Nothing yet. Rare things are out there, but no instrument will point to them.', 'journal.emptyVisited': 'Places you visit appear here.', 'journal.leads': 'Leads to {place}', 'journal.at': '{place}', 'journal.filter': 'Filter by name or type',

  'units.kms': 'km/s', 'units.km': 'km', 'units.mkm': 'million km', 'units.bkm': 'billion km', 'units.ly': 'ly', 'units.kly': 'thousand ly', 'units.mly': 'million ly', 'units.bly': 'billion ly', 'units.lys': 'ly/s', 'units.klys': 'thousand ly/s', 'units.mlys': 'million ly/s', 'units.c': 'c', 'units.s': '{n} s', 'units.min': '{n} min', 'units.hmin': '{h} h {m} min',
  'count.objects': '{n} visited objects',

  'type.any': 'A bit of everything', 'type.ringed': 'Ringed planet', 'type.redDwarf': 'Red dwarf', 'type.sunlike': 'Sun-like star', 'type.blueStar': 'Hot blue star', 'type.redGiant': 'Red giant', 'type.supergiant': 'Supergiant', 'type.whiteDwarf': 'White dwarf', 'type.neutron': 'Neutron star', 'type.pulsar': 'Pulsar', 'type.blackHole': 'Black hole', 'type.blackHoleDisk': 'Black hole with a disk', 'type.blackHoleBare': 'Black hole without a disk', 'type.superHole': 'Supermassive black hole with a disk', 'type.quasar': 'Quasar',
  'type.rocky': 'Rocky planet', 'type.desert': 'Desert planet', 'type.earthlike': 'Living world', 'type.ocean': 'Ocean planet', 'type.ice': 'Ice planet', 'type.lava': 'Lava planet', 'type.gasGiant': 'Gas giant', 'type.iceGiant': 'Ice giant', 'type.moon': 'Moon', 'type.belt': 'Asteroid belt', 'type.comet': 'Comet',
  'type.nebula': 'Nebula', 'type.planetaryNebula': 'Planetary nebula', 'type.remnant': 'Supernova remnant', 'type.cluster': 'Star cluster', 'type.globular': 'Globular cluster', 'type.galaxy': 'Galaxy',
  'type.dyson': 'Dyson sphere', 'type.swarm': 'Dyson swarm', 'type.ringworld': 'Ringworld', 'type.engine': 'Stellar engine', 'type.station': 'Abandoned station', 'type.gate': 'Ring gate', 'type.wormhole': 'Wormhole', 'type.rogue': 'Rogue planet',

  'about.dyson': 'A shell built around a whole star. Someone needed all of its light.', 'about.swarm': 'Hundreds of collectors around one star, each on a path of its own.', 'about.ringworld': 'A ribbon of land and sea wrapped around a sun. The day never ends there.', 'about.engine': 'Half a mirror and a jet of plasma, made to move the star itself, slowly, somewhere.', 'about.station': 'As large as a moon, with a shaft through its pole. Nobody answers.', 'about.gate': 'A ring thousands of kilometers wide. It frames an empty piece of sky.', 'about.wormhole': 'A sphere full of someone else’s stars. The passage works in both directions.', 'about.rogue': 'A world without a sun. It drifts between the stars, and only their light reaches it.',
  'mega.intact': 'at work', 'mega.unfinished': 'unfinished', 'mega.destroyed': 'destroyed', 'mega.intactAbout': 'Its machines are still running.', 'mega.unfinishedAbout': 'It was never finished.', 'mega.destroyedAbout': 'Something tore it apart long ago.',

  'obj.sol': 'Sun', 'obj.mercury': 'Mercury', 'obj.venus': 'Venus', 'obj.earth': 'Earth', 'obj.moon': 'Moon', 'obj.mars': 'Mars', 'obj.phobos': 'Phobos', 'obj.deimos': 'Deimos', 'obj.jupiter': 'Jupiter', 'obj.io': 'Io', 'obj.europa': 'Europa', 'obj.ganymede': 'Ganymede', 'obj.callisto': 'Callisto', 'obj.saturn': 'Saturn', 'obj.mimas': 'Mimas', 'obj.enceladus': 'Enceladus', 'obj.titan': 'Titan', 'obj.iapetus': 'Iapetus', 'obj.uranus': 'Uranus', 'obj.miranda': 'Miranda', 'obj.titania': 'Titania', 'obj.neptune': 'Neptune', 'obj.triton': 'Triton', 'obj.pluto': 'Pluto', 'obj.charon': 'Charon', 'obj.giantComet': 'Giant comet', 'obj.asteroidBelt': 'Asteroid belt', 'obj.kuiperBelt': 'Kuiper belt', 'obj.halley': 'Halley’s Comet',
  'obj.proxima': 'Proxima Centauri', 'obj.alphaCen': 'Alpha Centauri A', 'obj.alphaCenB': 'Alpha Centauri B', 'obj.barnard': 'Barnard’s Star', 'obj.sirius': 'Sirius', 'obj.siriusB': 'Sirius B', 'obj.epsEri': 'Epsilon Eridani', 'obj.trappist1': 'TRAPPIST-1', 'obj.vega': 'Vega', 'obj.arcturus': 'Arcturus', 'obj.aldebaran': 'Aldebaran', 'obj.betelgeuse': 'Betelgeuse', 'obj.rigel': 'Rigel', 'obj.antares': 'Antares', 'obj.deneb': 'Deneb', 'obj.etaCar': 'Eta Carinae', 'obj.crabPulsar': 'Crab Pulsar', 'obj.velaPulsar': 'Vela Pulsar', 'obj.rxj1856': 'RX J1856.5−3754', 'obj.cygX1': 'Cygnus X-1', 'obj.cygX1star': 'HDE 226868', 'obj.gaiaBH1': 'Gaia BH1', 'obj.gaiaBH1star': 'Companion of Gaia BH1', 'obj.sgrA': 'Sagittarius A*',
  'obj.orionNebula': 'Orion Nebula', 'obj.crabNebula': 'Crab Nebula', 'obj.horsehead': 'Horsehead Nebula', 'obj.eagleNebula': 'Eagle Nebula', 'obj.carinaNebula': 'Carina Nebula', 'obj.ringNebula': 'Ring Nebula', 'obj.helixNebula': 'Helix Nebula', 'obj.veilNebula': 'Veil Nebula', 'obj.casA': 'Cassiopeia A', 'obj.pleiades': 'Pleiades', 'obj.omegaCen': 'Omega Centauri', 'obj.m13': 'Hercules Cluster',
  'obj.milkyWay': 'Milky Way', 'obj.andromeda': 'Andromeda Galaxy', 'obj.triangulum': 'Triangulum Galaxy', 'obj.lmc': 'Large Magellanic Cloud', 'obj.smc': 'Small Magellanic Cloud', 'obj.m87': 'Messier 87', 'obj.whirlpool': 'Whirlpool Galaxy', 'obj.sombrero': 'Sombrero Galaxy', 'obj.centaurusA': 'Centaurus A', 'obj.pinwheel': 'Pinwheel Galaxy', 'obj.quasar3c273': '3C 273',
};
export default en;
export type Strings = Record<keyof typeof en, string>;
