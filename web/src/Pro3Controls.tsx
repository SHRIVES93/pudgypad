import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader, Notice } from './components.js';
import { useApp } from './context.js';
import { targetLabel, type Plan, type Target } from './types.js';

type Pro3Layout = 'xinput' | 'switch' | 'off';

interface ButtonTest {
  ready: boolean;
  remaining: number;
  home: boolean;
  refresh: boolean;
  suspend: boolean;
}

interface Pro3State {
  current: Pro3Layout;
  running: boolean;
  source: string;
  problem: string;
  needs_evdev: boolean;
  choices: Partial<Record<Pro3Layout, Plan>>;
  test_review?: string;
  test?: ButtonTest;
}

function Pro3ButtonTest({
  target,
  state,
  lock,
}: {
  target: Target;
  state: Pro3State;
  lock: (active: boolean) => void;
}) {
  const app = useApp();
  const [session, setSession] = useState<{ review: string; until: number } | null>(null);
  const [result, setResult] = useState<ButtonTest | 'lost' | null>(null);
  const layout = state.current;

  useEffect(() => {
    if (!session) return;
    lock(true);
    const { review } = session;
    const cutoff = session.until + 3000;
    let until = session.until;
    let stopped = false;
    let timer: number, watchdog: number;
    const finish = (last: ButtonTest | 'lost') => {
      if (stopped) return;
      stopped = true;
      setResult(last);
      setSession(null);
    };
    const lost = () => finish('lost');
    const poll = async () => {
      if (stopped) return;
      const sent = Date.now();
      try {
        const live = await app.client.read<Pro3State>('pro3_check', { target });
        if (stopped) return;
        const test = live.test;
        if (
          !test || live.test_review !== review || !live.running || live.problem ||
          live.current !== layout || document.hidden || Date.now() - sent > 1500
        ) return lost();
        if (!test.ready || test.remaining <= 0) return finish({ ...test, ready: false });
        if (Date.now() > cutoff) return lost();
        // A delayed receipt or read must never extend the service's test window.
        until = Math.min(until, sent + test.remaining * 1000);
        const remaining = Math.max(0, Math.floor((until - Date.now()) / 1000));
        setResult({ ...test, remaining });
        window.clearTimeout(watchdog);
        watchdog = window.setTimeout(lost, 2000);
        // Leave room for a 1.5-second read within the two-second watchdog.
        timer = window.setTimeout(poll, 400);
      } catch {
        lost();
      }
    };
    document.addEventListener('visibilitychange', lost);
    watchdog = window.setTimeout(lost, 2000);
    void poll();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      window.clearTimeout(watchdog);
      document.removeEventListener('visibilitychange', lost);
      lock(false);
    };
  }, [session, app.client, target, layout, lock]);

  function review() {
    app.confirm({
      title: 'Test Home shortcuts for 20 seconds?',
      description:
        'Close games and keep the controller connected. Wait for Ready before pressing buttons. Stop when prompted or if the connection drops.',
      summary: `${targetLabel(target)} · ${layout === 'switch' ? 'Nintendo Switch Pro' : 'XInput'}
PudgyPad pauses this layout’s TV refresh, Steam and sleep shortcuts during the test. Outside the test, Home + B can put the PC to sleep immediately.`,
      button: 'Start 20-second test',
      onConfirm: async () => {
        const until = Date.now() + 20000;
        const next = await app.run<{ test: ButtonTest; test_review: string }>(
          'pro3_test',
          { target, confirm: true, review: state.test_review },
          'Test Pro 3 buttons',
        );
        // Operation receipts can be replayed. Only a fresh read can show Ready.
        if (next?.test?.ready && next.test_review && Date.now() < until)
          setSession({ review: next.test_review, until });
        else setResult('lost');
      },
    });
  }

  if (result === 'lost')
    return (
      <Notice tone="warning" title="Release the buttons. Test unconfirmed.">
        Home + B may put the PC to sleep. Reconnect the controller and choose Check again.
      </Notice>
    );
  const complete = result?.home && result.refresh && result.suspend;
  const ready = result?.ready && result.remaining > 5 && !complete;
  return (
    <section aria-label="Pro 3 button test">
      <h3>Test Home shortcuts</h3>
      {result ? (
        <>
          <Notice
            tone={ready ? 'success' : 'warning'}
            title={ready ? `Ready · ${result.remaining} seconds left` : 'Release all buttons now.'}
          >
            {ready
              ? 'Tap Home (♥) once. For each pair, hold ♥ and tap the face button within three seconds. Release both before the next pair.'
              : result.ready
                ? `${complete ? 'All three detected.' : 'The test is finishing.'} ${result.remaining} seconds left.`
                : 'Test ended. Home + B can suspend the PC again. Wait a moment, then choose Check again for another test.'}
          </Notice>
          <dl className="fact-list" aria-live="polite">
            {([
              ['Home (♥)', result.home],
              [layout === 'switch' ? '♥ + X (top)' : '♥ + X (left)', result.refresh],
              [layout === 'switch' ? '♥ + B (bottom)' : '♥ + B (right)', result.suspend],
            ] as const).map(([name, seen]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{seen ? 'Detected' : 'Not detected'}</dd>
              </div>
            ))}
          </dl>
        </>
      ) : session ? (
        <p>Keep buttons released while PudgyPad checks the connection.</p>
      ) : state.test?.ready ? (
        <p>A test is already running. Release the buttons and choose Check again after it ends.</p>
      ) : (
        <>
          <p>Check the buttons without triggering this layout’s shortcuts. Wait for Ready.</p>
          <button className="button secondary" disabled={!app.canChange} onClick={review}>
            Review button test
          </button>
        </>
      )}
    </section>
  );
}

