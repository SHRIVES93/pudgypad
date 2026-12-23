import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useApp } from './context.js';
import { captureGamepad } from './navigation.js';
import { targetKey, type Devices, type Profile } from './types.js';

interface Props {
  devices: Devices | null;
  profile: Profile | null;
  refreshDevices: () => Promise<void>;
  launch: (profile: Profile) => Promise<void>;
  openWizard: () => void;
}

// Undefined selects the ordinary Home screen. Null offers first-time setup.
export function homePro3(devices: Devices | null, profiles: Profile[]): Profile | null | undefined {
  const receivers = devices?.usb.filter((item) => item.pro3) ?? [];
  const saved = profiles.filter(
    (item) =>
      item.model_id === 'pro-3' && ['auto', 'receiver'].includes(item.connection_type || 'auto'),
  );
  if (!receivers.length && !saved.length) return undefined;
  const matches = saved.filter((item) => item.binding && receiverFor(devices, item));
  if (matches.length === 1) return matches[0]!;
  return saved.length === 1 ? saved[0]! : null;
}

function receiverFor(devices: Devices | null, profile: Profile | null) {
  const receivers = devices?.usb.filter((device) => device.pro3);
  if (!profile?.binding) return receivers?.length === 1 ? receivers[0] : undefined;
  const binding = targetKey(profile.binding);
  return receivers?.find(
    (device) =>
      targetKey(device.target) === binding ||
      (device.pro3?.state === 'docked' && targetKey(device.pro3.sleep_active_target) === binding),
  );
}

// Firefox and Chromium expose USB IDs in different forms. Generic names cannot
// identify which Linux connection produced an event.
function browserUsbId(id: string) {
  const fields =
    /\bVendor:\s*([a-f\d]{4})\s+Product:\s*([a-f\d]{4})\b/i.exec(id) ||
    /^([a-f\d]{4})-([a-f\d]{4})-/i.exec(id);
  return fields ? (fields[1] + ':' + fields[2]).toLowerCase() : null;
}

type PressResult = 'matched' | 'unidentified' | 'choose' | 'cancel';

// Use the same poll as navigation. Arming on neutral and finishing on release
// keeps the press that opened this check from counting or opening Steam.
function ButtonCheck({ usbId, finish }: { usbId: string; finish: (result: PressResult) => void }) {
  const onFinish = useRef(finish);
  onFinish.current = finish;
  useLayoutEffect(() => {
    let current = '',
      armed = false,
      pressed = -1,
      finished = false;
    return captureGamepad((pads) => {
      if (finished) return;
      const connected = pads.filter((pad): pad is Gamepad => !!pad?.connected);
      if (!connected.length) {
        current = '';
        return;
      }
      const pad = connected[0]!;
      const identity = browserUsbId(pad.id);
      if (connected.length > 1 || (identity && identity !== usbId)) {
        finished = true;
        onFinish.current('choose');
        return;
      }
      const key = pad.index + '/' + pad.id;
      if (key !== current) {
        current = key;
        armed = false;
        pressed = -1;
      }
      const down = pad.buttons.flatMap((button, i) => (button.pressed ? [i] : []));
      if (!down.length) {
        if (pressed >= 0) {
          finished = true;
          if (pressed === 1) onFinish.current('cancel');
          else onFinish.current(identity ? 'matched' : 'unidentified');
        }
        armed = true;
        pressed = -1;
      } else if (
        armed &&
        down.length === 1 &&
        down[0]! < 4 &&
        (pressed < 0 || down[0] === pressed)
      ) {
        pressed = down[0]!;
      } else {
        armed = false;
        pressed = -1;
      }
    });
  }, [usbId]);
  return null;
}

type Step = 'start' | 'listen' | 'confirm' | 'saving' | 'choose' | 'retry';

