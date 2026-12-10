import {groupPayments, type Payment} from './payment.models';

const payment = (id: string, issuedOn: string, paidOn: string | null, amount = 100_00) =>
    ({id, issuedOn, paidOn, amount}) as Payment;

describe('groupPayments', () => {
    it('puts pending payments first, then groups by month of receipt', () => {
        const groups = groupPayments([
            payment('a', '2026-11-20', '2026-12-05'),
            payment('b', '2026-12-01', null, 50_00),
            payment('c', '2026-11-02', '2026-11-30'),
            payment('d', '2026-11-25', '2026-12-01'),
        ]);
        expect(groups.map((g) => [g.key, g.items.map((p) => p.id), g.total])).toEqual([
            ['pending', ['b'], 50_00],
            ['2026-12', ['a', 'd'], 200_00],
            ['2026-11', ['c'], 100_00],
        ]);
    });

    it('has no pending group when everything is received', () => {
        expect(groupPayments([payment('a', '2026-11-20', '2026-12-05')])[0].key).toBe('2026-12');
    });
});
