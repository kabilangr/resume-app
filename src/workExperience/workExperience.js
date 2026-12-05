import React, { useRef } from 'react';
import { motion, useScroll, useSpring } from 'framer-motion';
import { experience } from '../data/portfolio';
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion';
import { useCanHover } from '../hooks/useCanHover';
import { SectionHeading } from '../components/SectionHeading';
import './workExperience.css';

// Cards slide in from the side: 40px on the alternating desktop layout, only 24px on the
// single-rail phone layout so the hidden state stays close to the screen edge.
// Month names come from Intl (the page is lang="en"), not a hand-written table.
const MONTH_FMT = new Intl.DateTimeFormat('en', { month: 'short', year: 'numeric' });
// "04/2024" -> { m: 4, y: 2024 }
const parse = (s) => {
  const [m, y] = s.split('/').map(Number);
  return { m, y };
};
const monthName = (s) => {
  const { m, y } = parse(s);
  return MONTH_FMT.format(new Date(y, m - 1, 1));
};
// "2024 – 2025", "2025 – now", or one year when a role starts and ends in the same year.
const yearRange = (start, end) => {
  const a = parse(start).y;
  if (!end) return `${a} – now`;
  const b = parse(end).y;
  return a === b ? `${a}` : `${a} – ${b}`;
};
// Inclusive month count, so 01/2020 to 01/2021 reads "1 yr 1 mo", matching how CVs count it.
const tenure = (start, end) => {
  const a = parse(start);
  const now = new Date();
  const b = end ? parse(end) : { m: now.getMonth() + 1, y: now.getFullYear() };
  const months = Math.max(1, (b.y - a.y) * 12 + (b.m - a.m) + 1);
  const yrs = Math.floor(months / 12);
  const mos = months % 12;
  return [yrs ? `${yrs} yr` : '', mos ? `${mos} mo` : ''].filter(Boolean).join(' ');
};

const wideTimeline = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(min-width: 1024px)').matches;

function TimelineItem({ job, index, reduced }) {
  const canHover = useCanHover();
  const current = job.end === null;
  const slide = wideTimeline() ? 40 : 24;
  const side = index % 2 === 0 ? -slide : slide;
  const cardMotion = reduced
    ? {}
    : {
        className: 'timeline__card',
        initial: { opacity: 0, x: side },
        whileInView: { opacity: 1, x: 0 },
        viewport: { once: true, amount: 0.3 },
        transition: { duration: 0.7, ease: [0.16, 1, 0.3, 1] },
        ...(canHover ? { whileHover: { y: -3 } } : {}),
      };
  const Card = reduced ? 'article' : motion.article;
  const nodeProps = reduced
    ? {}
    : {
        initial: { scale: 0.4 },
        whileInView: { scale: 1 },
        viewport: { once: true },
        transition: { type: 'spring', stiffness: 300, damping: 18, delay: 0.1 },
      };
  const Node = reduced ? 'span' : motion.span;

  return (
    <li className={`timeline__item ${index % 2 === 0 ? 'is-left' : 'is-right'}`} data-current={current ? 'true' : undefined}>
      <Node className="timeline__node" aria-hidden="true" {...nodeProps} />
      {/* Desktop only: the date as a large serif year range beside the rail. Screen readers get the
          date from the card, so this copy is aria-hidden and the card copy is visually hidden there. */}
      <div className="timeline__date-side" aria-hidden="true">
        <span className="timeline__years">{yearRange(job.start, job.end)}</span>
        <span className="timeline__span">
          {monthName(job.start)} – {current ? 'today' : monthName(job.end)} · {tenure(job.start, job.end)}
        </span>
      </div>
      <Card className="timeline__card" {...cardMotion}>
        <p className="timeline__date">
          <span className="timeline__date-range">{job.start} - {current ? '' : job.end}</span>
          {current ? <span className="badge">Present</span> : null}
        </p>
        <h3 className="timeline__role">{job.role}</h3>
        <p className="timeline__company">
          {job.company}
          {job.location ? <span className="timeline__loc">, {job.location}</span> : null}
        </p>
        <p className="timeline__desc">{job.description}</p>
      </Card>
    </li>
  );
}

export const WorkExperience = () => {
  const reduced = usePrefersReducedMotion();
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 80%', 'end 60%'] });
  const scaleY = useSpring(scrollYProgress, { stiffness: 120, damping: 30, restDelta: 0.001 });

  return (
    <section id="experience" className="experience" aria-labelledby="experience-title" tabIndex={-1}>
      <div className="container">
        <SectionHeading label="six years, five teams" id="experience-title" title="Experience" />
        <div className="timeline" ref={ref}>
          <div className="timeline__rail" aria-hidden="true">
            <motion.div className="timeline__line" style={{ scaleY: reduced ? 1 : scaleY }} />
          </div>
          <ol className="timeline__list">
            {experience.map((job, i) => (
              <TimelineItem key={job.id} job={job} index={i} reduced={reduced} />
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
};

export default WorkExperience;
