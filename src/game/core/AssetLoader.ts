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

  // Weapons (3 classes x Lv.1 / Lv.3 / Lv.5)
  'weapons/acorn_sword',
  'weapons/acorn_sword_lv3',
  'weapons/acorn_sword_lv5',
  'weapons/firefly_staff',
  'weapons/firefly_staff_lv3',
  'weapons/firefly_staff_lv5',
  'weapons/leaf_bow',
  'weapons/leaf_bow_lv3',
  'weapons/leaf_bow_lv5',

  // Monsters (4 species x 5 frames)
  'monsters/parrot_idle0',
  'monsters/parrot_idle1',
  'monsters/parrot_attack',
  'monsters/parrot_hurt',
  'monsters/parrot_flash',

  'monsters/squirrel_idle0',
  'monsters/squirrel_idle1',
  'monsters/squirrel_attack',
  'monsters/squirrel_hurt',
  'monsters/squirrel_flash',

  'monsters/scarecrow_idle0',
  'monsters/scarecrow_idle1',
  'monsters/scarecrow_attack',
  'monsters/scarecrow_hurt',
  'monsters/scarecrow_flash',

  'monsters/owl_king_idle0',
  'monsters/owl_king_idle1',
  'monsters/owl_king_attack',
  'monsters/owl_king_hurt',
  'monsters/owl_king_flash',

  // FX & Vine
  'fx/vine_stem',
  'fx/vine_leaf',
  'fx/vine_bud',
  'fx/vine_bloom',
  'fx/slash_arc',
  'fx/slash_crit',
  'fx/slash_lv5',
  'fx/arrow_leaf',
  'fx/arrow_gold',
  'fx/orb_firefly',
  'fx/orb_star',
  'fx/starburst_fx',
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
