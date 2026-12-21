const TASK_SELECT = `
  SELECT t.ref, t.id, t.prompt, t.created_at AS createdAt, l.id AS leadAgentId,
         d.id AS departmentId, p.id AS parentTaskId,
         (SELECT id FROM workspaces WHERE ref = t.workspace_ref) AS workspaceId, t.setup, t.state,
         t.reviewed_at AS reviewedAt, t.paused, t.checklist, t.title, t.efficient, t.milestones, t.updates, t.origin,
         t.send_result AS sendResult, t.delivery,
         (SELECT json_group_array(a.id) FROM task_workers w JOIN agents a ON a.ref = w.agent_ref
          WHERE w.task_ref = t.ref) AS workerAgentIds
  FROM tasks t
  LEFT JOIN agents l ON l.ref = t.lead_ref
  LEFT JOIN departments d ON d.ref = t.department_ref
  LEFT JOIN tasks p ON p.ref = t.parent_ref`;

const CHECK_SELECT = `
  SELECT c.ref, c.id, t.id AS taskId, c.round, c.status, a.id AS checkerAgentId,
         c.checker_session AS checkerSessionId, o.id AS ownerAgentId,
         c.sandbox_kind AS sandboxKind, c.items, c.results,
         c.notes, c.created_at AS createdAt, c.ended_at AS endedAt
  FROM checks c
  JOIN tasks t ON t.ref = c.task_ref
  JOIN agents a ON a.ref = c.checker_ref
  JOIN agents o ON o.ref = c.owner_ref`;

const OUTPUT_SELECT = `
  SELECT o.ref, o.id, t.id AS taskId, a.id AS agentId, o.session_id AS sessionId, o.title,
         o.kind, o.target, o.versions, o.pictured_at AS picturedAt, o.created_at AS createdAt,
         o.updated_at AS updatedAt
  FROM outputs o
  JOIN tasks t ON t.ref = o.task_ref
  JOIN agents a ON a.ref = o.agent_ref`;

const SESSION_SELECT = `
  SELECT s.ref, s.id, t.id AS taskId, a.id AS agentId, s.options, s.status,
         s.created_at AS createdAt, s.harness_session_id AS harnessSessionId,
         r.id AS resumedFrom, s.ended_at AS endedAt
  FROM sessions s
  JOIN tasks t ON t.ref = s.task_ref
  JOIN agents a ON a.ref = s.agent_ref
  LEFT JOIN sessions r ON r.ref = s.resumed_from_ref`;

const EVENT_SELECT = `
  SELECT e.position, s.id AS sessionId, e.sequence, e.id, e.type, e.timestamp, e.payload
  FROM events e
  JOIN sessions s ON s.ref = e.session_ref`;

const UNFINISHED = "status IN ('starting', 'running')";

const AGENT_SELECT = `
  SELECT a.ref, a.id, a.name, a.display_name AS displayName, a.colour, a.role, a.purpose, a.team_group AS teamGroup,
         d.id AS departmentId, a.autonomy,
         a.guest, p.id AS profileId, a.settings, a.created_at AS createdAt
  FROM agents a
  LEFT JOIN profiles p ON p.ref = a.profile_ref
  LEFT JOIN departments d ON d.ref = a.department_ref`;

const DEPARTMENT_SELECT = `
  SELECT d.ref, d.id, d.name, (SELECT id FROM workspaces WHERE ref = d.workspace_ref) AS workspaceId,
         -- [position, id] pairs, put in order by the store.
         (SELECT json_group_array(
            json_array(dw.position, (SELECT id FROM workspaces WHERE ref = dw.workspace_ref)))
          FROM department_workspaces dw WHERE dw.department_ref = d.ref) AS moreWorkspaceIds,
         d.autonomy, l.id AS leadAgentId,
         d.branch_per_worker AS branchPerWorker, d.code_flow AS codeFlow, d.rules,
         d.purpose, d.removed_at AS removedAt, d.created_at AS createdAt
  FROM departments d
  JOIN agents l ON l.ref = d.lead_ref`;

const DELEGATION_SELECT = `
  SELECT g.ref, g.id, t.id AS taskId, a.id AS workerAgentId, g.worker_session AS workerSessionId,
         g.brief, g.status, g.result, g.title, g.send_backs AS sendBacks,
         g.send_back_limit AS sendBackLimit, g.accepted, g.created_at AS createdAt,
         g.ended_at AS endedAt
  FROM delegations g
  JOIN tasks t ON t.ref = g.task_ref
  JOIN agents a ON a.ref = g.worker_ref`;

const MILESTONE_SELECT = `
  SELECT m.ref, m.id, t.id AS taskId, m.number, g.id AS delegationId, pp.id AS pieceId,
         m.outcome, m.see, m.status, m.proof, m.reported_by AS reportedBy, m.origin,
         m.changed_by AS changedBy, m.told_agent AS toldAgent, m.delivery,
         m.created_at AS createdAt, m.updated_at AS updatedAt
  FROM milestones m
  JOIN tasks t ON t.ref = m.task_ref
  LEFT JOIN delegations g ON g.ref = m.delegation_ref
  LEFT JOIN plan_pieces pp ON pp.ref = m.piece_ref`;

const PIECE_SELECT = `
  SELECT pp.ref, pp.id, t.id AS taskId, pp.key, pp.title, d.id AS departmentId,
         (SELECT id FROM workspaces WHERE ref = pp.workspace_ref) AS workspaceId,
         pp.new_department AS newDepartment, pp.brief, pp.waits_on AS waitsOn, pp.status,
         pt.id AS pieceTaskId, pp.result, pp.created_at AS createdAt, pp.ended_at AS endedAt
  FROM plan_pieces pp
  JOIN tasks t ON t.ref = pp.task_ref
  LEFT JOIN departments d ON d.ref = pp.department_ref
  LEFT JOIN tasks pt ON pt.ref = pp.piece_task_ref`;

