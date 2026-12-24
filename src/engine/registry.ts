import type { ComponentType } from "react";

export type BlockComponent = ComponentType<any>;

const registry = new Map<string, BlockComponent>();

/**
 * Code-level extension point. Register (or replace, with {replace:true}) a block
 * component under a name that can then be referenced from `spec.blocks.order` and
 * `spec.blocks.<name>`. Components receive the FrameBlockProps documented in
 * src/spec/types.ts (spec, song, blockProps, blockStyle, timeSec, contentTimeSec,
 * phase, theme, layout, output, ...).
 */
export function registerBlock(name: string, component: BlockComponent, options: { replace?: boolean } = {}): void {
  if (!name || !/^[A-Za-z][A-Za-z0-9_-]*$/.test(name)) throw new Error(`Invalid block name: ${JSON.stringify(name)}`);
  if (typeof component !== "function" && typeof component !== "object") throw new Error(`Block ${name} must be a React component`);
  if (registry.has(name) && !options.replace && !["cover", "header", "midiRoll", "lyrics", "footer", "endCard", "overlay", "narration"].includes(name)) {
    throw new Error(`Block "${name}" is already registered. Pass {replace:true} to replace it.`);
  }
  registry.set(name, component);
}

export function getBlock(name: string): BlockComponent | undefined {
  return registry.get(name);
}

export function listRegisteredBlocks(): string[] {
  return [...registry.keys()];
}

export function unregisterBlock(name: string): boolean {
  return registry.delete(name);
}
