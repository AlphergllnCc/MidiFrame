import type { FrameBlockProps } from "../../spec/types.js";
import { footerStyles } from "../../spec/defaults.js";
import { str, style } from "./shared.js";

/** Bottom meta row. */
export const FooterBlock: React.FC<FrameBlockProps> = (props) => {
  const { spec, project, blockProps: p = {}, blockStyle, output } = props;
  const copy = (project.copy ?? {}) as Record<string, any>;
  const f = footerStyles(spec);
  const left = p.left != null ? str(p.left) : str(copy.footer) || str(project.title);
  const right = p.right != null ? str(p.right) : str(copy.footerRight) || str(project.artist);
  if (left) output.texts.push(left);
  if (right) output.texts.push(right);
  return (
    <div data-block="footer" style={style(f.root, blockStyle)}>
      <span style={f.left}>{left}</span>
      <span style={f.right}>{right}</span>
    </div>
  );
};
