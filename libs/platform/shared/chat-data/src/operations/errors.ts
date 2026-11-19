/**
 * A conversation the acting user cannot read or change: unknown, another user's (row-level security hides it), or
 * soft-deleted. One error for all three, so a caller cannot tell whether another user's conversation exists; it never
 * names the id.
 */
export class ConversationNotFoundError extends Error {
  constructor() {
    super('chat.conversations: no such conversation');
    this.name = 'ConversationNotFoundError';
  }
}
