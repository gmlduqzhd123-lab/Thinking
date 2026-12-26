import { fractionSegments } from './lesson-core';

export type VisualModel = 'bar' | 'circle';

export interface SvgThemeContext {
  snackName: string;
  patternMode: boolean;
  visualModel: VisualModel;
}

function circleFractionSvg(denominator: number, ctx: SvgThemeContext): string {
  const cx = 80;
  const cy = 80;
  const r = 60;
  const angleStep = (2 * Math.PI) / denominator;
  const startAngle = -Math.PI / 2;
  const endAngle = startAngle + angleStep;
  const point = (radius: number, angle: number) => `${(cx + radius * Math.cos(angle)).toFixed(2)} ${(cy + radius * Math.sin(angle)).toFixed(2)}`;
  const largeArc = angleStep > Math.PI ? 1 : 0;
  const arc = (radius: number) => `${point(radius, startAngle)} A ${radius} ${radius} 0 ${largeArc} 1 ${point(radius, endAngle)}`;
  const sectorPath = `M ${cx} ${cy} L ${arc(r)} Z`;
  const dividers = Array.from({ length: denominator }, (_, i) => {
    const a = startAngle + i * angleStep;
    const [x, y] = point(r, a).split(' ');
    return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" class="bar-gap"/>`;
  }).join('');
  const patternRing = ctx.patternMode
    ? `<path d="M ${arc(50)} M ${arc(34)}" class="bar-pattern"/>`
    : '';

  return `<figure class="fraction fraction-circle ${ctx.patternMode ? 'pattern-active' : ''}"><svg viewBox="0 0 160 160" role="img" aria-label="같은 크기의 전체를 ${denominator}등분하고 첫 한 조각을 칠한 분수 원형 모형, 1/${denominator}"><circle cx="${cx}" cy="${cy}" r="${r}" class="bar-track"/><path d="${sectorPath}" class="bar-fill"/>${patternRing}${dividers}</svg><figcaption><strong>1/${denominator}</strong> (${denominator}조각 중 1조각)</figcaption></figure>`;
}

/** 1단계 눈금 힌트 그림: 막대 또는 원 */
export function barFractionSvg(denominator: number, ctx: SvgThemeContext): string {
  if (ctx.visualModel === 'circle') return circleFractionSvg(denominator, ctx);

  const width = 600 / denominator;
  const dividers = fractionSegments(denominator).slice(1).map(s =>
    `<line x1="${600 * s.start}" y1="10" x2="${600 * s.start}" y2="58" class="bar-gap"/>`
  ).join('');
  const patternOverlay = ctx.patternMode
    ? `<line x1="4" y1="22" x2="${(width - 4).toFixed(2)}" y2="22" class="bar-pattern"/><line x1="4" y1="46" x2="${(width - 4).toFixed(2)}" y2="46" class="bar-pattern"/>`
    : '';

  return `<figure class="fraction ${ctx.patternMode ? 'pattern-active' : ''}"><svg viewBox="0 0 600 70" role="img" aria-label="같은 길이의 전체를 ${denominator}등분하고 첫 한 조각을 칠한 분수 막대, 1/${denominator}"><rect x="0" y="10" width="600" height="48" rx="8" class="bar-track"/><path d="M${width} 10H8a8 8 0 0 0-8 8v32a8 8 0 0 0 8 8H${width}z" class="bar-fill"/>${patternOverlay}${dividers}</svg><figcaption><strong>1/${denominator}</strong> (${denominator}조각 중 1조각)</figcaption></figure>`;
}

// 아래 그림들은 viewBox 없이 가로는 %, 세로는 em으로 그려, 화면이 좁아져도 글씨가 본문 크기를 유지한다
const percent = (ratio: number): string => `${(ratio * 100).toFixed(2)}%`;

/** 세로 분수. x가 가운데이고 top(em)이 위쪽 끝이다. */
function svgFraction(denominator: number, x: string, top: number): string {
  return `<text x="${x}" y="${(top + 0.8).toFixed(2)}em">1</text><rect x="${x}" y="${(top + 0.93).toFixed(2)}em" width="${denominator > 9 ? 1.3 : 0.8}em" height="0.1em" class="mid"/><text x="${x}" y="${(top + 1.83).toFixed(2)}em">${denominator}</text>`;
}

/** 실험 1: 똑같은 전체 하나에 두 조각을 겹친 그림. 큰 조각이 남는 만큼을 점선으로 보여 준다. */
export function renderOverlaySvg(big: number, small: number, [bigTone, smallTone]: [string, string], snack: string): string {
  const [long, short] = [percent(1 / big), percent(1 / small)];
  return `<svg class="overlay" role="img" aria-label="똑같은 ${snack} 위에 1/${big} 조각과 1/${small} 조각을 겹친 그림. 1/${big} 조각이 점선만큼 더 길어요"><rect width="100%" height="100%" class="bar-track"/><rect width="${long}" height="100%" class="${bigTone}"/><rect y="44%" width="${short}" height="56%" class="${smallTone} edge"/><rect x="${short}" y="44%" width="${percent(1 / big - 1 / small)}" height="56%" class="gap"/><svg y="12%">${svgFraction(big, percent(0.5 / big), 0)}</svg><svg y="62%">${svgFraction(small, percent(0.5 / small), 0)}</svg><text x="${long}" dx="0.8em" y="86%" class="more-text">← 이만큼 더 길어요</text></svg>`;
}

