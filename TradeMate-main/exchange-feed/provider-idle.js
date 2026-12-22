'use strict';

function shouldReconnectIdle({ isOpen, openedAt, lastMessageAt, now = Date.now(), idleMs }) {
  if (!isOpen || !Number.isFinite(openedAt) || openedAt <= 0 ||
      !Number.isFinite(now) || !Number.isFinite(idleMs) || idleMs <= 0) return false;
  const lastActivityAt = Number.isFinite(lastMessageAt) && lastMessageAt >= openedAt
    ? lastMessageAt
    : openedAt;
  return now - lastActivityAt >= idleMs;
}

module.exports = { shouldReconnectIdle };
