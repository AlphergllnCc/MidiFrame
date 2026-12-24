import { registerRoot } from "remotion";
import { RemotionRoot } from "./Root.js";
import "./blocks/index.js";

/** Remotion entry point used by @remotion/bundler. */
registerRoot(RemotionRoot);

export { REMOTION_COMPOSITIONS } from "./Root.js";
export type { RootProps } from "./Root.js";
