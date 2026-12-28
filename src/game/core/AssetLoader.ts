import { Assets, Texture, TextureStyle } from 'pixi.js';

/**
 * Complete Stage 1 formal PNG asset manifest (keys relative to `/assets/`, without `.png`).
 * Verified against `public/assets/` and `doc/execution/LEDGER.md` §7.2.
 */
export const STAGE1_ASSET_KEYS = [
  // Backgrounds (World Tree L0 - L5+ & Climb Bark Tile)
  'bg/l0_camp',
  'bg/l1_roots',
  'bg/l2_trunk',
  'bg/l3_canopy',
  'bg/l4_cloud',
  'bg/l5_dusk',
  'bg/l5_night',
  'bg/l5_aurora',
  'bg/bark_tile',

  // Heroes (3 heroes x 5 frames)
  'heroes/acorn_knight_idle0',
  'heroes/acorn_knight_idle1',
  'heroes/acorn_knight_cast',
  'heroes/acorn_knight_hurt',
  'heroes/acorn_knight_flash',

  'heroes/firefly_weaver_idle0',
  'heroes/firefly_weaver_idle1',
  'heroes/firefly_weaver_cast',
  'heroes/firefly_weaver_hurt',
  'heroes/firefly_weaver_flash',

  'heroes/feather_ranger_idle0',
  'heroes/feather_ranger_idle1',
  'heroes/feather_ranger_cast',
  'heroes/feather_ranger_hurt',
  'heroes/feather_ranger_flash',

  // Weapons (V1.0 legacy 3 classes x Lv.1 / Lv.3 / Lv.5 + V1.1 18 bespoke weapons)
  'weapons/acorn_sword',
  'weapons/acorn_sword_lv3',
  'weapons/acorn_sword_lv5',
  'weapons/firefly_staff',
  'weapons/firefly_staff_lv3',
  'weapons/firefly_staff_lv5',
  'weapons/leaf_bow',
  'weapons/leaf_bow_lv3',
  'weapons/leaf_bow_lv5',

  'weapons/knight_acorn_blade',
  'weapons/knight_amber_greatsword',
  'weapons/knight_thorn_chainsaw',
  'weapons/knight_thunder_claymore',
  'weapons/knight_dawn_prismblade',
  'weapons/knight_crimson_dragonblade',

  'weapons/mage_firefly_lantern',
  'weapons/mage_frost_grimoire',
  'weapons/mage_storm_scepter',
  'weapons/mage_void_astrolabe',
  'weapons/mage_aurora_prismstaff',
  'weapons/mage_genesis_codex',

  'weapons/ranger_leaf_bow',
  'weapons/ranger_gale_crossbow',
  'weapons/ranger_pinecone_cannon',
  'weapons/ranger_rail_goldbow',
  'weapons/ranger_moon_boomerang',
  'weapons/ranger_skyfall_divinebow',

  // Monsters (13 species x 5 frames)
  'monsters/parrot_idle0',
  'monsters/parrot_idle1',
  'monsters/parrot_attack',
  'monsters/parrot_hurt',
  'monsters/parrot_flash',

  'monsters/mushroom_goblin_idle0',
  'monsters/mushroom_goblin_idle1',
  'monsters/mushroom_goblin_attack',
  'monsters/mushroom_goblin_hurt',
  'monsters/mushroom_goblin_flash',

  'monsters/mole_nitpicker_idle0',
  'monsters/mole_nitpicker_idle1',
  'monsters/mole_nitpicker_attack',
  'monsters/mole_nitpicker_hurt',
  'monsters/mole_nitpicker_flash',

  'monsters/root_golem_idle0',
  'monsters/root_golem_idle1',
  'monsters/root_golem_attack',
  'monsters/root_golem_hurt',
  'monsters/root_golem_flash',

  'monsters/squirrel_idle0',
  'monsters/squirrel_idle1',
  'monsters/squirrel_attack',
  'monsters/squirrel_hurt',
  'monsters/squirrel_flash',

  'monsters/thorn_beetle_idle0',
  'monsters/thorn_beetle_idle1',
  'monsters/thorn_beetle_attack',
  'monsters/thorn_beetle_hurt',
  'monsters/thorn_beetle_flash',

  'monsters/vine_bat_idle0',
  'monsters/vine_bat_idle1',
  'monsters/vine_bat_attack',
  'monsters/vine_bat_hurt',
  'monsters/vine_bat_flash',

  'monsters/scarecrow_idle0',
  'monsters/scarecrow_idle1',
  'monsters/scarecrow_attack',
  'monsters/scarecrow_hurt',
  'monsters/scarecrow_flash',

  'monsters/pollen_wisp_idle0',
  'monsters/pollen_wisp_idle1',
  'monsters/pollen_wisp_attack',
  'monsters/pollen_wisp_hurt',
  'monsters/pollen_wisp_flash',

  'monsters/chameleon_sophist_idle0',
  'monsters/chameleon_sophist_idle1',
  'monsters/chameleon_sophist_attack',
  'monsters/chameleon_sophist_hurt',
  'monsters/chameleon_sophist_flash',

  'monsters/hornet_heckler_idle0',
  'monsters/hornet_heckler_idle1',
  'monsters/hornet_heckler_attack',
  'monsters/hornet_heckler_hurt',
  'monsters/hornet_heckler_flash',

  'monsters/cloud_crow_idle0',
  'monsters/cloud_crow_idle1',
  'monsters/cloud_crow_attack',
  'monsters/cloud_crow_hurt',
  'monsters/cloud_crow_flash',

  'monsters/owl_king_idle0',
  'monsters/owl_king_idle1',
  'monsters/owl_king_attack',
  'monsters/owl_king_hurt',
  'monsters/owl_king_flash',

  // Hero Bust Portraits (V1.1 stage transition cut-ins, 160x180)
  'portraits/acorn_knight_portrait',
  'portraits/firefly_weaver_portrait',
  'portraits/feather_ranger_portrait',

  // FX & Vine (V1.0 + V1.1 18 new weapon & monster FX)
  'fx/vine_stem',
  'fx/vine_leaf',
  'fx/vine_bud',
  'fx/vine_bloom',
  'fx/slash_arc',
  'fx/slash_crit',
  'fx/slash_lv5',
  'fx/slash_flame',
  'fx/slash_thorn',
  'fx/lightning_arc',
  'fx/slash_cross',
  'fx/slash_dragon',
  'fx/arrow_leaf',
  'fx/arrow_gold',
  'fx/arrow_gale',
  'fx/proj_pinecone',
  'fx/proj_moonblade',
  'fx/proj_pollen',
  'fx/orb_firefly',
  'fx/orb_star',
  'fx/orb_frost',
  'fx/orb_void',
  'fx/starburst_fx',
  'fx/burst_frost',
  'fx/pillar_thunder',
  'fx/burst_aurora',
  'fx/burst_genesis',
  'fx/burst_explosion',
  'fx/burst_skyfall',
  'fx/spore_ring',
  'fx/shockwave_slam',
  'fx/shield_ripple',
  'fx/ult_rune_ring',
  'fx/stun_question',
  'fx/light_halo_4step',
  'fx/voice_bolt',
  'fx/particle_firefly',
  'fx/particle_leaf',
  'fx/foot_shadow',

  // UI
  'ui/icon_coin',
  'ui/icon_heart',
  'ui/icon_heart_empty',
  'ui/bubble_9slice',
  'ui/panel_9slice',
] as const;

