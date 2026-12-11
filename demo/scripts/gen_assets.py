"""Generate synthetic unstructured assets for the Member 360 demo (all fictional)."""

import os
import subprocess
import textwrap

from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets")
for d in ("docs", "policies", "audio", "video"):
    os.makedirs(os.path.join(OUT, d), exist_ok=True)


def pdf(path, title, header, body, fax=False):
    c = canvas.Canvas(path, pagesize=letter)
    w, h = letter
    y = h - 60
    if fax:
        c.setFont("Courier", 9)
        c.drawString(40, h - 30, "FAX  12/01/2026 09:14  FROM: PINNACLE HEART & VASCULAR  717-555-0300   PAGE 1/1")
    c.setFont("Helvetica-Bold", 15)
    c.drawString(60, y, title)
    y -= 26
    c.setFont("Helvetica", 10)
    for line in header:
        c.drawString(60, y, line)
        y -= 14
    y -= 10
    c.setFont("Courier" if fax else "Helvetica", 10.5)
    for para in body:
        for line in textwrap.wrap(para, 92):
            c.drawString(60, y, line)
            y -= 14
        y -= 8
    c.save()


pdf(
    f"{OUT}/docs/APPEAL_M-415502_2026-10-20.pdf",
    "Member Appeal - Request for Reconsideration",
    [
        "Member: Robert Nguyen    Member ID: M-415502    Plan: Keystone Medicaid",
        "Auth ID: PA-S00001    Date: October 20, 2026",
        "CONFIDENTIAL - 42 CFR Part 2 protected information. Redisclosure prohibited.",
    ],
    [
        "To the Appeals Department,",
        "I am appealing the denial of my request for an intensive outpatient program (IOP) for substance use treatment. "
        "My counselor at Riverside Recovery recommended IOP after my outpatient visits on October 11. I have been in recovery "
        "for opioid use disorder and am taking sertraline for depression. Weekly outpatient sessions are not enough right now, "
        "and I am worried about relapse after losing my job in September.",
        "My counselor, Dana Ortiz LCSW, is willing to send records. I have transportation through my sister three days a week, "
        "which fits the IOP schedule. Please reconsider. I can be reached at 717-555-0102.",
        "Sincerely, Robert Nguyen",
    ],
)

pdf(
    f"{OUT}/docs/AUTH_PACKET_M-221940_2026-12-01.pdf",
    "PRIOR AUTHORIZATION REQUEST - HOME HEALTH",
    [
        "Patient: CARTER, JAMES   DOB 11/02/1949   ID M-221940",
        "Requesting: Pinnacle Heart & Vascular  NPI 1000000300",
        "Auth ref: PA-S00002",
    ],
    [
        "DX: I50.23 acute on chronic systolic heart failure. Discharged 10/31/2026 after 3-day admission, EF 30%.",
        "REQUEST: skilled nursing home health 2x/week x 4 weeks for daily weights, med reconciliation (furosemide, lisinopril), "
        "and diet teaching. Patient lives alone, limited mobility, no caregiver on weekdays.",
        "Weight gain of 3 lb in 2 days reported 11/28. Risk of readmission high. URGENT review requested.",
        "Signed: A. Mehta MD  11/30/2026",
    ],
    fax=True,
)

pdf(
    f"{OUT}/docs/DISCHARGE_M-221940_2026-10-31.pdf",
    "Discharge Summary",
    [
        "Patient: James Carter   MRN K-88231   Member ID: M-221940",
        "Admit 10/28/2026  Discharge 10/31/2026  Pinnacle Harrisburg Hospital",
    ],
    [
        "Principal diagnosis: acute on chronic systolic heart failure. Diuresed with IV furosemide, 4 kg net loss.",
        "Discharge meds: furosemide 40 mg daily, lisinopril 10 mg daily. Follow-up with cardiology within 7 days.",
        "Instructions: daily weights, call if gain over 2 lb in a day or 5 lb in a week; 2 g sodium diet.",
    ],
)

