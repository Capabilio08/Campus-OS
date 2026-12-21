import { Logo } from '../components/Logo';
import { HOURS_LOST, SWITCH_STEPS, requestHref } from '../lib/site';
import { OneEntry } from './OneEntry';

export default function Home() {
  const href = requestHref();
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header className="bar">
        <Logo href={null} />
        <nav aria-label="Main">
          <a href="#hours">Where the hours go</a>
          <a href="#switch">Switching from ECAP</a>
          <a href="/login">Sign in</a>
          <a className="btn small" href={href}>Book a pilot</a>
        </nav>
      </header>

      <main id="main">
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero-copy">
            <h1 id="hero-title">Enter it once. The whole college knows.</h1>
            <p className="lede">
              Capabilio CapOS, the Campus Operating System, runs your college from a single record. Every office works from the same
              information, so nothing is typed twice and nothing waits on a phone call.
            </p>
            <div className="actions">
              <a className="btn" href={href}>Book a pilot</a>
              <a className="link" href="#switch">Moving from ECAP</a>
            </div>
          </div>
          <OneEntry />
        </section>

        <section id="hours" className="hours" aria-labelledby="hours-title">
          <h2 id="hours-title">Where a college office loses its week</h2>
          <p className="section-note">
            It is rarely one big task. It is the same small ones, repeated across every office,
            every day.
          </p>
          <dl>
            {HOURS_LOST.map((h) => (
              <div key={h.problem}>
                <dt>{h.problem}</dt>
                <dd>{h.answer}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section id="switch" className="switch" aria-labelledby="switch-title">
          <div className="switch-intro">
            <h2 id="switch-title">Leaving ECAP without losing a term</h2>
            <p className="section-note">
              You do not switch off the old system on a Monday. You move one office at a time, and
              keep what already works until the new numbers match.
            </p>
          </div>
          <ol>
            {SWITCH_STEPS.map((s) => (
              <li key={s.title}>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
          <aside className="measure">
            <h3>Measure it before you decide</h3>
            <p>
              Choose the five tasks your staff repeat most. We time them on ECAP and on Capabilio,
              together with your team, and you see the difference in your own numbers.
            </p>
          </aside>
        </section>

        <section id="contact" className="contact" aria-labelledby="contact-title">
          <h2 id="contact-title">See your own college on one record</h2>
          <p>
            Tell us your college’s name, how many students you have, and what you use today. We’ll
            reply with how a pilot would work for you.
          </p>
          <a className="btn" href={href}>Book a pilot</a>
        </section>
      </main>

      <footer className="foot">
        <span>Capabilio CapOS</span>
        <span>
          ECAP is a name used by its respective owner. Capabilio is not affiliated with or endorsed
          by it.
        </span>
      </footer>
    </>
  );
}
