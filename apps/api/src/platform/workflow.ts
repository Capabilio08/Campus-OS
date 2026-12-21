import type { Tx } from './tenant-tx';

export type WorkflowErrorCode = 'not_found' | 'closed' | 'forbidden' | 'invalid';

export class WorkflowError extends Error {
  constructor(message: string, readonly code: WorkflowErrorCode) {
    super(message);
  }
}

export interface StepInput {
  name: string;
  approverRoleCode: string;
  slaHours?: number;
}

/** Creates the next version of a chain. Older versions stay, so running requests are unaffected. */
export async function createDefinition(
  tx: Tx, collegeId: string, code: string, name: string, steps: readonly StepInput[],
): Promise<{ id: string; version: number }> {
  if (steps.length === 0) throw new WorkflowError('A chain needs at least one step', 'invalid');
  const v = await tx.query<{ next: number }>(
    'select coalesce(max(version), 0) + 1 as next from platform.workflow_definitions where code = $1', [code]);
  const version = Number(v.rows[0]!.next);
  const def = await tx.query<{ id: string }>(
    'insert into platform.workflow_definitions(college_id, code, name, version) values ($1,$2,$3,$4) returning id',
    [collegeId, code, name, version]);
  const id = def.rows[0]!.id;
  for (const [i, s] of steps.entries()) {
    await tx.query(
      `insert into platform.workflow_steps(college_id, definition_id, position, name, approver_role_code, sla_hours)
       values ($1,$2,$3,$4,$5,$6)`,
      [collegeId, id, i + 1, s.name, s.approverRoleCode, s.slaHours ?? null]);
  }
  return { id, version };
}

export interface StartInput {
  definitionCode: string;
  subjectType: string;
  subjectId: string;
  requestedBy: string;
  data?: Record<string, unknown>;
}

async function audit(tx: Tx, collegeId: string, actor: string, action: string, entityId: string, data: object): Promise<void> {
  await tx.query(
    `insert into platform.audit_log(college_id, actor_id, action, entity, entity_id, data)
     values ($1,$2,$3,'workflow_request',$4,$5)`,
    [collegeId, actor, action, entityId, JSON.stringify(data)]);
}

/** Starts a request on the newest active version of the chain. */
export async function startRequest(tx: Tx, collegeId: string, input: StartInput): Promise<string> {
  const def = await tx.query<{ id: string; first: number | null }>(
    `select d.id, (select min(position) from platform.workflow_steps s where s.definition_id = d.id) as first
       from platform.workflow_definitions d
      where d.code = $1 and d.is_active order by d.version desc limit 1`,
    [input.definitionCode]);
  const d = def.rows[0];
  if (!d || d.first === null) throw new WorkflowError(`No active chain "${input.definitionCode}"`, 'not_found');
  const res = await tx.query<{ id: string }>(
    `insert into platform.workflow_requests
       (college_id, definition_id, subject_type, subject_id, requested_by, current_position, data)
     values ($1,$2,$3,$4,$5,$6,$7) returning id`,
    [collegeId, d.id, input.subjectType, input.subjectId, input.requestedBy, d.first, JSON.stringify(input.data ?? {})]);
  const id = res.rows[0]!.id;
  await audit(tx, collegeId, input.requestedBy, 'workflow.start', id, { subject: `${input.subjectType}:${input.subjectId}` });
  return id;
}

export interface ActInput {
  requestId: string;
  actorId: string;
  action: 'approve' | 'reject';
  note?: string;
}

interface Locked {
  definition_id: string; subject_type: string; subject_id: string; requested_by: string;
  status: string; current_position: number; approver_role_code: string; next_position: number | null;
}

/** Approves or rejects the request's current step. Returns the request's resulting status. */
export async function act(tx: Tx, collegeId: string, input: ActInput): Promise<'pending' | 'approved' | 'rejected'> {
  const found = await tx.query<Locked>(
    `select r.definition_id, r.subject_type, r.subject_id, r.requested_by, r.status, r.current_position,
            s.approver_role_code,
            (select min(position) from platform.workflow_steps n
              where n.definition_id = r.definition_id and n.position > r.current_position) as next_position
       from platform.workflow_requests r
       join platform.workflow_steps s on s.definition_id = r.definition_id and s.position = r.current_position
      where r.id = $1 for update of r`,
    [input.requestId]);
  const r = found.rows[0];
  if (!r) throw new WorkflowError('Request not found', 'not_found');
  if (r.status !== 'pending') throw new WorkflowError('Request is already closed', 'closed');
  if (r.requested_by === input.actorId) throw new WorkflowError('You cannot act on your own request', 'forbidden');
  if (input.action === 'reject' && !input.note?.trim()) throw new WorkflowError('A rejection needs a reason', 'invalid');

  const role = await tx.query<{ ok: boolean }>(
    `select exists (
       select 1 from platform.memberships m join platform.roles ro on ro.id = m.role_id
        where m.user_id = $1 and m.status = 'active' and ro.code = $2) as ok`,
    [input.actorId, r.approver_role_code]);
  if (!role.rows[0]?.ok) throw new WorkflowError(`This step needs the ${r.approver_role_code} role`, 'forbidden');

  await tx.query(
    `insert into platform.workflow_actions(college_id, request_id, position, actor_id, action, note)
     values ($1,$2,$3,$4,$5,$6)`,
    [collegeId, input.requestId, r.current_position, input.actorId, input.action, input.note ?? null]);

  let status: 'pending' | 'approved' | 'rejected' = 'pending';
  if (input.action === 'reject') status = 'rejected';
  else if (r.next_position === null) status = 'approved';

  if (status === 'pending') {
    await tx.query('update platform.workflow_requests set current_position = $2 where id = $1', [input.requestId, r.next_position]);
  } else {
    await tx.query('update platform.workflow_requests set status = $2, closed_at = now() where id = $1', [input.requestId, status]);
    await tx.query(
      'insert into platform.outbox(college_id, type, payload) values ($1,$2,$3)',
      [collegeId, `workflow.${status}`, JSON.stringify({
        requestId: input.requestId, subjectType: r.subject_type, subjectId: r.subject_id, requestedBy: r.requested_by })]);
  }
  await audit(tx, collegeId, input.actorId, `workflow.${input.action}`, input.requestId, { position: r.current_position });
  return status;
}

export interface PendingItem {
  id: string; subject_type: string; subject_id: string; step_name: string; requested_by: string; created_at: string;
}

/** Requests currently waiting on this user (their role, not their own requests). */
export async function pendingFor(tx: Tx, userId: string): Promise<PendingItem[]> {
  const res = await tx.query<PendingItem>(
    `select r.id, r.subject_type, r.subject_id, s.name as step_name, r.requested_by, r.created_at
       from platform.workflow_requests r
       join platform.workflow_steps s on s.definition_id = r.definition_id and s.position = r.current_position
      where r.status = 'pending' and r.requested_by <> $1
        and exists (select 1 from platform.memberships m join platform.roles ro on ro.id = m.role_id
                     where m.user_id = $1 and m.status = 'active' and ro.code = s.approver_role_code)
      order by r.created_at`,
    [userId]);
  return res.rows;
}
