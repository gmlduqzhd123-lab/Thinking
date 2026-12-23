"""수업 화면 글꼴 만들기: Pretendard에서 이 앱이 쓰는 글자만 남긴다.

화면 글에 새 글자가 생겨 tests/lesson-font.test.mjs가 실패하면 다시 실행한다.
  pip install fonttools brotli && npm pack pretendard@1.3.9 && tar xzf pretendard-1.3.9.tgz
  python3 scripts/subset-font.py package/dist/web/variable/woff2/PretendardVariable.woff2

OFL의 예약 글꼴 이름 규칙에 따라, 줄여 만든 글꼴에는 원래 이름 대신 Thinking Sans를 쓴다.
"""
import sys
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'src/fonts/thinking-sans'
SOURCES = [ROOT / 'lesson.html', *sorted((ROOT / 'src').glob('lesson*.ts')), ROOT / 'src/ys-kit.ts', *sorted((ROOT / 'src/units').glob('*.ts')), ROOT / 'src/lesson.css']

chars = {c for path in SOURCES for c in path.read_text(encoding='utf-8')} | set(map(chr, range(32, 127)))
font = TTFont(sys.argv[1])
options = subset.Options(layout_features=['kern', 'tnum', 'ccmp', 'calt'], name_IDs=['*'], name_languages=['*'], notdef_outline=True)
sub = subset.Subsetter(options)
sub.populate(unicodes=map(ord, chars))
sub.subset(font)
font = instancer.instantiateVariableFont(font, {'wght': (400, 800)})
for record in font['name'].names:
    if record.nameID in (1, 3, 4, 6, 16, 25):
        record.string = 'ThinkingSans' if record.nameID in (6, 25) else 'Thinking Sans'
font.flavor = 'woff2'
font.save(f'{OUT}.woff2')
kept = ''.join(sorted(chr(c) for c in font.getBestCmap() if c > 126))
Path(f'{OUT}.txt').write_text(kept + '\n', encoding='utf-8')
print(f'{OUT}.woff2 {Path(f"{OUT}.woff2").stat().st_size:,} bytes, 한글 {sum("가" <= c <= "힣" for c in kept)}자')