/** 다른 실험 · 수직선에 놓기. 큰 분수일수록 깃발이 높다. 이웃한 깃발 글씨는 높이가 달라 좁은 화면에서도 겹치지 않는다. */
export function renderFlagNumberLineSvg(pinned: number[], denominators: readonly number[]): string {
  const at = (ratio: number): string => percent(0.05 + 0.9 * ratio);
  const line = denominators.length * 2 + 0.7;
  const flags = denominators.filter(d => pinned.includes(d)).map(d => {
    const [x, top] = [at(1 / d), denominators.indexOf(d) * 2];
    return `<g role="button" tabindex="0" aria-label="1/${d} 깃발 빼기" data-svg-flag="${d}"><line x1="${x}" y1="${top + 1}em" x2="${x}" y2="${line}em" class="pole"/><rect x="${x}" y="${top}em" width="${d > 9 ? 1.9 : 1.5}em" height="2.1em" rx="6" class="flag mid"/>${svgFraction(d, x, top + 0.05)}</g>`;
  }).join('');
  const spots = denominators.filter(d => !pinned.includes(d)).map(d =>
    `<circle role="button" tabindex="0" aria-label="수직선 1/${d} 위치에 깃발 꽂기" data-svg-flag="${d}" cx="${at(1 / d)}" cy="${line}em" r="0.7em" fill="transparent"/>`
  ).join('');
  const ends = [0, 1].map(v => `<line x1="${at(v)}" y1="${line - 0.6}em" x2="${at(v)}" y2="${line + 0.6}em" class="axis"/><text x="${at(v)}" y="${line + 1.7}em" class="end-text">${v}</text>`).join('');
  return `<svg class="flag-line" role="group" aria-label="${pinned.length ? `0부터 1까지 수직선에 ${denominators.filter(d => pinned.includes(d)).map(d => `1/${d}`).join(', ')} 깃발을 꽂은 그림` : '아직 깃발을 꽂지 않은 0부터 1까지의 수직선'}"><line x1="${at(0)}" y1="${line}em" x2="${at(1)}" y2="${line}em" class="axis"/>${ends}${spots}${flags}</svg>`;
}

/** 다른 실험 · 시계. 한 시간을 parts로 똑같이 나눈 한 조각을 칠한다. 0이면 아직 나누지 않은 시계다. */
export function renderClockSvg(parts: number): string {
  const point = (i: number): string => {
    const angle = (i / parts) * 2 * Math.PI;
    return `${(60 + 54 * Math.sin(angle)).toFixed(2)} ${(60 - 54 * Math.cos(angle)).toFixed(2)}`;
  };
  const cuts = Array.from({ length: parts }, (_, i) => `M60 60L${point(i)}`).join('');
  const hours = Array.from({ length: 12 }, (_, i) => `<path d="M60 7v6" transform="rotate(${i * 30} 60 60)"/>`).join('');
  return `<svg viewBox="0 0 120 120" role="img" aria-label="${parts ? `1시간의 1/${parts}, ${60 / parts}분을 칠한 시계` : '아직 나누지 않은 1시간 시계'}"><circle cx="60" cy="60" r="54" class="bar-track"/>${parts ? `<path d="M60 60V6A54 54 0 0 1 ${point(1)}z" class="bar-fill"/><path d="${cuts}" class="bar-gap"/>` : ''}<g class="clock"><circle cx="60" cy="60" r="54"/>${hours}</g></svg>`;
}

/** 다른 실험 · 가로 4칸, 세로 3칸인 12칸 판초콜릿. 2명과 4명은 세로로, 3명은 가로로 잘라 한 조각을 칠한다. */
export function renderChocolateSvg(parts: number): string {
  const [cell, width, height] = [30, 120, 90];
  const down = (step: number): string => Array.from({ length: 4 / step - 1 }, (_, i) => `M${cell * step * (i + 1)} 0v${height}`).join('');
  const across = `M0 ${cell}h${width}M0 ${cell * 2}h${width}`;
  // 바깥 모서리만 둥글게 칠한다. 안쪽까지 둥글리면 자른 자리가 파여 보인다
  const share = parts === 3 ? `M0 ${cell}V5Q0 0 5 0H${width - 5}Q${width} 0 ${width} 5V${cell}z` : `M${width / parts} 0V${height}H5Q0 ${height} 0 ${height - 5}V5Q0 0 5 0z`;
  return `<svg viewBox="-2 -2 124 94" role="img" aria-label="${parts ? `12칸 판초콜릿의 1/${parts}, ${12 / parts}칸을 칠한 그림` : '아직 나누지 않은 12칸 판초콜릿'}"><rect width="${width}" height="${height}" rx="5" class="bar-track"/>${parts ? `<path d="${share}" class="bar-fill"/>` : ''}<path d="${down(1)}${across}" class="cell-line"/>${parts ? `<path d="${parts === 3 ? across : down(4 / parts)}" class="cell-cut"/>` : ''}</svg>`;
}
