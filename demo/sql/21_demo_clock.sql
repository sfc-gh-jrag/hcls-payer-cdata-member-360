-- 21 Demo clock: keep the synthetic history current. The data is generated as of BASE_DATE (2026-12-01);
-- REFRESH_DEMO_DATA moves every date forward so the 24-month storylines lead up to "today" (or a given day),
-- with the same intervals, ages and stories. install.sh runs it at the end of every install.
--
--   CALL MEMBER_360.ADMIN.REFRESH_DEMO_DATA('');            -- to today
--   CALL MEMBER_360.ADMIN.REFRESH_DEMO_DATA('2027-12-15');  -- to a given day
--
-- Refresh is separate from Reset (ADMIN.RESET_DEMO): it never clears anything. Live and scenario events, approvals
-- and steward decisions are kept and move with the rest, so a refresh mid-preparation loses no work.
--
-- What moves: every DATE / TIMESTAMP column in the base tables of LANDING, IDENTITY, CORE and ADMIN (dynamic,
-- Iceberg and APP tables recompute from them), and ISO, US (MM/DD/YYYY) and "Month D, YYYY" dates written inside
-- text: notes, transcripts, parsed documents, AI extracts, signals, search chunks and the live feed. Only values
-- dated before today move, so the history moves and timestamps the install or app wrote today stay as they are.
-- What stays: birth dates (members age with the calendar), file names (they are keys), the PDF, audio and video
-- files themselves, and product metadata (PRODUCT.*, policy snapshot, app settings). Re-processing a file
-- (scenarios S3, S7-S9) applies the same shift to its text.

-- The clock is reset by 01_raw_synthetic.sql whenever the base data is regenerated; here it is only created if missing
CREATE TABLE IF NOT EXISTS MEMBER_360.ADMIN.DEMO_CLOCK (
  BASE_DATE DATE,          -- date the synthetic data and files are written as of
  DATA_THROUGH DATE,       -- date the data currently runs through
  SHIFTED_DAYS NUMBER,     -- total days moved since the data was generated (files and their text stay BASE_DATE-anchored)
  REFRESHED_AT TIMESTAMP_NTZ
);
INSERT INTO MEMBER_360.ADMIN.DEMO_CLOCK
  SELECT '2026-12-01', '2026-12-01', 0, NULL WHERE NOT EXISTS (SELECT 1 FROM MEMBER_360.ADMIN.DEMO_CLOCK);

-- Days the data has moved since install; used when a file is (re)processed so its text matches the data
CREATE OR REPLACE FUNCTION MEMBER_360.ADMIN.CLOCK_SHIFT()
RETURNS NUMBER
AS $$ SELECT COALESCE(MAX(SHIFTED_DAYS), 0) FROM MEMBER_360.ADMIN.DEMO_CLOCK $$;

-- Cutoff for shifting a file's text: files are always written as of BASE_DATE, so their dates run up to it
CREATE OR REPLACE FUNCTION MEMBER_360.ADMIN.CLOCK_FILE_CUTOFF()
RETURNS STRING
AS $$ SELECT TO_VARCHAR(DATEADD(day, 1, COALESCE(MAX(BASE_DATE), '2026-12-01'::DATE)), 'YYYY-MM-DD') FROM MEMBER_360.ADMIN.DEMO_CLOCK $$;

-- Shift dates written inside free text by N days; only dates before CUTOFF ('YYYY-MM-DD') move
CREATE OR REPLACE FUNCTION MEMBER_360.ADMIN.SHIFT_TEXT_DATES(T STRING, N FLOAT, CUTOFF STRING)
RETURNS STRING
LANGUAGE JAVASCRIPT
AS
$$
if (T === null || T === undefined || N === 0) return T;
var FULL = ["January","February","March","April","May","June","July","August","September","October","November","December"];
var ABBR = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
function pad(x) { return (x < 10 ? "0" : "") + x; }
function iso(y, m, d) { return y + "-" + pad(m) + "-" + pad(d); }
function move(y, m, d) {
  var t = new Date(Date.UTC(y, m - 1, d) + N * 86400000);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}
