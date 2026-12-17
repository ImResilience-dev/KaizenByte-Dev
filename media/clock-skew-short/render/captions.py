"""Burned-in caption overlays (1080x1920 transparent PNGs) for the 'captioned' cut.

Captions sit inside the reserved lower-centre strip (15–25% up from the bottom, y 1440–1632),
white Inter ExtraBold with a dark stroke, one highlighted phrase per beat.
usage: python3 captions.py <outDir>
"""
import os
import sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H = 1080, 1920
FONT = '/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf'
WHITE, CYAN, CRIMSON = (255, 255, 255, 255), (0, 240, 255, 255), (255, 42, 60, 255)

# (start, end, [[(text, colour), ...] per line])
BEATS = [
    (0.10, 1.97, [[('3 servers.', WHITE)], [('3 different clocks.', CYAN)]]),
    (2.00, 3.97, [[('Logs say the data left', WHITE)], [('BEFORE', CRIMSON), (' anyone logged in.', WHITE)]]),
    (4.00, 6.00, [[('Would your logs', WHITE)], [('hold up in court?', CRIMSON)]]),
]


def find_font():
    for p in [FONT, '/usr/share/fonts/opentype/inter/Inter-Bold.otf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf']:
        if os.path.exists(p):
            return p
    import subprocess
    return subprocess.run(['fc-match', '-f', '%{file}', 'Inter:style=ExtraBold'], capture_output=True, text=True).stdout


def render(lines, path, size=60, centre_y=1536, gap=14):
    font = ImageFont.truetype(find_font(), size)
    img = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    shadow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d, ds = ImageDraw.Draw(img), ImageDraw.Draw(shadow)
    asc, desc = font.getmetrics()
    lh = asc + desc
    total = len(lines) * lh + (len(lines) - 1) * gap
    y = centre_y - total // 2
    for line in lines:
        width = sum(font.getlength(txt) for txt, _ in line)
        assert width < 900, f'caption line too wide: {width}'
        x = (W - width) / 2
        for txt, col in line:
            ds.text((x, y + 4), txt, font=font, fill=(0, 0, 0, 200))
            d.text((x, y), txt, font=font, fill=col, stroke_width=5, stroke_fill=(5, 7, 10, 235))
            x += font.getlength(txt)
        y += lh + gap
    out = Image.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(8)), img)
    out.save(path)


if __name__ == '__main__':
    out_dir = sys.argv[1] if len(sys.argv) > 1 else '.'
    os.makedirs(out_dir, exist_ok=True)
    for i, (a, b, lines) in enumerate(BEATS):
        render(lines, os.path.join(out_dir, f'cap_{i}.png'))
        print(f'cap_{i}.png  {a:.2f}-{b:.2f}s  ' + ' / '.join(''.join(t for t, _ in ln) for ln in lines))
