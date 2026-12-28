import { SittingRecorder } from '../../core/sitting-recorder';
import { currentReading } from './activity-reporter';
import { READING_IDLE_MS } from './reader.constants';

/** Signs of someone reading; the reader's own pages scroll by these too. */
const INPUTS = [
  'keydown',
  'pointerdown',
  'pointermove',
  'touchmove',
  'wheel',
] as const;

let inputAt = 0;
const noteInput = () => {
  inputAt = Date.now();
};

const recorder = new SittingRecorder(() => {
  const reading = currentReading();
  if (!reading) return undefined;
  const { contentType: type, ...chapter } = reading;
  return {
    subject: { type, ...chapter },
    // A chapter left open in a tab isn't being read.
    active:
      document.visibilityState === 'visible' &&
      Date.now() - inputAt < READING_IDLE_MS,
  };
});

/** Keeps what the open reader shows for the year's recap. */
export const readingRecorder = {
  start() {
    noteInput();
    for (const type of INPUTS) {
      window.addEventListener(type, noteInput, {
        capture: true,
        passive: true,
      });
    }
    recorder.start();
  },
  stop() {
    recorder.stop();
    for (const type of INPUTS) {
      window.removeEventListener(type, noteInput, { capture: true });
    }
  },
};