policies = {
    "POLICY_HOME_HEALTH.pdf": (
        "Medical Policy MP-214: Home Health Services",
        [
            "Home health skilled nursing is medically necessary when the member is homebound or has a taxing effort to leave home, "
            "requires intermittent skilled care, and has a plan of care signed by a physician.",
            "Post-discharge heart failure: up to 8 visits within 30 days are approved when the member has EF under 40% or a "
            "readmission risk flag, without additional clinical review.",
            "Requests marked urgent must be decided within 72 hours (CMS-0057-F).",
        ],
    ),
    "POLICY_SUD_IOP.pdf": (
        "Medical Policy MP-388: Substance Use Disorder Intensive Outpatient",
        [
            "IOP is medically necessary per ASAM level 2.1 when the member has a diagnosed SUD, needs at least 9 hours of weekly "
            "services, and outpatient treatment alone has been insufficient or relapse risk is elevated.",
            "Psychosocial stressors such as job loss and co-occurring depression support elevated relapse risk.",
            "Records containing SUD treatment information are protected under 42 CFR Part 2.",
        ],
    ),
    "POLICY_CARE_GAPS.pdf": (
        "Quality Program Guide: Diabetes and Cardiovascular Gaps",
        [
            "CDC_EYE: annual retinal eye exam for members with diabetes aged 18-75. Closable via in-network optometry or claim.",
            "SPD: statin therapy for patients with diabetes; requires at least 80% proportion of days covered.",
            "CBP: controlling blood pressure under 140/90 for members with hypertension. Home BP readings accepted.",
        ],
    ),
}
for fname, (title, body) in policies.items():
    pdf(f"{OUT}/policies/{fname}", title, ["Keystone Health Plan (fictional)  Effective 2026-01-01"], body)

# Two-voice outreach call (Maria), stitched with ffmpeg
turns = [
    ("Samantha", "Hi, this is Jordan from Keystone Health Plan care management. Am I speaking with Maria Lopez?"),
    ("Karen", "Yes, this is Maria."),
    ("Samantha", "Thanks Maria. I noticed your metformin refill is a few weeks late. How are things going with it?"),
    (
        "Karen",
        "Honestly the pharmacy on Derry Street closed, and the new one is across town. I don't drive anymore since my eyes got blurry.",
    ),
    (
        "Samantha",
        "I'm sorry to hear that. Blurry vision is something we should look at too. Would mail order delivery help?",
    ),
    ("Karen", "That would help a lot. And I keep meaning to get my eye exam but I can't get a ride."),
    ("Samantha", "I can set up mail order today and arrange a ride for an eye exam. Does next Tuesday work?"),
    ("Karen", "Tuesday is good. Thank you, I really appreciate it."),
]
parts = []
for i, (voice, text) in enumerate(turns):
    p = f"/tmp/m360_turn_{i}.aiff"
    subprocess.run(["say", "-v", voice, "-o", p, text], check=True)
    parts.append(p)
lst = "/tmp/m360_turns.txt"
with open(lst, "w") as f:
    f.writelines(f"file '{p}'\n" for p in parts)
subprocess.run(
    [
        "ffmpeg",
        "-y",
        "-loglevel",
        "error",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        lst,
        "-ar",
        "16000",
        "-ac",
        "1",
        f"{OUT}/audio/CALL_M-100482_2026-11-18.mp3",
    ],
    check=True,
)

# Telehealth check-in video (Aisha): narrated title cards
narr = (
    "Hi, this is Aisha Khan, member M three one zero zero seven five, for my weekly pregnancy check-in. "
    "I'm twenty six weeks. My blood pressure this morning was one forty two over ninety two, higher than last week. "
    "I've had a headache for two days and some swelling in my ankles. I'm a little worried."
)
subprocess.run(["say", "-v", "Samantha", "-o", "/tmp/m360_video.aiff", narr], check=True)
from PIL import Image, ImageDraw, ImageFont

card = Image.new("RGB", (1280, 720), (30, 58, 95))
dr = ImageDraw.Draw(card)
try:
    f1 = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf", 44)
    f2 = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf", 34)
except OSError:
    f1 = f2 = ImageFont.load_default()
for txt, fnt, y, col in [
    ("Telehealth check-in  |  Aisha Khan  |  26 weeks", f1, 290, "white"),
    ("Home BP 142/92  -  headache  -  ankle swelling", f2, 380, (41, 181, 232)),
]:
    tw = dr.textlength(txt, font=fnt)
    dr.text(((1280 - tw) / 2, y), txt, font=fnt, fill=col)
card.save("/tmp/m360_card.png")
subprocess.run(
    [
        "ffmpeg",
        "-y",
        "-loglevel",
        "error",
        "-loop",
        "1",
        "-framerate",
        "24",
        "-i",
        "/tmp/m360_card.png",
        "-i",
        "/tmp/m360_video.aiff",
        "-shortest",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        f"{OUT}/video/CHECKIN_M-310075_2026-11-25.mp4",
    ],
    check=True,
)

for root, _, files in os.walk(OUT):
    for fn in sorted(files):
        print(os.path.relpath(os.path.join(root, fn), OUT), os.path.getsize(os.path.join(root, fn)))
