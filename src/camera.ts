export type Facing = 'user' | 'environment';

export class Camera {
  facing: Facing = 'user';
  private stream: MediaStream | null = null;

  constructor(private video: HTMLVideoElement) {}

  async start(facing: Facing = this.facing) {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } },
    });
    this.stop();
    this.stream = stream;
    this.facing = facing;
    this.video.srcObject = stream;
    await this.video.play();
  }

  /** Switches between front and back cameras. Returns false if the device has only one. */
  async flip(): Promise<boolean> {
    const devices = await navigator.mediaDevices.enumerateDevices();
    if (devices.filter((d) => d.kind === 'videoinput').length < 2) return false;
    await this.start(this.facing === 'user' ? 'environment' : 'user');
    return true;
  }

  stop() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }
}
