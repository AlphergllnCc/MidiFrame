import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const files = ["README.md", "README.zh-CN.md", "NOTICE.md", "LICENSE", "studio/README.md", "skills/README.md",
  ...fs.readdirSync("skills").filter((f) => fs.existsSync(path.join("skills", f, "SKILL.md"))).map((f) => "skills/" + f + "/SKILL.md"),
  ...fs.readdirSync("docs").filter((f) => f.endsWith(".md")).map((f) => "docs/" + f)];

function slug(heading) {
  return heading.trim().toLowerCase()
    .replace(/`/g, "")
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/ /g, "-");
}

function headingsOf(file) {
  const text = fs.readFileSync(file, "utf8").replace(/```[\s\S]*?```/g, "");
  const out = new Set();
  for (const line of text.split(/\r?\n/)) {
    const m = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
    if (m) out.add(slug(m[1]));
  }
  return out;
}

const cache = new Map();
function anchorsOf(file) {
  if (!cache.has(file)) cache.set(file, headingsOf(file));
  return cache.get(file);
}

const problems = [];
let checked = 0;
for (const file of files) {
  const raw = fs.readFileSync(file, "utf8");
  const text = raw.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "");
  const re = /!?\[[^\]]*\]\(\s*(<[^>]+>|[^)\s]+)(?:\s+"[^"]*")?\s*\)/g;
  let m;
  while ((m = re.exec(text))) {
    let target = m[1].replace(/^<|>$/g, "");
    if (/^(https?:|mailto:)/.test(target)) continue;
    checked++;
    const [filePart, anchor] = target.split("#");
    const baseDir = path.dirname(file);
    const targetFile = filePart ? path.resolve(root, baseDir, filePart) : path.resolve(root, file);
    if (!fs.existsSync(targetFile)) {
      problems.push({ file, target, issue: "missing file" });
      continue;
    }
    if (anchor && targetFile.endsWith(".md")) {
      const rel = path.relative(root, targetFile).replaceAll("\\", "/");
      const anchorSet = anchorsOf(rel);
      const decoded = decodeURIComponent(anchor).toLowerCase();
      if (!anchorSet.has(decoded)) {
        problems.push({ file, target, issue: "missing anchor", wanted: decoded, available: [...anchorSet].slice(0, 40) });
      }
    }
  }
}

const result = { ok: problems.length === 0, filesChecked: files.length, relativeLinksChecked: checked, problems };
console.log(JSON.stringify(result, null, 1));
fs.mkdirSync("out", { recursive: true });
fs.writeFileSync("out/link-check.json", JSON.stringify(result, null, 2) + "\n");
process.exit(result.ok ? 0 : 1);
