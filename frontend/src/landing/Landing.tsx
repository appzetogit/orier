import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Accordion, Container } from '@mantine/core';
import {
  IconBellOff, IconBrandApple, IconBrandGooglePlay, IconBrandWhatsapp,
  IconDeviceMobileMessage, IconFlag, IconLock, IconMail,
  IconMicrophoneOff, IconRosetteDiscountCheckFilled, IconShieldCheck, IconUserPlus, IconUsers,
} from '@tabler/icons-react';
import { Logo } from '../shared/Logo';
import { useLanding, type LandingContent } from '../shared/landingContent';
import './landing.css';

const HOST_ICONS = [IconUsers, IconMicrophoneOff, IconBrandWhatsapp, IconUserPlus];
const SAFETY_ICONS = [IconFlag, IconShieldCheck, IconBellOff, IconLock];
const pick = <T,>(list: T[], i: number) => list[i % list.length];

function StoreButtons({ light, f }: { light?: boolean; f: LandingContent['footer'] }) {
  return (
    <div className="store-row">
      <a className={`store ${light ? 'store--light' : ''}`} href={f.appStoreUrl}>
        <IconBrandApple size={26} />
        <span><small>Download on the</small>App Store</span>
      </a>
      <a className={`store ${light ? 'store--light' : ''}`} href={f.playStoreUrl}>
        <IconBrandGooglePlay size={24} />
        <span><small>Get it on</small>Google Play</span>
      </a>
    </div>
  );
}

