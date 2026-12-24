import crestEmblemUrl from "./images/siren_crest_emblem_1798054986350.jpg";
import amphitheaterBgUrl from "./images/siren_amphitheater_bg_1798059385265.jpg";
import crystalCoreUrl from "./images/siren_crystal_core_1798059385666.jpg";
import harpEmblemUrl from "./images/siren_harp_emblem_1798059386132.jpg";
import nocturnalCastBgUrl from "./images/nocturnal_cast_stage_bg_1798090045981.jpg";
import spotlightSirenUrl from "./images/spotlight_siren_borderless_1798090043873.jpg";
import spotlightCaptainUrl from "./images/spotlight_captain_borderless_1798090046841.jpg";
import orbGoldAstrolabeUrl from "./images/orb_gold_astrolabe_1798090045490.jpg";
import orbPearlSilverUrl from "./images/orb_pearl_silver_1798090047552.jpg";
import orbVioletMistUrl from "./images/orb_violet_mist_1798090045719.jpg";

export const SIREN_ASSETS = {
  // Bespoke AI-generated Tidal Harp Amphitheater suite
  amphitheaterBg: amphitheaterBgUrl,
  crystalCore: crystalCoreUrl,
  harpEmblem: harpEmblemUrl,
  crestEmblem: crestEmblemUrl,
  // Bespoke AI-generated Nocturnal Orbital Cast Constellation suite
  nocturnalCastBg: nocturnalCastBgUrl,
  spotlightSiren: spotlightSirenUrl,
  spotlightCaptain: spotlightCaptainUrl,
  orbGoldAstrolabe: orbGoldAstrolabeUrl,
  orbPearlSilver: orbPearlSilverUrl,
  orbVioletMist: orbVioletMistUrl,
  // Existing studio graphic layers
  bgAbyss: "/assets/bg-abyss.png",
  frameScript: "/assets/frame-script.png",
  astrolabeDial: "/assets/astrolabe-dial.png",
  orbPlay: "/assets/orb-play.png",
  waterHorizon: "/assets/water-horizon.png",
  overlayDust: "/assets/overlay-dust.png",
  starCursor: "/assets/star-cursor.png",
} as const;
