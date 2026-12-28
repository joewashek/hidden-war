import { AudioListener, Vector3, type Camera } from 'three';
import { distanceGain } from './distanceGain';
import { levelGain } from './levelGain';
import { softLimit } from './softLimit';

export interface PlayOptions {
  /** 1 is the common level all recordings are brought to. */
  volume?: number;
  /** Speed and pitch together. 1 is unchanged. */
  rate?: number;
  /** Cuts frequencies above this many hertz, for soft or muffled sounds. */
  lowpass?: number;
  /** Plays only a part of the recording: where it starts and how long it is, in seconds. */
  from?: number;
  seconds?: number;
  /** Seconds over which it dies away at the end of that part, so that cutting it off doesn't click. */
  fade?: number;
  /** Seconds before it starts, such as for a sound from far away. */
  delay?: number;
  /** Where it comes from. Leave out for the player's own sounds. */
  position?: Vector3;
  /** Metres within which a positioned sound is at full volume. */
  fullVolumeWithin?: number;
  /** Metres beyond which a positioned sound can't be heard. */
  silentBeyond?: number;
}

const HEARS_ALL = 20000; // hertz
const HEADROOM = 4; // how far over full volume the limiter can still tell sounds apart

/**
 * Plays short sounds, overlapping if need be. Browsers keep audio off until the
 * first click or key press; sounds before that are skipped. Falls silent while the
 * page is hidden, as the game stops then too.
 */
export class SoundPlayer {
  private readonly listener = new AudioListener();
  private readonly events = new AbortController();
  /** The player's ears. Lets everything through until they are deafened. */
  private readonly ears: BiquadFilterNode;
  private readonly limiter: WaveShaperNode;
  private ringing: OscillatorNode | undefined;

  constructor(camera: Camera) {
    camera.add(this.listener);
    this.ears = new BiquadFilterNode(this.listener.context, { type: 'lowpass', frequency: HEARS_ALL, Q: 0.3 });
    const { context } = this.listener;
    const curve = Float32Array.from({ length: 8193 }, (_, i) => softLimit((i / 4096 - 1) * HEADROOM));
    this.limiter = new WaveShaperNode(context, { curve });
    this.listener.gain.disconnect();
    this.listener.gain.connect(this.ears).connect(new GainNode(context, { gain: 1 / HEADROOM })).connect(this.limiter).connect(context.destination);
    let allowed = false;
    const resume = () => {
      allowed = true;
      if (this.listener.context.state === 'suspended') void this.listener.context.resume();
    };
    const { signal } = this.events;
    window.addEventListener('pointerdown', resume, { signal });
    window.addEventListener('keydown', resume, { signal });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void this.listener.context.suspend();
      else if (allowed) resume();
    }, { signal });
  }

  get context(): AudioContext {
    return this.listener.context;
  }

  /** Connect generated sounds here, so the volume setting applies to them. */
  get output(): AudioNode {
    return this.listener.getInput();
  }

  get volume(): number {
    return this.listener.getMasterVolume();
  }

  set volume(value: number) {
    this.listener.setMasterVolume(value);
  }

  /**
   * Any format the browser can decode: FLAC, OGG, MP3 or WAV. Recordings are
   * brought to about the same loudness, so quiet and loud ones can be mixed.
   */
  async load(url: string): Promise<AudioBuffer> {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Could not load ${url}: ${response.status}`);
    const sound = await this.listener.context.decodeAudioData(await response.arrayBuffer());
    return this.level(sound);
  }

  /** A sound made by calculation, brought to the common loudness as well. */
  fromSamples(samples: Float32Array): AudioBuffer {
    const { context } = this.listener;
    const sound = context.createBuffer(1, samples.length, context.sampleRate);
    sound.getChannelData(0).set(samples);
    return this.level(sound);
  }

  /** Dulls all sounds after a loud bang, with a ringing, and lets them come back. `strength` is 0 to 1. */
  deafen(strength: number): void {
    const { context } = this.listener;
    if (context.state !== 'running') return;
    const now = context.currentTime;
    const start = now + 0.12; // the bang itself is still heard
    const seconds = 1.5 + 4 * strength;
    const { frequency } = this.ears;
    frequency.cancelScheduledValues(now);
    frequency.setValueAtTime(HEARS_ALL, now);
    frequency.exponentialRampToValueAtTime(HEARS_ALL * (300 / HEARS_ALL) ** strength, start + 0.1);
    frequency.exponentialRampToValueAtTime(HEARS_ALL, start + seconds);
    this.ringing?.stop();
    const tone = new OscillatorNode(context, { frequency: 3600 });
    const level = new GainNode(context, { gain: 0 });
    level.gain.setValueAtTime(0, start);
    level.gain.linearRampToValueAtTime(0.012 * strength, start + 0.15);
    level.gain.linearRampToValueAtTime(0, start + seconds * 0.8);
    tone.connect(level).connect(context.destination); // inside the head, so not through the ears
    tone.onended = () => level.disconnect();
    tone.start(start);
    tone.stop(start + seconds);
    this.ringing = tone;
  }

  play(sound: AudioBuffer, options: PlayOptions = {}): void {
    const { volume = 1, rate = 1, position, fullVolumeWithin = 1.5, silentBeyond = 25 } = options;
    let { lowpass } = options;
    const { context } = this.listener;
    if (context.state !== 'running') return;

    let nearness = 1;
    if (position) {
      const distance = this.listener.getWorldPosition(new Vector3()).distanceTo(position);
      nearness = distanceGain(distance, fullVolumeWithin, silentBeyond);
      if (nearness === 0) return;
      // Air and snow swallow high notes first, so far-off sounds are duller.
      lowpass = (lowpass ?? 16000) * (1 - 0.8 * (distance / silentBeyond));
    }

    const start = options.delay ? context.currentTime + options.delay : 0;
    const source = context.createBufferSource();
    source.buffer = sound;
    source.playbackRate.value = rate;
    const gain = context.createGain();
    gain.gain.value = volume * nearness;
    if (options.fade && options.seconds) {
      const end = context.currentTime + (options.delay ?? 0) + options.seconds / rate;
      gain.gain.setValueAtTime(volume * nearness, end - Math.min(options.fade, options.seconds) / rate);
      gain.gain.linearRampToValueAtTime(0, end);
    }
    const nodes: AudioNode[] = [source, gain];
    if (lowpass !== undefined) {
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = lowpass;
      nodes.push(filter);
    }
    if (position) {
      // Only for direction, as distance is handled above. HRTF lets you tell front
      // from back with headphones.
      nodes.push(new PannerNode(context, {
        panningModel: 'HRTF', rolloffFactor: 0,
        positionX: position.x, positionY: position.y, positionZ: position.z,
      }));
    }
    nodes.push(this.listener.getInput());
    for (let i = 1; i < nodes.length; i++) nodes[i - 1]!.connect(nodes[i]!);
    source.onended = () => nodes.slice(0, -1).forEach((node) => node.disconnect());
    source.start(start, options.from ?? 0, options.seconds);
  }

  private level(sound: AudioBuffer): AudioBuffer {
    const channels = Array.from({ length: sound.numberOfChannels }, (_, i) => sound.getChannelData(i));
    const gain = levelGain(channels, sound.sampleRate);
    for (const channel of channels) channel.forEach((value, i) => (channel[i] = value * gain));
    return sound;
  }

  dispose(): void {
    this.events.abort();
    this.ringing?.stop();
    this.ears.disconnect();
    this.limiter.disconnect();
    this.listener.removeFromParent();
    this.listener.gain.disconnect();
  }
}
