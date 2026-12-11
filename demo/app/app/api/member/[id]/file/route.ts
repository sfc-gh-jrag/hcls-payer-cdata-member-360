import { errorResponse, modeFrom, runAs, WH } from '@/lib/m360';

export const dynamic = 'force-dynamic';

const MEMBER_ID = /^M-\d{6}$/;
const PATH = /^[A-Za-z0-9_.\-]{2,80}$/;
const STAGE: Record<string, string> = {
  DOCUMENT: '@MEMBER_360.CORE.DOCS_STAGE',
  AUDIO: '@MEMBER_360.CORE.AUDIO_STAGE',
  VIDEO: '@MEMBER_360.CORE.VIDEO_STAGE',
};
const TYPES: Record<string, string> = { pdf: 'application/pdf', mp3: 'audio/mpeg', mp4: 'video/mp4', wav: 'audio/wav', png: 'image/png', jpg: 'image/jpeg' };

/**
 * Stream one member file (PDF, call audio, telehealth video) from its stage, same-origin, so the browser can
 * embed it under the app's CSP. Governed like the record itself: the member must be visible to the persona,
 * the file must belong to that member, and Part 2 files need a role that can see Part 2 evidence.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const url = new URL(request.url);
  const path = url.searchParams.get('path') ?? '';
  if (!MEMBER_ID.test(id) || !PATH.test(path)) return Response.json({ error: 'Not a valid file.' }, { status: 400 });

  try {
    const served = await runAs(url.searchParams.get('persona'), WH.app, async (query) => {
      const [visible] = await query('SELECT 1 OK FROM MEMBER_360.APP.MEMBER_CARD WHERE MEMBER_ID = ?', [id]);
      if (!visible) return null;
      const [f] = await query('SELECT MODALITY, IS_PART2 FROM MEMBER_360.CORE.MEMBER_FILE WHERE MEMBER_ID = ? AND RELATIVE_PATH = ?', [id, path]);
      if (!f) return null;
      if (f.IS_PART2 === true || String(f.IS_PART2) === 'true') {
        // The Part 2 row access policy on CORE.MEMBER_SIGNAL hides this file's signal from roles without entitlement.
        const [ok] = await query('SELECT 1 OK FROM MEMBER_360.CORE.MEMBER_SIGNAL WHERE SOURCE_REF = ? LIMIT 1', [path]);
        if (!ok) return null;
      }
      const stage = STAGE[String(f.MODALITY)];
      if (!stage) return null;
      // The stage is a fixed allowlisted identifier; the path travels as a bind value.
      const [r] = await query(`SELECT BASE64_ENCODE(MEMBER_360.CORE.READ_STAGE_FILE(BUILD_SCOPED_FILE_URL(${stage}, ?))) B`, [path]);
      return r?.B ? String(r.B) : null;
    }, modeFrom(url));
    if (!served.data) return Response.json({ error: 'This file is not available to your role.' }, { status: 404 });
    const bytes = Buffer.from(served.data.replace(/\s+/g, ''), 'base64');
    const ext = path.split('.').pop()?.toLowerCase() ?? '';
    return new Response(bytes, {
      headers: {
        'content-type': TYPES[ext] ?? 'application/octet-stream',
        'content-length': String(bytes.length),
        'content-disposition': `inline; filename="${path}"`,
        'cache-control': 'private, max-age=300',
        'accept-ranges': 'none',
      },
    });
  } catch (e) {
    return errorResponse('member file', e);
  }
}