function before(y, m, d) { return iso(y, m, d) < CUTOFF; }
// Dates long before the data (birth dates, old diagnoses) stay put, like the DOB columns: only the last ~5 years move
var FLOOR = String(+CUTOFF.slice(0, 4) - 6) + CUTOFF.slice(4);
function inWindow(y, m, d) { var x = iso(y, m, d); return x < CUTOFF && x >= FLOOR; }
function ord(d) {
  if (d % 100 >= 11 && d % 100 <= 13) return "th";
  return ["th","st","nd","rd"][d % 10] || "th";
}
var s = String(T);
// 2026-11-18 (not inside a word or file name, e.g. CALL_M-100482_2026-11-18.mp3)
s = s.replace(/(^|[^\w])((?:19|20)\d{2})-(\d{2})-(\d{2})(?![\w])/g, function (all, pre, y, m, d) {
  y = +y; m = +m; d = +d;
  if (m < 1 || m > 12 || d < 1 || d > 31 || !inWindow(y, m, d)) return all;
  var r = move(y, m, d);
  return pre + iso(r.y, r.m, r.d);
});
// 10/28/2026 or 1/5/2026
s = s.replace(/(^|[^\w\/])(\d{1,2})\/(\d{1,2})\/((?:19|20)\d{2})(?![\w\/])/g, function (all, pre, m, d, y) {
  var pm = m.length === 2, pd = d.length === 2;
  var mi = +m, di = +d, yi = +y;
  if (mi < 1 || mi > 12 || di < 1 || di > 31 || !inWindow(yi, mi, di)) return all;
  var r = move(yi, mi, di);
  return pre + (pm ? pad(r.m) : r.m) + "/" + (pd ? pad(r.d) : r.d) + "/" + r.y;
});
// November 18, 2026 / Nov. 18th 2026
var MON = "(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)";
s = s.replace(new RegExp("\\b" + MON + "(\\.?) (\\d{1,2})(st|nd|rd|th)?(,?) ((?:19|20)\\d{2})\\b", "g"), function (all, mon, dot, d, sfx, comma, y) {
  var full = FULL.indexOf(mon) >= 0;
  var mi = full ? FULL.indexOf(mon) + 1 : ABBR.indexOf(mon === "Sept" ? "Sep" : mon) + 1;
  var di = +d, yi = +y;
  if (mi < 1 || di < 1 || di > 31 || !inWindow(yi, mi, di)) return all;
  var r = move(yi, mi, di);
  var name = full ? FULL[r.m - 1] : (mon === "Sept" && r.m === 9 ? "Sept" : ABBR[r.m - 1]);
  return name + dot + " " + r.d + (sfx ? ord(r.d) : "") + comma + " " + r.y;
});
return s;
$$;

CREATE OR REPLACE PROCEDURE MEMBER_360.ADMIN.REFRESH_DEMO_DATA(TARGET STRING)
RETURNS STRING
LANGUAGE JAVASCRIPT
EXECUTE AS OWNER
AS
$$
var run = function (sql, binds) { return snowflake.execute({ sqlText: sql, binds: binds || [] }); };
var scalar = function (sql, binds) { var r = run(sql, binds); r.next(); return r.getColumnValue(1); };

var c = run("SELECT TO_VARCHAR(DATA_THROUGH, 'YYYY-MM-DD'), TO_VARCHAR(GREATEST(CURRENT_DATE(), DATEADD(day, 1, DATA_THROUGH)), 'YYYY-MM-DD') FROM MEMBER_360.ADMIN.DEMO_CLOCK");
if (!c.next()) return JSON.stringify({ status: "error", message: "ADMIN.DEMO_CLOCK is empty; re-run install" });
// cutoff = the later of today and the day after the data: the history moves, values the install or app wrote
// today stay; when rehearsing a future date (data already past today) everything up to the data's end moves
var through = c.getColumnValue(1), cutoff = c.getColumnValue(2);
var target = (TARGET && /^\d{4}-\d{2}-\d{2}$/.test(TARGET)) ? TARGET : scalar("SELECT TO_VARCHAR(CURRENT_DATE(), 'YYYY-MM-DD')");
var n = scalar("SELECT DATEDIFF(day, ?::DATE, ?::DATE)", [through, target]);
if (n <= 0) return JSON.stringify({ status: "current", dataThrough: through, message: "Data already runs through " + through + " (refresh only moves forward)" });

// Refresh is separate from Reset: live and scenario events, approvals and steward decisions are kept and move
// with everything else. Run ADMIN.RESET_DEMO() on its own to clear them.

// Base tables (dynamic, Iceberg and APP tables are excluded: they recompute from these)
var EXCLUDE = ["ADMIN.DEMO_CLOCK", "ADMIN.POLICY_BINDING", "CORE.APP_SETTING", "CORE.ACTION_CHANNEL"];
var cols = run(
  "SELECT c.TABLE_SCHEMA, c.TABLE_NAME, LISTAGG('\"' || c.COLUMN_NAME || '\"', ',') WITHIN GROUP (ORDER BY c.ORDINAL_POSITION) " +
  "FROM MEMBER_360.INFORMATION_SCHEMA.COLUMNS c JOIN MEMBER_360.INFORMATION_SCHEMA.TABLES t " +
  "  ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME " +
  "WHERE c.TABLE_SCHEMA IN ('LANDING', 'IDENTITY', 'CORE', 'ADMIN') AND t.TABLE_TYPE = 'BASE TABLE' AND t.IS_DYNAMIC = 'NO' " +
  "  AND COALESCE(t.IS_ICEBERG, 'NO') = 'NO' AND c.DATA_TYPE IN ('DATE', 'TIMESTAMP_NTZ', 'TIMESTAMP_LTZ', 'TIMESTAMP_TZ') " +
  "GROUP BY 1, 2 ORDER BY 1, 2");
