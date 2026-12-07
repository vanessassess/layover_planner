'use client';
import type { Ctx } from '../Planner';
import { INTERESTS, STAY_CHIPS } from '../state';
import { Chips, Cta, Head, Icon, Seg } from '../ui';

const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

export function Prefs({ s, set, go }: Ctx) {
  // a new choice means a new ranking, so the saved plan no longer matches
  const change = (patch: Parameters<Ctx['set']>[0]) => set({ ...patch, server: null, swaps: {}, adj: {} });

  if (s.mode === 'stay')
    return (
      <>
        <Head title="What do you need?" sub="Tell us what matters to you. We match it to the places available at the airport and suggest the best fit." />
        <div className="form">
          <div className="field">
            <span className="lab">Select all that matter</span>
            <Chips list={STAY_CHIPS} value={s.stayChips} onToggle={(v) => change({ stayChips: toggle(s.stayChips, v) })} />
          </div>
        </div>
        <Cta label="Show my plan" onClick={() => go('results')} disabled={!s.stayChips.length} hint="Select at least one to continue." />
      </>
    );

  const toTrain = (
    <button className="link" onClick={() => change({ transport: 'train' })}>
      Switch to the train
    </button>
  );
  const note =
    s.transport === 'taxi' ? (
      <p className="warn light"><Icon name="info" />
        <span><b>Are you sure?</b> Traffic can add <b>15 to 30 min</b> at rush hour, and a taxi costs €50 to €65 each way. The train is faster and more reliable (<b>15 min</b>, every 10 min). We add a traffic buffer, so you get less time in town. {toTrain}</span>
      </p>
    ) : s.transport === 'bus' ? (
      <p className="warn light"><Icon name="info" />
        <span><b>Are you sure?</b> The bus takes about <b>30 min</b> and stops at Leidseplein, a <b>15 min</b> walk from the center, so you get less time in town. The train is faster and more reliable (<b>15 min</b>, every 10 min). {toTrain}</span>
      </p>
    ) : (
      <p className="plus"><Icon name="train" /> {s.transport ? 'Good choice: the' : 'Tip: the'} train is the fastest and most reliable option (15 min, every 10 min, no traffic).</p>
    );
  const done = s.interests.length > 0 && !!s.budget && !!s.transport;
  return (
    <>
      <Head title="What do you like?" sub="We pick stops that fit your time and taste." />
      <div className="form">
        <div className="field">
          <span className="lab">Interests</span>
          <Chips list={INTERESTS} value={s.interests} onToggle={(v) => change({ interests: toggle(s.interests, v) })} />
        </div>
        <Seg id="budget" label="How much do you want to spend in town?" value={s.budget} onChange={(budget) => set({ budget })}
          options={[['budget', 'Low', 'coin1', 'up to €30'], ['mid', 'Medium', 'coin2', '€30 to €50'], ['premium', 'High', 'coin3', '€50 and up']]}>
          <p className="plus">For food and activities per person. Transportation not included.</p>
        </Seg>
        <Seg id="transport" label="Getting into town" value={s.transport} onChange={(transport) => change({ transport })}
          options={[['train', 'Train', 'train', 'about €6'], ['bus', 'Bus', 'bus', '€6 to €7'], ['taxi', 'Taxi', 'car', '€50 to €65']]}>
          {note}
        </Seg>
      </div>
      <Cta label="Show my plan" onClick={() => go('results')} disabled={!done} hint="Answer all questions to continue." />
    </>
  );
}
