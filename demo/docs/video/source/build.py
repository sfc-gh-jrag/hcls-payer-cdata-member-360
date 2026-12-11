#!/usr/bin/env python3
"""Build the Member 360 SE demo walkthrough video from captured app frames.

Run with the agentic-demo-maker voice venv (Kokoro, numpy, soundfile, Pillow):
  ~/.agentic-demo-maker/voice-venv/bin/python build.py [--preview]

Frames are real screenshots of the installed app (1270x814). Each shot moves a virtual camera over them,
draws a cursor that travels to what the narration names and clicks, and crossfades into the next shot.
Narration is Kokoro af_heart via voice.py; captions come from the script and are burned in (plus an .srt).
"""
import json, math, subprocess, sys
from pathlib import Path

import numpy as np
import soundfile as sf
from PIL import Image, ImageDraw, ImageFilter

SKILL = Path.home() / '.snowflake/cortex/stage_cache/stage_snow___cortex_extension_USER_LHARTZELL_SKILL_SHARI_-d738ad7/skills/agentic-demo-maker'
sys.path.insert(0, str(SKILL / 'scripts'))
import voice as V  # noqa: E402

W = Path(__file__).resolve().parent
SHOTS = W / 'shots'
OUT = W / 'out'
OUT.mkdir(exist_ok=True)
REPO = Path.home() / 'Library/CloudStorage/GoogleDrive-jeevan.rag@snowflake.com/My Drive/2_Usecases/Member360/hcls-payer-cdata-member-360/demo'
CALL_AUDIO = REPO / 'assets/audio/CALL_M-100482_2026-11-18.mp3'
LOGO = REPO / 'app/public/brand/snowflake.png'   # official Snowflake logo file shipped with the app

FW, FH, FPS = 1280, 720, 30
SR = V.SR
LEAD, GAP, FADE = 0.8, 0.75, 0.5
PREVIEW = '--preview' in sys.argv

# ---------- images (composites stitch a scrolled page so the camera can scroll for real) ----------
_img = {}


def img(name):
    if name not in _img:
        if '+' in name:   # "top+bottom@offset": bottom screenshot pasted at page offset
            top, rest = name.split('+')
            bottom, off = rest.split('@')
            a, b, off = img(top), img(bottom), int(off)
            c = Image.new('RGB', (a.width, off + b.height), (246, 246, 243))
            c.paste(a, (0, 0)); c.paste(b, (0, off))
            _img[name] = c
        else:
            _img[name] = Image.open(SHOTS / f'{name}.png').convert('RGB')
    return _img[name]


# Maria's page: top of page (scroll 0) + timeline screenshots taken at scroll 640 CSS px = 576 screenshot px
MARIA12, MARIA6 = 's02_maria_top+s02_maria_tl12@576', 's02_maria_top+s02_maria_tl6@576'
LIVE_PAGE = 's03_live_count+s03_live_tl2@576'
F0 = (0, 0, 1270, 714)

