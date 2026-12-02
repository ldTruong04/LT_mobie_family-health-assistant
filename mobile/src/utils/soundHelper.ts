import { Platform, Vibration } from 'react-native';

class SoundPlayer {
  private audioCtx: any = null;
  private intervalId: any = null;
  private isRinging: boolean = false;

  private getAudioContext() {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtxClass) {
        if (!this.audioCtx || this.audioCtx.state === 'closed') {
          this.audioCtx = new AudioCtxClass();
        }
        if (this.audioCtx.state === 'suspended') {
          this.audioCtx.resume();
        }
        return this.audioCtx;
      }
    }
    return null;
  }

  // Phát một chuỗi nốt nhạc chuông báo y tế (Chime)
  private playChimeTone() {
    const ctx = this.getAudioContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5]; // Đô - Mi - Sol - Đô cao
      notes.forEach((freq, index) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + index * 0.12);

        gain.gain.setValueAtTime(0.3, now + index * 0.12);
        gain.gain.exponentialRampToValueAtTime(0.001, now + index * 0.12 + 0.35);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now + index * 0.12);
        osc.stop(now + index * 0.12 + 0.36);
      });
    } catch (e) {
      console.warn('Lỗi phát âm thanh chuông:', e);
    }
  }

  /**
   * Bắt đầu đổ chuông báo thức lặp lại liên tục kèm rung
   */
  public startAlarm() {
    if (this.isRinging) return;
    this.isRinging = true;

    // Kích hoạt rung điện thoại
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate([400, 200, 400, 200, 600]);
      } else {
        Vibration.vibrate([0, 400, 200, 400, 200, 600], true);
      }
    } catch {}

    // Phát âm thanh chuông đợt đầu tiên
    this.playChimeTone();

    // Lặp lại mỗi 1.8 giây
    this.intervalId = setInterval(() => {
      this.playChimeTone();
      try {
        if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.vibrate) {
          navigator.vibrate([400, 200, 400]);
        }
      } catch {}
    }, 1800);
  }

  /**
   * Tắt chuông báo thức và dừng rung
   */
  public stopAlarm() {
    this.isRinging = false;
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }

    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(0);
      } else {
        Vibration.cancel();
      }
    } catch {}
  }
}

export const soundManager = new SoundPlayer();
