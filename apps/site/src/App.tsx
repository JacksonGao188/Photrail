import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { REPO_URL, localePath, readmeUrl } from "./content";
import { useI18n } from "./i18n";
import { useTheme } from "./theme";
import { Icon, LogoMark } from "./icons";

function Header() {
  const { content, locale } = useI18n();
  const { toggleTheme } = useTheme();

  return (
    <header className="site-header">
      <div className="container header-inner">
        <a className="brand" href="#top" aria-label={content.brand.aria}>
          <LogoMark size={30} />
          <span className="brand-text">
            <span className="brand-name">{content.brand.name}</span>
            <span className="brand-sub">{content.brand.sub}</span>
          </span>
        </a>

        <nav className="site-nav" aria-label={content.nav.label}>
          <a href="#showcase">{content.nav.showcase}</a>
          <a href="#features">{content.nav.features}</a>
          <a href="#quickstart">{content.nav.quickstart}</a>
          <a href="#faq">{content.nav.faq}</a>
        </nav>

        <div className="header-actions">
          <div className="locale-switch" role="group" aria-label={content.localeSwitch.label}>
            <a
              href={localePath("zh-CN")}
              hrefLang="zh-CN"
              lang="zh-CN"
              aria-current={locale === "zh-CN" ? "page" : undefined}
            >
              {content.localeSwitch.zh}
            </a>
            <a
              href={localePath("en")}
              hrefLang="en"
              lang="en"
              aria-current={locale === "en" ? "page" : undefined}
            >
              {content.localeSwitch.en}
            </a>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={toggleTheme}
            aria-label={content.themeToggle.label}
            title={content.themeToggle.label}
          >
            <Icon name="moon" size={17} className="theme-icon theme-icon-moon" />
            <Icon name="sun" size={17} className="theme-icon theme-icon-sun" />
          </button>
          <a
            className="github-link"
            href={REPO_URL}
            target="_blank"
            rel="noreferrer noopener"
            aria-label={content.nav.github}
          >
            <Icon name="github" size={18} />
            <span>{content.nav.github}</span>
          </a>
        </div>
      </div>
    </header>
  );
}

function Hero() {
  const { content } = useI18n();
  const { hero } = content;

  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="container hero-grid">
        <div className="hero-copy">
          <p className="eyebrow">
            <span className="eyebrow-dot" aria-hidden="true" />
            {hero.eyebrow}
          </p>
          <h1 id="hero-title">
            {hero.titleLead}
            <span className="hero-accent">{hero.titleAccent}</span>
            {hero.titleTail}
          </h1>
          <p className="hero-body">{hero.body}</p>
          <div className="hero-actions">
            <a className="btn btn-primary" href="#quickstart">
              {hero.primaryCta}
              <Icon name="arrowDown" size={17} />
            </a>
            <a className="btn btn-ghost" href={REPO_URL} target="_blank" rel="noreferrer noopener">
              <Icon name="github" size={17} />
              {hero.secondaryCta}
            </a>
          </div>
          <ul className="hero-meta">
            {hero.meta.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>

        <div className="hero-visual">
          <figure className="print print-main">
            <img
              src={hero.image}
              alt={hero.imageAlt}
              width={1440}
              height={900}
              decoding="async"
            />
            <figcaption className="print-caption">
              <span>{hero.caption}</span>
              <span className="print-address">{hero.address}</span>
            </figcaption>
          </figure>
          <figure className="print print-float">
            <img src={hero.floatImage} alt="" width={1440} height={900} loading="lazy" />
          </figure>
        </div>
      </div>
    </section>
  );
}