# ---------- shots ----------
# Each shot covers some narration lines; segments switch the screenshot at a fraction of the shot.
# cam: [(frac, box)] in that screenshot's pixels; cur: [(frac, x, y)]; click: [frac]
SHOT_LIST = [
    dict(ch='1  Prepare and tell the story', lines=['A1'], title=True, segs=[
        dict(at=0, img='s01_arch_a', cam=[(0, F0), (1, (50, 28, 1220, 686))])]),
    dict(lines=['A2', 'A2b'], segs=[
        dict(at=0, img='s01_arch_a', cam=[(0, (50, 28, 1220, 686)), (0.12, (640, 0, 1270, 354)), (0.5, (660, 0, 1270, 343)), (0.62, (380, 0, 1270, 500)), (1, (380, 0, 1270, 500))],
             cur=[(0, 640, 420), (0.16, 940, 29), (0.32, 940, 29), (0.42, 857, 29), (0.55, 857, 29), (0.75, 1072, 29), (1, 1072, 29)])]),
    dict(lines=['A3'], segs=[
        dict(at=0, img='s01_arch_d', cam=[(0, (0, 40, 1270, 754)), (0.12, (20, 130, 700, 513)), (0.4, (200, 150, 860, 521)),
                                          (0.6, (380, 150, 1040, 521)), (1, (380, 150, 1040, 521))],
             cur=[(0, 640, 600), (0.14, 132, 300), (0.3, 325, 330), (0.45, 440, 330), (0.62, 568, 300), (0.8, 568, 360), (1, 568, 380)])]),
    dict(lines=['A4'], segs=[
        dict(at=0, img='s01_arch_d', cam=[(0, (380, 150, 1040, 521)), (0.2, (560, 150, 1220, 521)), (0.62, (560, 150, 1220, 521)),
                                          (0.82, (240, 300, 1040, 750)), (1, (240, 300, 1040, 750))],
             cur=[(0, 568, 380), (0.2, 732, 260), (0.35, 740, 390), (0.5, 908, 300), (0.62, 908, 350), (0.85, 640, 534), (1, 760, 534)])]),

    dict(ch='2  Activate data', lines=['B1'], segs=[
        dict(at=0, img=MARIA12, cam=[(0, F0), (1, F0)], cur=[(0, 640, 420), (0.5, 76, 123), (1, 90, 128)], click=[0.55])]),
    dict(lines=['B2', 'B2b'], segs=[
        dict(at=0, img=MARIA12, cam=[(0, F0), (0.1, (700, 150, 1262, 466)), (0.24, (700, 150, 1262, 466)),
                                     (0.34, (20, 268, 880, 752)), (0.55, (20, 268, 880, 752)), (0.7, (460, 230, 1262, 681)), (1, (460, 230, 1262, 681))],
             cur=[(0, 90, 128), (0.12, 875, 240), (0.22, 1200, 240), (0.36, 300, 326), (0.55, 520, 380), (0.75, 1135, 301), (1, 1150, 301)])]),
    dict(lines=['B3'], segs=[
        dict(at=0, img=MARIA12, cam=[(0, (20, 268, 880, 752)), (0.22, (0, 666, 1270, 1380)), (0.5, (0, 666, 1270, 1380))],
             cur=[(0, 520, 380), (0.3, 640, 1100), (0.48, 152, 736)], click=[0.5]),
        dict(at=0.52, img=MARIA6, cam=[(0.52, (0, 666, 1270, 1380)), (0.75, (420, 880, 1250, 1347)), (1, (440, 890, 1250, 1346))],
             cur=[(0.52, 152, 736), (0.8, 788, 1007), (1, 1000, 1007)])]),
    dict(lines=['B4'], segs=[
        dict(at=0, img=MARIA6, cam=[(0, (440, 890, 1250, 1346)), (0.35, (620, 980, 1270, 1346))],
             cur=[(0, 1000, 1007), (0.5, 1137, 1157)], click=[0.55]),
        dict(at=0.62, img='s02_call_open', cam=[(0.62, F0), (1, (560, 30, 1270, 429))], cur=[(0.62, 1137, 600), (1, 797, 266)])]),
    dict(lines=[], pause=6.8, call=True, segs=[
        dict(at=0, img='s02_call_play', cam=[(0, (560, 30, 1270, 429)), (1, (600, 40, 1270, 417))], cur=[(0, 797, 266), (0.1, 797, 266), (1, 1000, 266)], click=[0.05])]),
    dict(lines=['B5'], segs=[
        dict(at=0, img='s02_call_play', cam=[(0, (600, 40, 1270, 417)), (0.35, (700, 70, 1270, 391)), (0.7, (660, 330, 1270, 673)), (1, (660, 330, 1270, 673))],
             cur=[(0, 1000, 266), (0.3, 980, 116), (0.75, 900, 460), (1, 1100, 520)])]),

    dict(ch='3  Live data and identity', lines=['C1', 'C1b'], segs=[
        dict(at=0, img='s03_live_before', cam=[(0, F0), (0.12, (480, 0, 1270, 444))], cur=[(0, 640, 420), (0.1, 777, 29)], click=[0.12]),
        dict(at=0.17, img=LIVE_PAGE, cam=[(0.17, (480, 0, 1270, 444)), (0.3, (480, 0, 1270, 444)), (0.45, (470, 880, 1270, 1330)), (1, (470, 900, 1270, 1350))],
             cur=[(0.17, 777, 29), (0.25, 800, 29), (0.48, 1212, 1007), (0.6, 1215, 1132), (1, 1215, 1132)])]),
    dict(lines=['C2'], segs=[
        dict(at=0, img='s04_queue', cam=[(0, F0), (0.3, F0), (0.6, (560, 190, 1250, 578)), (1, (560, 190, 1250, 578))],
             cur=[(0, 640, 500), (0.3, 120, 238), (0.65, 857, 238), (1, 905, 238)])]),
    dict(lines=['C3'], segs=[
        dict(at=0, img='s04_queue', cam=[(0, (560, 190, 1250, 578))], cur=[(0, 905, 238), (0.2, 1063, 246)], click=[0.22]),
        dict(at=0.27, img='s04_linked', cam=[(0.27, (560, 190, 1250, 578))], cur=[(0.27, 1063, 246)]),
        dict(at=0.5, img='s04_linked3', cam=[(0.5, (300, 120, 1270, 666)), (0.75, (0, 420, 700, 814)), (1, (0, 420, 700, 814))],
             cur=[(0.5, 1063, 246), (0.8, 300, 702), (1, 420, 702)])]),

    dict(ch='4  Insights and actions', lines=['D1'], segs=[
        dict(at=0, img='s05_james_top', cam=[(0, F0), (1, F0)],
             cur=[(0, 640, 420), (0.2, 1072, 29), (0.45, 404, 29), (0.7, 200, 123), (1, 220, 128)], click=[0.22, 0.47, 0.72])]),
    dict(lines=['D2'], segs=[
        dict(at=0, img='s05_james_top', cam=[(0, F0), (0.3, (14, 262, 640, 614)), (1, (14, 262, 640, 614))],
             cur=[(0, 220, 128), (0.35, 300, 313), (0.7, 300, 400), (1, 76, 457)])]),
    dict(lines=['D3'], segs=[
        dict(at=0, img='s05_james_top', cam=[(0, (14, 262, 640, 614))], cur=[(0, 76, 457), (0.18, 221, 457)], click=[0.2]),
        dict(at=0.26, img='s06_type1', cam=[(0.26, (14, 262, 640, 614))], cur=[(0.26, 221, 457), (0.5, 330, 467)]),
        dict(at=0.58, img='s06_type2', cam=[(0.58, (14, 262, 640, 614))], cur=[(0.58, 330, 467), (0.92, 98, 522)], click=[0.94])]),
    dict(lines=['D4'], segs=[
        dict(at=0, img='s06_working', cam=[(0, (14, 0, 850, 470)), (1, (14, 0, 850, 470))], cur=[(0, 98, 522), (0.4, 780, 29)]),
        dict(at=0.45, img='s06_refined', cam=[(0.45, (10, 262, 650, 622)), (1, (10, 262, 650, 622))], cur=[(0.45, 780, 29), (0.7, 560, 290), (1, 300, 330)])]),
    dict(lines=['D5'], segs=[
        dict(at=0, img='s06_refined', cam=[(0, (10, 262, 650, 622))], cur=[(0, 300, 330), (0.22, 76, 554)], click=[0.24]),
        dict(at=0.32, img='s06_approved_card', cam=[(0.32, (10, 372, 650, 732)), (1, (10, 372, 650, 732))], cur=[(0.32, 76, 554), (0.6, 510, 399), (1, 540, 399)])]),
    dict(lines=['D6'], segs=[
        dict(at=0, img='s07_agent_empty', cam=[(0, (0, 100, 1270, 814)), (0.2, (0, 380, 870, 869))], cur=[(0, 540, 399), (0.2, 376, 672)], click=[0.22]),
        dict(at=0.3, img='s07_agent_stream1', cam=[(0.3, (0, 380, 870, 869)), (0.6, (0, 195, 1100, 814)), (1, (0, 195, 1100, 814))],
             cur=[(0.3, 376, 672), (0.7, 1170, 584), (1, 1170, 584)])]),
    dict(lines=['D7', 'D7b'], segs=[
        dict(at=0, img='s07_agent_stream3', cam=[(0, (0, 0, 1270, 714)), (0.3, (30, 190, 1200, 848)), (1, (30, 150, 1200, 808))],
             cur=[(0, 900, 584), (0.35, 160, 280), (0.6, 140, 327), (0.85, 300, 645), (1, 360, 645)])]),

    dict(ch='5  Governance', lines=['E1'], segs=[
        dict(at=0, img='s08_robert_care_tl', cam=[(0, (0, 100, 1270, 814)), (0.5, (0, 200, 960, 740)), (1, (0, 200, 960, 740))],
             cur=[(0, 640, 420), (0.55, 100, 513), (1, 600, 513)])]),
    dict(lines=['E2'], segs=[
        dict(at=0, img='s08_robert_care_tl', cam=[(0, (0, 200, 960, 740))], cur=[(0, 600, 513)]),
        dict(at=0.12, img='s08_robert_um_tl', cam=[(0.12, (0, 200, 960, 740)), (0.45, (0, 200, 960, 740)), (0.7, (560, 330, 1250, 718)), (1, (560, 330, 1250, 718))],
             cur=[(0.12, 600, 513), (0.5, 904, 364), (0.75, 1079, 590), (1, 1097, 615)])]),
    dict(lines=['E3'], segs=[
        dict(at=0, img='s09_quality', cam=[(0, F0), (0.35, (0, 150, 900, 656)), (1, (0, 150, 900, 656))],
             cur=[(0, 640, 420), (0.2, 1072, 29), (0.5, 230, 208), (0.75, 190, 246), (1, 260, 246)], click=[0.22])]),
    dict(lines=['E4'], segs=[
        dict(at=0, img='s10_gov_top', cam=[(0, F0)], cur=[(0, 640, 420), (0.12, 557, 29), (0.3, 1189, 219)], click=[0.14, 0.32]),
        dict(at=0.38, img='s10_gov_roles_robert', cam=[(0.38, (0, 40, 1270, 754)), (0.62, (0, 110, 830, 577)), (1, (0, 110, 830, 577))],
             cur=[(0.38, 1189, 66), (0.7, 160, 237), (0.85, 570, 237), (1, 620, 237)])]),
    dict(lines=['E5', 'E5b'], segs=[
        dict(at=0, img='s10_gov_quality', cam=[(0, F0), (1, (30, 20, 1240, 701))], cur=[(0, 620, 400)]),
        dict(at=0.35, img='s10_gov_contract', cam=[(0.35, F0), (0.7, (0, 60, 1000, 623)), (1, (0, 60, 1000, 623))], cur=[(0.35, 620, 400), (0.75, 300, 318), (1, 330, 433)])]),

    dict(ch='6  Close', lines=['F1', 'F1b'], segs=[
        dict(at=0, img='s01_arch_e', cam=[(0, (0, 40, 1270, 754)), (1, (70, 80, 1200, 716))])]),
    dict(lines=['F2'], end=True, segs=[
        dict(at=0, img='s01_arch_e', cam=[(0, (70, 80, 1200, 716)), (1, (100, 100, 1170, 702))])]),
]

