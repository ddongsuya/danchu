// 화면 CSS의 글자 크기·굵기·간격·모서리를 공통 기준(DESIGN.md "공통 기준")으로 맞춘다.
// 여러 번 돌려도 결과가 같다. 다른 브랜치를 합친 뒤 다시 돌리면 새로 들어온 값도 맞춰진다.
//   node scripts/unify-scale.mjs          고치기
//   node scripts/unify-scale.mjs --check  기준 밖 값이 있으면 목록을 내고 1로 끝남
// 건드리지 않는 곳: 설명 영상, 견적서·회신 인쇄 종이(.qd), 개발용 미리보기
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import postcss from "postcss";

const ROOT = join(import.meta.dirname, "..");
const SKIP = /(brand-film|flow-film|reel|story|reply-print|preview)\.css$/;
const SKIP_SEL = /\.(qd|fe|word|wm|bigmark|lockup|orb|ring)\b|\.qd[_-]/;
/** 로그인 뒤 화면은 업무 밀도에 맞춰 15px 를 14로, 공개 화면은 16으로 */
const PORTAL = /components\/(shell|cro|admin|app|contract|settings|notifications|qna)\/|app\/q\//;
const TYPE = [12, 13, 14, 16, 18, 22, 28, 36, 48, 56];

const near = (list, v) => list.reduce((a, b) => (Math.abs(b - v) <= Math.abs(a - v) ? b : a));
function type(v, portal, control) {
  if (v < 9) return v; // 도식 안 글자
  if (v <= 12.5) return 12;
  if (v < 14) return 13;
  if (v < 15) return 14;
  if (v < 16) return portal && !control ? 14 : 16;
  if (v > 60) return 56;
  return near(TYPE, v);
}
/** 4의 배수로. 1~2px 은 선·미세 정렬이라 그대로 */
function gap(v, inline) {
  const a = Math.abs(v), s = Math.sign(v);
  if (a <= 2 || a % 4 === 0 || a > 120) return v;
  const lo = Math.floor(a / 4) * 4, hi = lo + 4;
  const r = a - lo < 2 ? lo : a - lo > 2 ? hi : inline ? hi : lo;
  return s * Math.max(4, r);
}
const radius = (v) => (v === 0 ? "0" : v >= 99 ? "var(--r-pill)" : v <= 1 ? `${v}px` : v <= 7 ? "var(--r-sm)" : v <= 11 ? "var(--r-md)" : v <= 15 ? "var(--r-lg)" : v <= 28 ? "var(--r-xl)" : `${v}px`);

const px = (s, f) => s.replace(/(-?\d*\.?\d+)px\b/g, (_, n) => `${f(parseFloat(n))}px`);
const outsideCalc = (s, f) => (/(calc|env|max|min|clamp)\(/.test(s) ? s : f(s));

function files(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : n.endsWith(".css") && !SKIP.test(n) ? [p] : [];
  });
}

const check = process.argv.includes("--check");
const off = [];
for (const file of [...files(join(ROOT, "app")), ...files(join(ROOT, "components"))]) {
  const rel = relative(ROOT, file);
  const portal = PORTAL.test(rel);
  const root = postcss.parse(readFileSync(file, "utf8"), { from: file });
  let n = 0;
  root.walkDecls((d) => {
    let p = d.parent;
    while (p && p.type !== "root") {
      if (p.type === "atrule" && /keyframes|font-face|page/.test(p.name)) return;
      if (p.type === "atrule" && p.name === "media" && /print/.test(p.params)) return;
      p = p.parent;
    }
    const sel = d.parent.selector || "";
    if (SKIP_SEL.test(sel)) return;
    const control = /input|\.inp|\.ta\b|\.sel\b|textarea|select/.test(sel);
    let v = d.value;
    if (d.prop === "font-size") v = px(v, (x) => type(x, portal, control));
    else if (d.prop === "font-weight") v = v.replace(/\b(650|700|800|900|bold)\b/, "600");
    else if (/^border(-(top|bottom)-(left|right))?-radius$/.test(d.prop)) v = outsideCalc(v, (s) => s.replace(/(\d*\.?\d+)px\b/g, (_, x) => radius(parseFloat(x))));
    else if (/^(padding|margin)(-|$)|^(row-|column-)?gap$/.test(d.prop)) {
      const one = /-(left|right|inline.*)$|column-gap/.test(d.prop);
      v = outsideCalc(v, (s) => {
        let i = -1;
        const shorthand = /^(padding|margin)$/.test(d.prop);
        return s.split(/\s+/).map((t) => { i++; return px(t, (x) => gap(x, one || (shorthand && i % 2 === 1))); }).join(" ");
      });
    }
    if (v === d.value) return;
    off.push(`${rel}:${d.source.start.line} ${d.prop}: ${d.value} → ${v}`);
    d.value = v;
    n++;
  });
  if (n && !check) writeFileSync(file, root.toString());
}
if (check && off.length) { console.error(off.join("\n")); process.exitCode = 1; }
console.log(`기준 밖 값 ${off.length}개${check ? "" : " 맞춤"}`);
