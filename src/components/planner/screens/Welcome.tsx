import type { Ctx } from '../Planner';
import { HERO_ART } from '../art';
import { Art, Icon } from '../ui';

export function Welcome({ go }: Ctx) {
  return (
    <section className="hero">
      <div className="hero-text">
        <p className="eyebrow">Layovers at Amsterdam Schiphol</p>
        <h1>
          Your layover,
          <br />
          <em>planned to the minute.</em>
        </h1>
        <p className="lede">Tell us your connection. We plan the hours in between and tell you exactly when to head back.</p>
        <ul className="benefits">
          <li>
            <span className="bi"><Icon name="clock" /></span>
            <div><b>Boarding time is the anchor</b><span>Every plan counts back from it.</span></div>
          </li>
          <li>
            <span className="bi"><Icon name="route" /></span>
            <div><b>Every step timed and mapped</b><span>Passport control, lockers, train, gate.</span></div>
          </li>
          <li>
            <span className="bi"><Icon name="plane" /></span>
            <div><b>Live flight data from Schiphol</b><span>Times, gates and status straight from the airport.</span></div>
          </li>
        </ul>
        <button className="btn primary xl" onClick={() => go('flight')}>
          Plan my layover
        </button>
      </div>
      <div className="hero-art">
        <Art svg={HERO_ART} />
      </div>
    </section>
  );
}