# ---------- narration ----------
narr = json.loads((W / 'narration.json').read_text())
lex = V.build_lex(narr.get('say'), narr.get('pronunciations'))
text = {l['id']: l['text'] for l in narr['lines']}
speech = {i: V.speak(t, narr['voice'], narr['speed'], lex) for i, t in text.items()}


def call_clip(seconds):
    raw = subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-i', str(CALL_AUDIO), '-t', str(seconds),
                          '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    a = np.frombuffer(raw, dtype=np.float32).copy()
    f = int(0.3 * SR)
    a[:f] *= np.linspace(0, 1, f); a[-f:] *= np.linspace(1, 0, f)
    return a * 0.9


# Lay out time: every shot is as long as its lines (plus gaps); the first gets a lead-in
t, plan, voice_at, segments = LEAD, [], [], []
for k, s in enumerate(SHOT_LIST):
    start = 0.0 if k == 0 else t
    if s.get('pause'):
        clip = call_clip(s['pause'] - 0.4)
        voice_at.append((t + 0.2, clip))
        segments.append((t + 0.2, len(clip) / SR, '[Call recording] "I noticed your Metformin refill is a few weeks late..."'))
        t += s['pause']
    for lid in s['lines']:
        a = speech[lid]
        voice_at.append((t, a)); segments.append((t, len(a) / SR, text[lid]))
        t += len(a) / SR + GAP
    if s.get('end'):
        t += 5.0
    plan.append((start, t, s))
