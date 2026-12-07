'use client';
import { dur, fmt } from '@/lib/time';
import { SHORT_LAYOVER_MIN } from '@/lib/plan/timeModel';
import type { Ctx } from '../Planner';
import { computePlan, departureMin, gateLabel, landingMin } from '../state';
import { AMS_ART, STAY_ART } from '../art';
import { Art, Cta, Head, Icon } from '../ui';

export function Choose({ s, set, go }: Ctx) {
  const P = computePlan(s);
  const lay = (departureMin(s) ?? 0) - (landingMin(s) ?? 0);
  const short = lay < SHORT_LAYOVER_MIN;
  const recExplore = P.v0 === 'SAFE' && !short;
  let reason: string;
  if (short && P.v0 !== 'BLOCKED') reason = `Your layover is ${dur(lay)}. Under 4 hours, staying airside is the calmer choice.`;
  else if (recExplore) reason = `${dur(P.city)} in the city, back at Schiphol by ${fmt(P.backBy)}.`;
  else if (P.v0 === 'MARGINAL') reason = `The city is possible but tight (${dur(P.city)}, peak-hour security). Staying is calmer.`;
  else if (P.v0 === 'BLOCKED') reason = 'Your passport needs a Schengen visa to leave the airport.';
  else reason = 'Not enough time to go into the city and back safely.';

  const card = (m: 'stay' | 'explore', title: string, desc: string, art: string) => {
    const rec = (m === 'explore') === recExplore;
    return (
      <button type="button" className="choice" aria-pressed={s.mode === m} onClick={() => set({ mode: m, server: null })}>
        {rec ? <span className="badge">We recommend</span> : null}
        <span className="art"><Art svg={art} /></span>
        <h3>{title}</h3>
        <p>{desc}</p>
        {rec ? <p className="rec">{reason}</p> : null}
        <span className="sel">
          <i>{s.mode === m ? <Icon name="check" /> : null}</i>
          {s.mode === m ? 'Selected' : 'Select'}
        </span>
      </button>
    );
  };

  return (
    <>
      <Head title="What do you want to do?" sub="Pick one. You can switch later." />
      <div className="choices">
        {card('stay', 'Stay: work, eat, rest', `Quiet spots with Wi-Fi and power, good food, all close to ${gateLabel(s) === 'your gate' ? 'your gate' : `gate ${gateLabel(s)}`}.`, STAY_ART)}
        {card('explore', 'Explore Amsterdam', 'Lockers, train, canals and a clear time to head back.', AMS_ART)}
      </div>
      <Cta label="Continue" onClick={() => go('prefs')} disabled={!s.mode} />
    </>
  );
}
