#!/usr/bin/env python3
"""Generate docs/architecture.html: a self-contained, Snowflake-branded Member 360 architecture diagram.

Icons come from the official Snowflake icon set (snowflake-architecture-diagram plugin cache) and the
Snowflake logo from the official brand file; both are embedded as base64 data URIs. Never redraw the logo.

Usage: python3 scripts/gen_architecture_html.py [--icons <icons_b64_cache.json>] [--logo <Snowflake_Icon.png>]
"""

import argparse
import base64
import html
import json
import pathlib

DEMO = pathlib.Path(__file__).resolve().parent.parent
DEFAULT_ICONS = (
    pathlib.Path.home() / ".snowflake/cortex/plugins/snowflake-architecture-diagram/assets/icons_b64_cache.json"
)
DEFAULT_LOGO = DEMO / "app/public/brand/snowflake.png"

SOURCES = [
    ("Eligibility & claims", "5,004 members, claim versions", "table_main"),
    ("Pharmacy & labs", "fills, PBM files, LOINC labs", "spreadsheet"),
    ("Hospital ADT stream", "admit, discharge, ED", "stream"),
    ("Calls, faxes, video", "MP3, PDF, MP4 on stages", "multimedia_assets"),
    ("CRM & member portal", "extra identity records", "users_composed"),
    ("Lakehouse Iceberg", "read in place, no COPY", "iceberg"),
]
LAYERS = [
    ("Land", "LANDING.* tables and ADT stream; COPY INTO; encrypted file stages", "stream", "#11567F"),
    (
        "Master identity",
        "Jaro-Winkler match, steward queue, golden member ID (IDENTITY.*)",
        "users_composed",
        "#29B5E8",
    ),
    (
        "AI-powered data engineering",
        "AI_TRANSCRIBE (calls, video), AI_PARSE_DOCUMENT, AI_EXTRACT, AI_COMPLETE signals, AI_MULTI_EMBED video clips",
        "snowflake_cortex",
        "#7D44CF",
    ),
    (
        "Core data product",
        "13 Iceberg dynamic tables, SCD2 + bitemporal; SV_MEMBER_360_CORE; contract + 12 DQ checks",
        "iceberg_tables",
        "#11567F",
    ),
    (
        "Derived data products",
        "Care management, utilization management, Stars: a semantic view, agent and skill each",
        "view",
        "#29B5E8",
    ),
    (
        "Context layer",
        "Semantic views, Cortex Search (member evidence, policies), Business ontology (Cortex Sense), member timeline",
        "view",
        "#1A8A4A",
    ),
]
CONSUMERS = [
    ("Member 360 app", "Snowflake App Runtime (Next.js)", "snowflake_native_app"),
    ("Cortex Agents", "care, UM, Stars, steward, front door", "snowflake_cortex"),
    ("Salesforce via MCP", "approved Tasks and Cases", "3rd_party_apps"),
    ("Other engines", "Spark, Trino via Horizon Iceberg", "iceberg"),
    ("Internal Marketplace", "data product + contract", "snowflake_marketplace"),
]
GOVERNANCE = [
    ("Tag-based masking", "PHI_CLASS tags carry the masking policies", "masking"),
    ("42 CFR Part 2", "row access: only entitled roles", "row_access"),
    ("Line of business", "row access by persona", "policy"),
    ("Data contract + DMFs", "quality scorecard in the product", "checkmark"),
    ("Human in the loop", "agents propose, people approve", "user_composed"),
    ("Cost guardrails", "resource monitor, budget, tags", "cost_savings"),
]
PIPELINE = [
    ("Land", "Every source lands as received, streaming and batch, plus files on stages."),
    ("Master", "Records match into one golden member ID; uncertain matches go to a steward."),
    ("Engineer with AI", "Cortex AI functions turn calls, faxes and video into rows: text, fields, risk signals, clip embeddings."),
    ("Productize", "Core Iceberg product with full history; divisions derive from it, never copy."),
    ("Add context", "Semantic views, Cortex Search and the business ontology give agents one meaning of the data."),
    ("Use", "App, agents, Salesforce and other engines, all under the same policies."),
]
METRICS = [
    ("5,004", "synthetic members"),
    ("~1 min", "source to app"),
    ("13", "Iceberg core tables"),
    ("6", "Cortex agents"),
    ("~2 credits", "full install"),
]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--icons", default=str(DEFAULT_ICONS))
    ap.add_argument("--logo", default=str(DEFAULT_LOGO))
    ap.add_argument("--out", default=str(DEMO / "docs/architecture.html"))
    a = ap.parse_args()

    icons = json.loads(pathlib.Path(a.icons).read_text())
    logo = "data:image/png;base64," + base64.b64encode(pathlib.Path(a.logo).read_bytes()).decode("ascii")

    def icon(key):
        uri = icons.get(key)
        if not uri:
            raise SystemExit(f"icon '{key}' not in cache")
        return uri

    def card(name, detail, key, cls="comp"):
        return (
            f'<div class="{cls}"><img class="comp-icon" src="{icon(key)}" alt=""/>'
            f'<div><div class="comp-name">{html.escape(name)}</div>'
            f'<div class="comp-detail">{html.escape(detail)}</div></div></div>'
        )

    layers = "".join(
        f'<div class="layer" style="border-top-color:{color}">'
        f'<img class="layer-icon" src="{icon(key)}" alt=""/>'
        f'<div class="layer-name">{html.escape(name)}</div><div class="layer-detail">{html.escape(detail)}</div></div>'
        for name, detail, key, color in LAYERS
    )
    metrics = "".join(
        f'<div class="metric"><div class="mv">{v}</div><div class="ml">{html.escape(lbl)}</div></div>'
        for v, lbl in METRICS
    )
    pipeline = "".join(
        f'<div class="step"><div class="num">{i}</div><div class="st">{html.escape(t)}</div><div class="sd">{html.escape(d)}</div></div>'
        for i, (t, d) in enumerate(PIPELINE, 1)
    )
    gov = "".join(card(n, d, k, "gov") for n, d, k in GOVERNANCE)

    page = f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>Member 360 on Snowflake: Architecture</title>