TOTAL = t + 0.3
print(f'total {TOTAL:.1f}s, {len(plan)} shots')

# ---------- drawing helpers ----------
ease = lambda p: 0.5 - 0.5 * math.cos(math.pi * min(max(p, 0), 1))


def interp(keys, p):
    """keys: [(frac, value-tuple)] -> eased value at p (holds before the first and after the last key)."""
    if p <= keys[0][0]:
        return keys[0][1]
    for (a, va), (b, vb) in zip(keys, keys[1:]):
        if p <= b:
            e = ease((p - a) / (b - a)) if b > a else 1
            return tuple(x + (y - x) * e for x, y in zip(va, vb))
    return keys[-1][1]


def fit(box, im):
    """Force 16:9 around the box centre and keep it inside the image."""
    x0, y0, x1, y1 = box
    w = max(x1 - x0, (y1 - y0) * 16 / 9, 800); h = w * 9 / 16
    w, h = min(w, im.width), min(h, im.height)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    x0 = min(max(cx - w / 2, 0), im.width - w); y0 = min(max(cy - h / 2, 0), im.height - h)
    return x0, y0, x0 + w, y0 + h


CURSOR = Image.new('RGBA', (34, 34), (0, 0, 0, 0))
_d = ImageDraw.Draw(CURSOR)
_pts = [(3, 2), (3, 25), (9, 19), (13, 29), (17, 27), (13, 18), (21, 18)]
_d.polygon(_pts, fill=(255, 255, 255, 255), outline=(17, 17, 17, 255))
_d.line(_pts + [_pts[0]], fill=(17, 17, 17, 255), width=2)
SHADOW = CURSOR.split()[3].filter(ImageFilter.GaussianBlur(2)).point(lambda v: v * 0.45)