export function CouchSetup({ devices, profile, refreshDevices, launch, openWizard }: Props) {
  const app = useApp();
  const [step, setStep] = useState<Step>('start');
  const [trialKey, setTrialKey] = useState('');
  const candidate = receiverFor(devices, profile);
  const bindingKey = targetKey(candidate?.target ?? null);
  // A custom controller label may already own this receiver. Never replace
  // that label or arbitrarily choose between unfinished Pro 3 profiles.
  const occupied =
    !!candidate &&
    app.profiles.profiles.some(
      (item) => item.id !== profile?.id && targetKey(item.binding) === bindingKey,
    );
  const needsChoice =
    !profile && app.profiles.profiles.some((item) => item.model_id === 'pro-3' && !item.binding);
  const receiver = occupied || needsChoice ? undefined : candidate;
  const key = targetKey(receiver?.target ?? null);
  const connected = receiver?.pro3?.state === 'active';
  const returning = connected && !!profile?.binding && key === targetKey(profile.binding);
  const matching = !!key && key === trialKey && connected;
  const stage = matching ? step : 'start';
  const mounted = useRef(false);
  const saving = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!matching) setStep('start');
  }, [matching]);
  const waiting = !!devices && !connected && !occupied && !needsChoice;
  useEffect(() => {
    if (!waiting) return;
    let reading = false;
    const timer = window.setInterval(async () => {
      if (reading || document.hidden) return;
      reading = true;
      try {
        await refreshDevices();
      } catch (error) {
        app.report(error);
      } finally {
        reading = false;
      }
    }, 3000);
    return () => window.clearInterval(timer);
  }, [waiting, refreshDevices, app.report]);
  useEffect(() => {
    if (stage !== 'listen') return;
    const timer = window.setTimeout(() => setStep('retry'), 20000);
    return () => window.clearTimeout(timer);
  }, [stage]);

  const primary = useRef<HTMLButtonElement>(null);
  const focusAfterSave = useRef(false);
  useLayoutEffect(() => {
    if (returning && app.canChange && focusAfterSave.current) {
      focusAfterSave.current = false;
      if (document.activeElement === document.body || document.activeElement === primary.current)
        primary.current?.focus({ preventScroll: true });
    }
  }, [returning, app.canChange]);

  async function save() {
    if (!receiver || !connected || !app.canChange || saving.current || profile?.binding) return;
    saving.current = true;
    setStep('saving');
    try {
      // The receiver may have been docked or replaced during the button check.
      const fresh = await app.client.read<Devices>('devices');
      const current = receiverFor(fresh, profile);
      if (!mounted.current) return;
      if (current?.pro3?.state !== 'active' || targetKey(current.target) !== key) {
        setStep('choose');
        await refreshDevices();
        return;
      }
      const result = await app.run<{ profile: Profile }>(
        'profile_save',
        {
          ...(profile ? { id: profile.id } : {}),
          revision: app.profiles.revision,
          require_active_pro3: true,
          changes: {
            model_id: 'pro-3',
            ...(profile ? {} : { nickname: 'Pro 3' }),
            binding: current.target,
            connection_type: 'receiver',
          },
        },
        'Save Pro 3 connection',
      );
      focusAfterSave.current = !!result;
      if (result && mounted.current) app.setTarget(current.target);
      await app.refreshProfiles();
      if (mounted.current) setStep(result ? 'start' : 'retry');
    } catch (error) {
      app.report(error);
      if (mounted.current) setStep('retry');
    } finally {
      saving.current = false;
    }
  }
  const ambiguous =
    occupied || needsChoice || (devices?.usb.filter((item) => item.pro3).length || 0) > 1;
  let title: string, hint: string, label: string, action: () => void;
  if (returning && profile) {
    title = profile.nickname + ' is connected.';
    hint = 'Pick up your controller and head into Steam.';
    label = 'Open Big Picture';
    action = () => void launch(profile);
  } else if (!receiver || stage === 'choose') {
    title = ambiguous ? 'Which controller is yours?' : 'Find your controller';
    hint =
      ambiguous || stage === 'choose'
        ? 'Choose the controller and connection you want to use.'
        : 'Reconnect your receiver or choose your controller manually.';
    label = 'Choose a controller';
    action = openWizard;
  } else if (!connected) {
    title = receiver.pro3?.state === 'docked' ? 'Lift your Pro 3' : 'Connect your Pro 3';
    hint = receiver.pro3?.reason || 'Turn on your controller and check the receiver.';
    label = 'Check again';
    action = () => {
      void refreshDevices().catch(app.report);
    };
  } else if (stage === 'listen') {
    title = 'Press and release a face button';
    hint = 'Let go of every button first. Tap A, X or Y to continue, or B to cancel.';
    label = 'Cancel button test';
    action = () => setStep('start');
  } else if (stage === 'confirm') {
    title = 'Was that your Pro 3?';
    hint =
      'A controller responded. Confirm you pressed the button on the Pro 3 to save its connection.';
    label = 'Use this Pro 3';
    action = () => void save();
  } else {
    title = stage === 'saving' ? 'Saving your Pro 3…' : 'Found your Pro 3.';
    hint =
      stage === 'retry'
        ? 'Try the button check again, or choose your controller manually.'
        : 'Try a button to save this controller for next time.';
    label = 'Try a button';
    action = () => {
      setTrialKey(key);
      setStep('listen');
    };
  }

  return (
    <>
      <h1
        data-page-heading
        tabIndex={-1}
        data-couch-state={
          returning ? 'ready' : stage === 'confirm' || stage === 'saving' ? 'pressed' : 'waiting'
        }
      >
        {title}
      </h1>
      <p role="status">{hint}</p>
      <div className="button-row">
        <button
          ref={primary}
          data-home-primary
          className="button primary large"
          disabled={(!returning && stage === 'saving') || (connected && !app.canChange)}
          onClick={action}
        >
          {label}
        </button>
        {label !== 'Choose a controller' && stage !== 'saving' && (
          <button className="text-button" onClick={openWizard}>
            Set up a controller
          </button>
        )}
      </div>
      {stage === 'listen' && receiver?.target.kind === 'usb' && (
        <ButtonCheck
          usbId={receiver.target.id}
          finish={(result) => {
            if (result === 'cancel') setStep('start');
            else if (result === 'matched') void save();
            else setStep(result === 'choose' ? 'choose' : 'confirm');
          }}
        />
      )}
    </>
  );
}
