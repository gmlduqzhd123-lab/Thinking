import { fractionSegments } from './lesson-core';

export type VisualModel = 'bar' | 'circle' | 'numberline' | 'cup';

export interface SvgThemeContext {
  snackName: string;
  patternMode: boolean;
  visualModel: VisualModel;
  /** 자르지 않은 모형을 눌러도 눈금이 열리지 않게 한다(3단계 응용 문제). */
  previewLocked?: boolean;
}

const previewAttrs = (ctx: SvgThemeContext) => ctx.previewLocked
  ? 'role="img"'
  : 'data-svg-action="toggle-spoiler" tabindex="0" role="button" class="touchable-svg"';

// 막대 왼쪽부터 칠한 칸. 바깥쪽 모서리만 둥글고, 칸 선과 만나는 오른쪽은 반듯하다.
export const barPart = (y: number, width: number, height: number, r: number, name = 'bar-fill') =>
  `<path d="M${width} ${y}H${r}a${r} ${r} 0 0 0-${r} ${r}v${height - 2 * r}a${r} ${r} 0 0 0 ${r} ${r}H${width}z" class="${name}"/>`;

export function circleFractionSvg(denominator: number, undividedPreview: boolean, ctx: SvgThemeContext): string {
  const cx = 80;
  const cy = 80;
  const r = 60;
  if (undividedPreview) {
    const previewPattern = ctx.patternMode
      ? `<circle cx="${cx}" cy="${cy}" r="${r - 14}" class="bar-pattern"/>`
      : '';
    return `<figure class="fraction fraction-circle ${ctx.patternMode ? 'pattern-active' : ''}"><svg ${previewAttrs(ctx)} viewBox="0 0 160 160" aria-label="아직 자르지 않은 전체 크기가 같은 간식 모형 (${denominator}명이 똑같이 나눌 예정)"><circle cx="${cx}" cy="${cy}" r="${r}" class="bar-fill"/>${previewPattern}</svg><figcaption>똑같은 ${ctx.snackName} 1개의 <span class="keep-together"><strong>1/${denominator}</strong>은?</span> (${denominator}명 중 1조각)</figcaption></figure>`;
  }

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

// 수직선은 viewBox 없이 가로는 %, 세로는 em으로 그려 화면이 좁아져도 글씨가 본문 크기를 유지한다
const LINE_START = 6;
const LINE_WIDTH = 88;
const LINE_STROKE = 'stroke="var(--lesson-bar-stroke)"';
const linePercent = (ratio: number): string => `${(LINE_START + LINE_WIDTH * ratio).toFixed(2)}%`;

/** 수직선 위의 세로 분수. left(em)는 x에서 가로줄 왼쪽 끝까지 거리이고, 없으면 x가 가운데다. */
function lineFraction(denominator: number, x: string, top: number, left?: number): string {
  const width = denominator > 9 ? 1.3 : 0.8;
  const dx = left === undefined ? '' : ` dx="${left + width / 2}em"`;
  return `<text x="${x}"${dx} y="${(top + 0.8).toFixed(2)}em" class="line-point">1</text><rect x="${x}" y="${(top + 0.93).toFixed(2)}em" width="${width}em" height="0.1em" class="line-point ${left === undefined ? 'frac-bar-mid' : 'frac-bar-flag'}"/><text x="${x}"${dx} y="${(top + 1.83).toFixed(2)}em" class="line-point">${denominator}</text>`;
}

export function numberLineFractionSvg(denominator: number, patternMode: boolean): string {
  const firstX = linePercent(1 / denominator);
  const ticks = Array.from({ length: denominator + 1 }, (_, i) => {
    const x = linePercent(i / denominator);
    const isEnd = i === 0 || i === denominator;
    return `<line x1="${x}" y1="${isEnd ? 2.3 : 2.7}em" x2="${x}" y2="${isEnd ? 4.1 : 3.7}em" ${LINE_STROKE} stroke-width="${isEnd ? 3 : 2}"/>`;
  }).join('');
  const patternTicks = patternMode
    ? `<line x1="${LINE_START}%" y1="3em" x2="${firstX}" y2="3em" ${LINE_STROKE} stroke-width="2" stroke-dasharray="4 3"/>`
    : '';

  return `<figure class="fraction fraction-numberline ${patternMode ? 'pattern-active' : ''}"><svg role="img" aria-label="0에서 1까지를 ${denominator}등분하고 첫 눈금을 표시한 수직선 모형, 1/${denominator}"><rect x="${LINE_START}%" y="2.8em" width="${(LINE_WIDTH / denominator).toFixed(2)}%" height="0.8em" rx="4" class="bar-fill"/>${patternTicks}<line x1="${LINE_START}%" y1="3.2em" x2="${linePercent(1)}" y2="3.2em" ${LINE_STROKE} stroke-width="3"/>${ticks}<circle cx="${firstX}" cy="3.2em" r="0.35em" class="line-dot"/><text x="${LINE_START}%" y="5em">0</text>${lineFraction(denominator, firstX, 0)}<text x="${linePercent(1)}" y="5em">1</text></svg><figcaption>0~1 수직선 <strong>1/${denominator}</strong></figcaption></figure>`;
}

export function cupFractionSvg(denominator: number, patternMode: boolean): string {
  const cupX = 40;
  const cupY = 16;
  const cupW = 80;
  const cupH = 120;
  const fillH = cupH / denominator;
  const fillY = cupY + cupH - fillH;
  const ticks = Array.from({ length: denominator - 1 }, (_, i) => {
    const y = (cupY + ((i + 1) * cupH) / denominator).toFixed(2);
    return `<line x1="${cupX + 8}" y1="${y}" x2="${cupX + cupW - 8}" y2="${y}" class="bar-gap"/>`;
  }).join('');
  const cupPattern = patternMode
    ? `<line x1="${cupX + 6}" y1="${(fillY + fillH * 0.5).toFixed(2)}" x2="${cupX + cupW - 6}" y2="${(fillY + fillH * 0.5).toFixed(2)}" class="bar-pattern"/>`
    : '';

  return `<figure class="fraction fraction-cup ${patternMode ? 'pattern-active' : ''}"><svg viewBox="0 0 160 156" role="img" aria-label="같은 크기의 컵을 ${denominator}등분하고 한 눈금만큼 채운 들이 모형, 1/${denominator}"><rect x="${cupX}" y="${cupY}" width="${cupW}" height="${cupH}" rx="6" class="bar-track"/><rect x="${cupX + 2}" y="${fillY.toFixed(2)}" width="${cupW - 4}" height="${fillH.toFixed(2)}" rx="4" class="bar-fill"/>${cupPattern}${ticks}<rect x="${cupX}" y="${cupY}" width="${cupW}" height="${cupH}" rx="6" class="cup-line"/></svg><figcaption><strong>1/${denominator}컵</strong></figcaption></figure>`;
}

export function barFractionSvg(denominator: number, undividedPreview: boolean, ctx: SvgThemeContext): string {
  if (ctx.visualModel === 'circle') return circleFractionSvg(denominator, undividedPreview, ctx);
  if (ctx.visualModel === 'numberline') return numberLineFractionSvg(denominator, ctx.patternMode);
  if (ctx.visualModel === 'cup') return cupFractionSvg(denominator, ctx.patternMode);

  if (undividedPreview) {
    const previewPattern = ctx.patternMode
      ? `<line x1="14" y1="22" x2="586" y2="22" class="bar-pattern"/><line x1="14" y1="46" x2="586" y2="46" class="bar-pattern"/>`
      : '';
    return `<figure class="fraction ${ctx.patternMode ? 'pattern-active' : ''}"><svg ${previewAttrs(ctx)} viewBox="0 0 600 70" aria-label="아직 자르지 않은 전체 길이가 같은 ${ctx.snackName} 모형 (${denominator}명이 똑같이 나눌 예정)"><rect x="0" y="10" width="600" height="48" rx="8" class="bar-fill"/>${previewPattern}</svg><figcaption>똑같은 ${ctx.snackName} 1개의 <strong>1/${denominator}</strong>은? (${denominator}명 중 1조각)</figcaption></figure>`;
  }

  const segments = fractionSegments(denominator);
  const segmentWidth = 600 / denominator;
  const dividers = segments.slice(1).map(s =>
    `<line x1="${600 * s.start}" y1="10" x2="${600 * s.start}" y2="58" class="bar-gap"/>`
  ).join('');
  const patternOverlay = ctx.patternMode
    ? `<line x1="4" y1="22" x2="${Math.max(6, segmentWidth - 4).toFixed(2)}" y2="22" class="bar-pattern"/><line x1="4" y1="46" x2="${Math.max(6, segmentWidth - 4).toFixed(2)}" y2="46" class="bar-pattern"/>`
    : '';

  return `<figure class="fraction ${ctx.patternMode ? 'pattern-active' : ''}"><svg viewBox="0 0 600 70" role="img" aria-label="같은 길이의 전체를 ${denominator}등분하고 첫 한 조각을 칠한 분수 막대, 1/${denominator}"><rect x="0" y="10" width="600" height="48" rx="8" class="bar-track"/>${barPart(10, segmentWidth, 48, 8)}${patternOverlay}${dividers}</svg><figcaption><strong>1/${denominator}</strong> (${denominator}조각 중 1조각)</figcaption></figure>`;
}

const FLAG_ROW = 1.9;

export function renderFlagNumberLineSvg(pinnedFlags: number[], flagDenoms: readonly number[]): string {
  const sorted = [...pinnedFlags].sort((a, b) => a - b);
  // 깃발 글씨는 깃대 오른쪽에 붙으므로, 0에 가까운(분모가 큰) 깃발일수록 높여야 옆 깃대와 겹치지 않는다
  const rows = [...flagDenoms].sort((a, b) => b - a);
  const lineY = rows.length * FLAG_ROW + 0.5;
  const flagsSvg = sorted.map(d => {
    const x = linePercent(1 / d);
    const top = rows.indexOf(d) * FLAG_ROW;
    return `<g class="touchable-svg" tabindex="0" role="button" aria-label="1/${d} 깃발 토글" data-svg-flag="${d}"><line x1="${x}" y1="${(top + 0.2).toFixed(1)}em" x2="${x}" y2="${lineY}em" class="line-pole"/><circle cx="${x}" cy="${lineY}em" r="0.3em" class="line-dot"/><svg x="${x}" y="${(top + 0.2).toFixed(1)}em" width="1.1em" height="1em" viewBox="0 0 11 10" class="flag-cloth"><path d="M0 0 11 4.5 0 9z"/></svg>${lineFraction(d, x, top, 1.35)}</g>`;
  }).join('');
  const tickHits = flagDenoms.map(d =>
    `<circle class="svg-hit-slice" tabindex="0" role="button" aria-label="수직선 1/${d} 위치 깃발 꽂기" data-svg-flag="${d}" cx="${linePercent(1 / d)}" cy="${lineY}em" r="0.65em" fill="transparent"/>`
  ).join('');
  const ends = [0, 1].map(v => `<line x1="${linePercent(v)}" y1="${lineY - 0.8}em" x2="${linePercent(v)}" y2="${lineY + 0.8}em" ${LINE_STROKE} stroke-width="3"/>`).join('');

  return `<figure class="flag-line-figure"><svg class="touchable-svg" role="img" aria-label="${sorted.length ? `0부터 1까지 수직선 위에 ${sorted.map(d => `1/${d}`).join(', ')} 깃발을 꽂아 위치를 비교한 모형` : '아직 깃발을 꽂지 않은 0부터 1까지의 수직선'}"><line x1="${LINE_START}%" y1="${lineY}em" x2="${linePercent(1)}" y2="${lineY}em" ${LINE_STROKE} stroke-width="3.5"/>${ends}${flagsSvg}${tickHits}<text x="${LINE_START}%" y="${(lineY + 1.9).toFixed(1)}em">0</text><text x="${linePercent(1)}" dx="0.3em" y="${(lineY + 1.9).toFixed(1)}em" class="line-whole">전체 1</text></svg><figcaption>꽂힌 깃발(${sorted.length}개): <strong>${sorted.length > 0 ? sorted.map(d => `1/${d}`).join(' > ') : '없음'}</strong></figcaption></figure>`;
}

/** 가로 4칸, 세로 3칸인 12칸 판초콜릿. 3명이 나누면 가로 한 줄(4칸), 4명이 나누면 세로 한 줄(3칸)을 받는다. */
export function renderChocolate(x: number, parts: 3 | 4): string {
  const [cell, top] = [22.5, 7];
  const [width, height] = [cell * 4, cell * 3];
  const across = [1, 2].map(n => `M${x} ${top + cell * n}h${width}`).join('');
  const down = [1, 2, 3].map(n => `M${x + cell * n} ${top}v${height}`).join('');
  const [share, cuts, cells] = parts === 3
    ? [`width="${width}" height="${cell}" class="bar-fill"`, across, down]
    : [`width="${cell}" height="${height}" class="bar-fill-2"`, down, across];
  return `<rect x="${x}" y="${top}" width="${width}" height="${height}" rx="4" class="bar-track"/><rect x="${x}" y="${top}" rx="4" ${share}/><path d="${cells}" class="cell-line"/><path d="${cuts}" class="cell-cut"/>`;
}
