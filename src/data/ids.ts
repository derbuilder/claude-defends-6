// Shared visual id vocabularies (contract between data, models, UI).

/** Icon glyph ids implemented by src/ui/icons.ts (SVG). Upgrades/abilities must use one of these. */
export const ICON_IDS = [
  'dart', 'darts3', 'bomb', 'cluster', 'flame', 'snowflake', 'eye', 'crosshair', 'gear', 'coin',
  'crate', 'fruit', 'spike', 'wheel', 'glaive', 'blade', 'bolt', 'orb', 'shuriken', 'potion',
  'flask', 'leaf', 'vine', 'storm', 'sun', 'star', 'shield', 'range', 'clock', 'pierce',
  'anchor', 'torpedo', 'cannon', 'plane', 'rotor', 'mortar', 'barrel', 'skull', 'heart', 'crown',
  'lightning', 'fist', 'ring', 'drop', 'acid', 'wind', 'moneybag', 'flag', 'binoculars', 'magnet',
  'missile', 'laser', 'meteor', 'wave', 'paw',
] as const;
export type IconId = (typeof ICON_IDS)[number];

/**
 * Accessory parts implemented by src/render/models.ts. An upgrade's `visual.part` must be one of these.
 * Parts are attached to anchor points of the otter rig (head, back, hands, body, base) or the vehicle.
 */
export const ACCESSORY_IDS = [
  // head
  'hat_cap', 'hat_helmet', 'hat_wizard', 'hat_crown', 'hat_bandana', 'hat_tricorn', 'hat_beanie', 'hat_hood', 'goggles', 'visor', 'headset', 'horns',
  // body
  'scarf', 'cape', 'backpack', 'quiver', 'shoulder_pads', 'armor_chest', 'belt_pouches', 'gauntlets', 'medal', 'robe_trim', 'tail_ribbon', 'wings',
  // hand / weapon
  'weapon_dart', 'weapon_triple', 'weapon_launcher', 'weapon_big', 'weapon_glaive', 'weapon_staff', 'weapon_katana', 'weapon_rifle', 'weapon_scope', 'weapon_minigun', 'weapon_cannon', 'weapon_flask', 'weapon_bow', 'weapon_hammer',
  // effects / aura (static geometry, renderer may animate by spinning the whole defender aura layer)
  'glow_aura', 'ring_aura', 'sparkles', 'flame_aura', 'frost_aura', 'leaf_aura', 'storm_cloud', 'orbit_orbs', 'gem',
  // structure / vehicle add-ons
  'banner', 'antenna', 'radar', 'drone', 'tank_barrel', 'pipes', 'base_platform', 'base_gold', 'spikes_ring', 'crates', 'extra_engine', 'armor_plates', 'turret', 'sail', 'periscope', 'missile_pods',
] as const;
export type AccessoryId = (typeof ACCESSORY_IDS)[number];

/** Projectile visuals implemented by the renderer (src/render/models.ts buildProjectileGeometry). */
export const PROJECTILE_VISUALS = [
  'dart', 'spike', 'glaive', 'bomb', 'ice', 'goo', 'bullet', 'torpedo', 'cannonball', 'missile', 'beam', 'bolt', 'fireball',
  'shuriken', 'potion', 'thorn', 'orb', 'plasma', 'leaf', 'blade', 'shell', 'laser', 'crate', 'rock',
] as const;
export type ProjectileVisual = (typeof PROJECTILE_VISUALS)[number];

/** Sound effect ids implemented by src/audio/audio.ts. */
export const SFX_IDS = [
  'pop', 'popLead', 'popCeramic', 'popBlimp', 'blimpHit', 'leak', 'place', 'placeWater', 'upgrade', 'upgradeBig', 'sell',
  'roundStart', 'roundEnd', 'defeat', 'victory', 'levelUp', 'ability', 'click', 'hover', 'error', 'cash', 'crate',
  // per-defender fire sounds
  'fire_dart', 'fire_spike', 'fire_glaive', 'fire_bomb', 'fire_ice', 'fire_goo', 'fire_rifle', 'fire_torpedo', 'fire_cannon',
  'fire_plane', 'fire_heli', 'fire_mortar', 'fire_minigun', 'fire_magic', 'fire_laser', 'fire_shuriken', 'fire_potion', 'fire_thorn',
  'fire_fruit', 'fire_forge', 'fire_horn', 'explosion', 'freeze', 'zap', 'medal',
] as const;
export type SfxId = (typeof SFX_IDS)[number];