export default function Landing() {
  const c = useLanding();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  useEffect(() => {
    document.title = 'Orier · Live rooms for real professional connections';
  }, []);

  if (!c)
    return (
      <div className="lp" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
        {c === null ? <p className="muted">Couldn’t load the page. Please refresh.</p> : <Logo size={40} />}
      </div>
    );

  return (
    <div className="lp">
      <header className={`nav ${scrolled ? 'nav--solid' : ''}`}>
        <Container size="lg" className="nav__in">
          <Logo size={30} />
          <nav className="nav__links" aria-label="Main">
            <a href="#how">{c.how.nav}</a>
            <a href="#host">{c.host.nav}</a>
            <a href="#safety">{c.safety.nav}</a>
            <a href="#faq">{c.faq.nav}</a>
          </nav>
          <a className="btn btn--primary btn--sm" href="#download">Get the app</a>
        </Container>
      </header>

      <section className="hero">
        <div className="hero__glow" aria-hidden />
        <Container size="lg" className="hero__in">
          <div className="hero__copy">
            <span className="eyebrow"><i className="dot-live" /> {c.hero.eyebrow}</span>
            <h1><span className="line">{c.hero.line1}</span> <span className="line grad">{c.hero.line2}</span></h1>
            <p className="lead">{c.hero.lead}</p>
            <StoreButtons light f={c.footer} />
            <p className="hero__fine"><IconDeviceMobileMessage size={16} /> {c.hero.fine}</p>
          </div>
          <div className="hero__visual">
            {c.hero.phoneImage && <img className="hero__img" src={c.hero.phoneImage} alt="Orier app" />}
            {c.hero.connectName && (
              <div className="float float--a">
                {c.hero.connectImage && <img src={c.hero.connectImage} alt="" />}
                <div><b>{c.hero.connectName} <IconRosetteDiscountCheckFilled size={13} color="#2365F6" /></b><span>{c.hero.connectRole}</span></div>
                <span className="mini-btn">Accept</span>
              </div>
            )}
            <div className="float float--b"><span className="emoji">{c.hero.topicEmoji}</span><div><b>{c.hero.topicTitle}</b><span>{c.hero.topicText}</span></div></div>
            <div className="float float--c"><IconBrandWhatsapp size={18} color="#25D366" /><span>{c.hero.whatsappText}</span></div>
          </div>
        </Container>
      </section>

      <section className="marquee" aria-label="Topics on Orier">
        <div className="marquee__track">
          {[...c.topics.chips, ...c.topics.chips].map((t, i) => (
            <span className="chip" key={i} aria-hidden={i >= c.topics.chips.length}><span>{t.emoji}</span>{t.label}</span>
          ))}
        </div>
      </section>

      <section id="how" className="section section--tint">
        <Container size="lg">
          <div className="section__head">
            <span className="kicker">{c.how.kicker}</span>
            <h2>{c.how.title}</h2>
          </div>
          <ol className="steps">
            {c.how.steps.map((st, i) => (
              <li key={i}>
                <span className="steps__n">{i + 1}</span>
                <h3>{st.title}</h3>
                <p>{st.text}</p>
              </li>
            ))}
          </ol>
        </Container>
      </section>

      <section id="host" className="section">
        <Container size="lg" className="split">
          <div>
            <span className="kicker">{c.host.kicker}</span>
            <h2>{c.host.title}</h2>
            <p className="muted">{c.host.text}</p>
            <ul className="ticks">
              {c.host.points.map((t, i) => { const I = pick(HOST_ICONS, i); return <li key={i}><I size={18} /> {t}</li>; })}
            </ul>
          </div>
          <div className="sheet" aria-hidden>
            <div className="sheet__grab" />
            <h4>Create a room</h4>
            <label>Title</label>
            <div className="sheet__field">{c.host.sheetTitle} <span>{c.host.sheetTitle.length}/60</span></div>
            <label>Description</label>
            <div className="sheet__field sheet__field--tall">{c.host.sheetText} <span>{c.host.sheetText.length}/120</span></div>
            <div className="sheet__btn">Create a room</div>
          </div>
        </Container>
      </section>

      <section id="safety" className="section section--dark">
        <Container size="lg">
          <div className="section__head section__head--light">
            <span className="kicker">{c.safety.kicker}</span>
            <h2>{c.safety.title}</h2>
            <p>{c.safety.text}</p>
          </div>
          <div className="safety">
            {c.safety.cards.map((card, i) => {
              const I = pick(SAFETY_ICONS, i);
              return (
                <div key={i} className="safety__card">
                  <I size={22} />
                  <h3>{card.title}</h3>
                  <p>{card.text}</p>
                  {i === 0 && <div className="reasons">{c.safety.reasons.map(r => <span key={r}>{r}</span>)}</div>}
                </div>
              );
            })}
          </div>
        </Container>
      </section>

      <section id="faq" className="section">
        <Container size="md">
          <div className="section__head">
            <span className="kicker">{c.faq.kicker}</span>
            <h2>{c.faq.title}</h2>
          </div>
          <Accordion variant="separated" radius="lg" chevronPosition="right" className="faq">
            {c.faq.items.map(({ question: q, answer: a }) => (
              <Accordion.Item key={q} value={q}>
                <Accordion.Control>{q}</Accordion.Control>
                <Accordion.Panel>{a}</Accordion.Panel>
              </Accordion.Item>
            ))}
          </Accordion>
        </Container>
      </section>

      <footer id="download" className="foot">
        <Container size="lg">
          <div className="foot__in">
            <div className="foot__brand">
              <Logo size={30} color="#fff" />
              <p>{c.footer.tagline}</p>
              <StoreButtons light f={c.footer} />
              <a className="foot__mail" href={`mailto:${c.footer.email}`}><IconMail size={18} /> {c.footer.email}</a>
            </div>
            <nav aria-label="Product">
              <h4>Product</h4>
              <a href="#how">{c.how.nav}</a>
              <a href="#host">{c.host.nav}</a>
              <a href="#safety">{c.safety.nav}</a>
              <a href="#faq">{c.faq.nav}</a>
            </nav>
            <nav aria-label="Legal">
              <h4>Legal</h4>
              <Link to="/terms">Terms & Conditions</Link>
              <Link to="/privacy">Privacy Policy</Link>
            </nav>
          </div>
          <div className="foot__bar">
            <small>© {new Date().getFullYear()} Orier. All rights reserved.</small>
          </div>
        </Container>
      </footer>
    </div>
  );
}
