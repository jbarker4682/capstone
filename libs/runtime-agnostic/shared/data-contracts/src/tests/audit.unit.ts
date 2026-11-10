import { auditEvent } from '../index.ts';

const event = {
  at: '2026-10-31T13:15:00.123456+00:00',
  schema: 'fin',
  table: 'expenses',
  recordId: '42',
  action: 'soft_deleted',
  identity: { userId: '7f1c2c1e-4f6e-4b1a-9c55-0a6b3f0e2d11', userName: 'Local developer', appId: 'platform-chat-app', appVersion: '0.1.0', dbRole: 'fin_writer' },
  traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
  spanId: null,
  values: { amount: '0.10', description: 'Lunch', deleted_by_user_id: '7f1c2c1e-4f6e-4b1a-9c55-0a6b3f0e2d11', after: { amount: '0.10', note: null } },
};

describe('audit events', () => {
  it('accepts an event and keeps decimal strings exactly', () => {
    expect(auditEvent.parse(event)).toEqual(event);
  });

  it('rejects numbers anywhere in the values', () => {
    expect(auditEvent.safeParse({ ...event, values: { amount: 0.1 } }).success).toBe(false);
    expect(auditEvent.safeParse({ ...event, values: { after: { amount: 0.1 } } }).success).toBe(false);
  });

  it('checks the W3C trace and span ids', () => {
    expect(auditEvent.safeParse({ ...event, spanId: '00f067aa0ba902b7' }).success).toBe(true);
    expect(auditEvent.safeParse({ ...event, traceId: '4BF92F3577B34DA6A3CE929D0E0E4736' }).success).toBe(false);
    expect(auditEvent.safeParse({ ...event, spanId: 'abc' }).success).toBe(false);
  });

  it('accepts an update and rejects an unknown action', () => {
    expect(auditEvent.safeParse({ ...event, action: 'updated' }).success).toBe(true);
    expect(auditEvent.safeParse({ ...event, action: 'deleted' }).success).toBe(false);
  });

  it('requires the user name beside the user id', () => {
    const { userName: _userName, ...withoutName } = event.identity;
    expect(auditEvent.safeParse({ ...event, identity: withoutName }).success).toBe(false);
    expect(auditEvent.safeParse({ ...event, identity: { ...event.identity, userName: '' } }).success).toBe(false);
  });
});