// A session's account; one from before accounts ran on its harness's default login (D-61).
const SESSION_ACCOUNT = `coalesce(
  s.options ->> '$.accountId',
  CASE WHEN s.options ->> '$.environment.kind' = 'wsl'
    THEN (s.options ->> '$.harness') || '@' || (s.options ->> '$.environment.distro')
    ELSE s.options ->> '$.harness' END)`;

const ACCOUNT_COLUMNS = "id, harness, environment, name, folder, created_at AS createdAt";

const PROFILE_COLUMNS = "ref, id, name, role, colour, settings, created_at AS createdAt";

const REVIEWER_COLUMNS = "id, name, description, instructions, settings, created_at AS createdAt";

const WORKSPACE_COLUMNS =
  "ref, id, name, kind, folders, created_at AS createdAt, used_at AS usedAt";

const ATTACHMENT_COLUMNS = `
  ref, id, kind, name, path, bytes, mime_type AS mimeType, sha256, created_at AS createdAt`;

const LIBRARY_SELECT = `
  SELECT li.ref, li.id,
    (SELECT id FROM workspaces WHERE ref = li.workspace_ref) AS workspaceId, li.given_to AS givenTo, ag.id AS addedByAgentId,
    li.created_at AS createdAt, a.ref AS fileRef, a.id AS fileId, a.kind, a.name, a.path, a.bytes,
    a.mime_type AS mimeType, a.sha256, a.created_at AS fileCreatedAt,
    (SELECT count(*) FROM library_uses u WHERE u.item_ref = li.ref) AS givenIn,
    (SELECT count(u.opened_at) FROM library_uses u WHERE u.item_ref = li.ref) AS openedIn
  FROM library_items li
  JOIN attachments a ON a.ref = li.attachment_ref
  LEFT JOIN agents ag ON ag.ref = li.added_by_ref`;

const CONNECTOR_SELECT = `
  SELECT ref, id, setup, audience, permission, enabled, status, created_at AS createdAt,
    json_array_length(tools) AS actions,
    (SELECT max(at) FROM connector_calls WHERE connector_ref = connectors.ref) AS usedAt
  FROM connectors`;

const CONNECTOR_CALL_SELECT = `
  SELECT c.ref AS position, c.id, (SELECT id FROM connectors WHERE ref = c.connector_ref) AS connectorId,
    c.agent_id AS agentId, c.task_id AS taskId, d.id AS departmentId, c.tool, c.input, c.change,
    c.outcome, c.at
  FROM connector_calls c
  LEFT JOIN departments d ON d.ref = c.department_ref`;

