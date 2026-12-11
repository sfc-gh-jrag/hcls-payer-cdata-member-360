/** Demo personas. Each maps to a Snowflake role whose grants and policies decide what it sees. */
export type PersonaId = 'care' | 'um' | 'quality' | 'services' | 'steward' | 'admin';

export interface Persona {
  id: PersonaId;
  label: string;
  person: string;
  role: string;
  /** Fully qualified agent: team agents live in their DERIVED_<division> schema, shared ones in CORE. */
  agent: string | null;
  sees: string;
}

export const PERSONAS: Persona[] = [
  { id: 'care', label: 'Care manager', person: 'Jordan R.', role: 'M360_CARE_MANAGER', agent: 'MEMBER_360.DERIVED_CARE_MGMT.CARE_MGMT_AGENT', sees: 'All lines of business; no 42 CFR Part 2 records' },
  { id: 'um', label: 'UM clinician', person: 'Dr. Priya S.', role: 'M360_UM_CLINICIAN', agent: 'MEMBER_360.DERIVED_UM.UM_AGENT', sees: 'All lines of business, including Part 2 records' },
  { id: 'quality', label: 'Quality analyst', person: 'Marcus T.', role: 'M360_QUALITY_ANALYST', agent: 'MEMBER_360.DERIVED_QUALITY.STARS_AGENT', sees: 'Medicare Advantage only; names masked, birth year only' },
  { id: 'services', label: 'Member services', person: 'Rosa M.', role: 'M360_MEMBER_SERVICES', agent: null, sees: 'Identity and coverage; clinical detail restricted' },
  { id: 'steward', label: 'Data steward', person: 'Kevin L.', role: 'M360_DATA_STEWARD', agent: 'MEMBER_360.CORE.STEWARD_AGENT', sees: 'Identity data and the match queue; no clinical data' },
  { id: 'admin', label: 'Product owner', person: 'Member Data Office', role: 'M360_ADMIN', agent: 'MEMBER_360.CORE.MEMBER_360_FRONT_DOOR', sees: 'Everything, for operating the data product' },
];

export const DEFAULT_PERSONA: PersonaId = 'care';

export function personaById(id: string | null | undefined): Persona {
  return PERSONAS.find((p) => p.id === id) ?? PERSONAS.find((p) => p.id === DEFAULT_PERSONA)!;
}

/** Who did something, for display: a persona role becomes "Kevin L. (Data steward)"; a user name is shown as is. */
export function actorLabel(actor: string): string {
  const p = PERSONAS.find((x) => x.role === actor.toUpperCase());
  return p ? `${p.person} (${p.label.toLowerCase()})` : actor;
}

export const STORYLINE = [
  { id: 'M-100482', name: 'Maria Lopez', hook: 'Refill gap, call audio' },
  { id: 'M-221940', name: 'James Carter', hook: 'Heart failure discharge' },
  { id: 'M-310075', name: 'Aisha Khan', hook: 'Pregnancy video check-in' },
  { id: 'M-415502', name: 'Robert Nguyen', hook: 'Part 2 appeal' },
] as const;