function Stats() {
  const { content } = useI18n();
  return (
    <section className="stats-band" aria-label={content.statsLabel}>
      <div className="container">
        <dl className="stats">
          {content.stats.map((stat) => (
            <div className="stat" key={stat.label}>
              <dt className="stat-label">{stat.label}</dt>
              <dd className="stat-value">
                {stat.value}
                {stat.unit && <span className="stat-unit">{stat.unit}</span>}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function Showcase() {
  const { content, locale } = useI18n();
  const { showcase } = content;
  const [activeId, setActiveId] = useState(showcase.items[0].id);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeIndex = Math.max(
    0,
    showcase.items.findIndex((item) => item.id === activeId),
  );
  const active = showcase.items[activeIndex] ?? showcase.items[0];

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = showcase.items.length - 1;
    let next: number | null = null;
    if (event.key === "ArrowRight") next = index === last ? 0 : index + 1;
    else if (event.key === "ArrowLeft") next = index === 0 ? last : index - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    if (next === null) return;
    event.preventDefault();
    setActiveId(showcase.items[next].id);
    tabRefs.current[next]?.focus();
  }

  return (
    <section className="section" id="showcase" aria-labelledby="showcase-title">
      <div className="container">
        <div className="section-head">
          <p className="eyebrow">
            <span className="eyebrow-dot" aria-hidden="true" />
            {showcase.eyebrow}
          </p>
          <h2 id="showcase-title">{showcase.title}</h2>
          <p>{showcase.intro}</p>
        </div>

        <div className="tabs" role="tablist" aria-label={showcase.tabListLabel}>
          {showcase.items.map((item, index) => {
            const selected = item.id === active.id;
            return (
              <button
                key={item.id}
                ref={(node) => {
                  tabRefs.current[index] = node;
                }}
                type="button"
                role="tab"
                id={`showcase-tab-${item.id}`}
                aria-selected={selected}
                aria-controls={`showcase-panel-${item.id}`}
                tabIndex={selected ? 0 : -1}
                className={`tab${selected ? " tab-active" : ""}`}
                onClick={() => setActiveId(item.id)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
              >
                {item.tab}
              </button>
            );
          })}
        </div>

        {/* 所有面板都输出到 DOM，隐藏的用 hidden 属性控制，保证爬虫与无 JS 环境也能读到完整内容 */}
        {showcase.items.map((item) => {
          const selected = item.id === active.id;
          return (
            <div
              key={`${locale}-${item.id}-${selected ? "on" : "off"}`}
              id={`showcase-panel-${item.id}`}
              role="tabpanel"
              aria-labelledby={`showcase-tab-${item.id}`}
              hidden={!selected}
              className={selected ? "showcase-panel showcase-panel-active" : "showcase-panel"}
            >
              <div className="showcase-copy">
                <p className="kicker">{item.kicker}</p>
                <h3>{item.title}</h3>
                <p className="showcase-desc">{item.description}</p>
                <ul className="bullets">
                  {item.bullets.map((bullet) => (
                    <li key={bullet}>{bullet}</li>
                  ))}
                </ul>
              </div>
              <figure className="print showcase-figure">
                <img
                  src={item.image}
                  alt={item.imageAlt}
                  width={1440}
                  height={900}
                  loading="lazy"
                  decoding="async"
                />
                <figcaption className="print-caption">
                  <span>{item.caption}</span>
                  <span className="print-address">{item.tab}</span>
                </figcaption>
              </figure>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Features() {
  const { content } = useI18n();
  const { features } = content;

  return (
    <section className="section section-alt" id="features" aria-labelledby="features-title">
      <div className="container">
        <div className="section-head">
          <p className="eyebrow">
            <span className="eyebrow-dot" aria-hidden="true" />
            {features.eyebrow}
          </p>
          <h2 id="features-title">{features.title}</h2>
          <p>{features.intro}</p>
        </div>
        <ul className="features-grid">
          {features.items.map((item) => (
            <li className="feature" key={item.title}>
              <span className="feature-icon">
                <Icon name={item.icon} size={20} />
              </span>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

interface CopyButtonProps {
  text: string;
  label: string;
  copiedLabel: string;
  ariaLabel: string;
}

function CopyButton({ text, label, copiedLabel, ariaLabel }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
    },
    [],
  );

  async function handleCopy() {
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      try {
        const textarea = document.createElement("textarea");
        textarea.value = text;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        ok = document.execCommand("copy");
        document.body.removeChild(textarea);
      } catch {
        ok = false;
      }
    }
    if (!ok) return;
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <button
      type="button"
      className={`copy-btn${copied ? " copy-btn-done" : ""}`}
      onClick={handleCopy}
      aria-label={ariaLabel}
    >
      <Icon name={copied ? "check" : "copy"} size={14} />
      <span>{copied ? copiedLabel : label}</span>
    </button>
  );
}

function QuickStart() {
  const { content, locale } = useI18n();
  const { quickstart } = content;

  return (
    <section className="section" id="quickstart" aria-labelledby="quickstart-title">
      <div className="container">
        <div className="quickstart-panel">
          <div className="quickstart-copy">
            <p className="eyebrow eyebrow-on-dark">
              <span className="eyebrow-dot" aria-hidden="true" />
              {quickstart.eyebrow}
            </p>
            <h2 id="quickstart-title">{quickstart.title}</h2>
            <p className="quickstart-body">{quickstart.body}</p>
            <ol className="steps">
              {quickstart.steps.map((step, index) => (
                <li key={step}>
                  <span className="step-no" aria-hidden="true">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
            <div className="demo">
              <span className="demo-label">{quickstart.demoLabel}</span>
              <span>
                {quickstart.demoEmailLabel} <code>{quickstart.demoEmail}</code>
              </span>
              <span>
                {quickstart.demoPasswordLabel} <code>{quickstart.demoPassword}</code>
              </span>
            </div>
            <a
              className="panel-link"
              href={readmeUrl(locale)}
              target="_blank"
              rel="noreferrer noopener"
            >
              {quickstart.docsLink}
              <Icon name="arrowUpRight" size={15} />
            </a>
          </div>

          <div className="terminal">
            <div className="terminal-bar">
              <span>{quickstart.terminalLabel}</span>
              <CopyButton
                text={quickstart.copyText}
                label={quickstart.copy}
                copiedLabel={quickstart.copied}
                ariaLabel={quickstart.copyAria}
              />
            </div>
            <div className="terminal-code">
              {quickstart.code.map((line) => (
                <div className="code-block" key={line.text}>
                  {line.comment && <div className="code-comment">{line.comment}</div>}
                  <div className="code-command">
                    <span className="code-prompt" aria-hidden="true">
                      $
                    </span>
                    {line.text}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Stack() {
  const { content } = useI18n();
  const { stack } = content;

  return (
    <section className="section stack-section" id="stack" aria-labelledby="stack-title">
      <div className="container stack-grid">
        <div className="section-head stack-head">
          <p className="eyebrow">
            <span className="eyebrow-dot" aria-hidden="true" />
            {stack.eyebrow}
          </p>
          <h2 id="stack-title">{stack.title}</h2>
          <p>{stack.intro}</p>
        </div>
        <dl className="stack-rows">
          {stack.rows.map((row) => (
            <div className="stack-row" key={row.label}>
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function Faq() {
  const { content } = useI18n();
  const { faq } = content;

  return (
    <section className="section faq-section" id="faq" aria-labelledby="faq-title">
      <div className="container">
        <div className="section-head">
          <p className="eyebrow">
            <span className="eyebrow-dot" aria-hidden="true" />
            {faq.eyebrow}
          </p>
          <h2 id="faq-title">{faq.title}</h2>
          <p>{faq.intro}</p>
        </div>
        <ul className="faq-grid">
          {faq.items.map((item) => (
            <li className="faq-item" key={item.question}>
              <h3>{item.question}</h3>
              <p>{item.answer}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Footer() {
  const { content, locale } = useI18n();
  const { footer } = content;

  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-cta">
          <h2>{footer.ctaTitle}</h2>
          <p>{footer.ctaBody}</p>
          <div className="footer-actions">
            <a className="btn btn-primary" href={REPO_URL} target="_blank" rel="noreferrer noopener">
              <Icon name="github" size={17} />
              {footer.githubCta}
            </a>
            <a
              className="btn btn-ghost"
              href={readmeUrl(locale)}
              target="_blank"
              rel="noreferrer noopener"
            >
              {footer.readmeCta}
              <Icon name="arrowUpRight" size={16} />
            </a>
          </div>
        </div>
        <div className="footer-bottom">
          <div className="footer-brand">
            <LogoMark size={22} />
            <span className="footer-name">
              {content.brand.name} · {content.brand.sub}
            </span>
            <span className="footer-copy">
              {footer.copyright} · {footer.license}
            </span>
          </div>
          <ul className="footer-links">
            {footer.links.map((link) => (
              <li key={link.label}>
                <a href={link.href} target="_blank" rel="noreferrer noopener">
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </footer>
  );
}

export function App() {
  return (
    <>
      <Header />
      <main>
        <Hero />
        <Stats />
        <Showcase />
        <Features />
        <QuickStart />
        <Stack />
        <Faq />
      </main>
      <Footer />
    </>
  );
}