export function Pro3Controls({
  target,
  supported,
  connected,
  onChange,
}: {
  target: Target;
  supported: boolean;
  connected: boolean;
  onChange: () => void;
}) {
  const app = useApp();
  const [state, setState] = useState<Pro3State | null>(null);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [checkError, setCheckError] = useState('');
  const [toolsError, setToolsError] = useState('');
  const generation = useRef(0);
  const check = useCallback(async () => {
    if (!supported) return;
    const id = ++generation.current;
    setBusy(true);
    setState(null);
    setCheckError('');
    try {
      const next = await app.client.read<Pro3State>('pro3_check', { target });
      if (id === generation.current) {
        setState(next);
        if (!next.needs_evdev) setToolsError('');
      }
    } catch (error) {
      if (id === generation.current)
        setCheckError(error instanceof Error ? error.message : 'Could not check the receiver.');
    } finally {
      if (id === generation.current) setBusy(false);
    }
  }, [supported, target, app.client]);
  useEffect(() => {
    void check();
    return () => {
      generation.current++;
    };
  }, [check]);

  async function tools() {
    const id = ++generation.current;
    setBusy(true);
    setToolsError('');
    const reportFailure = (error: unknown) => {
      if (id === generation.current)
        setToolsError(error instanceof Error ? error.message : 'Could not verify the input tools.');
    };
    try {
      const plan = await app.client.read<Plan>('dependencies_check', { features: ['pro3'] });
      if (id !== generation.current) return;
      if (plan.ready) return void check();
      if (!plan.can_install) return setToolsError(plan.summary);
      app.confirm({
        title: 'Install the Pro 3 input tools?',
        description: 'Review the system packages. Your desktop may ask for administrator approval.',
        summary: plan.summary,
        button: 'Install tools',
        onConfirm: async () => {
          if (id !== generation.current) return;
          try {
            // Keep the actual install error beside the receiver, even at TV zoom.
            const result = await app.client.mutate<Plan>(
              'dependencies_install',
              { features: plan.features, review: plan.review, confirm: true },
              'Install Pro 3 tools',
            );
            if (id !== generation.current) return;
            if (!result.ready) return setToolsError(result.summary || 'Input tools are still missing.');
            await check();
          } catch (error) {
            reportFailure(error);
          }
        },
      });
    } catch (error) {
      reportFailure(error);
    } finally {
      if (id === generation.current) setBusy(false);
    }
  }

  function choose(layout: Pro3Layout) {
    const plan = state?.choices[layout];
    if (!plan) return;
    const id = generation.current;
    const off = layout === 'off';
    app.confirm({
      title: off ? 'Return to the receiver’s original input?' : 'Use this layout and Home shortcuts?',
      description: off
        ? 'Close your game before changing controllers.'
        : 'Save your game first. This takes over the selected gamepad and enables a sleep shortcut.',
      summary: plan.summary,
      button: off ? 'Turn off layout' : 'Apply layout',
      danger: !off,
      onConfirm: async () => {
        if (id !== generation.current) return;
        onChange();
        const next = await app.run<Pro3State>(
          'pro3_apply',
          { target, layout, review: plan.review, confirm: true },
          'Update Pro 3 layout',
        );
        if (id !== generation.current) return;
        if (next) setState(next);
        else await check();
      },
    });
  }

  if (!supported)
    return (
      <Notice title="Choose the 2.4 GHz receiver">
        If Linux shows only a generic Switch Pro, fully exit Steam. Leave the rear switch on S/X,
        reconnect the receiver and power the controller back on. Choose Look again. Select the
        named Pro 3 receiver with controller input before reopening Steam. A generic Switch device
        cannot be identified safely.
      </Notice>
    );

  return (
    <section className="panel" aria-label="Pro 3 controls">
      <div className="section-heading">
        <h2>Pro 3 button layout</h2>
        <button className="text-button" disabled={busy || testing} onClick={() => void check()}>
          Check again
        </button>
      </div>
      <p className="subtle">
        {targetLabel(target)}
        {state?.source && ' · Linux driver ' + state.source}
      </p>
      {busy && <Loader label="Checking the receiver…" />}
      {checkError ? (
        <div role="alert">
          <Notice tone="warning">{checkError}</Notice>
        </div>
      ) : state?.needs_evdev && toolsError ? (
        <div role="alert">
          <Notice tone="warning" title="Check the Pro 3 input tools">
            {toolsError}
            {app.canChange && (
              <p>
                If desktop installation fails, run <code>pudgypad deps --features pro3 --apply</code>{' '}
                in a terminal as your desktop user. Then choose Check again.
              </p>
            )}
          </Notice>
        </div>
      ) : state?.problem ? (
        <Notice tone="warning">{state.problem}</Notice>
      ) : null}
      {state?.needs_evdev && (
        <button className="button secondary" disabled={!app.canChange || busy} onClick={() => void tools()}>
          Review input tools
        </button>
      )}
      {state && (
        <>
          <p>
            {state.current === 'off'
              ? 'Original input · no layout saved'
              : (state.running ? 'Active' : 'Saved, waiting for input') +
                ' · ' +
                (state.current === 'switch' ? 'Nintendo Switch Pro' : 'XInput')}
          </p>
          {state.choices.xinput && (
            <p>
              Choose where A goes. Nintendo puts A on the right and X on top. XInput puts A on
              the bottom and X on the left. Both use an Xbox-compatible virtual pad at login.
              The receiver firmware and Steam settings stay unchanged.
            </p>
          )}
          <div className="button-row">
            {(['switch', 'xinput', 'off'] as const).map(
              (layout) =>
                state.choices[layout] && (
                  <button
                    key={layout}
                    className={layout === state.current ? 'button primary' : 'button secondary'}
                    aria-pressed={layout === state.current}
                    disabled={
                      !app.canChange || busy || testing || state.test?.ready ||
                      (layout === state.current && state.running)
                    }
                    onClick={() => choose(layout)}
                  >
                    {layout === 'switch' ? 'Nintendo Switch Pro' : layout === 'xinput' ? 'XInput' : 'Turn off layout'}
                  </button>
                ),
            )}
          </div>
          {state.current !== 'off' && !testing && (
            <Notice>
              Outside a test, Home (♥) + B immediately suspends the PC. Home + X runs your TV shortcut and follows your Big Picture settings.
              {state.current === 'switch' ? ' B is below, X is on top.' : ' B is on the right, X is on the left.'}
              {' '}After sleep, reconnect first. USB wake depends on your hardware. If Steam gets
              double presses, turn off the layout.
            </Notice>
          )}
          {connected && state.running && !state.problem && state.current !== 'off' && (
            state.test_review && state.test ? (
              <Pro3ButtonTest target={target} state={state} lock={setTesting} />
            ) : (
              <p>To use the button test after updating PudgyPad, sign out of your desktop and back in.</p>
            )
          )}
        </>
      )}
    </section>
  );
}