<style>
:root{{--sf-dk1:#262626;--sf-white:#FFFFFF;--sf-dk2:#11567F;--sf-blue:#29B5E8;--sf-teal:#71D3DC;--sf-orange:#FF9F36;
--sf-violet:#7D44CF;--sf-body-grey:#5B5B5B;--sf-light-bg:#F5F5F5;--sf-border:#C8C8C8;--sf-conn-line:#CCCCCC;--sf-green:#1A8A4A;
--card-shadow:0 2px 12px rgba(38,38,38,.06)}}
*{{box-sizing:border-box}}body{{margin:0;font-family:'Arial',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:var(--sf-dk1);
background:linear-gradient(180deg,#fff 0%,var(--sf-light-bg) 100%)}}
.wrap{{min-width:1180px;max-width:1360px;margin:0 auto;padding:28px 32px 40px}}
header{{display:flex;align-items:center;gap:14px}}header img{{height:34px}}
.badge{{display:inline-block;background:var(--sf-dk2);color:#fff;font-size:11px;font-weight:600;letter-spacing:1.2px;text-transform:uppercase;padding:4px 10px;border-radius:12px}}
h1{{font-size:30px;font-weight:800;color:var(--sf-dk2);margin:10px 0 4px}}h1 span{{color:var(--sf-blue)}}
.sub{{font-size:14px;color:var(--sf-body-grey);max-width:980px;line-height:1.5}}
h2{{font-size:18px;font-weight:700;color:var(--sf-dk2);margin:30px 0 12px}}
.metrics{{display:grid;grid-template-columns:repeat(5,1fr);gap:12px;margin-top:20px}}
.metric{{background:#fff;border:1px solid var(--sf-border);border-radius:10px;padding:14px;box-shadow:var(--card-shadow)}}
.mv{{font-size:26px;font-weight:800;color:var(--sf-dk2)}}.metric:nth-child(2n) .mv{{color:var(--sf-blue)}}
.ml{{font-size:11px;font-weight:500;letter-spacing:.8px;text-transform:uppercase;color:var(--sf-body-grey);margin-top:2px}}
.arch{{display:grid;grid-template-columns:210px minmax(0,1fr) 210px;gap:16px;align-items:stretch}}
.col h3,.platform h3{{font-size:11px;font-weight:700;letter-spacing:.8px;text-transform:uppercase;margin:0 0 10px;color:var(--sf-body-grey)}}
.comp,.gov{{display:flex;gap:10px;align-items:flex-start;background:#fff;border:1px solid var(--sf-border);border-radius:8px;padding:9px 10px;margin-bottom:8px;box-shadow:var(--card-shadow)}}
.comp-icon{{width:30px;height:30px;flex:none}}.comp-name{{font-size:12px;font-weight:600}}.comp-detail{{font-size:10px;color:var(--sf-body-grey);margin-top:2px;line-height:1.35}}
.platform{{border:2px dashed var(--sf-blue);border-radius:14px;padding:14px;background:rgba(41,181,232,.05)}}
.platform-head{{display:flex;align-items:center;gap:8px;margin-bottom:10px}}.platform-head img{{height:20px}}
.platform-head b{{font-size:13px;color:var(--sf-dk2)}}.platform-head span{{font-size:11px;color:var(--sf-body-grey)}}
.layers{{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px;position:relative}}
.layer{{background:#fff;border:1px solid var(--sf-border);border-top:5px solid;border-radius:8px;padding:10px;text-align:center;box-shadow:var(--card-shadow);position:relative}}
.layer:not(:last-child)::after{{content:'\\25B6';position:absolute;right:-9px;top:44%;font-size:10px;color:var(--sf-conn-line)}}
.layer-icon{{width:34px;height:34px}}.layer-name{{font-size:12px;font-weight:700;margin:6px 0 4px}}.layer-detail{{font-size:10px;color:var(--sf-body-grey);line-height:1.4;overflow-wrap:anywhere}}
.govband{{margin-top:12px;border:1px solid var(--sf-green);border-radius:10px;padding:10px;background:#E8FBF0}}
.govband h4{{margin:0 0 8px;font-size:11px;letter-spacing:.8px;text-transform:uppercase;color:var(--sf-green)}}
.govgrid{{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}}.gov{{margin:0}}
.pipeline{{display:grid;grid-template-columns:repeat(6,1fr);gap:12px}}
.step{{background:#fff;border:1px solid var(--sf-border);border-radius:10px;padding:14px;box-shadow:var(--card-shadow)}}
.num{{width:32px;height:32px;border-radius:50%;background:var(--sf-dk2);color:#fff;font-weight:800;font-size:16px;display:flex;align-items:center;justify-content:center}}
.step:nth-child(2) .num,.step:nth-child(4) .num{{background:var(--sf-blue)}}.step:nth-child(3) .num{{background:var(--sf-violet)}}
.st{{font-size:13px;font-weight:700;margin:8px 0 4px}}.sd{{font-size:11px;color:var(--sf-body-grey);line-height:1.45}}
footer{{margin-top:28px;font-size:11px;color:var(--sf-body-grey)}}
</style></head><body><div class="wrap">
<header><img src="{logo}" alt="Snowflake"/><span class="badge">Healthcare &amp; Life Sciences · Payer</span></header>
<h1>Member 360 on <span>Snowflake</span></h1>
<div class="sub">One governed, multimodal, time-aware view of every health plan member: identity mastered across sources, an Iceberg core
data product with derived division products, Cortex AI over calls, faxes and video, team agents with human-approved actions, and one set
of policies for every person, agent and engine. All data is synthetic.</div>
<div class="metrics">{metrics}</div>
<h2>Reference architecture</h2>
<div class="arch">
  <div class="col"><h3>Sources</h3>{"".join(card(*s) for s in SOURCES)}</div>
  <div class="platform">
    <div class="platform-head"><img src="{logo}" alt=""/><b>Snowflake account · MEMBER_360</b><span>one copy of the data · dynamic tables, 1-minute target lag</span></div>
    <div class="layers">{layers}</div>
    <div class="govband"><h4>Horizon governance · every layer, product, agent and engine</h4><div class="govgrid">{gov}</div></div>
  </div>
  <div class="col"><h3>Consumers</h3>{"".join(card(*c) for c in CONSUMERS)}</div>
</div>
<h2>End-to-end flow</h2>
<div class="pipeline">{pipeline}</div>
<footer>Generated by demo/scripts/gen_architecture_html.py from the Member 360 solution (hcls-payer-cdata-member-360). Icons: official Snowflake icon set.
This is a reference solution and demo, not a certified clinical product.</footer>
</div></body></html>
"""
    pathlib.Path(a.out).write_text(page, encoding="utf-8")
    print(f"wrote {a.out} ({len(page) // 1024} KB)")
    # GitHub shows .html as source, so also write a PNG that renders inline in README and docs
    try:
        import asyncio

        from playwright.async_api import async_playwright

        async def snap():
            async with async_playwright() as p:
                b = await p.chromium.launch()
                pg = await b.new_page(viewport={"width": 1400, "height": 900}, device_scale_factor=2)
                await pg.goto(pathlib.Path(a.out).resolve().as_uri())
                await pg.wait_for_timeout(500)
                png = pathlib.Path(a.out).with_suffix(".png")
                await pg.screenshot(path=str(png), full_page=True)
                await b.close()
                print(f"wrote {png}")

        asyncio.run(snap())
    except ImportError:
        print("playwright not installed: skipped architecture.png (pip install playwright && playwright install chromium)")


if __name__ == "__main__":
    main()
