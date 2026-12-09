import { describe, expect, it } from 'vitest';
import { dates, flightNumbers, readTicket } from './ticket';

const KLM = `E-TICKET RECEIPT  Booking code ABC12D  Ticket number 074 2412345678
Passenger MS TEST TRAVELLER
Flight KL 0588  Lagos (LOS) - Amsterdam (AMS)  Thu 10 Dec 2026  Departure 22:10  Arrival 05:40 (+1)  Seat 12A
Flight KL0691  Amsterdam (AMS) - Toronto (YYZ)  11 Dec 2026  Departure 13:30  Arrival 15:20
Baggage 1 x 23 kg  Fare EUR 1234.50`;

describe('ticket reading', () => {
  it('finds both flight numbers in order, without leading zeros', () => {
    expect(flightNumbers(KLM)).toEqual(['KL588', 'KL691']);
  });

  it('ignores times, seats, weights, prices and ticket numbers', () => {
    expect(flightNumbers('Seat 12A · 23 kg · EUR 1234.50 · 074 2412345678 · 13:30 · gate D7')).toEqual([]);
  });

  it('handles airline codes with a digit and lower-case text', () => {
    expect(flightNumbers('easyJet u2 1234 and Transavia HV5731')).toEqual(['U21234', 'HV5731']);
  });

  it('finds dates in the usual ticket formats', () => {
    const today = '2026-12-09';
    expect(dates(KLM, today)).toEqual(['2026-12-10', '2026-12-11']);
    expect(dates('Date: 2026-12-10', today)).toEqual(['2026-12-10']);
    expect(dates('Datum 10.12.2026', today)).toEqual(['2026-12-10']);
    expect(dates('December 10, 2026', today)).toEqual(['2026-12-10']);
    expect(dates('KL0691 10DEC AMSYYZ', today)).toEqual(['2026-12-10']);
    expect(dates('KL0691 05JAN AMSYYZ', today)).toEqual(['2027-01-05']); // no year: the next 5 January
    expect(dates('31.02.2026 and 99/99/2026', today)).toEqual([]);
  });

  it('finds nothing in a scan without text', () => {
    expect(readTicket('', '2026-12-09')).toEqual({ flights: [], dates: [] });
  });
});
