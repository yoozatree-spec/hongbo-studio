// 토큰의 글자·배경 쌍마다 WCAG 대비를 계산한다. 하나라도 기준 미달이면 종료 코드 1.
import { readFileSync } from 'node:fs';

const file = process.argv[2] ?? 'docs/design/tokens.json';
const tokens = JSON.parse(readFileSync(file, 'utf8'));

function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const channel = (v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

function ratio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

let failed = 0;
for (const { fg, bg, min } of tokens.pairs) {
  const r = ratio(tokens.color[fg], tokens.color[bg]);
  const ok = r >= min;
  if (!ok) failed += 1;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${r.toFixed(2).padStart(5)} (min ${min})  ${fg} on ${bg}`);
}
console.log(failed ? `\n${failed} pair(s) below the minimum` : '\nall pairs pass');
process.exit(failed ? 1 : 0);
