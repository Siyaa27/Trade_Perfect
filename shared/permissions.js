// ONE permission matrix for server and web. Keep shared/permissions.js and
// client/shared/permissions.js byte-for-byte identical.
// Source: use case "User Roles" table + team plan M-01 role matrix.

export const ROLE_LABELS = {
  TRADER: "Trader",
  OPS_USER: "Operations User",
  OPS_MANAGER: "Operations Manager",
  ML_ADMIN: "ML Model Administrator",
  SYS_ADMIN: "System Administrator",
};

export const PERMS = {
  BOOK_TRADE:       ["TRADER", "OPS_MANAGER", "SYS_ADMIN"],
  BULK_UPLOAD:      ["TRADER", "OPS_MANAGER", "SYS_ADMIN"],
  REPLAY_MODE:      ["OPS_MANAGER", "SYS_ADMIN"],
  VIEW_TRADES:      ["TRADER", "OPS_USER", "OPS_MANAGER", "SYS_ADMIN"],   // trader: own trades only
  VIEW_DASHBOARD:   ["TRADER", "OPS_USER", "OPS_MANAGER", "SYS_ADMIN"],   // trader: own trades only
  VIEW_QUEUE:       ["OPS_USER", "OPS_MANAGER", "SYS_ADMIN"],             // ops user: assigned items only
  WORK_QUEUE:       ["OPS_USER", "OPS_MANAGER", "SYS_ADMIN"],
  ASSIGN_QUEUE:     ["OPS_MANAGER", "SYS_ADMIN"],
  VIEW_AUDIT_PAGE:  ["OPS_MANAGER", "SYS_ADMIN"],
  VIEW_TRADE_AUDIT: ["OPS_USER", "OPS_MANAGER", "SYS_ADMIN"],             // ops user: assigned trades only
  SEND_REPORTS:     ["OPS_MANAGER", "SYS_ADMIN"],
  LIST_USERS:       ["OPS_MANAGER", "SYS_ADMIN"],
  MANAGE_USERS:     ["SYS_ADMIN"],
  CHAT:             ["TRADER", "OPS_USER", "OPS_MANAGER", "ML_ADMIN", "SYS_ADMIN"],
  ML_VIEW:          ["OPS_MANAGER", "ML_ADMIN", "SYS_ADMIN"],
  ML_MANAGE:        ["ML_ADMIN", "SYS_ADMIN"],
};

// Unknown permission names deny (never throw)
export const can = (user, perm) => !!user && (PERMS[perm] || []).includes(user.role);

export const HOME_ROUTE = {
  TRADER: "/dashboard",
  OPS_USER: "/queue",
  OPS_MANAGER: "/dashboard",
  ML_ADMIN: "/ml",
  SYS_ADMIN: "/dashboard",
};

export const isManager = (u) => !!u && (u.role === "OPS_MANAGER" || u.role === "SYS_ADMIN");

// Repair queue button rules (Q/FR-RQ-005/007/008/009/012/014)
export function queueActions(item, user) {
  const active = item.status === "OPEN" || item.status === "IN_PROGRESS";
  const owner = !!user && user.role === "OPS_USER" && item.assigneeId === user.userId;
  const canWork = active && (isManager(user) || owner);
  return {
    canAssign: active && isManager(user),
    canApplyFix: canWork,
    canResubmit: canWork && (item.priority === "MEDIUM" || item.priority === "LOW"),
    canReject: canWork && item.priority === "HIGH",
  };
}

export const canBulkAssign = (items, user) => items.length > 0 && items.every((i) => queueActions(i, user).canAssign);
export const canBulkResubmit = (items, user) =>
  items.length > 0 && items.every((i) => i.priority === "LOW" && queueActions(i, user).canResubmit);

export function canEditTrade(trade, user, queueItem = null) {
  if (!trade || !user) return false;
  if (trade.riskStatus === "REJECTED") return false;               // fix upstream (FR-RQ-011/012)
  if (trade.queueStatus === "REJECTED") return false;              // cancelled in the repair queue
  if (isManager(user)) return true;
  if (user.role === "TRADER") return (trade.traderUserId ?? trade.traderId) === user.userId;
  if (user.role === "OPS_USER") return !!queueItem && queueActions(queueItem, user).canApplyFix;
  return false;
}
