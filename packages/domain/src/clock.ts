export interface Clock {
  now(): Date;
}

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

/** Deterministic clock for tests that need to advance business time explicitly. */
export class FakeClock implements Clock {
  private currentTime: number;

  constructor(initialTime: Date | number = 0) {
    this.currentTime = typeof initialTime === 'number' ? initialTime : initialTime.getTime();
    if (!Number.isFinite(this.currentTime)) {
      throw new RangeError('FakeClock requires a finite initial time');
    }
  }

  now(): Date {
    return new Date(this.currentTime);
  }

  set(time: Date | number): void {
    const nextTime = typeof time === 'number' ? time : time.getTime();
    if (!Number.isFinite(nextTime)) throw new RangeError('FakeClock requires a finite time');
    this.currentTime = nextTime;
  }

  advance(milliseconds: number): void {
    if (!Number.isFinite(milliseconds)) {
      throw new RangeError('FakeClock advance must be finite');
    }
    this.currentTime += milliseconds;
  }
}