def render_seg(seg, p, segp0, shot_len):
    im = img(seg['img'])
    box = fit(interp(seg['cam'], p), im)
    frame = im.crop(tuple(int(round(v)) for v in box)).resize((FW, FH), Image.LANCZOS if not PREVIEW else Image.BILINEAR)
    sx, sy = FW / (box[2] - box[0]), FH / (box[3] - box[1])
    to_out = lambda x, y: ((x - box[0]) * sx, (y - box[1]) * sy)
    return frame, to_out


def draw_cursor(frame, seg, p, to_out, shot_len):
    if not seg.get('cur'):
        return
    x, y = to_out(*interp([(f, (x, y)) for f, x, y in seg['cur']], p))
    d = ImageDraw.Draw(frame, 'RGBA')
    for c in seg.get('click', []):
        dt = (p - c) * shot_len
        if 0 <= dt < 0.5:
            r = 8 + 34 * (dt / 0.5)
            d.ellipse([x - r, y - r, x + r, y + r], outline=(41, 181, 232, int(230 * (1 - dt / 0.5))), width=4)
            d.ellipse([x - 9, y - 9, x + 9, y + 9], fill=(41, 181, 232, int(140 * (1 - dt / 0.5))))
    frame.paste((0, 0, 0), (int(x) + 1, int(y) + 3), SHADOW)
    frame.paste(CURSOR, (int(x) - 3, int(y) - 2), CURSOR)


def shot_frame(s, t0, t1, tt):
    shot_len = t1 - t0
    p = (tt - t0) / shot_len
    segs = s['segs']
    cur = max((g for g in segs if g['at'] <= p), key=lambda g: g['at'])
    frame, to_out = render_seg(cur, p, cur['at'], shot_len)
    i = segs.index(cur)
    since = (p - cur['at']) * shot_len
    if i > 0 and since < FADE:   # crossfade between screenshots inside a shot
        prev = segs[i - 1]
        f0, _ = render_seg(prev, p, prev['at'], shot_len)
        frame = Image.blend(f0, frame, ease(since / FADE))
    draw_cursor(frame, cur, p, to_out, shot_len)
    return frame


# ---------- overlays: chapter chip, title, end card, captions ----------
font = lambda size: V.caption_font(size)
LOGO_IM = Image.open(LOGO).convert('RGBA')


def chip(frame, label, alpha):
    f = font(22)
    tw = f.getlength(label)
    ov = Image.new('RGBA', frame.size, (0, 0, 0, 0)); d = ImageDraw.Draw(ov)
    d.rounded_rectangle([24, 22, 24 + tw + 36, 22 + 46], radius=12, fill=(11, 31, 51, int(215 * alpha)))
    d.rectangle([24, 22, 30, 68], fill=(41, 181, 232, int(255 * alpha)))
    d.text((44, 32), label, font=f, fill=(255, 255, 255, int(255 * alpha)))
    frame.paste(ov, (0, 0), ov)


