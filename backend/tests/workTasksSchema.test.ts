import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorkItemSchema, updateWorkItemSchema } from '../src/schemas/workItemSchema';
import { createTaskSchema, updateTaskSchema } from '../src/schemas/taskSchema';

const matterId = '550e8400-e29b-41d4-a716-446655440000';
const membershipId = '550e8400-e29b-41d4-a716-446655440001';
const workItemId = '550e8400-e29b-41d4-a716-446655440002';

test('work item schema accepts supported sources and priorities', () => {
  const parsed = createWorkItemSchema.parse({
    sourceType: 'court_notice',
    title: 'New hearing notice received',
    priority: 'urgent',
    matterId,
  });

  assert.equal(parsed.sourceType, 'court_notice');
  assert.equal(parsed.priority, 'urgent');
  assert.equal(parsed.matterId, matterId);
});

test('work item schema rejects unsupported source and short title', () => {
  assert.equal(createWorkItemSchema.safeParse({
    sourceType: 'whatsapp',
    title: 'Court notice',
  }).success, false);

  assert.equal(createWorkItemSchema.safeParse({
    sourceType: 'court_notice',
    title: 'No',
  }).success, false);
});

test('work item update requires a change and validates status', () => {
  assert.equal(updateWorkItemSchema.safeParse({}).success, false);
  assert.equal(updateWorkItemSchema.safeParse({ status: 'waiting' }).success, true);
  assert.equal(updateWorkItemSchema.safeParse({ status: 'deleted' }).success, false);
});

test('task schema accepts an optional matter, assignee, source item and offset-aware due date', () => {
  const parsed = createTaskSchema.parse({
    title: 'Review the filed processes',
    matterId,
    assignedToMembershipId: membershipId,
    sourceWorkItemId: workItemId,
    dueAt: '2026-12-24T12:00:00+01:00',
  });

  assert.equal(parsed.matterId, matterId);
  assert.equal(parsed.assignedToMembershipId, membershipId);
  assert.equal(parsed.sourceWorkItemId, workItemId);
});

test('task schema rejects invalid task statuses and malformed due dates', () => {
  assert.equal(updateTaskSchema.safeParse({ status: 'deleted' }).success, false);
  assert.equal(createTaskSchema.safeParse({
    title: 'Valid task title',
    dueAt: 'not-a-date',
  }).success, false);
});

test('task update requires at least one editable field', () => {
  assert.equal(updateTaskSchema.safeParse({}).success, false);
  assert.equal(updateTaskSchema.safeParse({ status: 'completed' }).success, true);
});
