export interface PlatformAdapter {
  notify(message: string): Promise<void>;
  copyText(value: string): Promise<void>;
}

export class BrowserPlatformAdapter implements PlatformAdapter {
  async notify(message: string): Promise<void> {
    console.info(`[FastFlow] ${message}`);
  }

  async copyText(value: string): Promise<void> {
    await navigator.clipboard.writeText(value);
  }
}
