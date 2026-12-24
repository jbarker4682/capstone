import { ADAPTERS } from '../../../tests/mocks/adapters.mock.ts';
import { CONSULT_SEATS } from '../../constants.ts';

describe('effort levels', () => {
  it('sends each adapter and each seat an effort its default model documents', () => {
    const sent = [
      ...ADAPTERS.flatMap(([, adapter]) => (adapter.defaultEffort === undefined ? [] : [{ name: adapter.label, effort: adapter.defaultEffort, levels: adapter.defaultModel.efforts ?? [] }])),
      ...CONSULT_SEATS.flatMap((seat) => (seat.effort === undefined ? [] : [{ name: seat.label, effort: seat.effort, levels: seat.efforts }])),
    ];
    const expected = [
      ...ADAPTERS.flatMap(([, adapter]) => (adapter.defaultEffort === undefined ? [] : [adapter.label])),
      ...CONSULT_SEATS.flatMap((seat) => (seat.effort === undefined ? [] : [seat.label])),
    ];
    expect(sent.map((one) => one.name)).toEqual(expected);
    expect(sent.filter((one) => !one.levels.includes(one.effort))).toEqual([]);
  });

  it("gives each API seat its adapter's default model and that model's efforts", () => {
    const seats = CONSULT_SEATS.filter((seat) => ADAPTERS.some(([name]) => name === seat.name));
    expect(seats.map((seat) => [seat.name, seat.model, seat.efforts])).toEqual(ADAPTERS.map(([name, adapter]) => [name, adapter.defaultModel.name, adapter.defaultModel.efforts ?? []]));
  });
});
