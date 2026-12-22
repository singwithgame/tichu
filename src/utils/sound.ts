// Web Audio API 기반 초경량 오프라인 효과음 합성기 (외부 오디오 파일 없이 완전 오프라인 동작)

class SoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  private getContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.08,
    delay = 0,
    endFreq?: number,
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  /** 카드 선택/해제 시 가벼운 탭 소리 */
  public playSelect(): void {
    this.playTone(540, 0.055, 'triangle', 0.045, 0, 640);
  }

  /** 카드 플레이 시 깔끔한 착지 소리 */
  public playCard(): void {
    this.playTone(280, 0.08, 'triangle', 0.075, 0, 175);
    this.playTone(620, 0.06, 'sine', 0.035, 0.015, 500);
  }

  /** 패스 시 부드러운 저음 클릭 */
  public playPass(): void {
    this.playTone(220, 0.07, 'sine', 0.04, 0, 170);
  }

  /** 트릭 획득 시 은은한 화음 */
  public playTrickWin(): void {
    this.playTone(440, 0.14, 'sine', 0.055, 0);
    this.playTone(554.37, 0.18, 'sine', 0.055, 0.07);
  }

  /** 내 차례가 되었을 때 또렷하고 산뜻한 2음 알림 벨 */
  public playMyTurn(): void {
    this.playTone(659.25, 0.11, 'sine', 0.065, 0);
    this.playTone(880, 0.18, 'triangle', 0.07, 0.085);
  }

  /** 스몰/라지 티츄 선언 시 밝은 알림 화음 */
  public playTichuCall(): void {
    this.playTone(523.25, 0.14, 'triangle', 0.075, 0);
    this.playTone(659.25, 0.14, 'triangle', 0.075, 0.08);
    this.playTone(783.99, 0.26, 'triangle', 0.085, 0.16);
  }

  /** 폭탄 투하 시 묵직한 저음 폭발 + 금속성 임팩트 사운드 */
  public playBomb(): void {
    this.playTone(110, 0.42, 'sawtooth', 0.13, 0, 34);
    this.playTone(190, 0.3, 'square', 0.075, 0.015, 58);
    this.playTone(340, 0.24, 'triangle', 0.085, 0.03, 95);
    this.playTone(680, 0.2, 'sine', 0.055, 0.07, 210);
  }

  /** 라운드 / 매치 승리 시 따뜻한 팡파르 */
  public playVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.28, 'triangle', 0.07, idx * 0.095);
    });
  }
}

export const soundEngine = new SoundEngine();
