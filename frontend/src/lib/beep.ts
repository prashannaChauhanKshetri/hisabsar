// A short beep after a camera scan (plan §12.5 rule 3), like a USB scanner's own: high when the
// item was found, low when it was not. Quiet, and silent where the device has no sound.

let audio: AudioContext | null = null;

export function beep(found: boolean): void {
  try {
    audio ??= new AudioContext();
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.frequency.value = found ? 1200 : 300;
    volume.gain.value = 0.08;
    tone.connect(volume).connect(audio.destination);
    tone.start();
    tone.stop(audio.currentTime + (found ? 0.08 : 0.2));
  } catch {
    // No Web Audio here (an old browser, a test): the message on screen still says what happened.
  }
}
