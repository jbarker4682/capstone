import { generate, randomSource, type RandomSource } from 'tools-test-isolated/generate';
import type { ZodType } from 'zod';
import {
  A2UI_VERSION,
  errorBody,
  formAction,
  localSessionRequest,
  meResponse,
  messageDescriptor,
  peopleResponse,
  postActionRequest,
  postTurnRequest,
  rowHistoryResponse,
  sessionRequest,
  turnStatus,
  turnView,
} from '../../index.ts';

const SEEDS = [1, 2, 3, 4, 5, 6];

const make = <T>(schema: ZodType<T>, seed: number): T => schema.parse(generate(schema, { seed }));

describe.each(SEEDS)('HTTP API bodies (seed %i)', (seed) => {
  const random = randomSource(seed);
  const turn = make(turnView, seed);
  // Never one of the listed values, which are lower-case words without digits
  const unlisted = () => `${random.word()}0`;

  it('accepts a turn view, and refuses an unknown status or a malformed message', () => {
    expect(turnView.parse(turn)).toEqual(turn);
    expect(turnView.safeParse({ ...turn, status: unlisted() }).success).toBe(false);
    expect(turnView.safeParse({ ...turn, messages: [{ version: A2UI_VERSION }] }).success).toBe(false);
  });

  it.each(turnStatus.exclude(['answered']).options)('accepts a %s turn with no messages and no data time', (status) => {
    expect(turnView.safeParse({ ...turn, status, messages: [], asOf: null }).success).toBe(true);
  });

  it("names the data's freshness stale, not outdated", () => {
    const { stale, ...rest } = turn;
    expect(turnView.safeParse({ ...rest, outdated: stale }).success).toBe(false);
  });

  it('requires a non-blank prompt and a uuid conversation id when given', () => {
    const request = make(postTurnRequest, seed);
    expect(postTurnRequest.safeParse({ prompt: request.prompt }).success).toBe(true);
    const blank = Array.from({ length: random.int(1, 6) }, () => random.pick([' ', '\t', '\n'])).join('');
    expect(postTurnRequest.safeParse({ ...request, prompt: blank }).success).toBe(false);
    expect(postTurnRequest.safeParse({ ...request, conversationId: random.key() }).success).toBe(false);
  });

  it('refuses a prompt the database cannot store: one holding a NUL or a lone surrogate', () => {
    const { prompt } = make(postTurnRequest, seed);
    const unstorable = random.pick([`${prompt}\u0000`, `${prompt}\ud800`, `\udc00${prompt}`]);
    expect(postTurnRequest.safeParse({ prompt: unstorable }).success).toBe(false);
  });

  it('wraps a Form action, which says whether the Form was sent or cancelled', () => {
    const action = make(formAction, seed);
    expect(postActionRequest.parse({ action })).toEqual({ action });
    expect(postActionRequest.safeParse(action).success).toBe(false);
    const { kind: _kind, ...published } = action;
    expect(postActionRequest.safeParse({ action: published }).success).toBe(false);
  });

  it("wraps a row's history events and refuses a bare list", () => {
    const history = make(rowHistoryResponse, seed);
    expect(rowHistoryResponse.parse(history)).toEqual(history);
    expect(rowHistoryResponse.safeParse(history.events).success).toBe(false);
  });

  it.each(errorBody.shape.error.options)('allows the error code %s', (error) => {
    expect(errorBody.safeParse({ error }).success).toBe(true);
  });

  it('refuses an unlisted error code', () => {
    expect(errorBody.safeParse({ error: unlisted() }).success).toBe(false);
  });

  it('describes the signed-in user by login, first and last name, role key and title', () => {
    const me = make(meResponse, seed);
    expect(meResponse.parse(me)).toEqual(me);
    const { firstName: _firstName, ...unnamed } = me;
    const { lastName: _lastName, ...noLastName } = me;
    const { login: _login, ...noLogin } = me;
    const { title: _title, ...untitled } = me;
    for (const partial of [unnamed, noLastName, noLogin, untitled]) expect(meResponse.safeParse(partial).success).toBe(false);
  });

  it('takes the sign-in code exchange and nothing else, so no token rides along', () => {
    // generate has no URL format, so the redirect URI comes in as an override
    const redirectUri = (source: RandomSource) => `https://${source.word()}.example/capstone`;
    const request = sessionRequest.parse(generate(sessionRequest, { seed, overrides: { '/redirectUri': redirectUri } }));
    expect(sessionRequest.parse(request)).toEqual(request);
    expect(sessionRequest.safeParse({ ...request, code: '' }).success).toBe(false);
    expect(sessionRequest.safeParse({ ...request, redirectUri: random.word() }).success).toBe(false);
    expect(sessionRequest.safeParse({ ...request, accessToken: random.key() }).success).toBe(false);
  });

  it("takes a local run's chosen login and nothing else", () => {
    const request = make(localSessionRequest, seed);
    expect(localSessionRequest.parse(request)).toEqual(request);
    expect(localSessionRequest.safeParse({ login: '' }).success).toBe(false);
    expect(localSessionRequest.safeParse({}).success).toBe(false);
    // A digit-ended key is never `login`, which has none
    expect(localSessionRequest.safeParse({ ...request, [`${random.key()}0`]: random.word() }).success).toBe(false);
  });

  it('lists each local person by login, first and last name and title, and nothing else', () => {
    const list = make(peopleResponse, seed);
    expect(peopleResponse.parse(list)).toEqual(list);
    expect(peopleResponse.safeParse(list.people).success).toBe(false);
    const entry = peopleResponse.shape.people.element;
    const person = make(entry, seed);
    expect(peopleResponse.safeParse({ people: [person] }).success).toBe(true);
    for (const field of Object.keys(entry.shape)) {
      expect(peopleResponse.safeParse({ people: [{ ...person, [field]: '' }] }).success).toBe(false);
      const partial = Object.fromEntries(Object.entries(person).filter(([key]) => key !== field));
      expect(peopleResponse.safeParse({ people: [partial] }).success).toBe(false);
    }
    expect(peopleResponse.safeParse({ people: [{ ...person, [`${random.key()}0`]: random.word() }] }).success).toBe(false);
  });

  it('carries each refused field as a message descriptor the page formats, never as finished text', () => {
    const field = random.key();
    expect(errorBody.safeParse({ error: 'invalid_input', fieldErrors: { [field]: make(messageDescriptor, seed) } }).success).toBe(true);
    expect(errorBody.safeParse({ error: 'invalid_input', fieldErrors: { [field]: random.word() } }).success).toBe(false);
  });
});
