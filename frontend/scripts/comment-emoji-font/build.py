"""
Builds src/assets/fonts/comment-emoji.woff2: a tiny COLRv0 colour font with the seven custom comment emoji
(small set), used only inside the comment text box (see src/components/recipes/commentEmojiFont.css).

Input: svg/*.svg (copies of the SMALL drawings in commentEmoji.tsx, 48x48 viewBox, strokes allowed).
Paint: currentColor -> layer with palette index 0xFFFF (the text colour); var(--emoji-accent,...) -> palette
index 0 (accent-600; dark mode overrides it with font-palette in the CSS).

Run (Python 3, virtualenv outside the repo):
  python3 -m venv /tmp/emoji-font-venv
  /tmp/emoji-font-venv/bin/pip install "fonttools[woff]==4.69.1" picosvg==0.23.0
  /tmp/emoji-font-venv/bin/python frontend/scripts/comment-emoji-font/build.py
"""
from pathlib import Path

import pathops
from fontTools.colorLib.builder import buildCOLR, buildCPAL
from fontTools.fontBuilder import FontBuilder
from fontTools.misc.timeTools import timestampSinceEpoch
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from picosvg.svg import SVG
from picosvg.svg_pathops import skia_path

HERE = Path(__file__).resolve().parent
OUT = HERE.parent.parent / 'src' / 'assets' / 'fonts' / 'comment-emoji.woff2'

FAMILY = 'Reaper Comment Emoji'
UPM = 1000
# Same box as the inline drawings in comment text: 1.3em wide and high, bottom 0.3em below the baseline
SIZE = 1300
DESCENT = 300
# Vertical metrics copied from Geist (the text box font), so the line box never changes
ASCENT_LINE, DESCENT_LINE = 1005, -295
ACCENT_600 = '#ad4e2a'

INK, ACCENT = '#000000', '#ff00ff'

# Code points per drawing. U+FE0F is deliberately not in the font (see the handoff).
# U+1F90C is in it: a following skin tone makes the browser fall back for the whole cluster (checked in Chromium and WebKit).
CODEPOINTS = {
    'smile': [0x1F642, 0x1F60A, 0x1F600],
    'dead': [0x1F480],
    'yum': [0x1F60B],
    'fire': [0x1F525],
    'kiss': [0x1F90C],
    'salt': [0x1F9C2],
    'rip': [0x26B0],
}


def layers_of(svg_file: Path):
    """[(paint, pathops.Path)]: consecutive shapes of the same paint merged into one outline, in paint order"""
    text = svg_file.read_text().replace('var(--emoji-accent,#ad4e2a)', ACCENT).replace('currentColor', INK)
    pico = SVG.fromstring(text).topicosvg()
    layers = []
    for shape in pico.shapes():
        paint = shape.fill.lower()
        assert paint in (INK, ACCENT), f'{svg_file.name}: unexpected paint {paint}'
        path = skia_path(shape.as_cmd_seq(), shape.fill_rule)
        if layers and layers[-1][0] == paint:
            layers[-1] = (paint, pathops.op(layers[-1][1], path, pathops.PathOp.UNION))
        else:
            layers.append((paint, path))
    for i, (paint, path) in enumerate(layers):
        path.simplify()
        layers[i] = (paint, path)
    return layers


def glyph_from(path: pathops.Path):
    pen = TTGlyphPen(None)
    scale = SIZE / 48
    # SVG y down -> font y up; viewBox 0..48 -> x 0..SIZE, y SIZE-DESCENT..-DESCENT
    path.draw(TransformPen(Cu2QuPen(pen, max_err=1.0, reverse_direction=True), (scale, 0, 0, -scale, 0, SIZE - DESCENT)))
    return pen.glyph()


def main():
    order = ['.notdef']
    glyphs = {'.notdef': TTGlyphPen(None).glyph()}
    metrics = {'.notdef': (0, 0)}
    cmap = {}
    colr = {}
    for kind, cps in CODEPOINTS.items():
        layers = layers_of(HERE / 'svg' / f'{kind}.svg')
        # Base glyph: all layers in one outline (shown in one colour where COLR is not supported)
        union = pathops.Path()
        for _, p in layers:
            union = pathops.op(union, p, pathops.PathOp.UNION)
        order.append(kind)
        glyphs[kind] = glyph_from(union)
        colr[kind] = []
        for i, (paint, p) in enumerate(layers):
            name = f'{kind}.{i}'
            order.append(name)
            glyphs[name] = glyph_from(p)
            colr[kind].append((name, 0xFFFF if paint == INK else 0))
        for cp in cps:
            cmap[cp] = kind
    for name in order:
        if name != '.notdef':
            g = glyphs[name]
            g.recalcBounds(None)
            metrics[name] = (SIZE, getattr(g, 'xMin', 0))

    fb = FontBuilder(UPM, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=ASCENT_LINE, descent=DESCENT_LINE, lineGap=0)
    fb.setupNameTable({'familyName': FAMILY, 'styleName': 'Regular'})
    fb.setupOS2(sTypoAscender=ASCENT_LINE, sTypoDescender=DESCENT_LINE, sTypoLineGap=0,
                usWinAscent=ASCENT_LINE, usWinDescent=-DESCENT_LINE, fsSelection=0x40 | 0x80, version=4)
    fb.setupPost()
    # Fixed date, so the same SVGs always give the same file
    fb.setupHead(created=timestampSinceEpoch(1767225600), modified=timestampSinceEpoch(1767225600))
    font = fb.font
    font['COLR'] = buildCOLR(colr, version=0)
    accent = tuple(int(ACCENT_600[i:i + 2], 16) / 255 for i in (1, 3, 5)) + (1.0,)
    font['CPAL'] = buildCPAL([[accent]])
    font.recalcTimestamp = False
    font.flavor = 'woff2'
    OUT.parent.mkdir(parents=True, exist_ok=True)
    font.save(OUT)
    print(f'{OUT.relative_to(HERE.parent.parent.parent)}: {OUT.stat().st_size} bytes, {len(cmap)} code points')


if __name__ == '__main__':
    main()
