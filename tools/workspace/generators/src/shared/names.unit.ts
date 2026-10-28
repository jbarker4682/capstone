import {
  libraryName,
  packageName,
  pageName,
  platformAppName,
  platformE2eName,
  titleCase,
  toolName,
  validateAppName,
  validateSegment,
  webAppName,
  webE2eName,
} from './names.ts';

describe('validateSegment', () => {
  it.each(['chat', 'chat-room', 'a1', 'v2-api'])('accepts %s', (value) => {
    expect(() => validateSegment(value, 'name')).not.toThrow();
  });

  it.each(['Chat', '1chat', 'chat/room', 'chat--room', 'chat-', '-chat', ''])('rejects %j, naming it', (value) => {
    expect(() => validateSegment(value, 'group')).toThrow(`Invalid group "${value}"`);
  });
});

describe('validateAppName', () => {
  it('accepts a segment', () => {
    expect(() => validateAppName('chat')).not.toThrow();
  });

  it.each(['shared', 'tooling'])('refuses the reserved scope %s', (name) => {
    expect(() => validateAppName(name)).toThrow(`Invalid name "${name}": shared and tooling are reserved scopes`);
  });

  it('refuses an invalid segment', () => {
    expect(() => validateAppName('Chat')).toThrow('Invalid name "Chat"');
  });
});

describe('titleCase', () => {
  it('capitalizes each hyphen-separated word', () => {
    expect(titleCase('chat-room')).toBe('Chat Room');
    expect(titleCase('chat')).toBe('Chat');
  });
});

describe('name builders (research R2)', () => {
  it('builds each kind of project name', () => {
    expect(webAppName('chat')).toBe('chat-app');
    expect(pageName('chat')).toBe('chat-page');
    expect(webE2eName('chat')).toBe('chat-e2e');
    expect(platformAppName('chat')).toBe('platform-chat-app');
    expect(platformE2eName('chat')).toBe('platform-chat-e2e');
    expect(libraryName('web', 'chat', 'message-list')).toBe('web-chat-message-list');
    expect(packageName('result')).toBe('@jrb-capstone/result');
    expect(toolName(['test', 'sample'])).toBe('tools-test-sample');
  });
});