var work = [];
// Birth dates stay put, so members age with the calendar like real people
var KEEP = ["DOB"];
while (cols.next()) {
  var fq = cols.getColumnValue(1) + "." + cols.getColumnValue(2);
  var keep = cols.getColumnValue(3).split(",").filter(function (col) { return KEEP.indexOf(col.replace(/"/g, "")) < 0; });
  if (EXCLUDE.indexOf(fq) < 0 && keep.length) work.push([fq, keep.join(",")]);
}

// Dates written inside text (VARIANT columns are shifted through their JSON text)
var TEXT = [
  ["LANDING.CARE_NOTE", ["NOTE_TEXT"], []],
  ["CORE.DOC_TEXT", ["DOC_TEXT"], []],
  ["CORE.MEDIA_TRANSCRIPT", ["TRANSCRIPT_TEXT"], []],
  ["CORE.SEARCH_CORPUS", ["CHUNK"], []],
  ["CORE.MEMBER_SIGNAL", ["SDOH_BARRIERS", "CLINICAL_RISK", "NEXT_BEST_ACTION"], ["R"]],
  ["CORE.DOC_EXTRACT", [], ["R"]],
  ["CORE.MEMBER_STATE_EMBEDDING", ["STATE_TEXT"], []],
  ["ADMIN.LIVE_FEED", ["TEXT"], []]
];

var out = { status: "refreshed", from: through, to: target, shiftedDays: n, dateTables: 0, textTables: 0 };
run("BEGIN");
try {
  for (var i = 0; i < work.length; i++) {
    var set = work[i][1].split(",").map(function (col) {
      return col + " = IFF(" + col + " < '" + cutoff + "'::DATE, DATEADD(day, " + n + ", " + col + "), " + col + ")";
    }).join(", ");
    run("UPDATE MEMBER_360." + work[i][0] + " SET " + set);
  }
  for (var j = 0; j < TEXT.length; j++) {
    var parts = TEXT[j][1].map(function (col) {
      return col + " = MEMBER_360.ADMIN.SHIFT_TEXT_DATES(" + col + ", " + n + ", '" + cutoff + "')";
    }).concat(TEXT[j][2].map(function (col) {
      return col + " = IFF(" + col + " IS NULL, NULL, PARSE_JSON(MEMBER_360.ADMIN.SHIFT_TEXT_DATES(TO_JSON(" + col + "), " + n + ", '" + cutoff + "')))";
    }));
    run("UPDATE MEMBER_360." + TEXT[j][0] + " SET " + parts.join(", "));
  }
  run("UPDATE MEMBER_360.ADMIN.DEMO_CLOCK SET DATA_THROUGH = ?::DATE, SHIFTED_DAYS = SHIFTED_DAYS + ?, REFRESHED_AT = CURRENT_TIMESTAMP()::TIMESTAMP_NTZ", [target, n]);
  run("COMMIT");
  out.dateTables = work.length;
  out.textTables = TEXT.length;
} catch (e) {
  run("ROLLBACK");
  return JSON.stringify({ status: "error", stage: "shift", message: String(e.message || e), note: "Nothing was changed; fix and re-run." });
}

// Ask the serving tables to refresh now (this cascades through the core and AI tables); otherwise they
// catch up on their 1-minute target lag
try {
  run("ALTER DYNAMIC TABLE MEMBER_360.APP.MEMBER_CARD, MEMBER_360.APP.MEMBER_TIMELINE, MEMBER_360.APP.MEMBER_SIGNAL, " +
      "MEMBER_360.APP.MEMBER_IDENTITY, MEMBER_360.APP.STEWARD_QUEUE, MEMBER_360.APP.COHORT_TILE REFRESH");
  out.refreshed = "serving tables refreshed";
} catch (e) {
  out.refreshed = "serving tables will refresh within about a minute (" + String(e.message || e).slice(0, 120) + ")";
}
return JSON.stringify(out);
$$;

GRANT SELECT ON TABLE MEMBER_360.ADMIN.DEMO_CLOCK TO ROLE M360_ADMIN;
-- The app's "Refresh data" runs as M360_ADMIN; the procedure runs with its owner's rights (like the Voice agent demo)
GRANT USAGE ON PROCEDURE MEMBER_360.ADMIN.REFRESH_DEMO_DATA(STRING) TO ROLE M360_ADMIN;
GRANT USAGE ON FUNCTION MEMBER_360.ADMIN.CLOCK_SHIFT() TO ROLE M360_ADMIN;
GRANT USAGE ON FUNCTION MEMBER_360.ADMIN.CLOCK_FILE_CUTOFF() TO ROLE M360_ADMIN;
GRANT USAGE ON FUNCTION MEMBER_360.ADMIN.SHIFT_TEXT_DATES(STRING, FLOAT, STRING) TO ROLE M360_ADMIN;