// None reads a whole table, except those marked as reading a small one.
export const queries = {
  insertTask: `
    INSERT INTO tasks
      (id, prompt, created_at, lead_ref, department_ref, setup, state, parent_ref, workspace_ref,
       efficient, milestones, updates, origin, send_result)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  insertTaskWorker: "INSERT INTO task_workers (task_ref, agent_ref) VALUES (?, ?)",
  taskById: `${TASK_SELECT} WHERE t.id = ?`,
  taskByRef: `${TASK_SELECT} WHERE t.ref = ?`,
  tasksBefore: `${TASK_SELECT} WHERE t.ref < ? ORDER BY t.ref DESC LIMIT ?`,
  checkTasks: `
    SELECT id, json_extract(origin, '$.automationId') AS automation_id FROM tasks
    WHERE json_extract(origin, '$.kind') = 'check'`,
  // Reads the whole table on purpose: a search covers every task. One light row each
  // (`TaskFacts`); the text a search matches is read only while some is typed.
  taskFacts: `
    SELECT t.ref, t.created_at AS createdAt, t.state, t.reviewed_at IS NOT NULL AS reviewed,
      t.parent_ref IS NOT NULL AS isPart,
      EXISTS (SELECT 1 FROM task_workers w WHERE w.task_ref = t.ref) AS isGroup,
      (t.paused IS NOT NULL OR EXISTS
        (SELECT 1 FROM sessions s WHERE s.task_ref = t.ref AND s.${UNFINISHED})) AS live,
      EXISTS (SELECT 1 FROM plan_pieces p WHERE p.task_ref = t.ref
        AND p.status IN ('waiting', 'queued', 'working')) AS openPieces,
      (SELECT s.status FROM sessions s WHERE s.task_ref = t.ref AND s.agent_ref =
        (SELECT f.agent_ref FROM sessions f WHERE f.task_ref = t.ref ORDER BY f.ref LIMIT 1)
       ORDER BY s.ref DESC LIMIT 1) AS leadStatus,
      l.id AS leadAgentId, d.id AS departmentId, d.name AS departmentName,
      ld.id AS leadDepartmentId, ld.name AS leadDepartmentName,
      w.id AS workspaceId, w.name AS workspaceName, t.title,
      t.origin ->> '$.automationId' AS automationId, t.origin ->> '$.name' AS automationName,
      CASE WHEN ?1 THEN t.prompt END AS prompt,
      CASE WHEN ?1 THEN (SELECT replace(group_concat(DISTINCT a.name), ',', ' ')
        FROM sessions s JOIN agents a ON a.ref = s.agent_ref WHERE s.task_ref = t.ref)
      END AS agentNames
    FROM tasks t
    LEFT JOIN agents l ON l.ref = t.lead_ref
    LEFT JOIN departments d ON d.ref = t.department_ref
    LEFT JOIN departments ld ON ld.ref = l.department_ref
    LEFT JOIN workspaces w ON w.ref = t.workspace_ref
    ORDER BY t.ref DESC`,
  taskJoinsDepartment: "UPDATE tasks SET department_ref = ?, setup = NULL WHERE ref = ?",
  activeTaskOfDepartment:
    "SELECT id FROM tasks WHERE department_ref = ? AND state <> 'ended' LIMIT 1",
  openTaskOfLead: `
    SELECT id FROM tasks WHERE lead_ref = ? AND state <> 'ended' AND state <> 'queued' LIMIT 1`,
  unendedTaskOfLead: "SELECT id FROM tasks WHERE lead_ref = ? AND state <> 'ended' LIMIT 1",
  oldestQueuedTask: "SELECT id FROM tasks WHERE state = 'queued' ORDER BY ref LIMIT 1",
  unstartedTasks: `
    SELECT id FROM tasks WHERE state <> 'ended' AND state <> 'queued'
      AND NOT EXISTS (SELECT 1 FROM sessions WHERE task_ref = tasks.ref)`,
  // Leaving "ended" clears the review.
  setTaskState: `
    UPDATE tasks SET state = ?1, reviewed_at = iif(?1 = 'ended', reviewed_at, NULL)
    WHERE ref = ?2 AND state <> ?1`,
  taskReviewed: "UPDATE tasks SET reviewed_at = ? WHERE ref = ?",
  setTaskPause: "UPDATE tasks SET paused = ? WHERE ref = ?",
  setTaskChecklist: "UPDATE tasks SET checklist = ? WHERE ref = ?",
  setTaskTitle: "UPDATE tasks SET title = ? WHERE ref = ?",
  setTaskEfficient: "UPDATE tasks SET efficient = ? WHERE ref = ?",
  setTaskMilestones: "UPDATE tasks SET milestones = ? WHERE ref = ?",
  setTaskUpdates: "UPDATE tasks SET updates = ? WHERE ref = ?",
  setTaskSendResult: "UPDATE tasks SET send_result = ? WHERE ref = ?",
  setTaskDelivery: "UPDATE tasks SET delivery = ? WHERE ref = ?",
  pausedTasks: "SELECT id FROM tasks WHERE paused IS NOT NULL ORDER BY ref DESC",
  usageOfTask: `
    SELECT harness, input_tokens AS inputTokens, output_tokens AS outputTokens,
           cached_input_tokens AS cachedInputTokens
    FROM task_usage WHERE task_ref = ? ORDER BY harness`,
  addTaskUsage: `
    INSERT INTO task_usage (task_ref, harness, input_tokens, output_tokens, cached_input_tokens)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (task_ref, harness) DO UPDATE SET
      input_tokens = input_tokens + excluded.input_tokens,
      output_tokens = output_tokens + excluded.output_tokens,
      cached_input_tokens = cached_input_tokens + excluded.cached_input_tokens`,
  deleteTask: "DELETE FROM tasks WHERE ref = ?",
  childTasks: "SELECT id FROM tasks WHERE parent_ref = ?",

  insertSession: `
    INSERT INTO sessions (id, task_ref, agent_ref, resumed_from_ref, options, status, created_at)
    VALUES (?, ?, ?, ?, ?, 'starting', ?)`,
  sessionRef: "SELECT ref FROM sessions WHERE id = ?",
  sessionTaskAndHarness: `
    SELECT s.task_ref AS taskRef, s.options ->> '$.harness' AS harness,
           ${SESSION_ACCOUNT} AS accountId
    FROM sessions s WHERE s.ref = ?`,
  sessionById: `${SESSION_SELECT} WHERE s.id = ?`,
  sessionsOfTask: `${SESSION_SELECT} WHERE s.task_ref = ? ORDER BY s.ref`,
  agentSessionsBefore: `
    ${SESSION_SELECT} WHERE s.agent_ref = ? AND s.ref < ? ORDER BY s.ref DESC LIMIT ?`,
  unfinishedInTask: `SELECT 1 FROM sessions WHERE task_ref = ? AND ${UNFINISHED} LIMIT 1`,
  unfinishedSessions: `${SESSION_SELECT} WHERE s.${UNFINISHED}`,
  interruptedSessions: `${SESSION_SELECT} WHERE s.status = 'interrupted'`,
  interruptedSince: `${SESSION_SELECT} WHERE s.status = 'interrupted' AND s.interrupted_at >= ?`,
  interruptUnfinished: `
    UPDATE sessions SET status = 'interrupted', interrupted_at = ? WHERE ${UNFINISHED}`,
  sessionStarted: "UPDATE sessions SET status = 'running', harness_session_id = ? WHERE ref = ?",
  sessionEnded: "UPDATE sessions SET status = ?, ended_at = ? WHERE ref = ?",

  agentsOfTask: "SELECT agent_ref AS ref FROM sessions WHERE task_ref = ?",

  insertAgent: `
    INSERT INTO agents
      (id, name, display_name, colour, role, purpose, team_group, department_ref, autonomy, guest,
       profile_ref, settings, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  updateAgent: `
    UPDATE agents
    SET role = ?, purpose = ?, team_group = ?, department_ref = ?, autonomy = ?, profile_ref = ?,
        settings = ?, colour = coalesce(?, colour)
    WHERE ref = ?`,
  membersOf: `${AGENT_SELECT} WHERE a.department_ref = ? ORDER BY a.ref`,
  agentById: `${AGENT_SELECT} WHERE a.id = ?`,
  agentNamed: "SELECT 1 FROM agents WHERE name = ?",
  // A handle or a display name in use, each through its index (D-170).
  agentNamedOrShown:
    "SELECT 1 FROM agents WHERE name = ? UNION ALL SELECT 1 FROM agents WHERE display_name = ? COLLATE NOCASE LIMIT 1",
  recentColours: "SELECT colour FROM agents ORDER BY ref DESC LIMIT ?",
  // Reads the whole table on purpose: for the core's own checks across every agent.
  allAgents: `${AGENT_SELECT} ORDER BY a.ref`,
  // The standing team: department members and the chief. Each task's own agents are read by id.
  standingAgents: `${AGENT_SELECT} WHERE a.department_ref IS NOT NULL OR a.id = ? ORDER BY a.ref`,
  agentsByIds: `${AGENT_SELECT} WHERE a.id IN (SELECT value FROM json_each(?)) ORDER BY a.ref`,
  renameAgent:
    "UPDATE agents SET name = coalesce(?, name), display_name = coalesce(?, display_name) WHERE ref = ?",
  // The chief stands without a task.
  deleteAgentIfUnused: `
    DELETE FROM agents
    WHERE ref = ?1 AND department_ref IS NULL
      AND NOT EXISTS (SELECT 1 FROM sessions WHERE agent_ref = ?1)
      AND NOT EXISTS (SELECT 1 FROM task_workers WHERE agent_ref = ?1)
      AND NOT EXISTS (SELECT 1 FROM departments WHERE lead_ref = ?1)
      AND NOT EXISTS
        (SELECT 1 FROM settings WHERE key = 'chiefAgentId' AND value = json_quote(agents.id))`,

  insertDelegation: `
    INSERT INTO delegations
      (id, task_ref, worker_ref, worker_session, brief, status, created_at, title)
    VALUES (?, ?, ?, ?, ?, 'working', ?, ?)`,
  reopenDelegation: `
    UPDATE delegations SET status = 'working', result = NULL, ended_at = NULL,
      worker_session = ?, send_backs = ?, accepted = NULL
    WHERE ref = ?`,
  setPart: "UPDATE delegations SET title = ?, send_backs = ?, send_back_limit = ? WHERE ref = ?",
  setDelegationAccepted: "UPDATE delegations SET accepted = ? WHERE ref = ?",

  insertMilestone: `
    INSERT INTO milestones
      (id, task_ref, number, delegation_ref, piece_ref, outcome, see, status, origin, changed_by,
       told_agent, delivery, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'not_started', ?, ?, ?, ?, ?, ?)`,
  nextMilestoneNumber:
    "SELECT COALESCE(MAX(number), 0) + 1 AS next FROM milestones WHERE task_ref = ?",
  milestonesOfTask: `${MILESTONE_SELECT} WHERE m.task_ref = ? ORDER BY m.ref`,
  milestoneById: `${MILESTONE_SELECT} WHERE m.id = ?`,
  milestoneByNumber: `${MILESTONE_SELECT} WHERE m.task_ref = ? AND m.number = ?`,
  milestonesOfPiece: `${MILESTONE_SELECT} WHERE m.piece_ref = ? ORDER BY m.ref`,
  milestonesOfDelegation: `${MILESTONE_SELECT} WHERE m.delegation_ref = ? ORDER BY m.ref`,
  updateMilestone: `
    UPDATE milestones SET outcome = ?, see = ?, status = ?, proof = ?, reported_by = ?,
      changed_by = ?, told_agent = ?, delivery = ?, updated_at = ?
    WHERE ref = ?`,
  deleteMilestone: "DELETE FROM milestones WHERE ref = ?",
  // A piece's milestones on a task being deleted, such as one whose start failed.
  pieceMilestonesOnTask: `
    SELECT m.id, m.ref, p.task_ref AS goalRef FROM milestones m
    JOIN plan_pieces p ON p.ref = m.piece_ref
    WHERE m.task_ref = ?1 AND p.task_ref <> ?1`,
  // Back to the goal, under a new number only if the goal took its number meanwhile.
  returnMilestone: `
    UPDATE milestones SET task_ref = ?1, delegation_ref = NULL, number = CASE
      WHEN EXISTS (SELECT 1 FROM milestones o WHERE o.task_ref = ?1 AND o.number = milestones.number)
      THEN (SELECT MAX(o.number) + 1 FROM milestones o WHERE o.task_ref = ?1) ELSE number END
    WHERE ref = ?2`,
  assignMilestone: "UPDATE milestones SET delegation_ref = ? WHERE id = ?",
  moveMilestonesOfPiece: "UPDATE milestones SET task_ref = ? WHERE piece_ref = ?",
  moveMilestonesOfDelegation: "UPDATE milestones SET delegation_ref = ? WHERE delegation_ref = ?",
  delegationsOfTask: `${DELEGATION_SELECT} WHERE g.task_ref = ? ORDER BY g.ref`,
  workingDelegations: `${DELEGATION_SELECT} WHERE g.status = 'working'`,
  workingDelegationOf: `${DELEGATION_SELECT} WHERE g.worker_session = ? AND g.status = 'working'`,
  delegationById: `${DELEGATION_SELECT} WHERE g.id = ?`,
  endDelegation: "UPDATE delegations SET status = ?, result = ?, ended_at = ? WHERE ref = ?",
  moveDelegation: "UPDATE delegations SET worker_session = ? WHERE ref = ?",
  interruptDelegations: "UPDATE delegations SET status = 'interrupted' WHERE status = 'working'",
  interruptSession: `
    UPDATE sessions SET status = 'interrupted', interrupted_at = ? WHERE id = ? AND ${UNFINISHED}`,
  workingDelegationsOfSession: `${DELEGATION_SELECT} WHERE g.status = 'working' AND g.worker_session = ?`,
  interruptDelegationsOfSession:
    "UPDATE delegations SET status = 'interrupted' WHERE status = 'working' AND worker_session = ?",

  outputByTarget: `${OUTPUT_SELECT} WHERE o.task_ref = ? AND o.kind = ? AND o.target = ?`,
  outputById: `${OUTPUT_SELECT} WHERE o.id = ?`,
  outputsOfTask: `${OUTPUT_SELECT} WHERE o.task_ref = ? ORDER BY o.updated_at DESC`,
  latestOutputs: `${OUTPUT_SELECT} ORDER BY o.updated_at DESC LIMIT ?`,
  outputIdsOfTask: "SELECT id FROM outputs WHERE task_ref = ?",
  insertOutput: `
    INSERT INTO outputs (id, task_ref, agent_ref, session_id, title, kind, target, versions,
                         created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  updateOutput: `
    UPDATE outputs SET agent_ref = ?, session_id = ?, title = ?, versions = ?, updated_at = ?
    WHERE ref = ?`,
  setOutputPicture: "UPDATE outputs SET pictured_at = ? WHERE ref = ?",

  insertCheck: `
    INSERT INTO checks (id, task_ref, round, status, checker_ref, checker_session, owner_ref, items,
                        sandbox_kind, sandbox, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  checksOfTask: `${CHECK_SELECT} WHERE c.task_ref = ? ORDER BY c.ref`,
  checkById: `${CHECK_SELECT} WHERE c.id = ?`,
  checkOfSession: `${CHECK_SELECT} WHERE c.checker_session = ?`,
  updateCheck: `
    UPDATE checks SET status = ?, items = ?, results = ?, notes = ?, ended_at = ? WHERE ref = ?`,
  checkSandboxes: "SELECT id, sandbox FROM checks WHERE sandbox IS NOT NULL",
  checkSandboxesOfTask: "SELECT id, sandbox FROM checks WHERE sandbox IS NOT NULL AND task_ref = ?",
  clearCheckSandbox: "UPDATE checks SET sandbox = NULL WHERE id = ?",
  openChecks: `${CHECK_SELECT} WHERE c.status IN ('drafting', 'approving', 'running')`,

  insertPiece: `
    INSERT INTO plan_pieces
      (id, task_ref, key, title, department_ref, workspace_ref, new_department, brief, waits_on,
       status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'waiting', ?)`,
  pieceById: `${PIECE_SELECT} WHERE pp.id = ?`,
  piecesOfTask: `${PIECE_SELECT} WHERE pp.task_ref = ? ORDER BY pp.ref`,
  pieceOfPieceTask: `${PIECE_SELECT} WHERE pp.piece_task_ref = ?`,
  // In no order: the index serves the status, and the store orders the few rows itself.
  openPieces: `${PIECE_SELECT} WHERE pp.status IN ('waiting', 'queued', 'working')`,
  updatePiece: `
    UPDATE plan_pieces
    SET status = ?, department_ref = ?, piece_task_ref = ?, result = ?, ended_at = ?
    WHERE ref = ?`,

  insertDepartment: `
    INSERT INTO departments
      (id, name, workspace_ref, autonomy, lead_ref, branch_per_worker, code_flow, rules, purpose,
       created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  departmentById: `${DEPARTMENT_SELECT} WHERE d.id = ?`,
  // Reads the whole table on purpose: one row per department the user keeps.
  allDepartments: `${DEPARTMENT_SELECT} WHERE d.removed_at IS NULL ORDER BY d.name`,
  updateDepartment: `
    UPDATE departments
    SET name = ?, autonomy = ?, branch_per_worker = ?, code_flow = ?, rules = ?, purpose = ?
    WHERE ref = ?`,
  setDepartmentWorkspace: "UPDATE departments SET workspace_ref = ? WHERE ref = ?",
  clearDepartmentWorkspaces: "DELETE FROM department_workspaces WHERE department_ref = ?",
  addDepartmentWorkspace: `
    INSERT INTO department_workspaces (department_ref, workspace_ref, position) VALUES (?, ?, ?)`,
  removeDepartment: "UPDATE departments SET removed_at = ? WHERE ref = ?",
  tasksOfDepartment: "SELECT id FROM tasks WHERE department_ref = ?",
  deleteDepartmentIfUnused: `
    DELETE FROM departments
    WHERE ref = ?1 AND removed_at IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM tasks WHERE department_ref = ?1)
      AND NOT EXISTS (SELECT 1 FROM plan_pieces WHERE department_ref = ?1)`,

  insertProfile: `
    INSERT INTO profiles (id, name, role, colour, settings, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
  profileById: `SELECT ${PROFILE_COLUMNS} FROM profiles WHERE id = ?`,
  // Reads the whole table on purpose: one row per profile the user saved.
  allProfiles: `SELECT ${PROFILE_COLUMNS} FROM profiles ORDER BY name`,
  profileUses: `
    SELECT p.id, count(*) AS uses FROM agents a JOIN profiles p ON p.ref = a.profile_ref
    WHERE a.guest = 0 GROUP BY p.id`,
  updateProfile: "UPDATE profiles SET name = ?, role = ?, colour = ?, settings = ? WHERE ref = ?",
  deleteProfile: "DELETE FROM profiles WHERE ref = ?",

  insertReviewer: `
    INSERT INTO reviewers (id, name, description, instructions, settings, created_at)
    VALUES (?, ?, ?, ?, ?, ?)`,
  // Reads the whole table on purpose: one row per reviewer the user keeps.
  allReviewers: `SELECT ${REVIEWER_COLUMNS} FROM reviewers ORDER BY created_at`,
  reviewerById: `SELECT ${REVIEWER_COLUMNS} FROM reviewers WHERE id = ?`,
  updateReviewer: `
    UPDATE reviewers SET name = ?, description = ?, instructions = ?, settings = ? WHERE id = ?`,
  deleteReviewer: "DELETE FROM reviewers WHERE id = ?",

  insertEvent: `
    INSERT INTO events (session_ref, sequence, id, type, timestamp, payload)
    VALUES (?, ?, ?, ?, ?, ?)`,
  eventsAfter: `${EVENT_SELECT} WHERE e.position > ? ORDER BY e.position LIMIT ?`,
  sessionEventsAfter: `${EVENT_SELECT}
    WHERE e.session_ref = ? AND e.position > ? ORDER BY e.position LIMIT ?`,
  deleteSessionEvents: `
    DELETE FROM events WHERE position IN
      (SELECT position FROM events WHERE session_ref = ? LIMIT ?)`,

  // A request id seen again replaces its row: a failed write would stop the agent.
  insertPendingRequest: `
    INSERT OR REPLACE INTO pending_requests (event_position, session_ref, request_id)
    VALUES (?, ?, ?)`,
  deletePendingRequest: "DELETE FROM pending_requests WHERE session_ref = ? AND request_id = ?",
  // The request an answer closes, read before its row goes.
  pendingRequestEvent: `
    SELECT e.type, e.payload, e.timestamp FROM pending_requests p
    JOIN events e ON e.position = p.event_position
    WHERE p.session_ref = ? AND p.request_id = ?`,
  deleteSessionPendingRequests: "DELETE FROM pending_requests WHERE session_ref = ?",
  deleteUnfinishedPendingRequests: `
    DELETE FROM pending_requests WHERE session_ref IN
      (SELECT ref FROM sessions WHERE ${UNFINISHED})`,
  // Reads the whole table on purpose: it holds only what is waiting now.
  pendingRequests: `
    SELECT e.position, s.id AS sessionId, t.id AS taskId, e.sequence, e.id, e.type, e.timestamp,
           e.payload
    FROM pending_requests p
    JOIN events e ON e.position = p.event_position
    JOIN sessions s ON s.ref = e.session_ref
    JOIN tasks t ON t.ref = s.task_ref
    ORDER BY p.event_position`,
  // The repeated type terms let it use the partial index on usage.
  lastContextTokens: `
    SELECT payload ->> '$.usage.contextTokens' AS tokens FROM events
    WHERE session_ref = ? AND type IN ('turn.ended', 'usage.recounted') AND type = 'turn.ended'
    ORDER BY position DESC LIMIT 1`,
  latestTurnOfSession: `
    SELECT type, timestamp, payload ->> '$.outcome' AS outcome FROM events
    WHERE session_ref = ? AND type IN ('turn.started', 'turn.ended')
    ORDER BY position DESC LIMIT 1`,
  // The repeated type terms let the subqueries use the partial index on turns. An answer given
  // mid-turn, such as to Claude's own question, goes back into that turn, so only one after it counts.
  promptAfterTurn: `
    SELECT 1 FROM events
    WHERE session_ref = ?1
      AND ((type = 'message' AND payload ->> '$.role' = 'user'
            AND position > coalesce(
              (SELECT max(position) FROM events
               WHERE session_ref = ?1 AND type IN ('turn.started', 'turn.ended')
                 AND type = 'turn.started'),
              0))
        OR (type IN ('question.resolved', 'proposal.resolved', 'plan.resolved',
                     'checklist.resolved')
            AND position > coalesce(
              (SELECT max(position) FROM events
               WHERE session_ref = ?1 AND type IN ('turn.started', 'turn.ended')
                 AND type = 'turn.ended'),
              0)))
    LIMIT 1`,
  lastAgentMessage: `
    SELECT payload ->> '$.text' AS text FROM events
    WHERE session_ref = ? AND type = 'message' AND payload ->> '$.role' = 'assistant'
      AND payload ->> '$.parentActionId' IS NULL
    ORDER BY position DESC LIMIT 1`,
  saveLimits: `
    INSERT INTO account_limits (account_id, harness, limits, reported_at) VALUES (?, ?, ?, ?)
    ON CONFLICT (account_id) DO UPDATE
    SET limits = excluded.limits, reported_at = excluded.reported_at`,
  // Reads the whole table on purpose: one row per account.
  allLimits: `
    SELECT account_id AS accountId, harness, limits, reported_at AS reportedAt
    FROM account_limits ORDER BY account_id`,
  // By task and model too, the model chosen or else as the session reported it, so each model is
  // priced on its own and each task counted once.
  accountUsageSince: `
    SELECT ${SESSION_ACCOUNT} AS accountId, a.id AS agentId, s.task_ref AS task,
           coalesce(s.options ->> '$.model',
             (SELECT payload ->> '$.model' FROM events
              WHERE session_ref = s.ref AND type = 'session.started')) AS model,
           sum(e.payload ->> '$.usage.inputTokens') AS inputTokens,
           sum(e.payload ->> '$.usage.outputTokens') AS outputTokens,
           coalesce(sum(e.payload ->> '$.usage.cachedInputTokens'), 0) AS cachedInputTokens
    FROM events e
    JOIN sessions s ON s.ref = e.session_ref
    JOIN agents a ON a.ref = s.agent_ref
    WHERE e.type IN ('turn.ended', 'usage.recounted') AND e.timestamp >= ?
      AND e.payload ->> '$.usage' IS NOT NULL
    GROUP BY 1, a.id, 3, 4
    UNION ALL
    SELECT account_id, agent_id, NULL, model, sum(input_tokens), sum(output_tokens),
           sum(cached_input_tokens)
    FROM kept_usage WHERE at >= ?
    GROUP BY account_id, agent_id, model
    ORDER BY outputTokens DESC`,
  // A removed task's usage, as `accountUsageSince` reads it, under `agentId` when one is given.
  keepUsage: `
    INSERT INTO kept_usage
      (account_id, agent_id, model, at, input_tokens, output_tokens, cached_input_tokens)
    SELECT ${SESSION_ACCOUNT}, coalesce(?, a.id),
           coalesce(s.options ->> '$.model',
             (SELECT payload ->> '$.model' FROM events
              WHERE session_ref = s.ref AND type = 'session.started')),
           max(e.timestamp),
           coalesce(sum(e.payload ->> '$.usage.inputTokens'), 0),
           coalesce(sum(e.payload ->> '$.usage.outputTokens'), 0),
           coalesce(sum(e.payload ->> '$.usage.cachedInputTokens'), 0)
    FROM events e
    JOIN sessions s ON s.ref = e.session_ref
    JOIN agents a ON a.ref = s.agent_ref
    WHERE s.task_ref = ? AND e.type IN ('turn.ended', 'usage.recounted')
      AND e.payload ->> '$.usage' IS NOT NULL
    GROUP BY 1, 2, 3`,
  pruneKeptUsage: "DELETE FROM kept_usage WHERE at < ?",
  keepDraftUsage: `
    INSERT INTO kept_usage
      (account_id, agent_id, model, at, input_tokens, output_tokens, cached_input_tokens)
    VALUES (?, ?, ?, ?, ?, ?, ?)`,
  conversationUsage: `
    SELECT coalesce(sum(e.payload ->> '$.usage.inputTokens'), 0) AS inputTokens,
           coalesce(sum(e.payload ->> '$.usage.outputTokens'), 0) AS outputTokens,
           coalesce(sum(e.payload ->> '$.usage.cachedInputTokens'), 0) AS cachedInputTokens
    FROM events e JOIN sessions s ON s.ref = e.session_ref
    WHERE s.harness_session_id = ? AND s.options ->> '$.harness' = ?
      AND e.type IN ('turn.ended', 'usage.recounted') AND e.payload ->> '$.usage' IS NOT NULL`,
  // Ended since then, with a turn after its last recount (or none yet).
  sessionsToRecount: `
    ${SESSION_SELECT}
    WHERE s.options ->> '$.harness' = ? AND s.harness_session_id IS NOT NULL
      AND s.status NOT IN ('starting', 'running') AND s.ended_at >= ?
      AND coalesce((SELECT max(position) FROM events WHERE session_ref = s.ref
                    AND type IN ('turn.ended', 'usage.recounted') AND type = 'turn.ended'), 0)
        > coalesce((SELECT max(position) FROM events WHERE session_ref = s.ref
                    AND type IN ('turn.ended', 'usage.recounted') AND type = 'usage.recounted'), 0)
    ORDER BY s.ended_at`,
  lastSequence: "SELECT coalesce(max(sequence), 0) AS sequence FROM events WHERE session_ref = ?",
  insertAccount: `
    INSERT INTO accounts (id, harness, environment, name, folder, created_at)
    VALUES (?, ?, ?, ?, ?, ?)`,
  // Reads the whole table on purpose: one row per login the user added.
  allAccounts: `SELECT ${ACCOUNT_COLUMNS} FROM accounts ORDER BY harness, created_at`,
  accountById: `SELECT ${ACCOUNT_COLUMNS} FROM accounts WHERE id = ?`,
  renameAccount: "UPDATE accounts SET name = ? WHERE id = ?",
  deleteAccount: "DELETE FROM accounts WHERE id = ?",
  lastPosition: "SELECT max(position) AS position FROM events",

  insertWorkspace: `
    INSERT INTO workspaces (id, name, kind, folders, created_at, used_at) VALUES (?, ?, ?, ?, ?, ?)`,
  workspaceById: `SELECT ${WORKSPACE_COLUMNS} FROM workspaces WHERE id = ?`,
  // Reads the whole table on purpose: one row per workspace the user saved.
  workspacesByUse: `SELECT ${WORKSPACE_COLUMNS} FROM workspaces ORDER BY used_at DESC`,
  updateWorkspace: "UPDATE workspaces SET name = ?, kind = ?, folders = ? WHERE ref = ?",
  recentTasksOfWorkspace: `${TASK_SELECT} WHERE t.workspace_ref = ? ORDER BY t.ref DESC LIMIT 5`,
  taskCountOfWorkspace: "SELECT count(*) AS count FROM tasks WHERE workspace_ref = ?",
  openTasksOfWorkspace: "SELECT id FROM tasks WHERE workspace_ref = ? AND state <> 'ended'",
  workspaceUsed: "UPDATE workspaces SET used_at = ? WHERE ref = ?",
  deleteWorkspace: "DELETE FROM workspaces WHERE ref = ?",
  // A removed department keeps its tasks' history, never a hold on a workspace.
  releaseFromRemoved: `
    DELETE FROM department_workspaces WHERE workspace_ref = ?1
      AND department_ref IN (SELECT ref FROM departments WHERE removed_at IS NOT NULL)`,
  moveRemovedDepartments: `
    UPDATE departments SET workspace_ref = ?2 WHERE workspace_ref = ?1 AND removed_at IS NOT NULL`,

  insertAttachment: `
    INSERT INTO attachments (id, kind, name, path, bytes, mime_type, sha256, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  attachmentById: `SELECT ${ATTACHMENT_COLUMNS} FROM attachments WHERE id = ?`,
  latestAttachmentAt: `
    SELECT ${ATTACHMENT_COLUMNS} FROM attachments WHERE path = ? ORDER BY ref DESC LIMIT 1`,
  linkAttachment: `
    INSERT OR IGNORE INTO task_attachments (task_ref, attachment_ref)
    SELECT ?, ref FROM attachments WHERE id = ?`,
  // Those no other task was sent too and the Library does not hold.
  attachmentsOnlyOfTask: `
    SELECT a.ref, a.id, a.kind FROM task_attachments ta
    JOIN attachments a ON a.ref = ta.attachment_ref
    WHERE ta.task_ref = ? AND NOT EXISTS (
      SELECT 1 FROM task_attachments o
      WHERE o.attachment_ref = ta.attachment_ref AND o.task_ref <> ta.task_ref)
      AND NOT EXISTS (SELECT 1 FROM library_items li WHERE li.attachment_ref = a.ref)
      AND NOT EXISTS (SELECT 1 FROM automation_files af WHERE af.attachment_ref = a.ref)`,
  unsentAttachments: `
    SELECT a.ref, a.id, a.kind FROM attachments a
    WHERE a.created_at < ?
      AND NOT EXISTS (SELECT 1 FROM task_attachments ta WHERE ta.attachment_ref = a.ref)
      AND NOT EXISTS (SELECT 1 FROM library_items li WHERE li.attachment_ref = a.ref)
      AND NOT EXISTS (SELECT 1 FROM automation_files af WHERE af.attachment_ref = a.ref)`,
  attachmentSent: "SELECT 1 AS sent FROM task_attachments WHERE attachment_ref = ? LIMIT 1",
  attachmentsOfTask: `
    SELECT ${ATTACHMENT_COLUMNS} FROM attachments
    WHERE ref IN (SELECT attachment_ref FROM task_attachments WHERE task_ref = ?)
    ORDER BY ref`,
  deleteAttachment: "DELETE FROM attachments WHERE ref = ?",
  updateSessionOptions: "UPDATE sessions SET options = ? WHERE id = ?",

  insertLibraryItem: `
    INSERT INTO library_items (id, workspace_ref, attachment_ref, given_to, added_by_ref, created_at)
    VALUES (?, ?, ?, ?, ?, ?)`,
  allLibraryItems: `${LIBRARY_SELECT} ORDER BY li.ref`,
  libraryItemById: `${LIBRARY_SELECT} WHERE li.id = ?`,
  libraryItemOfFile: `${LIBRARY_SELECT} WHERE li.attachment_ref = ?`,
  libraryOfWorkspace: `${LIBRARY_SELECT} WHERE li.workspace_ref = ? ORDER BY li.ref`,
  libraryGivenTo: "UPDATE library_items SET given_to = ? WHERE ref = ?",
  libraryFile: "UPDATE library_items SET attachment_ref = ? WHERE ref = ?",
  deleteLibraryItem: "DELETE FROM library_items WHERE ref = ?",
  noteLibraryGiven: "INSERT OR IGNORE INTO library_uses (item_ref, task_ref) VALUES (?, ?)",
  libraryUnopenedIn: `
    SELECT li.id, a.kind, a.path FROM library_uses u
    JOIN library_items li ON li.ref = u.item_ref
    JOIN attachments a ON a.ref = li.attachment_ref
    WHERE u.task_ref = ? AND u.opened_at IS NULL`,
  noteLibraryOpened: `
    UPDATE library_uses SET opened_at = ?
    WHERE item_ref = ? AND task_ref = ? AND opened_at IS NULL`,

  insertConnector: `
    INSERT INTO connectors
      (id, slug, setup, audience, permission, enabled, status, tools, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  allConnectors: `${CONNECTOR_SELECT} ORDER BY ref`,
  connectorById: `${CONNECTOR_SELECT} WHERE id = ?`,
  connectorTools: "SELECT tools FROM connectors WHERE id = ?",
  updateConnector: `
    UPDATE connectors SET audience = ?, permission = ?, enabled = ?, status = ? WHERE ref = ?`,
  saveConnectorTools: "UPDATE connectors SET tools = ? WHERE ref = ?",
  deleteConnector: "DELETE FROM connectors WHERE ref = ?",
  insertConnectorCall: `
    INSERT INTO connector_calls
      (id, connector_ref, session_ref, task_id, agent_id, department_ref, tool, input, change,
       outcome, at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  pruneConnectorCalls: "DELETE FROM connector_calls WHERE at < ?",
  connectorCallById: `${CONNECTOR_CALL_SELECT} WHERE c.id = ?`,
  endConnectorCall: "UPDATE connector_calls SET outcome = ? WHERE id = ?",
  // ?2 is the start of the period, ?3 the page's upper bound; NULL ?4 and ?5 mean no filter.
  connectorCallsBefore: `${CONNECTOR_CALL_SELECT}
    WHERE c.connector_ref = ?1 AND c.at >= ?2 AND c.ref < ?3
      AND (?4 IS NULL OR coalesce(d.id, 'none') = ?4) AND (?5 IS NULL OR c.change = 1)
    ORDER BY c.ref DESC LIMIT ?6`,
  connectorCallCounts: `
    SELECT d.id AS departmentId, count(*) AS count, sum(c.change) AS changes
    FROM connector_calls c LEFT JOIN departments d ON d.ref = c.department_ref
    WHERE c.connector_ref = ? AND c.at >= ?
    GROUP BY c.department_ref`,

  settingByKey: "SELECT value FROM settings WHERE key = ?",
  deleteSetting: "DELETE FROM settings WHERE key = ?",
  saveSetting: `
    INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
} as const;
