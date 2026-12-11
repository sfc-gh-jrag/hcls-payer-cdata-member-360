import { errorResponse, modeFrom, runAs, WH } from '@/lib/m360';

export const dynamic = 'force-dynamic';

const MEMBER_ID = /^M-\d{6}$/;
const REF = /^[A-Za-z0-9_.\-: ]{2,80}$/;
const TYPE = /^[A-Z_]{2,30}$/;

type Row = Record<string, unknown>;

/** Which stage holds a member file, from its modality. Fixed list: never built from input. */
const STAGE: Record<string, string> = {
  DOCUMENT: '@MEMBER_360.CORE.DOCS_STAGE',
  AUDIO: '@MEMBER_360.CORE.AUDIO_STAGE',
  VIDEO: '@MEMBER_360.CORE.VIDEO_STAGE',
};

/**
 * Drill-down for one timeline event: the source record(s) behind it, as the persona's role.
 * GET /api/member/M-221940/event?type=CLAIM&ref=CLM-S0000003
 * Files: a short-lived presigned link is issued only after the record itself was returned
 * (row access and masking already applied), so restricted files never get a link.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const url = new URL(request.url);
  const type = url.searchParams.get('type') ?? '';
  const ref = url.searchParams.get('ref') ?? '';
  if (!MEMBER_ID.test(id) || !TYPE.test(type) || !REF.test(ref)) {
    return Response.json({ error: 'That event reference is not valid.' }, { status: 400 });
  }

  try {
    const served = await runAs(url.searchParams.get('persona'), WH.app, async (query) => {
      // The member must be visible to this role first (LOB row access lives on the member card).
      const [visible] = await query('SELECT 1 OK FROM MEMBER_360.APP.MEMBER_CARD WHERE MEMBER_ID = ?', [id]);
      if (!visible) return { kind: 'restricted', title: 'Not visible to this role', rows: [] as Row[] };

      const file = async (path: string) => {
        const [f] = await query(
          `SELECT MODALITY, DOC_TYPE, DOC_DT, IS_PART2, RELATIVE_PATH FROM MEMBER_360.CORE.MEMBER_FILE WHERE MEMBER_ID = ? AND RELATIVE_PATH = ?`, [id, path]);
        if (!f) return null;
        const stage = STAGE[String(f.MODALITY)];
        const relPath = String(f.RELATIVE_PATH);
        if (!stage || !REF.test(relPath)) return null;
        // Served same-origin by /api/member/[id]/file (the app's CSP blocks embedding storage URLs).
        const qs = new URLSearchParams({ path: relPath, persona: url.searchParams.get('persona') ?? '', mode: url.searchParams.get('mode') ?? '' });
        return { modality: String(f.MODALITY), docType: f.DOC_TYPE, docDate: f.DOC_DT, url: `/api/member/${id}/file?${qs.toString()}` };
      };

      switch (type) {
        case 'CLAIM': {
          const versions = await query(
            `SELECT CLAIM_ID, RECORD_VERSION, SERVICE_DT, DX_CODE, DX_DESC, PLACE_OF_SERVICE, BILLING_NPI, BILLED_AMT, CLAIM_STATUS,
                    KNOWN_FROM_TS, KNOWN_TO_TS, IS_LATEST
               FROM MEMBER_360.CORE.CLAIM_VERSIONED WHERE MEMBER_ID = ? AND CLAIM_ID = ? ORDER BY RECORD_VERSION`, [id, ref]);
          return { kind: 'claim', title: `Claim ${ref}`, rows: versions };
        }
        case 'RX_FILL':
          return { kind: 'record', title: 'Pharmacy fill', rows: await query(
            `SELECT RX_CLAIM_ID, FILL_DT, DRUG_NAME, DRUG_CLASS, DAYS_SUPPLY, RUNOUT_DT, STATUS FROM MEMBER_360.CORE.RX_FILL WHERE MEMBER_ID = ? AND RX_CLAIM_ID = ?`, [id, ref]) };
        case 'LAB':
          return { kind: 'record', title: 'Lab result', rows: await query(
            `SELECT LAB_ID, RESULT_DT, TEST_NAME, LOINC, RESULT_VALUE, UNIT FROM MEMBER_360.CORE.LAB_RESULT WHERE MEMBER_ID = ? AND LAB_ID = ?`, [id, ref]) };
        case 'PRIOR_AUTH':
          return { kind: 'record', title: 'Prior authorization', rows: await query(
            `SELECT AUTH_ID, REQUEST_DT, SERVICE_DESC, STATUS FROM MEMBER_360.CORE.PRIOR_AUTH WHERE MEMBER_ID = ? AND AUTH_ID = ?`, [id, ref]) };
        case 'NOTE':
          return { kind: 'record', title: 'Care note', rows: await query(
            `SELECT NOTE_ID, NOTE_TS, NOTE_TYPE, AUTHOR, NOTE_TEXT FROM MEMBER_360.CORE.CARE_NOTE WHERE MEMBER_ID = ? AND NOTE_ID = ?`, [id, ref]) };
        case 'GAP_OPENED':
        case 'GAP_CLOSED':
          return { kind: 'record', title: `Care gap ${ref}`, rows: await query(
            `SELECT MEASURE, STATUS, OPENED_DT, CLOSED_DT FROM MEMBER_360.CORE.CARE_GAP WHERE MEMBER_ID = ? AND MEASURE = ?`, [id, ref]) };
        case 'ENROLLMENT_START':
        case 'ENROLLMENT_END':
          return { kind: 'history', title: 'Coverage history (enrollment spans)', rows: await query(
            `SELECT SPAN_ID, LOB, PLAN_NAME, PLAN_ID, EFF_DT, TERM_DT, STATUS, IS_CURRENT FROM MEMBER_360.CORE.ENROLLMENT_SPAN WHERE MEMBER_ID = ? ORDER BY EFF_DT`, [id]) };
        case 'PCP_CHANGE':
          return { kind: 'history', title: 'PCP attribution history (SCD2)', rows: await query(
            `SELECT s.PCP_NPI, p.PROVIDER_NAME, p.SPECIALTY, p.PROVIDER_GROUP, p.IN_NETWORK, s.VALID_FROM, s.VALID_TO, s.IS_CURRENT
               FROM MEMBER_360.CORE.MEMBER_PCP_SCD2 s LEFT JOIN MEMBER_360.CORE.PROVIDER p ON p.NPI = s.PCP_NPI
              WHERE s.MEMBER_ID = ? ORDER BY s.VALID_FROM`, [id]) };
        case 'ADDRESS_CHANGE':
          return { kind: 'history', title: 'Address history (SCD2)', rows: await query(
            `SELECT ADDRESS_LINE1, CITY, STATE, ZIP, VALID_FROM, VALID_TO, IS_CURRENT FROM MEMBER_360.CORE.MEMBER_ADDRESS_SCD2 WHERE MEMBER_ID = ? ORDER BY VALID_FROM`, [id]) };
        case 'RX_ADHERENCE':
          return { kind: 'record', title: 'PBM adherence file (batch)', rows: await query(
            `SELECT FILE_NAME, REPORT_DT, DRUG_CLASS, PDC, LAST_FILL_DT, DAYS_OVERDUE, LOADED_TS FROM MEMBER_360.LANDING.PBM_ADHERENCE WHERE MEMBER_ID = ? AND FILE_NAME = ?`, [id, ref]) };
        default: {
          if (type.startsWith('ADT_')) {
            return { kind: 'record', title: 'ADT event (streamed)', rows: await query(
              `SELECT EVENT_ID, EVENT_TYPE, FACILITY, DX_CODE, DX_DESC, EVENT_TS, KNOWN_FROM_TS FROM MEMBER_360.CORE.ENCOUNTER_EVENT WHERE MEMBER_ID = ? AND EVENT_ID = ?`, [id, ref]) };
          }
          if (type === 'AI_SIGNAL') {
            const signal = await query(
              `SELECT SOURCE_MODALITY, EVIDENCE_DT, RISK_LEVEL, CLINICAL_RISK, SDOH_BARRIERS, NEXT_BEST_ACTION, MODEL_VERSION, AS_OF_TS
                 FROM MEMBER_360.CORE.MEMBER_SIGNAL WHERE MEMBER_ID = ? AND SOURCE_REF = ?`, [id, ref]);
            if (signal.length === 0) return { kind: 'restricted', title: 'Restricted by policy', rows: [] as Row[] };
            const extract = await query(
              `SELECT R::VARCHAR R FROM MEMBER_360.CORE.DOC_EXTRACT WHERE MEMBER_ID = ? AND RELATIVE_PATH = ?`, [id, ref]);
            const docText = await query(
              `SELECT LEFT(DOC_TEXT, 6000) TXT FROM MEMBER_360.CORE.DOC_TEXT WHERE MEMBER_ID = ? AND RELATIVE_PATH = ?`, [id, ref]);
            const transcript = await query(
              `SELECT TRANSCRIPT_TEXT TXT, DURATION_SEC FROM MEMBER_360.CORE.MEDIA_TRANSCRIPT WHERE MEMBER_ID = ? AND RELATIVE_PATH = ?`, [id, ref]);
            const segments = await query(
              `SELECT SEGMENT_NO, START_SEC, END_SEC, EMBEDDING_OPTION, EMBEDDING_SCOPE FROM MEMBER_360.CORE.VIDEO_SEGMENT
                WHERE MEMBER_ID = ? AND RELATIVE_PATH = ? AND EMBEDDING_SCOPE = 'clip' ORDER BY START_SEC, EMBEDDING_OPTION`, [id, ref]);
            return {
              kind: 'evidence',
              title: ref,
              rows: signal,
              extract: extract[0]?.R ? JSON.parse(String(extract[0].R)) : null,
              text: String(docText[0]?.TXT ?? transcript[0]?.TXT ?? ''),
              durationSec: transcript[0]?.DURATION_SEC ?? null,
              segments,
              file: await file(ref),
            };
          }
          return { kind: 'record', title: type, rows: [] as Row[] };
        }
      }
    }, modeFrom(url));
    return Response.json(served);
  } catch (e) {
    return errorResponse('event detail', e);
  }
}