def card(frame, lines, alpha, logo=True):
    """Dimmed, blurred app behind a centred panel (title and end card)."""
    bg = frame.filter(ImageFilter.GaussianBlur(10))
    bg = Image.blend(bg, Image.new('RGB', frame.size, (11, 31, 51)), 0.55)
    panel = Image.new('RGBA', frame.size, (0, 0, 0, 0)); d = ImageDraw.Draw(panel)
    y = 230 if logo else 260
    if logo:
        lg = LOGO_IM.copy(); lg.thumbnail((240, 64))
        panel.paste(lg, ((FW - lg.width) // 2, y - 90), lg)
    for size, txt, col in lines:
        f = font(size)
        d.text(((FW - f.getlength(txt)) / 2, y), txt, font=f, fill=col)
        y += int(size * 1.45)
    out = Image.blend(frame, bg, alpha)
    a = panel.split()[3].point(lambda v: v * alpha)
    out.paste(panel, (0, 0), a)
    return out


cap_font = font(V.caption_layout(FW, FH)[0])
cues = V.caption_cues(segments, cap_font, V.caption_layout(FW, FH)[1])
V.write_srt(cues, OUT / 'member360-se-demo-walkthrough.srt')
_cap = {}


def caption(frame, tt):
    for a, b, g in cues:
        if a <= tt < b:
            key = '|'.join(g)
            if key not in _cap:
                pth = OUT / 'cap.png'; V.caption_png(g, cap_font, pth); _cap[key] = Image.open(pth).convert('RGBA')
            c = _cap[key]
            frame.paste(c, ((FW - c.width) // 2, FH - V.caption_layout(FW, FH)[2] - c.height), c)
            return


# ---------- render ----------
silent = OUT / 'silent.mp4'
n = int(TOTAL * FPS)
step = 3 if PREVIEW else 1
enc = subprocess.Popen(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24',
                        '-s', f'{FW}x{FH}', '-r', str(FPS / step), '-i', '-', '-c:v', 'libx264', '-preset', 'medium',
                        '-crf', '18', '-pix_fmt', 'yuv420p', str(silent)], stdin=subprocess.PIPE)
chapter_t = [(t0, s['ch']) for t0, _, s in plan if s.get('ch')]
for fi in range(0, n, step):
    tt = fi / FPS
    k = next(i for i, (a, b, _) in enumerate(plan) if tt < b or i == len(plan) - 1)
    t0, t1, s = plan[k]
    frame = shot_frame(s, t0, t1, tt)
    if k > 0 and tt - t0 < FADE:   # crossfade from the previous shot's last frame
        pt0, pt1, ps = plan[k - 1]
        frame = Image.blend(shot_frame(ps, pt0, pt1, pt1 - 1e-3), frame, ease((tt - t0) / FADE))
    for ct, label in chapter_t:
        dt = tt - ct
        if 0 <= dt < 4.5 and not (s.get('title') and dt < 5):
            chip(frame, label, min(1, dt / 0.4, (4.5 - dt) / 0.5))
    if s.get('title'):
        a = 1 if tt < t1 - 1.2 else max(0, (t1 - tt) / 1.2)
        frame = card(frame, [(54, 'Member 360', (255, 255, 255)), (30, 'How to demo it, once it is installed', (205, 230, 245)),
                             (22, 'SE walkthrough  ·  about 5 minutes', (160, 200, 225))], a)
    if s.get('end'):
        a = min(1, max(0, (tt - (t1 - 5.5)) / 0.8))
        if a > 0:
            frame = card(frame, [(40, 'Before the next demo', (255, 255, 255)),
                                 (26, './install.sh status  ·  refresh  ·  reset', (205, 230, 245)),
                                 (26, 'After it:  ./install.sh pause', (205, 230, 245)),
                                 (20, 'Talk track and recovery tips: demo/docs/DEMO_GUIDE.md', (160, 200, 225))], a)
    caption(frame, tt)
    enc.stdin.write(frame.tobytes())
    if fi % 900 == 0:
        print(f'{tt:6.1f}s', flush=True)
enc.stdin.close(); enc.wait()

# ---------- audio + mux ----------
track = np.zeros(int((TOTAL + 1) * SR), dtype=np.float32)
for at, a in voice_at:
    i = int(at * SR); track[i:i + len(a)] += a[:len(track) - i]
peak = np.abs(track).max() or 1
track = (track / peak * 0.89).astype(np.float32)
sf.write(OUT / 'narration.wav', track, SR)
final = OUT / ('preview.mp4' if PREVIEW else 'member360-se-demo-walkthrough.mp4')
subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', str(silent), '-i', str(OUT / 'narration.wav'),
                '-filter:a', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000',
                '-shortest', str(final)], check=True)
json.dump({'total': TOTAL, 'shots': [(round(a, 2), round(b, 2), s.get('lines'), s.get('ch')) for a, b, s in plan]},
          open(OUT / 'plan.json', 'w'), indent=1)
print('done', final)
