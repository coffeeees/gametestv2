import Phaser from 'phaser';
import { AUDIO } from '../config/FeedbackSettings';

export type SfxName =
  | 'shot' | 'dryFire' | 'reloadStart' | 'reloadDone' | 'reloadCancel'
  | 'hit' | 'wallHit' | 'melee' | 'meleeHit' | 'dash' | 'playerHurt' | 'destroyed' | 'enemyShot'
  | 'monsterWindup' | 'monsterSwipe' | 'monsterDeath'
  // v0.0.4 아이템·UI
  | 'itemDrop' | 'pickup' | 'itemMove' | 'itemFail' | 'heal' | 'uiOpen' | 'uiClose';

/**
 * 간단한 합성 효과음 (WebAudio). 외부 음원 파일을 쓰지 않으므로 사용 권한 문제가 없다.
 * Phaser 사운드 매니저의 AudioContext 를 공유하며, 브라우저 자동재생 제한으로 잠겨 있는 동안
 * (첫 사용자 입력 전) 에는 재생하지 않는다. Phaser 가 첫 입력 때 컨텍스트를 해제한다.
 */
export class SfxSynth {
  enabled = true;
  private readonly ctx: AudioContext | null;
  private readonly master: GainNode | null;
  private readonly noise: AudioBuffer | null;
  private voices = 0;

  constructor(scene: Phaser.Scene) {
    const sm = scene.sound as Phaser.Sound.WebAudioSoundManager;
    this.ctx = (sm && 'context' in sm ? sm.context : null) ?? null;
    if (!this.ctx) {
      this.master = null;
      this.noise = null;
      return;
    }
    this.master = this.ctx.createGain();
    this.master.gain.value = AUDIO.masterVolume;
    this.master.connect(this.ctx.destination);
    const len = Math.floor(this.ctx.sampleRate * 0.5);
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    let seed = 12345;
    for (let i = 0; i < len; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      d[i] = (seed / 0x7fffffff) * 2 - 1;
    }
  }

  get ready(): boolean {
    return !!this.ctx && this.ctx.state === 'running';
  }

  get activeVoices(): number {
    return this.voices;
  }

  play(name: SfxName): void {
    if (!this.enabled || !this.ready || this.voices >= AUDIO.maxVoices) return;
    const t = this.ctx!.currentTime;
    switch (name) {
      case 'shot':
        this.noiseBurst(t, 0.13, 'bandpass', 1800, 0.9, 0.7);
        this.tone(t, 'sine', 140, 45, 0.09, 0.9);
        break;
      case 'enemyShot':
        this.tone(t, 'square', 520, 260, 0.08, 0.15);
        break;
      case 'dryFire':
        this.tone(t, 'square', 2200, 1800, 0.02, 0.25);
        break;
      case 'reloadStart':
        this.noiseBurst(t, 0.03, 'highpass', 3000, 2, 0.4);
        this.noiseBurst(t + 0.09, 0.04, 'bandpass', 1400, 3, 0.4);
        break;
      case 'reloadDone':
        this.noiseBurst(t, 0.04, 'bandpass', 2600, 4, 0.5);
        this.tone(t + 0.07, 'square', 900, 700, 0.03, 0.15);
        this.noiseBurst(t + 0.1, 0.05, 'highpass', 2500, 2, 0.45);
        break;
      case 'reloadCancel':
        this.tone(t, 'triangle', 500, 300, 0.05, 0.2);
        break;
      case 'hit':
        this.tone(t, 'triangle', 900, 500, 0.05, 0.4);
        this.noiseBurst(t, 0.04, 'highpass', 2000, 1, 0.3);
        break;
      case 'wallHit':
        this.noiseBurst(t, 0.06, 'bandpass', 3500, 3, 0.25);
        break;
      case 'melee':
        this.noiseSweep(t, 0.16, 600, 2400, 0.5);
        break;
      case 'meleeHit':
        this.tone(t, 'sine', 160, 60, 0.12, 0.9);
        this.noiseBurst(t, 0.07, 'lowpass', 1200, 1, 0.6);
        break;
      case 'dash':
        this.noiseSweep(t, 0.2, 300, 1200, 0.35);
        break;
      case 'playerHurt':
        this.tone(t, 'square', 240, 110, 0.16, 0.35);
        break;
      case 'monsterWindup':
        // 낮게 으르렁거리는 예고음
        this.tone(t, 'sawtooth', 110, 150, 0.22, 0.18);
        this.noiseBurst(t, 0.2, 'lowpass', 500, 1, 0.15);
        break;
      case 'monsterSwipe':
        this.noiseSweep(t, 0.14, 1600, 400, 0.45);
        break;
      case 'monsterDeath':
        this.tone(t, 'sawtooth', 180, 60, 0.3, 0.25);
        this.noiseBurst(t + 0.05, 0.3, 'lowpass', 700, 0.8, 0.5);
        break;
      case 'itemDrop':
        this.tone(t, 'triangle', 700, 1100, 0.06, 0.12);
        break;
      case 'pickup':
        this.tone(t, 'square', 880, 880, 0.04, 0.1);
        this.tone(t + 0.05, 'square', 1320, 1320, 0.06, 0.1);
        break;
      case 'itemMove':
        this.noiseBurst(t, 0.03, 'bandpass', 1800, 3, 0.18);
        break;
      case 'itemFail':
        this.tone(t, 'square', 220, 180, 0.08, 0.14);
        break;
      case 'heal':
        this.tone(t, 'sine', 520, 780, 0.18, 0.2);
        this.tone(t + 0.08, 'sine', 780, 1040, 0.16, 0.14);
        break;
      case 'uiOpen':
        this.noiseBurst(t, 0.05, 'bandpass', 900, 2, 0.2);
        break;
      case 'uiClose':
        this.noiseBurst(t, 0.04, 'bandpass', 700, 2, 0.16);
        break;
      case 'destroyed':
        this.noiseBurst(t, 0.35, 'lowpass', 900, 0.8, 0.8);
        this.tone(t, 'sine', 120, 40, 0.3, 0.6);
        break;
    }
  }

  /** 장면 종료 시: 마스터 노드 분리 (AudioContext 는 Phaser 소유이므로 닫지 않음) */
  destroy(): void {
    this.enabled = false;
    this.master?.disconnect();
  }

  private track(node: AudioScheduledSourceNode): void {
    this.voices++;
    node.onended = () => {
      this.voices--;
      node.disconnect();
    };
  }

  private env(t: number, dur: number, vol: number): GainNode {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    g.connect(this.master!);
    return g;
  }

  private tone(t: number, type: OscillatorType, f0: number, f1: number, dur: number, vol: number): void {
    const o = this.ctx!.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    o.connect(this.env(t, dur, vol));
    this.track(o);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noiseBurst(t: number, dur: number, type: BiquadFilterType, freq: number, q: number, vol: number): void {
    const src = this.ctx!.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx!.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    src.connect(f).connect(this.env(t, dur, vol));
    this.track(src);
    src.start(t, Math.random() * 0.3);
    src.stop(t + dur + 0.02);
  }

  private noiseSweep(t: number, dur: number, f0: number, f1: number, vol: number): void {
    const src = this.ctx!.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx!.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.5;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    src.connect(f).connect(this.env(t, dur, vol));
    this.track(src);
    src.start(t, Math.random() * 0.2);
    src.stop(t + dur + 0.02);
  }
}
