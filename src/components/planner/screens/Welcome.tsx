import { useEffect, useRef, useState } from 'react';
import type { Ctx } from '../Planner';
import { HERO_ART } from '../art';
import { Art, Icon } from '../ui';

const CITIES = ['Layovers at Amsterdam Schiphol', 'Layovers at Lisbon · coming soon', 'Layovers at Singapore Changi · coming soon'];

export function Welcome({ go }: Ctx) {
  // the picture and the line above the headline fade between the three cities, as in the prototype
  const [city, setCity] = useState(0);
  const art = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t = setInterval(() => {
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) setCity((c) => (c + 1) % CITIES.length);
    }, 3500);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    art.current?.querySelectorAll<SVGGElement>('.city').forEach((g) => g.classList.toggle('on', Number(g.dataset.i) === city));
  }, [city]);
  return (
    <section className="hero">
      <div className="hero-text">
        <p className="eyebrow cities">
          {CITIES.map((c, i) => <span key={c} className={i === city ? 'on' : undefined} aria-hidden={i !== city}>{c}</span>)}
        </p>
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
            <div><b>Every step timed and mapped</b><span>Security control, lockers, train, gate.</span></div>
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
      <div className="hero-art" ref={art}>
        <Art svg={HERO_ART} />
      </div>
    </section>
  );
}
