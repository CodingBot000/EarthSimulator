export interface SimulatorSession {
  dispose(): void;
  readState(): object;
}

export interface SimulatorModule {
  mount(container: HTMLElement): SimulatorSession;
}
