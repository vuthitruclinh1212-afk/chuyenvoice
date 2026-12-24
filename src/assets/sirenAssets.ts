import crestEmblemUrl from "./images/siren_crest_emblem_1798054986350.jpg";
import amphitheaterBgUrl from "./images/siren_amphitheater_bg_1798059385265.jpg";
import crystalCoreUrl from "./images/siren_crystal_core_1798059385666.jpg";
import harpEmblemUrl from "./images/siren_harp_emblem_1798059386132.jpg";

export const SIREN_ASSETS = {
  // Bespoke AI-generated Tidal Harp Amphitheater suite
  amphitheaterBg: amphitheaterBgUrl,
  crystalCore: crystalCoreUrl,
  harpEmblem: harpEmblemUrl,
  crestEmblem: crestEmblemUrl,
  // Existing studio graphic layers
  bgAbyss: "/assets/bg-abyss.png",
  frameScript: "/assets/frame-script.png",
  astrolabeDial: "/assets/astrolabe-dial.png",
  orbPlay: "/assets/orb-play.png",
  waterHorizon: "/assets/water-horizon.png",
  overlayDust: "/assets/overlay-dust.png",
  starCursor: "/assets/star-cursor.png",
} as const;
