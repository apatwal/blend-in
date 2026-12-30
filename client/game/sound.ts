/** Every sound is synthesised on the spot, so there are no audio files to load. */
class Sound {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private music!: GainNode;
  private noise!: AudioBuffer;
  private beat = 0;
  private timer = 0;
  private tense = false;
  muted = localStorage.getItem('blendin.muted') === '1';

  /** Browsers only allow audio after a click or key press. */
  unlock = () => {
    if (!this.ctx) {
      const ctx = (this.ctx = new AudioContext());
      this.out = ctx.createGain();
      this.out.gain.value = this.muted ? 0 : 0.5;
      const squash = ctx.createDynamicsCompressor();
      this.out.connect(squash).connect(ctx.destination);
      this.music = ctx.createGain();
      this.music.gain.value = 0.32;
      this.music.connect(this.out);
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.timer = ctx.currentTime + 0.3;
      setInterval(this.playMusic, 120);
    }
    if (this.ctx.state !== 'running') void this.ctx.resume();
  };

  setMuted(m: boolean) {
    this.muted = m;
    localStorage.setItem('blendin.muted', m ? '1' : '0');
    if (this.ctx) this.out.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.03);
  }

  /** Silence while a phone shows another app. Its browser would let the music stutter on. */
  pause(on: boolean) {
    if (this.ctx) void (on ? this.ctx.suspend() : this.ctx.resume());
  }

  /** Thins the music out and speeds it up near the end of a round. */
  setTension(on: boolean) {
    this.tense = on;
  }

  private tone(freq: number, at: number, len: number, vol: number, type: OscillatorType = 'triangle', slide = 0, to?: AudioNode) {
    const { ctx } = this;
    if (!ctx) return;
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(to ?? this.out);
    o.start(t);
    o.stop(t + len + 0.02);
  }

  private hiss(at: number, len: number, vol: number, freq: number, q = 1) {
    const { ctx } = this;
    if (!ctx) return;
    const t = ctx.currentTime + at;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f).connect(g).connect(this.out);
    s.start(t, Math.random() * 0.5, len + 0.05);
  }

  // A lazy little waltz over four chords, with the melody improvised from the chord.
  private playMusic = () => {
    const { ctx } = this;
    if (!ctx || ctx.state !== 'running') return;
    const chords = [[0, 4, 7, 11], [9, 12, 16, 19], [2, 5, 9, 12], [7, 11, 14, 17]];
    const hz = (n: number) => 220 * 2 ** (n / 12);
    if (this.timer < ctx.currentTime - 1) this.timer = ctx.currentTime;
    while (this.timer < ctx.currentTime + 0.3) {
      const at = this.timer - ctx.currentTime;
      const chord = chords[Math.floor(this.beat / 6) % 4];
      const step = this.beat % 3;
      if (step === 0) this.tone(hz(chord[0] - 12), at, 0.5, 0.5, 'triangle', 0, this.music);
      else for (const n of chord.slice(1, 3)) this.tone(hz(n), at, 0.16, 0.16, 'triangle', 0, this.music);
      if (Math.random() < (this.tense ? 0.8 : 0.45)) {
        const n = chord[Math.floor(Math.random() * 4)] + 12;
        this.tone(hz(n), at + (Math.random() < 0.3 ? 0.17 : 0), 0.4, 0.22, 'sine', 0, this.music);
      }
      this.beat++;
      this.timer += this.tense ? 0.27 : 0.37;
    }
  };

  click = () => this.tone(520, 0, 0.07, 0.25, 'triangle', 1.3);
  join = () => { this.tone(440, 0, 0.14, 0.3); this.tone(660, 0.09, 0.2, 0.3); };
  step = () => this.hiss(0, 0.05, 0.07, 700 + Math.random() * 300, 1.5);
  shot = (volume: number) => {
    this.hiss(0, 0.12, volume * 0.42, 1500);
    this.tone(145, 0, 0.13, volume * 0.28, 'triangle', 0.45);
  };
  beep = () => this.tone(587, 0, 0.16, 0.4, 'square');
  go = () => { this.tone(880, 0, 0.45, 0.4, 'square'); this.hiss(0, 0.3, 0.2, 3000); };
  tick = () => this.tone(1200, 0, 0.05, 0.3, 'square');
  roundStart = () => [392, 494, 587, 784].forEach((f, i) => this.tone(f, i * 0.11, 0.3, 0.32));
  interact = () => this.tone(330, 0, 0.1, 0.25, 'sine', 1.5);
  /** Two springy boings, and for the detective a little bell on top. */
  goof = (alert: boolean) => {
    [0, 0.26].forEach((at) => { this.tone(190, at, 0.24, alert ? 0.5 : 0.28, 'square', 2.6); this.tone(380, at + 0.05, 0.2, alert ? 0.3 : 0.16, 'triangle', 0.5); });
    if (alert) [1319, 1568, 1319].forEach((f, i) => this.tone(f, 0.5 + i * 0.09, 0.2, 0.3, 'sine'));
  };
  /** A heavy door. */
  locked = () => { this.hiss(0, 0.25, 0.5, 300, 0.8); this.tone(98, 0, 0.4, 0.5, 'square', 0.7); this.tone(330, 0.16, 0.5, 0.18, 'square', 0.98); };
  /** The school bell. */
  jailbreak = () => { for (let i = 0; i < 14; i++) this.tone(i % 2 ? 1480 : 1245, i * 0.055, 0.09, 0.26, 'square'); };
  /** The lid of a vent, from up close (1) or barely to be heard. */
  vent = (near: number) => {
    this.hiss(0, 0.12, 0.6 * near, 2400, 3);
    [740, 1130, 1690].forEach((f, i) => this.tone(f, i * 0.012, 0.34 - i * 0.07, 0.22 * near, 'square', 0.97));
    this.tone(120, 0.05, 0.25, 0.5 * near, 'triangle', 0.6);
  };
  /** Up you go. */
  lift = (near: number) => { this.tone(210, 0, 0.16, 0.3 * near, 'triangle', 1.7); this.hiss(0, 0.1, 0.2 * near, 900); };
  /** A yelp that gets further away. */
  toss = (near: number) => { this.hiss(0, 0.35, 0.4 * near, 1300, 0.7); this.tone(620, 0.02, 0.5, 0.3 * near, 'sine', 0.45); this.tone(930, 0.02, 0.45, 0.12 * near, 'triangle', 0.45); };
  thud = (near: number) => { this.tone(110, 0, 0.22, 0.7 * near, 'triangle', 0.4); this.hiss(0, 0.14, 0.5 * near, 320, 0.8); };
  objective = () => [659, 831, 988].forEach((f, i) => this.tone(f, i * 0.07, 0.28, 0.32, 'sine'));
  wrong = () => { this.tone(233, 0, 0.3, 0.4, 'sawtooth', 0.8); this.tone(165, 0.2, 0.5, 0.4, 'sawtooth', 0.7); };
  caught = () => {
    this.hiss(0, 0.35, 0.5, 1800, 0.6);
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.05 + i * 0.06, 0.35, 0.32));
  };
  win = () => [523, 523, 659, 784, 659, 784, 1047].forEach((f, i) => this.tone(f, [0, 0.12, 0.24, 0.36, 0.52, 0.64, 0.78][i], i === 6 ? 0.8 : 0.22, 0.36));
  lose = () => [440, 415, 392, 330].forEach((f, i) => this.tone(f, i * 0.2, i === 3 ? 0.9 : 0.26, 0.34, 'triangle', i === 3 ? 0.94 : 0));
  spotlight = () => { this.tone(784, 0, 0.18, 0.22, 'sine'); this.tone(1175, 0.08, 0.3, 0.2, 'sine'); };
}

export const sound = new Sound();
