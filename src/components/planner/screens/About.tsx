'use client';
import type { Ctx } from '../Planner';
import { arrivingNonSchengen, COUNTRIES, gateLabel, needsVisa, type State } from '../state';
import { Cta, Head, Icon, InfoTip, Seg } from '../ui';

export const AssistNote = () => (
  <div className="info">
    <Icon name="info" />
    <div>
      <b>Free assistance:</b> airlines arrange free help through the airport, from wheelchair to escort. Request it when you book, ideally at least 48 h before your flight.
    </div>
  </div>
);

export function BufferField({ s, set, short }: { s: State; set: Ctx['set']; short?: boolean }) {
  return (
    <div className="field slider">
      <label htmlFor="buf" className="lab-ic">
        <Icon name="clock" />
        <span>Be at my gate at least <b>{s.buffer}</b> min before boarding</span>
      </label>
      <input id="buf" type="range" min={15} max={120} step={5} value={s.buffer} onChange={(e) => set({ buffer: Number(e.target.value) })} />
      <div className="scale"><span>15</span><span>120 min</span></div>
      {short ? null : <p className="fb">You&apos;ll be at {gateLabel(s)} <b>{s.buffer} min early</b>.</p>}
      {s.buffer < 30 ? (
        <p className="warn"><Icon name="info" /><span>Under 30 min is tight. The gate can close before you arrive.</span></p>
      ) : null}
    </div>
  );
}

export function About({ s, set, go }: Ctx) {
  const dest = s.departure.flight?.destinations.join('/') || 'your final destination';
  const ns = arrivingNonSchengen(s);
  const done = !!s.passport && !!s.bags && !!s.carry && s.access !== null;
  return (
    <>
      <Head title="About you" sub="A few details change how much time you have available." />
      <div className="form sections">
        <div className="field">
          <label htmlFor="pp" className="lab-ic"><Icon name="passport" />Passport country</label>
          <select id="pp" value={s.passport} onChange={(e) => set({ passport: e.target.value })}>
            <option value="" disabled>Select your country</option>
            {COUNTRIES.map(([c]) => <option key={c}>{c}</option>)}
          </select>
          <InfoTip label="Why do we ask?">
            We only ask for the country on your passport, nothing else. It decides which visa and entry rules apply when you leave Schiphol.
          </InfoTip>
        </div>
        {ns && needsVisa(s.passport) ? (
          <div className="field">
            <label className="check">
              <input type="checkbox" checked={s.visa} onChange={(e) => set({ visa: e.target.checked })} />
              <span>I have a Schengen visa</span>
            </label>
            <InfoTip label="Why do we ask?">
              You land outside the Schengen area. To leave Schiphol and go into Amsterdam, your passport needs a Schengen visa (a residence permit of a Schengen country also works). Without one you stay airside, and your Stay plan works fine.
            </InfoTip>
            {!s.visa ? <p className="note">{s.passport} passports need a Schengen visa to leave the airport. You can still plan a stay airside.</p> : null}
          </div>
        ) : null}
        <Seg id="bags" label={`Will your checked bags go through to ${dest}?`} value={s.bags} onChange={(bags) => set({ bags })}
          options={[['no', 'No', 'bagout', 'Collect at AMS'], ['yes', 'Yes', 'tag', 'Checked through'], ['unsure', 'Not sure', 'question', 'We plan safe']]}>
          {s.bags === 'unsure' ? <p className="plus">We plan as if you collect them: +30 min and a large locker. Better safe than rushed.</p> : null}
          {s.bags === 'no' ? <p className="plus">+30 min to collect and re-check your bags, plus a large locker in town.</p> : null}
          <InfoTip label="How do I know?">
            Look at the bag tag receipt you got at check-in, often stuck to your boarding pass. If it shows your final airport, your bags go straight through. If it shows <b>AMS</b>, you collect them here. One booking for both flights usually means they go through.
          </InfoTip>
        </Seg>
        <Seg id="carry" label="Carry-on" value={s.carry === 'none' ? null : s.carry} onChange={(carry) => set({ carry })}
          options={[['small', 'Small bag', 'backpack', 'No locker'], ['medium', 'Cabin trolley', 'trolley', 'Medium locker'], ['large', 'Large bag', 'suitcase', 'Large locker']]}>
          {s.carry === 'small' || s.carry === 'none' ? <p className="plus">No locker needed. Saves 20 min.</p> : null}
          <button className="link no-carry" aria-pressed={s.carry === 'none'} onClick={() => set({ carry: 'none' })}>
            {s.carry === 'none' ? <><Icon name="check" /> </> : null}I don&apos;t have any carry-on
          </button>
        </Seg>
        <Seg id="access" label="Do you or anyone with you need step-free routes or assistance?"
          value={s.access === null ? null : s.access ? 'true' : 'false'} onChange={(v) => set({ access: v === 'true' })}
          options={[['false', 'No', 'walk'], ['true', 'Yes', 'access', 'Step-free + help']]}>
          {s.access ? (
            <>
              <p className="plus">We add time: +15 min on the way out, +10 min security, +10 min to the gate, +5 min to the station. City stops are step-free only.</p>
              <AssistNote />
            </>
          ) : null}
        </Seg>
        <BufferField s={s} set={set} short />
      </div>
      <Cta label="Continue" onClick={() => go('choose')} disabled={!done} hint="Answer all questions to continue." />
    </>
  );
}
