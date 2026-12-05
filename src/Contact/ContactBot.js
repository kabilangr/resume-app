import React, { Component, Suspense, lazy, useEffect, useRef, useState } from 'react';
import { useTheme } from '../hooks/useTheme';
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion';
import { BotMark } from '../navigation/Logo';
import { hasWebGL, saveData } from '../utils/webgl';

// Same chunk as the hero lights (three + R3F), so a visitor who saw the lights pays nothing extra.
const RobotScene = lazy(() => import(/* webpackChunkName: "robot" */ './RobotScene'));

class SceneBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    if (this.props.onError) this.props.onError();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

// The robot's box has a fixed size and always holds the 2D logo head, so nothing shifts when the
// 3D head arrives (it cross-fades over the same spot). The 3D head mounts once the panel is near the
// viewport; it renders on demand, so it works on phones too without an idle animation cost.
export function ContactBot() {
  const { theme } = useTheme();
  const reduced = usePrefersReducedMotion();
  const wrapRef = useRef(null);
  const [capable] = useState(() => !saveData() && hasWebGL());
  const [near, setNear] = useState(false);
  const [inView, setInView] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = wrapRef.current;
    if (!capable || !el || typeof window.IntersectionObserver !== 'function') return undefined;
    const nearIo = new window.IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setNear(true);
      },
      { rootMargin: '400px 0px' }
    );
    const viewIo = new window.IntersectionObserver((entries) => {
      const e = entries[entries.length - 1];
      if (e) setInView(e.isIntersecting);
    });
    nearIo.observe(el);
    viewIo.observe(el);
    return () => {
      nearIo.disconnect();
      viewIo.disconnect();
    };
  }, [capable]);

  const live = capable && near && !failed;
  return (
    <div className="contact__bot-wrap" aria-hidden="true">
      <div ref={wrapRef} className={`contact__bot${live ? ' is-live' : ''}${live && ready ? ' is-ready' : ''}`}>
        <BotMark className="contact__bot-mark" size={160} />
        {live ? (
          <div className="contact__bot-scene">
            <SceneBoundary onError={() => setFailed(true)}>
              <Suspense fallback={null}>
                <RobotScene
                  theme={theme}
                  reduced={reduced}
                  inView={inView}
                  wrapRef={wrapRef}
                  onReady={() => setReady(true)}
                  onLost={() => setFailed(true)}
                />
              </Suspense>
            </SceneBoundary>
          </div>
        ) : null}
      </div>
      <p className="contact__bot-hint">{reduced ? 'drag to turn me' : 'drag to spin me · tap to say hi'}</p>
    </div>
  );
}

export default ContactBot;
