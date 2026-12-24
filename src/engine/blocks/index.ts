import { registerBlock } from "../registry.js";
import { CoverBlock } from "./CoverBlock.js";
import { HeaderBlock } from "./HeaderBlock.js";
import { MidiRollBlock } from "./MidiRollBlock.js";
import { LyricsBlock } from "./LyricsBlock.js";
import { FooterBlock } from "./FooterBlock.js";
import { EndCardBlock } from "./EndCardBlock.js";
import { OverlayBlock } from "./OverlayBlock.js";

/** Register the seven built-in blocks. Importing this module is idempotent. */
export function registerBuiltinBlocks(): void {
  registerBlock("cover", CoverBlock);
  registerBlock("header", HeaderBlock);
  registerBlock("midiRoll", MidiRollBlock);
  registerBlock("lyrics", LyricsBlock);
  registerBlock("footer", FooterBlock);
  registerBlock("endCard", EndCardBlock);
  registerBlock("overlay", OverlayBlock);
}

registerBuiltinBlocks();
