import { ImageSource, Texture, TextureStyle, loadTextures } from 'pixi.js';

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

  // V1.3 Biome Monsters (5 regular + 4 elite + 2 biome bosses + 3 gilded treasure x 5 frames)
  'monsters/sting_wasp_idle0',
  'monsters/sting_wasp_idle1',
  'monsters/sting_wasp_attack',
  'monsters/sting_wasp_hurt',
  'monsters/sting_wasp_flash',

  'monsters/thorn_spider_idle0',
  'monsters/thorn_spider_idle1',
  'monsters/thorn_spider_attack',
  'monsters/thorn_spider_hurt',
  'monsters/thorn_spider_flash',

  'monsters/acid_grub_idle0',
  'monsters/acid_grub_idle1',
  'monsters/acid_grub_attack',
  'monsters/acid_grub_hurt',
  'monsters/acid_grub_flash',

  'monsters/glow_mycelium_idle0',
  'monsters/glow_mycelium_idle1',
  'monsters/glow_mycelium_attack',
  'monsters/glow_mycelium_hurt',
  'monsters/glow_mycelium_flash',

  'monsters/gale_falcon_idle0',
  'monsters/gale_falcon_idle1',
  'monsters/gale_falcon_attack',
  'monsters/gale_falcon_hurt',
  'monsters/gale_falcon_flash',

  'monsters/brood_mantis_idle0',
  'monsters/brood_mantis_idle1',
  'monsters/brood_mantis_attack',
  'monsters/brood_mantis_hurt',
  'monsters/brood_mantis_flash',

  'monsters/spore_effigy_idle0',
  'monsters/spore_effigy_idle1',
  'monsters/spore_effigy_attack',
  'monsters/spore_effigy_hurt',
  'monsters/spore_effigy_flash',

  'monsters/sky_griffin_idle0',
  'monsters/sky_griffin_idle1',
  'monsters/sky_griffin_attack',
  'monsters/sky_griffin_hurt',
  'monsters/sky_griffin_flash',

  'monsters/storm_owl_guard_idle0',
  'monsters/storm_owl_guard_idle1',
  'monsters/storm_owl_guard_attack',
  'monsters/storm_owl_guard_hurt',
  'monsters/storm_owl_guard_flash',

  'monsters/hive_queen_idle0',
  'monsters/hive_queen_idle1',
  'monsters/hive_queen_attack',
  'monsters/hive_queen_hurt',
  'monsters/hive_queen_flash',

  'monsters/mycelium_matriarch_idle0',
  'monsters/mycelium_matriarch_idle1',
  'monsters/mycelium_matriarch_attack',
  'monsters/mycelium_matriarch_hurt',
  'monsters/mycelium_matriarch_flash',

  'monsters/golden_scarab_idle0',
  'monsters/golden_scarab_idle1',
  'monsters/golden_scarab_attack',
  'monsters/golden_scarab_hurt',
  'monsters/golden_scarab_flash',

  'monsters/golden_truffle_idle0',
  'monsters/golden_truffle_idle1',
  'monsters/golden_truffle_attack',
  'monsters/golden_truffle_hurt',
  'monsters/golden_truffle_flash',

  'monsters/golden_parrot_idle0',
  'monsters/golden_parrot_idle1',
  'monsters/golden_parrot_attack',
  'monsters/golden_parrot_hurt',
  'monsters/golden_parrot_flash',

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
  'fx/proj_stinger',
  'fx/proj_web',
  'fx/proj_acid',
  'fx/proj_spore_orb',
  'fx/proj_feather',
  'fx/pickup_dew',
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
  'ui/gear_armor',
  'ui/gear_boots',
  'ui/gear_ring',
  'ui/gear_amulet',
] as const;

export type Stage1AssetKey = (typeof STAGE1_ASSET_KEYS)[number];

/**
 * Module-level decoded texture cache backed by main-thread HTMLImageElement.
 * Bypasses PixiJS v8 WorkerManager + createImageBitmap, which intermittently
 * causes blank/black CanvasRenderer frames on macOS/iOS Safari.
 */
const GLOBAL_TEXTURE_CACHE = new Map<string, Texture>();
const GLOBAL_INFLIGHT_LOADS = new Map<string, Promise<Texture>>();
const IMAGE_LOAD_CONCURRENCY = 20;

function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    let settled = false;

    const finish = () => {
      if (settled) return;
      settled = true;
      const finalize = () => {
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          resolve(img);
        } else {
          reject(new Error(`[AssetLoader] Image decoded with zero dimensions: ${url}`));
        }
      };
      if (typeof img.decode === 'function') {
        void img.decode().then(finalize, finalize);
      } else {
        finalize();
      }
    };

    img.onload = finish;
    img.onerror = () => {
      if (settled) return;
      settled = true;
      reject(new Error(`[AssetLoader] Failed to load image: ${url}`));
    };
    img.src = url;
    if (img.complete && img.naturalWidth > 0) {
      finish();
    }
  });
}

function loadTextureViaImage(key: string): Promise<Texture> {
  const cached = GLOBAL_TEXTURE_CACHE.get(key);
  if (cached && cached.source && !cached.source.destroyed) {
    return Promise.resolve(cached);
  }
  const inflight = GLOBAL_INFLIGHT_LOADS.get(key);
  if (inflight) {
    return inflight;
  }

  const url = `/assets/${key}.png`;
  const promise = loadImageElement(url)
    .then((img) => {
      const source = new ImageSource({
        resource: img,
        scaleMode: 'nearest',
        autoGenerateMipmaps: false,
        alphaMode: 'premultiply-alpha-on-upload',
      });
      const texture = new Texture({ source });
      GLOBAL_TEXTURE_CACHE.set(key, texture);
      return texture;
    })
    .finally(() => {
      GLOBAL_INFLIGHT_LOADS.delete(key);
    });

  GLOBAL_INFLIGHT_LOADS.set(key, promise);
  return promise;
}

export class AssetLoader {
  private readonly textures = new Map<string, Texture>();
  private loadPromise: Promise<void> | null = null;

  /**
   * Loads all formal PNG textures using main-thread HTMLImageElement + decode()
   * in bounded batches with strict nearest-neighbor filtering.
   */
  async loadAll(): Promise<void> {
    if (this.loadPromise) {
      return this.loadPromise;
    }

    TextureStyle.defaultOptions.scaleMode = 'nearest';
    // Disable PixiJS v8 Worker + ImageBitmap texture parsing globally for Safari stability
    if (loadTextures?.config) {
      loadTextures.config.preferWorkers = false;
      loadTextures.config.preferCreateImageBitmap = false;
    }

    this.loadPromise = (async () => {
      const keys = STAGE1_ASSET_KEYS;
      let cursor = 0;

      const worker = async () => {
        while (cursor < keys.length) {
          const idx = cursor;
          cursor += 1;
          const key = keys[idx];
          const texture = await loadTextureViaImage(key);
          this.textures.set(key, texture);
        }
      };

      const poolSize = Math.min(IMAGE_LOAD_CONCURRENCY, keys.length);
      await Promise.all(Array.from({ length: poolSize }, () => worker()));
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