export type Stage1AssetKey = (typeof STAGE1_ASSET_KEYS)[number];

export class AssetLoader {
  private readonly textures = new Map<string, Texture>();
  private loadPromise: Promise<void> | null = null;

  /**
   * Loads all Stage 1 formal PNG textures via PixiJS v8 `Assets.load`
   * with strict nearest-neighbor pixel filtering enforced globally and per texture.
   */
  async loadAll(): Promise<void> {
    if (this.loadPromise) {
      return this.loadPromise;
    }

    TextureStyle.defaultOptions.scaleMode = 'nearest';

    this.loadPromise = (async () => {
      const results = await Promise.all(
        STAGE1_ASSET_KEYS.map(async (key) => {
          const url = `/assets/${key}.png`;
          const texture = await Assets.load<Texture>(url);
          if (texture?.source) {
            texture.source.scaleMode = 'nearest';
            texture.source.autoGenerateMipmaps = false;
          }
          return [key, texture] as const;
        })
      );

      for (const [key, texture] of results) {
        if (texture) {
          this.textures.set(key, texture);
        }
      }
    })();

    try {
      await this.loadPromise;
    } catch (err) {
      this.loadPromise = null;
      throw err;
    }
  }

  has(key: string): boolean {
    return this.textures.has(key);
  }

  get(key: string): Texture {
    const tex = this.textures.get(key);
    if (!tex) {
      throw new Error(
        `[AssetLoader] Missing texture for key "${key}". Ensure loadAll() completed and the key is registered.`
      );
    }
    return tex;
  }

  getLoadedCount(): number {
    return this.textures.size;
  }

  destroy(): void {
    // Only clear local references; Pixi global Assets cache stays valid across remounts.
    this.textures.clear();
    this.loadPromise = null;
  }
}
