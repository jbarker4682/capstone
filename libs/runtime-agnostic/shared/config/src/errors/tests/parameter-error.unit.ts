import { randomUUID } from 'node:crypto';
import { ParameterError } from '../../index.ts';

// Generated names and values: the error works for any parameter and reason
const name = (): string => `S_${randomUUID().replaceAll('-', '_')}`;
const word = (): string => randomUUID();

describe('ParameterError', () => {
  it('names the parameter and keeps the name for the caller', () => {
    const parameter = name();
    const reason = word();
    const error = new ParameterError(parameter, reason);
    expect([error.name, error.message, error.parameterName]).toEqual(['ParameterError', `parameter ${parameter} ${reason}`, parameter]);
  });
});
