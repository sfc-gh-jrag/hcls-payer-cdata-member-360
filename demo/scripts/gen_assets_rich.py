"""Additional storyline assets (Dec 2026 enrichment): one more modality per storyline member. All fictional."""

import os
import subprocess

from gen_assets import OUT, pdf

# Maria: diabetes office visit note (PDF)
pdf(
    f"{OUT}/docs/VISIT_M-100482_2026-09-12.pdf",
    "Office Visit - Diabetes Follow-up",
    [
        "Patient: Maria Lopez   DOB 03/14/1958   Member ID: M-100482",
        "Provider: Dr. L. Okafor, Capital Family Medicine (PCP)  Date: 09/12/2026",
    ],
    [
        "Assessment: Type 2 diabetes with hyperglycemia. A1c 8.9% (up from 7.6% in March). Reports blurry vision for 2 months; no retinal exam in 2026.",
        "Medications: metformin 500 mg BID. Not on a statin despite diabetes and LDL 142; patient previously declined due to cost.",
        "Social: lives alone since husband passed in 2024; son visits weekends. Does not drive. Pharmacy access becoming difficult.",
        "Plan: refer to ophthalmology for diabetic eye exam; start atorvastatin 20 mg (patient to consider); recheck A1c in 3 months; refer to plan care management.",
    ],
)

# Aisha: prenatal visit note (PDF)
pdf(
    f"{OUT}/docs/PRENATAL_M-310075_2026-11-10.pdf",
    "Prenatal Visit - 24 Weeks",
    [
        "Patient: Aisha Khan   DOB 06/21/1994   Member ID: M-310075",
        "Provider: Dr. S. Reyes, Harrisburg Women's Health (OB)  Date: 11/10/2026",
    ],
    [
        "Gestational age 24w1d, G1P0. BP 134/86 (baseline 112/70 first trimester). Urine protein trace. Fetal growth appropriate.",
        "History: elevated BP reading in first trimester; mother had preeclampsia. Risk factors for hypertensive disorder of pregnancy.",
        "Plan: low-dose aspirin continued; home BP monitoring twice daily, report any reading over 140/90 or headache, visual changes, swelling.",
        "Enrolled in plan maternity program; care manager to follow weekly via telehealth check-ins.",
    ],
)

# Robert: behavioral health telehealth visit (video, Part 2)
narr_r = (
    "This is Dana Ortiz, counselor at Riverside Recovery, telehealth session with Robert Nguyen. "
    "Robert reports cravings increased since losing his job in September, and he missed two outpatient sessions. "
    "He is taking sertraline and buprenorphine as prescribed. He agrees he needs the intensive outpatient program, three days a week."
)
subprocess.run(["say", "-v", "Samantha", "-o", "/tmp/m360_bh.aiff", narr_r], check=True)
from PIL import Image, ImageDraw, ImageFont

card = Image.new("RGB", (1280, 720), (38, 38, 38))
dr = ImageDraw.Draw(card)
try:
    f1 = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf", 42)
    f2 = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf", 30)
except OSError:
    f1 = f2 = ImageFont.load_default()
for txt, fnt, y, col in [
    ("Telehealth counseling session  |  Riverside Recovery", f1, 290, "white"),
    ("CONFIDENTIAL - 42 CFR Part 2", f2, 380, (255, 159, 54)),
]:
    tw = dr.textlength(txt, font=fnt)
    dr.text(((1280 - tw) / 2, y), txt, font=fnt, fill=col)
card.save("/tmp/m360_bh.png")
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
        "/tmp/m360_bh.png",
        "-i",
        "/tmp/m360_bh.aiff",
        "-shortest",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        f"{OUT}/video/BHVISIT_M-415502_2026-10-14.mp4",
    ],
    check=True,
)

# James: post-discharge care management call (audio)
turns = [
    (
        "Samantha",
        "Hi Mr. Carter, this is Priya from Keystone Health Plan. I'm calling to check in after your hospital stay.",
    ),
    ("Daniel", "Oh hello. I'm alright, a bit tired. My ankles are swollen again."),
    ("Samantha", "Have you been weighing yourself each morning like the discharge papers said?"),
    ("Daniel", "I don't have a scale. And I'm not sure if I take the water pill in the morning or at night."),
    (
        "Samantha",
        "The furosemide is best in the morning. I'll send you a scale today, and I'd like a nurse to visit you at home this week.",
    ),
    ("Daniel", "That would help. I live alone and my daughter only comes on Sundays."),
    ("Samantha", "Understood. Do you have your cardiology appointment booked?"),
    ("Daniel", "Not yet. I can't drive to Lancaster right now."),
]
parts = []
for i, (voice, text) in enumerate(turns):
    p = f"/tmp/m360_jc_{i}.aiff"
    subprocess.run(["say", "-v", voice, "-o", p, text], check=True)
    parts.append(p)
with open("/tmp/m360_jc.txt", "w") as f:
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
        "/tmp/m360_jc.txt",
        "-ar",
        "16000",
        "-ac",
        "1",
        f"{OUT}/audio/CALL_M-221940_2026-11-03.mp3",
    ],
    check=True,
)

for p in [
    "docs/VISIT_M-100482_2026-09-12.pdf",
    "docs/PRENATAL_M-310075_2026-11-10.pdf",
    "video/BHVISIT_M-415502_2026-10-14.mp4",
    "audio/CALL_M-221940_2026-11-03.mp3",
]:
    print(p, os.path.getsize(f"{OUT}/{p}"))
