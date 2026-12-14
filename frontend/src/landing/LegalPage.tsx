import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Container } from '@mantine/core';
import { request } from '../shared/api';
import { Logo } from '../shared/Logo';
import './landing.css';

export type LegalTab = 'terms' | 'privacy';

/** What the admin publishes (Legal page); older versions may lack the optional blocks. */
type LegalDoc = {
  title: string;
  intro: string;
  readTime?: string;
  effectiveDate: string;
  plainLanguage?: string[];
  sections: { title: string; paragraphs: string[]; note?: { title: string; text: string } }[];
  related?: { text: string; label: string; tab: LegalTab };
};

/** Latest version published from the admin panel; polled like the landing page, so a new version shows without a reload. */
export default function LegalPage({ doc }: { doc: LegalTab }) {
  const [state, setState] = useState<{ doc: LegalTab; data: LegalDoc | null }>();
  useEffect(() => {
    let last = '';
    const load = () => {
      if (document.hidden) return;
      request<LegalDoc>(`/public/legal/${doc}`).then(
        data => {
          const json = JSON.stringify(data);
          if (json !== last) setState({ doc, data });
          last = json;
        },
        () => !last && setState({ doc, data: null }),
      );
    };
    load();
    const t = setInterval(load, 3000);
    document.addEventListener('visibilitychange', load);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', load);
    };
  }, [doc]);
  const d = state?.doc === doc ? state.data : undefined;
  useEffect(() => {
    if (d) document.title = `${d.title} · Orier`;
  }, [d]);
  useEffect(() => window.scrollTo(0, 0), [doc]);

  return (
    <div className="lp">
      <header className="nav nav--solid">
        <Container size="lg" className="nav__in">
          <Logo size={30} />
          <Link className="btn btn--primary btn--sm" to="/#download">Get the app</Link>
        </Container>
      </header>
      <Container size="sm" pt={120} pb={80}>
        {d === undefined && <p className="muted">Loading…</p>}
        {d === null && <p className="muted">Couldn’t load this page. Please refresh.</p>}
        {d && <>
          <span className="kicker">{d.readTime ? `${d.readTime} · ` : ''}Effective {d.effectiveDate}</span>
          <h1 style={{ fontSize: 44, fontWeight: 800, margin: '12px 0' }}>{d.title}</h1>
          <p className="muted">{d.intro}</p>
          {!!d.plainLanguage?.length && (
            <div style={{ background: 'var(--tint)', borderRadius: 20, padding: '20px 24px', margin: '28px 0' }}>
              <b>In plain language</b>
              <ul style={{ margin: '10px 0 0', paddingLeft: 20, lineHeight: 1.7 }}>
                {d.plainLanguage.map(p => <li key={p}>{p}</li>)}
              </ul>
            </div>
          )}
          {d.sections.map((s, i) => (
            <section key={i} style={{ marginTop: 36 }}>
              <h2 style={{ fontSize: 22, fontWeight: 800, marginBottom: 10 }}>{i + 1}. {s.title}</h2>
              {s.paragraphs.map((p, k) => <p key={k} style={{ lineHeight: 1.75, color: '#334155' }}>{p}</p>)}
              {s.note && (
                <div style={{ borderLeft: '3px solid var(--blue)', padding: '4px 16px', margin: '12px 0' }}>
                  <b>{s.note.title}</b>
                  <p style={{ margin: '4px 0 0', color: '#475569' }}>{s.note.text}</p>
                </div>
              )}
            </section>
          ))}
          {d.related && <p style={{ marginTop: 48 }}>
            {d.related.text} <Link to={`/${d.related.tab}`} style={{ color: 'var(--blue)', fontWeight: 700 }}>{d.related.label}</Link>
          </p>}
        </>}
      </Container>
    </div>
  );
}
