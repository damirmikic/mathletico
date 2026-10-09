"""Add Serbian Latin letters (č ć š ž đ Č Ć Š Ž Đ) to the bundled ManusCC0 fonts.

The fonts are CC0, so they may be modified. New glyphs are composed from the font's own
outlines: the acute mark comes from é/É, the caron is the circumflex of ê/Ê flipped
vertically, Đ reuses Ð (Eth) and đ adds the macron bar across the d stem. Running the
script twice is harmless: existing glyphs are left untouched.

Usage: python3 scripts/patch-font-serbian.py
"""
from fontTools.pens.recordingPen import RecordingPen
from fontTools.pens.reverseContourPen import ReverseContourPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.ttLib import TTFont

FONTS = [
    'public/fonts/ManusCC0-Regular.ttf',
    'public/fonts/ManusCC0-Medium.ttf',
    'public/fonts/ManusCC0-Bold.ttf',
]


def contours(glyph_set, name):
    """Split a glyph into a list of (recording, bounds) per contour."""
    rec = RecordingPen()
    glyph_set[name].draw(rec)
    out, cur = [], []
    for op, args in rec.value:
        cur.append((op, args))
        if op in ('closePath', 'endPath'):
            r = RecordingPen()
            r.value = cur
            b = BoundsPen(glyph_set)
            r.replay(b)
            out.append((r, b.bounds))
            cur = []
    return out


def mark(glyph_set, name, above):
    """Contours of `name` that lie entirely above `above` (the accent), with their bounds."""
    parts = [(r, b) for r, b in contours(glyph_set, name) if b and b[1] > above]
    xs = [b[0] for _, b in parts] + [b[2] for _, b in parts]
    ys = [b[1] for _, b in parts] + [b[3] for _, b in parts]
    return parts, (min(xs), min(ys), max(xs), max(ys))


def bounds(glyph_set, name):
    b = BoundsPen(glyph_set)
    glyph_set[name].draw(b)
    return b.bounds


def compose(font, new_name, codepoint, base, accent_parts, accent_box, flip=False, dx_extra=0):
    glyph_set = font.getGlyphSet()
    if new_name in font['glyf'].glyphs:
        return
    pen = TTGlyphPen(glyph_set)
    glyph_set[base].draw(pen)
    if accent_parts:
        bx0, _, bx1, _ = bounds(glyph_set, base)
        ax0, ay0, ax1, ay1 = accent_box
        dx = (bx0 + bx1) / 2 - (ax0 + ax1) / 2 + dx_extra
        for rec, _ in accent_parts:
            if flip:
                # Mirror vertically inside the accent's own box so it keeps the same height.
                t = TransformPen(ReverseContourPen(pen), (1, 0, 0, -1, dx, ay0 + ay1))
            else:
                t = TransformPen(pen, (1, 0, 0, 1, dx, 0))
            rec.replay(t)
    add_glyph(font, new_name, codepoint, pen.glyph(), font['hmtx'][base][0])


def add_glyph(font, name, codepoint, glyph, advance):
    order = font.getGlyphOrder()
    order.append(name)
    font.setGlyphOrder(order)
    font['glyf'].glyphs[name] = glyph
    glyph.recalcBounds(font['glyf'])
    font['hmtx'][name] = (advance, glyph.xMin if glyph.numberOfContours else 0)
    for table in font['cmap'].tables:
        if table.isUnicode():
            table.cmap[codepoint] = name


def patch(path):
    font = TTFont(path)
    cmap = font.getBestCmap()
    gs = font.getGlyphSet()
    g = lambda ch: cmap[ord(ch)]
    x_height = bounds(gs, g('e'))[3]
    cap_height = bounds(gs, g('E'))[3]
    acute_lc = mark(gs, g('é'), x_height + 10)
    acute_uc = mark(gs, g('É'), cap_height + 10)
    circ_lc = mark(gs, g('ê'), x_height + 10)
    circ_uc = mark(gs, g('Ê'), cap_height + 10)
    for name, cp, base, (parts, box), flip in [
        ('cacute', 0x107, 'c', acute_lc, False),
        ('ccaron', 0x10D, 'c', circ_lc, True),
        ('scaron', 0x161, 's', circ_lc, True),
        ('zcaron', 0x17E, 'z', circ_lc, True),
        ('Cacute', 0x106, 'C', acute_uc, False),
        ('Ccaron', 0x10C, 'C', circ_uc, True),
        ('Scaron', 0x160, 'S', circ_uc, True),
        ('Zcaron', 0x17D, 'Z', circ_uc, True),
    ]:
        if cp not in cmap:
            compose(font, name, cp, g(base), parts, box, flip)
    # Đ looks exactly like Eth.
    if 0x110 not in cmap:
        pen = TTGlyphPen(gs)
        gs[g('Ð')].draw(pen)
        add_glyph(font, 'Dcroat', 0x110, pen.glyph(), font['hmtx'][g('Ð')][0])
    # đ: d plus a horizontal bar (the macron outline) across the ascender of the stem.
    if 0x111 not in cmap:
        gs = font.getGlyphSet()
        d0, _, d1, d_top = bounds(gs, g('d'))
        m0, m1y0, m1, m1y1 = bounds(gs, g('¯'))
        bar_w = (d1 - d0) * 0.5
        sx = bar_w / (m1 - m0)
        cx = d1 - bar_w * 0.62
        cy = d_top - (d_top - x_height) * 0.45
        pen = TTGlyphPen(gs)
        gs[g('d')].draw(pen)
        mid_y = (m1y0 + m1y1) / 2
        t = TransformPen(pen, (sx, 0, 0, 1, cx - (m0 + m1) / 2 * sx, cy - mid_y))
        gs[g('¯')].draw(t)
        add_glyph(font, 'dcroat', 0x111, pen.glyph(), font['hmtx'][g('d')][0])
    font['maxp'].recalc(font)
    font.save(path)
    print(f'patched {path}')


if __name__ == '__main__':
    for p in FONTS:
        patch(p)
